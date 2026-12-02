import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  CreateRecurringAppointmentResponse,
  OpeningPreviewResponse,
  RecurringAppointment,
  RecurringDateResult,
  RecurringPreviewResponse,
  Role,
  addDays,
  eachDate,
  weekdayOf,
} from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import * as availabilityData from '../../../backend/src/scheduling/availability/availability-data';
import { fromIsraelTime, israelNow, toIsraelTime } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { MeetingTypeEntity } from '../../../backend/src/scheduling/entities/meeting-type.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const RULES = '/api/schedule/recurring-appointments';
/** Sunday to Thursday, 09:00-13:00: Friday and Saturday have no weekly hours. */
const WEEKLY_WINDOWS = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '13:00' }));
const SATURDAY = 6;
const TIME = '10:00';

describe('Recurring appointments (step 6a)', () => {
  const today = israelNow().today;
  const startDate = addDays(today, 1);
  /** A weekday that has weekly hours, whose first date is tomorrow or a few days after. */
  const weekday = [1, 2, 3, 4, 5, 6, 7]
    .map((offset) => weekdayOf(addDays(today, offset)))
    .find((day) => day <= 4) as number;
  const matchingDates = (from: string, to: string) => eachDate(from, to).filter((d) => weekdayOf(d) === weekday);

  let app: INestApplication;
  let dataSource: DataSource;
  let seed: SeedRegistry;
  let a: SeededProvider;
  let b: SeededProvider;
  let admin: User;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    seed = new SeedRegistry(dataSource);
  });

  beforeEach(async () => {
    a = await seed.provider({ weeklyWindows: WEEKLY_WINDOWS, openUntil: addDays(today, 14) });
    b = await seed.provider({ weeklyWindows: WEEKLY_WINDOWS, openUntil: addDays(today, 14) });
    admin = await seed.user(Role.ADMIN);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const body = (seeded: SeededProvider, extra: Record<string, unknown> = {}) => ({
    clientId: seeded.client.id,
    meetingTypeId: seeded.meetingType.id,
    weekday,
    startTime: TIME,
    startDate,
    ...extra,
  });
  const post = (path: string, user: User, payload: unknown, query = '') =>
    request(app.getHttpServer()).post(`${path}${query}`).set('Authorization', `Bearer ${seed.token(user)}`).send(payload as object);
  const get = (path: string, user: User, query = '') =>
    request(app.getHttpServer()).get(`${path}${query}`).set('Authorization', `Bearer ${seed.token(user)}`);
  const appointmentsOf = (seeded: SeededProvider) =>
    dataSource.manager.find(AppointmentEntity, { where: { providerId: seeded.provider.id }, order: { startsAt: 'ASC' } });
  const countRules = async () =>
    Number((await dataSource.query('SELECT count(*) FROM "recurring_appointments"'))[0].count);
  const reasons = (dates: RecurringDateResult[]) => dates.filter((d) => d.outcome === 'skipped').map((d) => d.reason);

  describe('POST create', () => {
    it('saves the rule and books every open matching date; later dates wait for the opening', async () => {
      const response = await post(RULES, a.provider, body(a)).expect(201);
      const result = response.body as CreateRecurringAppointmentResponse;
      const open = matchingDates(startDate, addDays(today, 14));
      const later = matchingDates(addDays(today, 15), addDays(today, 84));

      expect(result.rule).toMatchObject({
        client: { id: a.client.id },
        meetingType: { id: a.meetingType.id, name: 'פגישה רגילה' },
        weekday,
        startTime: TIME,
        startDate,
        endDate: null,
      });
      expect(result.dates.filter((d) => d.outcome === 'booked').map((d) => d.date)).toEqual(open);
      expect(result.dates.filter((d) => d.reason === 'not_yet_open').map((d) => d.date)).toEqual(later);
      expect(open.length).toBeGreaterThan(0);

      const rows = await appointmentsOf(a);
      expect(rows.map((row) => toIsraelTime(row.startsAt).date)).toEqual(open);
      expect(rows.every((row) => toIsraelTime(row.startsAt).minutes === 600)).toBe(true);
      expect(rows.every((row) => row.endsAt.getTime() - row.startsAt.getTime() === 3_600_000)).toBe(true);
      expect(rows.every((row) => row.status === 'BOOKED' && row.recurringAppointmentId === result.rule.id)).toBe(true);
      expect(rows.every((row) => row.clientId === a.client.id && row.createdBy === a.provider.id)).toBe(true);
    });

    it('stops at the end date', async () => {
      const endDate = addDays(today, 8);
      const result = (await post(RULES, a.provider, body(a, { endDate })).expect(201))
        .body as CreateRecurringAppointmentResponse;

      expect(result.rule.endDate).toBe(endDate);
      expect(result.dates.map((d) => d.date)).toEqual(matchingDates(startDate, endDate));
      expect(await appointmentsOf(a)).toHaveLength(matchingDates(startDate, endDate).length);
    });

    it('skips a taken date instead of failing, and books the others', async () => {
      const [taken, ...rest] = matchingDates(startDate, addDays(today, 14));
      await dataSource.manager.save(
        dataSource.manager.create(AppointmentEntity, {
          providerId: a.provider.id,
          clientId: a.client.id,
          meetingTypeId: a.meetingType.id,
          // 10:30-11:30 overlaps the rule's 10:00-11:00.
          startsAt: fromIsraelTime(taken, 630),
          endsAt: fromIsraelTime(taken, 690),
          status: 'BOOKED',
          createdBy: a.provider.id,
        }),
      );

      const result = (await post(RULES, a.provider, body(a)).expect(201)).body as CreateRecurringAppointmentResponse;

      expect(result.dates[0]).toEqual({ date: taken, outcome: 'skipped', reason: 'taken' });
      expect(result.dates.filter((d) => d.outcome === 'booked').map((d) => d.date)).toEqual(rest);
      expect(await countRules()).toBe(1);
      expect(await appointmentsOf(a)).toHaveLength(rest.length + 1);
    });

    it('reports a date as taken when the database refuses an overlap the check did not see', async () => {
      const [taken, ...rest] = matchingDates(startDate, addDays(today, 14));
      await dataSource.manager.save(
        dataSource.manager.create(AppointmentEntity, {
          providerId: a.provider.id,
          clientId: a.client.id,
          meetingTypeId: a.meetingType.id,
          startsAt: fromIsraelTime(taken, 600),
          endsAt: fromIsraelTime(taken, 660),
          status: 'BOOKED',
          createdBy: a.provider.id,
        }),
      );
      // The placement's own look at the day's bookings sees nothing: only the constraint can object.
      jest.spyOn(availabilityData, 'loadBookings').mockResolvedValueOnce([]);

      const result = (await post(RULES, a.provider, body(a)).expect(201)).body as CreateRecurringAppointmentResponse;

      expect(result.dates[0]).toEqual({ date: taken, outcome: 'skipped', reason: 'taken' });
      expect(result.dates.filter((d) => d.outcome === 'booked').map((d) => d.date)).toEqual(rest);
      expect(await appointmentsOf(a)).toHaveLength(rest.length + 1);
    });

    it('skips every date when the start time is not a free start (outside the windows)', async () => {
      const result = (await post(RULES, a.provider, body(a, { startTime: '13:00' })).expect(201))
        .body as CreateRecurringAppointmentResponse;

      expect(result.dates.filter((d) => d.reason !== 'not_yet_open').every((d) => d.reason === 'outside_windows')).toBe(true);
      expect(result.dates.some((d) => d.outcome === 'booked')).toBe(false);
      expect(await appointmentsOf(a)).toHaveLength(0);
      expect(await countRules()).toBe(1);
    });

    it('logs the booked dates under the Provider, and an Admin gets 403', async () => {
      await post(RULES, admin, body(a)).expect(403);
      expect(await countRules()).toBe(0);

      const result = (await post(RULES, a.provider, body(a)).expect(201)).body as CreateRecurringAppointmentResponse;
      expect(result.rule.client.id).toBe(a.client.id);
      expect((await appointmentsOf(a)).every((row) => row.createdBy === a.provider.id)).toBe(true);
    });
  });

  describe('POST preview', () => {
    it('lists what would happen and saves nothing', async () => {
      const [taken] = matchingDates(startDate, addDays(today, 14));
      await dataSource.manager.save(
        dataSource.manager.create(AppointmentEntity, {
          providerId: a.provider.id,
          clientId: a.client.id,
          meetingTypeId: a.meetingType.id,
          startsAt: fromIsraelTime(taken, 600),
          endsAt: fromIsraelTime(taken, 660),
          status: 'BOOKED',
          createdBy: a.provider.id,
        }),
      );
      const before = (await appointmentsOf(a)).length;

      const preview = (await post(`${RULES}/preview`, a.provider, body(a)).expect(200)).body as RecurringPreviewResponse;

      expect(preview.dates[0]).toEqual({ date: taken, outcome: 'skipped', reason: 'taken' });
      expect(reasons(preview.dates)).toContain('not_yet_open');
      expect(preview.dates.some((d) => d.outcome === 'booked')).toBe(true);
      expect(await countRules()).toBe(0);
      expect(await appointmentsOf(a)).toHaveLength(before);

      // Creating afterwards reports exactly what the preview promised.
      const created = (await post(RULES, a.provider, body(a)).expect(201)).body as CreateRecurringAppointmentResponse;
      expect(created.dates).toEqual(preview.dates);
    });

    it('applies the same rejections as create', async () => {
      await post(`${RULES}/preview`, a.provider, body(a, { weekday: SATURDAY })).expect(400);
      await post(`${RULES}/preview`, b.provider, body(a)).expect(400);
      expect(await countRules()).toBe(0);
    });
  });

  describe('GET list', () => {
    it('lists the Provider\'s rules, and a Provider never sees another one\'s', async () => {
      await post(RULES, a.provider, body(a)).expect(201);

      const own = (await get(RULES, a.provider).expect(200)).body as RecurringAppointment[];
      expect(own).toHaveLength(1);
      expect(own[0]).toMatchObject({ weekday, startTime: TIME, startDate, endDate: null });

      expect((await get(RULES, b.provider).expect(200)).body).toEqual([]);
      // A providerId in the query changes nothing: the Provider is always the logged-in one.
      expect((await get(RULES, b.provider, `?providerId=${a.provider.id}`).expect(200)).body).toEqual([]);
    });
  });

  describe('rejections', () => {
    const expectRejected = async (payload: unknown, message: RegExp, status = 400) => {
      const response = await post(RULES, a.provider, payload).expect(status);
      expect(JSON.stringify(response.body.message)).toMatch(message);
      expect(await countRules()).toBe(0);
      expect(await appointmentsOf(a)).toHaveLength(0);
    };

    it('needs a valid body', async () => {
      await expectRejected({ ...body(a), clientId: 'nope' }, /clientId/);
      await expectRejected({ ...body(a), meetingTypeId: undefined }, /meetingTypeId/);
      await expectRejected({ ...body(a), weekday: 7 }, /weekday/);
      await expectRejected({ ...body(a), weekday: 1.5 }, /weekday/);
      await expectRejected({ ...body(a), startTime: '25:00' }, /startTime/);
      await expectRejected({ ...body(a), startDate: '1.1.2030' }, /startDate/);
      await expectRejected({ ...body(a), endDate: 'soon' }, /endDate/);
      await expectRejected({ ...body(a), providerId: b.provider.id }, /providerId/);
    });

    it('needs real dates, not in the past, in order', async () => {
      await expectRejected(body(a, { startDate: '2030-02-30' }), /startDate is not a real date/);
      await expectRejected(body(a, { startDate: addDays(today, -1) }), /startDate cannot be in the past/);
      await expectRejected(body(a, { endDate: '2030-02-30' }), /endDate is not a real date/);
      await expectRejected(body(a, { endDate: today }), /endDate must not be before startDate/);
    });

    it('rejects an unknown, non-Client or deactivated Client', async () => {
      const deactivated = await seed.user(Role.CLIENT, a.provider.id, true);
      await expectRejected(body(a, { clientId: '00000000-0000-4000-8000-000000000000' }), /Client not found/);
      await expectRejected(body(a, { clientId: a.provider.id }), /Client not found/);
      await expectRejected(body(a, { clientId: deactivated.id }), /deactivated/);
    });

    it('rejects a Client of another Provider (tenant isolation)', async () => {
      await expectRejected(body(a, { clientId: b.client.id }), /Client not found/);
      // ...and Provider B cannot book A's Client either, nor use A's meeting type.
      const asB = await post(RULES, b.provider, body(a)).expect(400);
      expect(asB.body.message).toBe('Client not found');
      await post(RULES, b.provider, body(b, { meetingTypeId: a.meetingType.id })).expect(400);
      expect(await appointmentsOf(a)).toHaveLength(0);
      expect(await appointmentsOf(b)).toHaveLength(0);
    });

    it('rejects a meeting type of another Provider, or an archived one', async () => {
      await expectRejected(body(a, { meetingTypeId: b.meetingType.id }), /Meeting type not found/);
      await dataSource.manager.update(MeetingTypeEntity, a.meetingType.id, { archivedAt: new Date() });
      await expectRejected(body(a), /archived/);
    });

    it('rejects a weekday with no weekly hours', async () => {
      await expectRejected(body(a, { weekday: SATURDAY }), /no weekly hours/);
    });

    it('needs a logged-in Provider (a Client and an Admin get 403)', async () => {
      await request(app.getHttpServer()).post(RULES).send(body(a)).expect(401);
      await post(RULES, a.client, body(a)).expect(403);
      await get(RULES, a.client).expect(403);
      await post(RULES, admin, body(a)).expect(403);
      await get(RULES, admin).expect(403);
    });
  });

  describe('opening a period', () => {
    it('books the rule into the dates that become open', async () => {
      await dataSource.query('UPDATE "provider_settings" SET "open_until" = $1 WHERE "provider_id" = $2', [
        addDays(today, 7),
        a.provider.id,
      ]);
      const created = (await post(RULES, a.provider, body(a)).expect(201)).body as CreateRecurringAppointmentResponse;
      expect((await appointmentsOf(a)).map((row) => toIsraelTime(row.startsAt).date)).toEqual(
        matchingDates(startDate, addDays(today, 7)),
      );

      await post('/api/schedule/opening', a.provider, { until: addDays(today, 21) }).expect(200);

      const rows = await appointmentsOf(a);
      expect(rows.map((row) => toIsraelTime(row.startsAt).date)).toEqual(matchingDates(startDate, addDays(today, 21)));
      expect(rows.every((row) => row.recurringAppointmentId === created.rule.id && row.createdBy === a.provider.id)).toBe(true);

      // Nothing is booked twice when the next period opens.
      await post('/api/schedule/opening', a.provider, { until: addDays(today, 28) }).expect(200);
      expect(await appointmentsOf(a)).toHaveLength(matchingDates(startDate, addDays(today, 28)).length);
    });

    it('skips a date that is taken when it opens, and leaves a deactivated Client\'s rule alone', async () => {
      await dataSource.query('UPDATE "provider_settings" SET "open_until" = $1 WHERE "provider_id" = $2', [
        addDays(today, 7),
        a.provider.id,
      ]);
      await post(RULES, a.provider, body(a)).expect(201);
      const [newlyOpen] = matchingDates(addDays(today, 8), addDays(today, 21));
      await dataSource.manager.save(
        dataSource.manager.create(AppointmentEntity, {
          providerId: a.provider.id,
          clientId: a.client.id,
          meetingTypeId: a.meetingType.id,
          startsAt: fromIsraelTime(newlyOpen, 600),
          endsAt: fromIsraelTime(newlyOpen, 660),
          status: 'BOOKED',
          createdBy: a.provider.id,
        }),
      );

      await post('/api/schedule/opening', a.provider, { until: addDays(today, 21) }).expect(200);
      const dates = (await appointmentsOf(a)).map((row) => toIsraelTime(row.startsAt).date);
      expect(dates).toEqual(matchingDates(startDate, addDays(today, 21)));
      expect(new Set(dates).size).toBe(dates.length);

      await dataSource.manager.update(User, a.client.id, { deactivatedAt: new Date() });
      await post('/api/schedule/opening', a.provider, { until: addDays(today, 35) }).expect(200);
      expect(await appointmentsOf(a)).toHaveLength(dates.length);
    });
  });

  describe('opening preview', () => {
    const PREVIEW = '/api/schedule/opening/preview';

    it('lists a date the rules would skip, saves nothing, and the real opening books the rest', async () => {
      await dataSource.query('UPDATE "provider_settings" SET "open_until" = $1 WHERE "provider_id" = $2', [
        addDays(today, 7),
        a.provider.id,
      ]);
      await post(RULES, a.provider, body(a)).expect(201);
      const newlyOpen = matchingDates(addDays(today, 8), addDays(today, 21));
      const [taken, ...rest] = newlyOpen;
      await dataSource.manager.save(
        dataSource.manager.create(AppointmentEntity, {
          providerId: a.provider.id,
          clientId: a.client.id,
          meetingTypeId: a.meetingType.id,
          startsAt: fromIsraelTime(taken, 630),
          endsAt: fromIsraelTime(taken, 690),
          status: 'BOOKED',
          createdBy: a.provider.id,
        }),
      );
      const before = (await appointmentsOf(a)).length;

      const preview = (await post(PREVIEW, a.provider, { until: addDays(today, 21) }).expect(200)).body as OpeningPreviewResponse;

      expect(preview.skipped).toEqual([
        { date: taken, clientName: `${a.client.firstName} ${a.client.lastName}`, meetingTypeName: 'פגישה רגילה', reason: 'taken' },
      ]);
      expect((await appointmentsOf(a)).length).toBe(before);

      await post('/api/schedule/opening', a.provider, { until: addDays(today, 21) }).expect(200);
      const dates = (await appointmentsOf(a)).map((row) => toIsraelTime(row.startsAt).date);
      expect(dates).toEqual(expect.arrayContaining(rest));
      expect(dates.filter((date) => date === taken)).toHaveLength(1);
      expect(dates).toHaveLength(matchingDates(startDate, addDays(today, 21)).length);
    });

    it('reports outside_windows, and an empty list when nothing is skipped', async () => {
      await dataSource.query('UPDATE "provider_settings" SET "open_until" = $1 WHERE "provider_id" = $2', [
        addDays(today, 7),
        a.provider.id,
      ]);
      await post(RULES, a.provider, body(a)).expect(201);
      const none = (await post(PREVIEW, a.provider, { until: addDays(today, 21) }).expect(200)).body as OpeningPreviewResponse;
      expect(none.skipped).toEqual([]);

      await dataSource.query(
        "UPDATE \"weekly_windows\" SET \"end_time\" = '10:00' WHERE \"provider_id\" = $1 AND \"weekday\" = $2",
        [a.provider.id, weekday],
      );
      const preview = (await post(PREVIEW, a.provider, { until: addDays(today, 21) }).expect(200)).body as OpeningPreviewResponse;
      expect(preview.skipped.map((entry) => entry.date)).toEqual(matchingDates(addDays(today, 8), addDays(today, 21)));
      expect(preview.skipped.every((entry) => entry.reason === 'outside_windows')).toBe(true);
    });
  });

  describe('meeting types used by a rule', () => {
    it('are archived, not deleted', async () => {
      await post(RULES, a.provider, body(a, { startTime: '13:00' })).expect(201);
      await request(app.getHttpServer())
        .delete(`/api/schedule/meeting-types/${a.meetingType.id}`)
        .set('Authorization', `Bearer ${seed.token(a.provider)}`)
        .expect(204);

      const row = await dataSource.manager.findOneByOrFail(MeetingTypeEntity, { id: a.meetingType.id });
      expect(row.archivedAt).not.toBeNull();
    });
  });
});
