import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  CreateRecurringAppointmentResponse,
  EndRecurringAppointmentResponse,
  RecurringRemovalPreviewResponse,
  Role,
  addDays,
  eachDate,
  weekdayOf,
} from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { fromIsraelTime, israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { RecurringAppointmentEntity } from '../../../backend/src/scheduling/entities/recurring-appointment.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const RULES = '/api/schedule/recurring-appointments';
/** Sunday to Thursday, 09:00-13:00: Friday and Saturday have no weekly hours. */
const WEEKLY_WINDOWS = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '13:00' }));

describe('Ending a recurring series from a date', () => {
  const today = israelNow().today;
  /** The rule's first date: a working day (Sunday to Thursday) within the next week, so the booking is in the future. */
  const startDate = eachDate(addDays(today, 1), addDays(today, 7)).find((d) => weekdayOf(d) <= 4) as string;
  /** The cut: a week after the first date. Occurrences from this date on are cancelled, earlier ones stay. */
  const fromDate = addDays(startDate, 7);
  /** The weekday the rule runs on, taken from its first date. */
  const weekday = weekdayOf(startDate);

  let app: INestApplication;
  let dataSource: DataSource;
  let seed: SeedRegistry;
  let a: SeededProvider;
  let other: SeededProvider;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    seed = new SeedRegistry(dataSource);
  });

  beforeEach(async () => {
    a = await seed.provider({ weeklyWindows: WEEKLY_WINDOWS, openUntil: addDays(today, 21) });
    other = await seed.provider({ weeklyWindows: WEEKLY_WINDOWS, openUntil: addDays(today, 21) });
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const send = (method: 'get' | 'post', path: string, user: User, payload?: object) => {
    const call = request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${seed.token(user)}`);
    return payload ? call.send(payload) : call;
  };

  const createRule = async (seeded: SeededProvider, extra: { endDate?: string } = {}) =>
    (
      await send('post', RULES, seeded.provider, {
        clientId: seeded.client.id,
        meetingTypeId: seeded.meetingType.id,
        weekday,
        startTime: '10:00',
        startDate,
        ...extra,
      }).expect(201)
    ).body as CreateRecurringAppointmentResponse;

  /** The rule's appointments, from the database, in time order. */
  const appointmentsOf = (ruleId: string) =>
    dataSource.manager.find(AppointmentEntity, { where: { recurringAppointmentId: ruleId }, order: { startsAt: 'ASC' } });

  const endFrom = (seeded: SeededProvider, ruleId: string, date: string) =>
    send('post', `${RULES}/${ruleId}/end`, seeded.provider, { fromDate: date });

  it('cancels the appointments from the date on, keeps the earlier ones, and sets the last date to the day before', async () => {
    const { rule } = await createRule(a);
    const before = (await appointmentsOf(rule.id)).filter((row) => row.startsAt < fromIsraelTime(fromDate, 0));
    const from = (await appointmentsOf(rule.id)).filter((row) => row.startsAt >= fromIsraelTime(fromDate, 0));
    expect(from.length).toBeGreaterThan(0);

    const response = (await endFrom(a, rule.id, fromDate).expect(200)).body as EndRecurringAppointmentResponse;

    expect(response).toEqual({ cancelled: from.length, endDate: addDays(fromDate, -1) });
    for (const row of before) {
      const kept = await dataSource.manager.findOneByOrFail(AppointmentEntity, { id: row.id });
      expect(kept.status).toBe('BOOKED');
      expect(kept.recurringAppointmentId).toBeNull();
    }
    for (const row of from) {
      expect((await dataSource.manager.findOneByOrFail(AppointmentEntity, { id: row.id })).status).toBe('CANCELLED');
    }
    const kept = await dataSource.manager.findOneByOrFail(RecurringAppointmentEntity, { id: rule.id });
    expect(kept.endDate).toBe(addDays(fromDate, -1));
  });

  it('previews from the same date the same set that ending the series cancels', async () => {
    const { rule } = await createRule(a);
    const expected = (await appointmentsOf(rule.id)).filter((row) => row.startsAt >= fromIsraelTime(fromDate, 0));

    const preview = (
      await send('get', `${RULES}/${rule.id}/removal-preview?fromDate=${fromDate}`, a.provider).expect(200)
    ).body as RecurringRemovalPreviewResponse;

    expect(preview.count).toBe(expected.length);
    expect(preview.appointments.map((item) => item.id).sort()).toEqual(expected.map((row) => row.id).sort());
  });

  it('keeps an end the rule already has when it comes before the date', async () => {
    const earlierEnd = addDays(startDate, 3);
    const { rule } = await createRule(a, { endDate: earlierEnd });

    const response = (await endFrom(a, rule.id, fromDate).expect(200)).body as EndRecurringAppointmentResponse;

    expect(response.endDate).toBe(earlierEnd);
    expect(response.cancelled).toBe(0);
  });

  it('refuses a date in the past', async () => {
    const { rule } = await createRule(a);

    await endFrom(a, rule.id, addDays(today, -1)).expect(400);
    expect((await appointmentsOf(rule.id)).every((row) => row.status === 'BOOKED')).toBe(true);
  });

  it('refuses the first date of the series, which is what deleting the series is for', async () => {
    const { rule } = await createRule(a);

    await endFrom(a, rule.id, startDate).expect(400);
  });

  it('refuses a date that is not real', async () => {
    const { rule } = await createRule(a);
    await endFrom(a, rule.id, '2027-02-30').expect(400);
  });

  it('answers a foreign rule as missing (tenant isolation)', async () => {
    const { rule } = await createRule(a);

    await endFrom(other, rule.id, fromDate).expect(404);
    expect((await appointmentsOf(rule.id)).every((row) => row.status === 'BOOKED')).toBe(true);
  });

  it('is not open to a Client', async () => {
    const { rule } = await createRule(a);
    const client = await seed.user(Role.CLIENT);

    await endFrom({ ...a, provider: client }, rule.id, fromDate).expect(403);
  });
});
