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

describe('Provider books a single appointment (step 8)', () => {
  const today = israelNow().today;
  const openUntil = addDays(today, 14);
  /** A working day inside the open period. */
  const openDay = eachDate(addDays(today, 1), addDays(today, 7)).find((d) => weekdayOf(d) <= 4) as string;
  /** A working day beyond "open until" and within the opening limit (12 weeks). */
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

  const book = (user: User, body: object, query = '') =>
    request(app.getHttpServer())
      .post(`${APPOINTMENTS}${query}`)
      .set('Authorization', `Bearer ${seed.token(user)}`)
      .send(body);
  const bodyFor = (seeded: SeededProvider, date: string, start: string) => ({
    clientId: seeded.client.id,
    meetingTypeId: seeded.meetingType.id,
    date,
    start,
  });
  const countBooked = (providerId: string) =>
    dataSource.manager.count(AppointmentEntity, { where: { providerId, status: 'BOOKED' } });

  it('books inside the open dates, with a BOOKED event by the Provider', async () => {
    const res = await book(a.provider, bodyFor(a, openDay, '10:00')).expect(201);
    const body = res.body as ScheduleAppointment;

    expect(body).toMatchObject({ date: openDay, start: '10:00', end: '11:00', client: { id: a.client.id } });
    const events = await dataSource.manager.find(AppointmentEventEntity, { where: { appointmentId: body.id } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'BOOKED', actorId: a.provider.id, providerId: a.provider.id });
  });

  it('accepts a date beyond "open until" for the Provider', async () => {
    await book(a.provider, bodyFor(a, farDay, '09:00')).expect(201);
    expect(await countBooked(a.provider.id)).toBe(1);
  });

  it('refuses a time outside the working hours, also beyond "open until"', async () => {
    for (const date of [openDay, farDay]) {
      const res = await book(a.provider, bodyFor(a, date, '15:00')).expect(409);
      expect((res.body as BookingConflictResponse).reason).toBe('outside_windows');
    }

    // Off the time-unit grid (windows start on the hour, unit 60).
    expect((await book(a.provider, bodyFor(a, openDay, '10:30')).expect(409)).body.reason).toBe('outside_windows');
    // A meeting that would run past the end of the window.
    expect((await book(a.provider, bodyFor(a, openDay, '13:00')).expect(409)).body.reason).toBe('outside_windows');
    expect(await countBooked(a.provider.id)).toBe(0);
  });

  it('refuses a taken slot', async () => {
    await book(a.provider, bodyFor(a, openDay, '10:00')).expect(201);
    const res = await book(a.provider, bodyFor(a, openDay, '10:00')).expect(409);

    expect((res.body as BookingConflictResponse).reason).toBe('taken');
    expect(await countBooked(a.provider.id)).toBe(1);
  });

  it('refuses a past date and malformed input with 400', async () => {
    await book(a.provider, bodyFor(a, addDays(today, -1), '10:00')).expect(400);
    await book(a.provider, bodyFor(a, '2027-02-30', '10:00')).expect(400);
    await book(a.provider, { ...bodyFor(a, openDay, '10:00'), extra: 1 }).expect(400);
    await book(a.provider, { ...bodyFor(a, openDay, '10:00'), clientId: 'nope' }).expect(400);
  });

  describe('series clash', () => {
    const makeRule = (seeded: SeededProvider) =>
      request(app.getHttpServer())
        .post(RULES)
        .set('Authorization', `Bearer ${seed.token(seeded.provider)}`)
        .send({
          clientId: seeded.client.id,
          meetingTypeId: seeded.meetingType.id,
          weekday: weekdayOf(farDay),
          startTime: '10:00',
          startDate: addDays(today, 1),
        })
        .expect(201);

    it('lists the clashes and saves nothing; confirm=true saves, and opening then skips that date', async () => {
      await makeRule(a);
      const before = await countBooked(a.provider.id);
      const other = await seed.user(Role.CLIENT, a.provider.id);
      const otherBody = { ...bodyFor(a, farDay, '10:00'), clientId: other.id };

      const res = await book(a.provider, otherBody).expect(409);
      const clash = res.body as BookingClashesResponse;

      expect(clash.reason).toBe('series_clash');
      expect(clash.requiresConfirmation).toBe(true);
      expect(clash.clashes).toEqual([
        { date: farDay, clientName: `${a.client.firstName} ${a.client.lastName}`, meetingTypeName: a.meetingType.name },
      ]);
      expect(await countBooked(a.provider.id)).toBe(before);

      await book(a.provider, { ...otherBody, confirm: true }).expect(201);
      expect(await countBooked(a.provider.id)).toBe(before + 1);

      // Opening up to that date: the series date is skipped, the manual booking stays.
      await request(app.getHttpServer())
        .post('/api/schedule/opening')
        .set('Authorization', `Bearer ${seed.token(a.provider)}`)
        .send({ until: farDay })
        .expect(200);
      const atTen = await dataSource.manager.find(AppointmentEntity, {
        where: { providerId: a.provider.id, status: 'BOOKED', startsAt: fromIsraelTime(farDay, 600) },
      });

      expect(atTen).toHaveLength(1);
      expect(atTen[0].clientId).toBe(other.id);
    });

    it('does not warn when the booking does not touch the series time', async () => {
      await makeRule(a);
      await book(a.provider, bodyFor(a, farDay, '11:00')).expect(201);
      await book(a.provider, bodyFor(a, farDay, '09:00')).expect(201);
    });
  });

  it('treats another Provider client like one that does not exist', async () => {
    const foreign = await book(a.provider, { ...bodyFor(a, openDay, '10:00'), clientId: b.client.id }).expect(404);
    const missing = await book(a.provider, {
      ...bodyFor(a, openDay, '10:00'),
      clientId: '00000000-0000-4000-8000-000000000000',
    }).expect(404);

    expect(foreign.body).toEqual(missing.body);
    expect(await countBooked(a.provider.id)).toBe(0);
  });

  it('refuses a deactivated client', async () => {
    const gone = await seed.user(Role.CLIENT, a.provider.id, true);
    await book(a.provider, { ...bodyFor(a, openDay, '10:00'), clientId: gone.id }).expect(400);
  });

  it('refuses an archived meeting type and another Provider meeting type', async () => {
    await book(a.provider, { ...bodyFor(a, openDay, '10:00'), meetingTypeId: b.meetingType.id }).expect(404);
    await dataSource.manager.update(MeetingTypeEntity, { id: a.meetingType.id }, { archivedAt: new Date() });
    await book(a.provider, bodyFor(a, openDay, '10:00')).expect(400);
  });

  it('is for Providers and Admins only', async () => {
    await book(a.client, bodyFor(a, openDay, '10:00')).expect(403);
  });

  it('lets an Admin book for a selected Provider, logged as the Admin', async () => {
    await book(admin, bodyFor(a, openDay, '11:00')).expect(400);
    const res = await book(admin, bodyFor(a, openDay, '11:00'), `?providerId=${a.provider.id}`).expect(201);
    const id = (res.body as ScheduleAppointment).id;
    const row = await dataSource.manager.findOneByOrFail(AppointmentEntity, { id });
    const events = await dataSource.manager.find(AppointmentEventEntity, { where: { appointmentId: id } });

    expect(row).toMatchObject({ providerId: a.provider.id, createdBy: admin.id });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'BOOKED', actorId: admin.id });
  });
});
