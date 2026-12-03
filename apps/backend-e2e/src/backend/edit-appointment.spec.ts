import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  BookingClashesResponse,
  BookingConflictResponse,
  Role,
  ScheduleAppointment,
  addDays,
  eachDate,
  weekdayOf,
} from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { fromIsraelTime, israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { AppointmentEventEntity } from '../../../backend/src/scheduling/entities/appointment-event.entity';
import { MeetingTypeEntity } from '../../../backend/src/scheduling/entities/meeting-type.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const APPOINTMENTS = '/api/schedule/appointments';
const RULES = '/api/schedule/recurring-appointments';
/** Sunday to Thursday, 09:00-13:00. */
const WEEKLY_WINDOWS = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '13:00' }));

describe('Provider edits an appointment (step 9)', () => {
  const today = israelNow().today;
  const openUntil = addDays(today, 14);
  const workDays = eachDate(addDays(today, 1), addDays(today, 10)).filter((d) => weekdayOf(d) <= 4);
  const openDay = workDays[0];
  const otherDay = workDays[1];
  /** A working day beyond "open until" and within the opening limit. */
  const farDay = eachDate(addDays(openUntil, 3), addDays(openUntil, 12)).find((d) => weekdayOf(d) <= 4) as string;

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
    a = await seed.provider({ weeklyWindows: WEEKLY_WINDOWS, openUntil });
    b = await seed.provider({ weeklyWindows: WEEKLY_WINDOWS, openUntil });
    admin = await seed.user(Role.ADMIN);
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const patch = (user: User, id: string, body: object, query = '') =>
    request(app.getHttpServer())
      .patch(`${APPOINTMENTS}/${id}${query}`)
      .set('Authorization', `Bearer ${seed.token(user)}`)
      .send(body);
  /** A BOOKED appointment written straight to the database. */
  const insertAppointment = (
    seeded: SeededProvider,
    date: string,
    startMinutes: number,
    endMinutes: number,
    extra: Partial<AppointmentEntity> = {},
  ) =>
    dataSource.manager.save(
      dataSource.manager.create(AppointmentEntity, {
        providerId: seeded.provider.id,
        clientId: seeded.client.id,
        meetingTypeId: seeded.meetingType.id,
        startsAt: fromIsraelTime(date, startMinutes),
        endsAt: fromIsraelTime(date, endMinutes),
        status: 'BOOKED',
        createdBy: seeded.provider.id,
        ...extra,
      }),
    );
  const rows = (providerId: string, status: 'BOOKED' | 'CANCELLED') =>
    dataSource.manager.find(AppointmentEntity, { where: { providerId, status }, order: { startsAt: 'ASC' } });
  const eventsOf = (appointmentId: string) =>
    dataSource.manager.find(AppointmentEventEntity, { where: { appointmentId } });
  const longType = (seeded: SeededProvider) =>
    dataSource.manager.save(
      dataSource.manager.create(MeetingTypeEntity, {
        providerId: seeded.provider.id,
        name: 'ארוכה',
        lengthMinutes: 120,
        defaultForClients: false,
        archivedAt: null,
      }),
    );

  it('moves to another free start: old row CANCELLED, new row BOOKED, both events by the Provider', async () => {
    const old = await insertAppointment(a, openDay, 600, 660);
    const res = await patch(a.provider, old.id, { date: otherDay, start: '11:00' }).expect(200);
    const body = res.body as ScheduleAppointment;

    expect(body).toMatchObject({ date: otherDay, start: '11:00', end: '12:00', client: { id: a.client.id } });
    expect(body.id).not.toBe(old.id);
    expect(await rows(a.provider.id, 'BOOKED')).toHaveLength(1);
    const cancelled = await rows(a.provider.id, 'CANCELLED');
    expect(cancelled.map((row) => row.id)).toEqual([old.id]);
    expect(await eventsOf(old.id)).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'CANCELLED', actorId: a.provider.id })]),
    );
    const events = await eventsOf(body.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'BOOKED', actorId: a.provider.id, providerId: a.provider.id });
  });

  it('does not count the old row as taken: a longer meeting over its own time succeeds', async () => {
    const old = await insertAppointment(a, openDay, 600, 660);
    const type = await longType(a);
    const res = await patch(a.provider, old.id, { meetingTypeId: type.id }).expect(200);

    expect(res.body).toMatchObject({ date: openDay, start: '10:00', end: '12:00', meetingType: { id: type.id } });
    expect(await rows(a.provider.id, 'BOOKED')).toHaveLength(1);
  });

  it('refuses a taken slot with 409 taken and changes nothing', async () => {
    const old = await insertAppointment(a, openDay, 600, 660);
    await insertAppointment(a, otherDay, 660, 720);
    const res = await patch(a.provider, old.id, { date: otherDay, start: '11:00' }).expect(409);

    expect((res.body as BookingConflictResponse).reason).toBe('taken');
    const booked = await rows(a.provider.id, 'BOOKED');
    expect(booked.map((row) => row.id)).toContain(old.id);
    expect(booked).toHaveLength(2);
    expect(await rows(a.provider.id, 'CANCELLED')).toHaveLength(0);
    expect(await eventsOf(old.id)).toHaveLength(0);
  });

  it('refuses a start outside the working hours and changes nothing', async () => {
    const old = await insertAppointment(a, openDay, 600, 660);

    for (const start of ['15:00', '10:30', '13:00']) {
      const res = await patch(a.provider, old.id, { start }).expect(409);
      expect((res.body as BookingConflictResponse).reason).toBe('outside_windows');
    }

    expect((await rows(a.provider.id, 'BOOKED')).map((row) => row.id)).toEqual([old.id]);
    expect(await rows(a.provider.id, 'CANCELLED')).toHaveLength(0);
  });

  it('refuses a past date and malformed input with 400', async () => {
    const old = await insertAppointment(a, openDay, 600, 660);

    await patch(a.provider, old.id, { date: addDays(today, -1) }).expect(400);
    await patch(a.provider, old.id, { date: '2027-02-30' }).expect(400);
    await patch(a.provider, old.id, { start: '25:00' }).expect(400);
    await patch(a.provider, old.id, { extra: 1 }).expect(400);
    await patch(a.provider, 'not-a-uuid', { start: '11:00' }).expect(400);
  });

  describe('series clash', () => {
    it('lists the clashes and saves nothing; confirm=true saves', async () => {
      await request(app.getHttpServer())
        .post(RULES)
        .set('Authorization', `Bearer ${seed.token(a.provider)}`)
        .send({
          clientId: a.client.id,
          meetingTypeId: a.meetingType.id,
          weekday: weekdayOf(farDay),
          startTime: '10:00',
          startDate: addDays(today, 1),
        })
        .expect(201);
      // 11:00, not 10:00: the series above also takes 10:00 on this weekday, so a 10:00 row here would collide.
      const old = await insertAppointment(a, openDay, 660, 720);
      const before = (await rows(a.provider.id, 'BOOKED')).map((row) => row.id);
      const res = await patch(a.provider, old.id, { date: farDay, start: '10:00' }).expect(409);
      const clash = res.body as BookingClashesResponse;

      expect(clash.reason).toBe('series_clash');
      expect(clash.requiresConfirmation).toBe(true);
      expect(clash.clashes).toHaveLength(1);
      expect((await rows(a.provider.id, 'BOOKED')).map((row) => row.id)).toEqual(before);
      expect(await rows(a.provider.id, 'CANCELLED')).toHaveLength(0);

      const saved = await patch(a.provider, old.id, { date: farDay, start: '10:00', confirm: true }).expect(200);
      expect(saved.body).toMatchObject({ date: farDay, start: '10:00' });
      expect((await rows(a.provider.id, 'CANCELLED')).map((row) => row.id)).toEqual([old.id]);
    });

    it('does not clash with the appointment itself, and keeps the series link for the same Client', async () => {
      const rule = await request(app.getHttpServer())
        .post(RULES)
        .set('Authorization', `Bearer ${seed.token(a.provider)}`)
        .send({
          clientId: a.client.id,
          meetingTypeId: a.meetingType.id,
          weekday: weekdayOf(openDay),
          startTime: '10:00',
          startDate: addDays(today, 1),
        })
        .expect(201);
      const ruleId = (rule.body as { rule: { id: string } }).rule.id;
      const seriesRow = (await rows(a.provider.id, 'BOOKED')).find((row) => row.recurringAppointmentId === ruleId);
      expect(seriesRow).toBeDefined();

      const res = await patch(a.provider, (seriesRow as AppointmentEntity).id, { start: '11:00' }).expect(200);
      const moved = await dataSource.manager.findOneByOrFail(AppointmentEntity, { id: (res.body as ScheduleAppointment).id });
      expect(moved.recurringAppointmentId).toBe(ruleId);

      const other = await seed.user(Role.CLIENT, a.provider.id);
      const changed = await patch(a.provider, moved.id, { clientId: other.id }).expect(200);
      const reassigned = await dataSource.manager.findOneByOrFail(AppointmentEntity, {
        id: (changed.body as ScheduleAppointment).id,
      });
      expect(reassigned.recurringAppointmentId).toBeNull();
    });
  });

  it('refuses a cancelled appointment and a started one with 409', async () => {
    const cancelled = await insertAppointment(a, openDay, 600, 660, { status: 'CANCELLED' });
    const started = await insertAppointment(a, addDays(today, -1), 600, 660);

    await patch(a.provider, cancelled.id, { start: '11:00' }).expect(409);
    await patch(a.provider, started.id, { date: otherDay }).expect(409);
    expect(await rows(a.provider.id, 'BOOKED')).toHaveLength(1);
  });

  it('treats another Provider appointment like one that does not exist', async () => {
    const theirs = await insertAppointment(b, openDay, 600, 660);
    const foreign = await patch(a.provider, theirs.id, { start: '11:00' }).expect(404);
    const missing = await patch(a.provider, '00000000-0000-4000-8000-000000000000', { start: '11:00' }).expect(404);

    expect(foreign.body).toEqual(missing.body);
    expect((await rows(b.provider.id, 'BOOKED')).map((row) => row.id)).toEqual([theirs.id]);
  });

  it('refuses a client of another Provider, a deactivated client and an archived or foreign meeting type', async () => {
    const old = await insertAppointment(a, openDay, 600, 660);
    const gone = await seed.user(Role.CLIENT, a.provider.id, true);

    await patch(a.provider, old.id, { clientId: b.client.id }).expect(404);
    await patch(a.provider, old.id, { clientId: gone.id }).expect(400);
    await patch(a.provider, old.id, { meetingTypeId: b.meetingType.id }).expect(404);
    const archived = await longType(a);
    await dataSource.manager.update(MeetingTypeEntity, { id: archived.id }, { archivedAt: new Date() });
    await patch(a.provider, old.id, { meetingTypeId: archived.id }).expect(400);

    expect((await rows(a.provider.id, 'BOOKED')).map((row) => row.id)).toEqual([old.id]);
    expect(await rows(a.provider.id, 'CANCELLED')).toHaveLength(0);
  });

  it('changes the client of the same Provider', async () => {
    const old = await insertAppointment(a, openDay, 600, 660);
    const other = await seed.user(Role.CLIENT, a.provider.id);
    const res = await patch(a.provider, old.id, { clientId: other.id }).expect(200);

    expect(res.body).toMatchObject({ date: openDay, start: '10:00', client: { id: other.id } });
  });

  it('is for Providers only: a Client and an Admin get 403', async () => {
    const old = await insertAppointment(a, openDay, 600, 660);
    await patch(a.client, old.id, { start: '11:00' }).expect(403);
    await patch(admin, old.id, { start: '11:00' }).expect(403);
  });

  it('logs an edit under the Provider', async () => {
    const old = await insertAppointment(a, openDay, 600, 660);

    const res = await patch(a.provider, old.id, { start: '11:00' }).expect(200);
    const id = (res.body as ScheduleAppointment).id;
    const row = await dataSource.manager.findOneByOrFail(AppointmentEntity, { id });

    expect(row).toMatchObject({ providerId: a.provider.id, createdBy: a.provider.id, status: 'BOOKED' });
    expect(await eventsOf(id)).toEqual([expect.objectContaining({ kind: 'BOOKED', actorId: a.provider.id })]);
    expect(await eventsOf(old.id)).toEqual([expect.objectContaining({ kind: 'CANCELLED', actorId: a.provider.id })]);
  });
});
