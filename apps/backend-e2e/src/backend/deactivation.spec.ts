import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  CreateRecurringAppointmentResponse,
  Role,
  ScheduleDay,
  addDays,
  eachDate,
  weekdayOf,
} from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { fromIsraelTime, israelNow, toIsraelTime } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { RecurringAppointmentEntity } from '../../../backend/src/scheduling/entities/recurring-appointment.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const USERS = '/api/auth/users';
const APPOINTMENTS = '/api/schedule/appointments';
const RULES = '/api/schedule/recurring-appointments';
const CLIENT_APPOINTMENTS = '/api/client/schedule/appointments';
/** Sunday to Thursday, 09:00-13:00. */
const WEEKLY_WINDOWS = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '13:00' }));

/**
 * What deactivating a Client or a Provider does today (ADR-0003, docs/edge-cases.md case 5):
 * nothing is deleted or cancelled; the account can't log in; a Provider's Clients are blocked
 * with the Provider. The Provider keeps working on a deactivated Client's existing appointments
 * (cancel, move, end the series); only a NEW booking or series for them is refused.
 */
describe('Deactivated users and their appointments', () => {
  const today = israelNow().today;
  const openUntil = addDays(today, 14);
  const workDays = eachDate(addDays(today, 1), addDays(today, 10)).filter((d) => weekdayOf(d) <= 4);
  const openDay = workDays[0];
  const otherDay = workDays[1];

  let app: INestApplication;
  let dataSource: DataSource;
  let seed: SeedRegistry;
  let a: SeededProvider;
  let admin: User;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    seed = new SeedRegistry(dataSource);
  });

  beforeEach(async () => {
    a = await seed.provider({ weeklyWindows: WEEKLY_WINDOWS, openUntil });
    admin = await seed.user(Role.ADMIN);
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const send = (method: 'get' | 'post' | 'patch' | 'delete', path: string, user: User, body?: object) => {
    const call = request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${seed.token(user)}`);
    return body ? call.send(body) : call;
  };
  const setDeactivated = (actor: User, target: User, deactivate: boolean) =>
    send('patch', `${USERS}/${target.id}`, actor, { deactivate });
  const reload = (user: User) => dataSource.manager.findOneByOrFail(User, { id: user.id });
  const insertAppointment = (seeded: SeededProvider, date: string, startMinutes: number) =>
    dataSource.manager.save(
      dataSource.manager.create(AppointmentEntity, {
        providerId: seeded.provider.id,
        clientId: seeded.client.id,
        meetingTypeId: seeded.meetingType.id,
        startsAt: fromIsraelTime(date, startMinutes),
        endsAt: fromIsraelTime(date, startMinutes + 60),
        status: 'BOOKED',
        createdBy: seeded.provider.id,
      }),
    );
  const statusOf = async (id: string) => (await dataSource.manager.findOneByOrFail(AppointmentEntity, { id })).status;
  const appointmentsOf = (seeded: SeededProvider) =>
    dataSource.manager.find(AppointmentEntity, { where: { providerId: seeded.provider.id }, order: { startsAt: 'ASC' } });
  const createRule = async () => {
    const weekday = weekdayOf(openDay);
    const response = await send('post', RULES, a.provider, {
      clientId: a.client.id,
      meetingTypeId: a.meetingType.id,
      weekday,
      startTime: '10:00',
      startDate: openDay,
    }).expect(201);
    return (response.body as CreateRecurringAppointmentResponse).rule;
  };

  describe('a Client is deactivated', () => {
    it('keeps their future appointments BOOKED and still shows them in the Provider schedule', async () => {
      const booked = await insertAppointment(a, openDay, 600);

      await setDeactivated(a.provider, a.client, true).expect(200);

      expect(await statusOf(booked.id)).toBe('BOOKED');
      const days = (await send('get', `/api/schedule/days?from=${openDay}&to=${openDay}`, a.provider).expect(200))
        .body as ScheduleDay[];
      expect(days.flatMap((day) => day.appointments).map((appointment) => appointment.id)).toContain(booked.id);
    });

    it('lets the Provider cancel an existing appointment of theirs', async () => {
      const booked = await insertAppointment(a, openDay, 600);
      await setDeactivated(a.provider, a.client, true).expect(200);

      await send('post', `${APPOINTMENTS}/${booked.id}/cancel`, a.provider).expect(204);

      expect(await statusOf(booked.id)).toBe('CANCELLED');
    });

    it('lets the Provider move an existing appointment of theirs, and the Client stays deactivated', async () => {
      const booked = await insertAppointment(a, openDay, 600);
      await setDeactivated(a.provider, a.client, true).expect(200);

      const res = await send('patch', `${APPOINTMENTS}/${booked.id}`, a.provider, { date: otherDay, start: '11:00' }).expect(200);

      expect(res.body).toMatchObject({ date: otherDay, start: '11:00', client: { id: a.client.id } });
      expect(await statusOf(booked.id)).toBe('CANCELLED');
      expect((await appointmentsOf(a)).filter((row) => row.status === 'BOOKED')).toHaveLength(1);
      expect((await reload(a.client)).deactivatedAt).not.toBeNull();
    });

    it('still refuses to hand an appointment over to a deactivated Client (400)', async () => {
      const booked = await insertAppointment(a, openDay, 600);
      const gone = await seed.user(Role.CLIENT, a.provider.id, true);

      await send('patch', `${APPOINTMENTS}/${booked.id}`, a.provider, { clientId: gone.id }).expect(400);

      expect(await statusOf(booked.id)).toBe('BOOKED');
    });

    it('refuses a new appointment and a new series for them (400)', async () => {
      await setDeactivated(a.provider, a.client, true).expect(200);

      await send('post', APPOINTMENTS, a.provider, {
        clientId: a.client.id,
        meetingTypeId: a.meetingType.id,
        date: openDay,
        start: '10:00',
      }).expect(400);
      await send('post', RULES, a.provider, {
        clientId: a.client.id,
        meetingTypeId: a.meetingType.id,
        weekday: weekdayOf(openDay),
        startTime: '10:00',
        startDate: openDay,
      }).expect(400);
      expect(await appointmentsOf(a)).toHaveLength(0);
    });

    it('keeps an open series and its booked dates, and lets the Provider end it', async () => {
      const rule = await createRule();
      const before = await appointmentsOf(a);
      expect(before.length).toBeGreaterThan(0);

      await setDeactivated(a.provider, a.client, true).expect(200);

      expect(await dataSource.manager.findOneByOrFail(RecurringAppointmentEntity, { id: rule.id })).toMatchObject({
        endDate: null,
      });
      expect((await appointmentsOf(a)).filter((row) => row.status === 'BOOKED')).toHaveLength(before.length);

      const fromDate = addDays(openDay, 7);
      await send('post', `${RULES}/${rule.id}/end`, a.provider, { fromDate }).expect(200);
      const remaining = (await appointmentsOf(a)).filter((row) => row.status === 'BOOKED');
      expect(remaining.every((row) => toIsraelTime(row.startsAt).date < fromDate)).toBe(true);
    });

    it('stops booking the series when a period opens, and resumes after reactivation', async () => {
      await dataSource.query('UPDATE "provider_settings" SET "open_until" = $1 WHERE "provider_id" = $2', [
        addDays(today, 7),
        a.provider.id,
      ]);
      await createRule();
      const openedBefore = (await appointmentsOf(a)).length;

      await setDeactivated(a.provider, a.client, true).expect(200);
      await send('post', '/api/schedule/opening', a.provider, { until: addDays(today, 28) }).expect(200);
      expect(await appointmentsOf(a)).toHaveLength(openedBefore);

      await setDeactivated(a.provider, a.client, false).expect(200);
      await send('post', '/api/schedule/opening', a.provider, { until: addDays(today, 35) }).expect(200);
      expect((await appointmentsOf(a)).length).toBeGreaterThan(openedBefore);
    });

    it('blocks their login and API access (401) and reactivation brings it back', async () => {
      await setDeactivated(a.provider, a.client, true).expect(200);
      await send('get', `${CLIENT_APPOINTMENTS}?scope=upcoming`, a.client).expect(401);

      await setDeactivated(a.provider, a.client, false).expect(200);
      await send('get', `${CLIENT_APPOINTMENTS}?scope=upcoming`, a.client).expect(200);
    });
  });

  describe('a Provider is deactivated', () => {
    it('blocks the Provider and their Clients (401) without touching the Clients or any appointment', async () => {
      const booked = await insertAppointment(a, openDay, 600);

      await setDeactivated(admin, a.provider, true).expect(200);

      await send('get', `/api/schedule/days?from=${openDay}&to=${openDay}`, a.provider).expect(401);
      await send('get', `${CLIENT_APPOINTMENTS}?scope=upcoming`, a.client).expect(401);
      expect((await reload(a.client)).deactivatedAt).toBeNull();
      expect(await statusOf(booked.id)).toBe('BOOKED');
    });

    it('reactivating the Provider restores their Clients, except those deactivated on their own', async () => {
      const other = await seed.user(Role.CLIENT, a.provider.id);
      await setDeactivated(a.provider, other, true).expect(200);
      await setDeactivated(admin, a.provider, true).expect(200);

      await setDeactivated(admin, a.provider, false).expect(200);

      await send('get', `${CLIENT_APPOINTMENTS}?scope=upcoming`, a.client).expect(200);
      await send('get', `${CLIENT_APPOINTMENTS}?scope=upcoming`, other).expect(401);
    });

    it('is something only an Admin does: a Provider cannot deactivate themselves (403)', async () => {
      await setDeactivated(a.provider, a.provider, true).expect(403);
      expect((await reload(a.provider)).deactivatedAt).toBeNull();
    });
  });
});
