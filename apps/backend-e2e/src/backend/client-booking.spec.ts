import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Role, ScheduleAppointment, addDays, eachDate, weekdayOf } from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { AppointmentEventEntity } from '../../../backend/src/scheduling/entities/appointment-event.entity';
import { ClientMeetingTypeEntity } from '../../../backend/src/scheduling/entities/client-meeting-type.entity';
import { MeetingTypeEntity } from '../../../backend/src/scheduling/entities/meeting-type.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const URL = '/api/client/schedule/appointments';
const WEEKLY_WINDOWS = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '13:00' }));

describe('Client one-time booking (step 5b)', () => {
  const today = israelNow().today;
  const openUntil = addDays(today, 14);
  const openDay = eachDate(addDays(today, 1), addDays(today, 7)).find((d) => weekdayOf(d) <= 4) as string;
  const farDay = eachDate(addDays(openUntil, 3), addDays(openUntil, 12)).find((d) => weekdayOf(d) <= 4) as string;
  const pastDay = addDays(today, -1);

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
    await allow(a.client, a.meetingType);
    await allow(b.client, b.meetingType);
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const allow = (client: User, type: MeetingTypeEntity) =>
    dataSource.manager.save(
      dataSource.manager.create(ClientMeetingTypeEntity, { clientId: client.id, meetingTypeId: type.id }),
    );
  const newType = (seeded: SeededProvider, name: string, archived = false) =>
    dataSource.manager.save(
      dataSource.manager.create(MeetingTypeEntity, {
        providerId: seeded.provider.id,
        name,
        lengthMinutes: 60,
        defaultForClients: false,
        archivedAt: archived ? new Date() : null,
      }),
    );
  const post = (user: User | undefined, body: object, path = URL) => {
    const req = request(app.getHttpServer()).post(path);
    return (user ? req.set('Authorization', `Bearer ${seed.token(user)}`) : req).send(body);
  };
  const book = (user: User | undefined, typeId: string, date = openDay, start = '10:00') =>
    post(user, { meetingTypeId: typeId, date, start });
  const providerBook = (date: string, start: string) =>
    post(
      a.provider,
      { clientId: a.client.id, meetingTypeId: a.meetingType.id, date, start },
      '/api/schedule/appointments',
    );
  const countFor = (provider: User) =>
    dataSource.manager.count(AppointmentEntity, { where: { providerId: provider.id } });

  it('books an open date at a free start, with a BOOKED event by the Client', async () => {
    const res = await book(a.client, a.meetingType.id).expect(201);
    const body = res.body as ScheduleAppointment;

    expect(body).toMatchObject({
      date: openDay,
      start: '10:00',
      end: '11:00',
      client: { id: a.client.id },
      meetingType: { id: a.meetingType.id, name: a.meetingType.name },
    });
    const row = await dataSource.manager.findOneByOrFail(AppointmentEntity, { id: body.id });
    expect(row).toMatchObject({
      status: 'BOOKED',
      providerId: a.provider.id,
      clientId: a.client.id,
      createdBy: a.client.id,
      recurringAppointmentId: null,
    });
    const events = await dataSource.manager.find(AppointmentEventEntity, { where: { appointmentId: body.id } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'BOOKED', actorId: a.client.id, providerId: a.provider.id });
  });

  it('refuses a date after "open until" for the Client, but the Provider may book it', async () => {
    const res = await book(a.client, a.meetingType.id, farDay).expect(400);
    expect(res.body).toMatchObject({ message: 'Clients can only book dates that are open' });
    expect(await countFor(a.provider)).toBe(0);

    await providerBook(farDay, '10:00').expect(201);
  });

  it('refuses every date when nothing was opened yet', async () => {
    const fresh = await seed.provider({ weeklyWindows: WEEKLY_WINDOWS, openUntil: null });
    await allow(fresh.client, fresh.meetingType);
    await book(fresh.client, fresh.meetingType.id).expect(400);
  });

  it('refuses a type that is not allowed, archived, or of another Provider, with one identical 404', async () => {
    const notAllowed = await newType(a, 'לא מותר');
    const archived = await newType(a, 'בארכיון', true);
    await allow(a.client, archived);
    const missing = await book(a.client, '00000000-0000-4000-8000-000000000000').expect(404);
    const bodies = [
      (await book(a.client, notAllowed.id).expect(404)).body,
      (await book(a.client, archived.id).expect(404)).body,
      (await book(a.client, b.meetingType.id).expect(404)).body,
    ];

    expect(missing.body).toMatchObject({ message: 'Meeting type not found' });
    bodies.forEach((body) => expect(body).toEqual(missing.body));
    expect(await countFor(a.provider)).toBe(0);
    expect(await countFor(b.provider)).toBe(0);
  });

  it('refuses a start outside the windows and a taken start with 409, saving nothing', async () => {
    const outside = await book(a.client, a.meetingType.id, openDay, '15:00').expect(409);
    expect(outside.body).toMatchObject({ reason: 'outside_windows' });
    const offGrid = await book(a.client, a.meetingType.id, openDay, '10:30').expect(409);
    expect(offGrid.body).toMatchObject({ reason: 'outside_windows' });
    expect(await countFor(a.provider)).toBe(0);

    await providerBook(openDay, '10:00').expect(201);
    const taken = await book(a.client, a.meetingType.id).expect(409);
    expect(taken.body).toMatchObject({ message: 'That time is already taken', reason: 'taken' });
    expect(await countFor(a.provider)).toBe(1);
  });

  it('refuses a past date and a malformed body with 400', async () => {
    await book(a.client, a.meetingType.id, pastDay).expect(400);
    await book(a.client, a.meetingType.id, '2026-02-30').expect(400);
    await book(a.client, a.meetingType.id, openDay, '25:00').expect(400);
    await post(a.client, { meetingTypeId: 'not-a-uuid', date: openDay, start: '10:00' }).expect(400);
    expect(await countFor(a.provider)).toBe(0);
  });

  it('has no series for a Client: recurring endpoints are 403, confirm and clientId are 400', async () => {
    await post(
      a.client,
      { clientId: a.client.id, meetingTypeId: a.meetingType.id, weekday: 1, start: '10:00' },
      '/api/schedule/recurring-appointments',
    ).expect(403);
    await post(a.client, {}, '/api/schedule/recurring-appointments/preview').expect(403);
    await request(app.getHttpServer())
      .get('/api/schedule/recurring-appointments')
      .set('Authorization', `Bearer ${seed.token(a.client)}`)
      .expect(403);

    const valid = { meetingTypeId: a.meetingType.id, date: openDay, start: '10:00' };
    await post(a.client, { ...valid, confirm: true }).expect(400);
    await post(a.client, { ...valid, clientId: b.client.id }).expect(400);
    await post(a.client, { ...valid, providerId: b.provider.id }).expect(400);
    expect(await countFor(a.provider)).toBe(0);
  });

  it('keeps Providers apart, refuses Provider and Admin with 403 and no token with 401', async () => {
    await book(a.client, b.meetingType.id).expect(404);
    await book(b.client, a.meetingType.id).expect(404);

    for (const user of [a.provider, admin]) {
      await book(user, a.meetingType.id).expect(403);
    }

    await book(undefined, a.meetingType.id).expect(401);
    expect(await countFor(a.provider)).toBe(0);
    expect(await countFor(b.provider)).toBe(0);
  });

  it('refuses a deactivated Client with 401 and a Client without a Provider with 403', async () => {
    const deactivated = await seed.user(Role.CLIENT, a.provider.id, true);
    await allow(deactivated, a.meetingType);
    const orphan = await seed.user(Role.CLIENT, null);

    await book(deactivated, a.meetingType.id).expect(401);
    await book(orphan, a.meetingType.id).expect(403);
    expect(await countFor(a.provider)).toBe(0);
  });

  it('lets only one of two racing Clients win the same start', async () => {
    const second = await seed.user(Role.CLIENT, a.provider.id);
    await allow(second, a.meetingType);
    const results = await Promise.all([book(a.client, a.meetingType.id), book(second, a.meetingType.id)]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await countFor(a.provider)).toBe(1);
  });
});
