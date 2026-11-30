import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { DayFreeTimes, Role, addDays } from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { fromIsraelTime, israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { AppointmentEventEntity } from '../../../backend/src/scheduling/entities/appointment-event.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const WINDOW_MINUTES = 300;
const MINUTE = 60_000;
const MISSING_ID = '00000000-0000-4000-8000-000000000000';
// Every day, all day, so the test is valid at any time of day.
const ALL_DAY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:00' }));

describe('Client cancels own appointment (Epic 6)', () => {
  const today = israelNow().today;
  /** Three days ahead at 10:00 Israel time: far outside any window of 300 minutes. */
  const outsideDate = addDays(today, 3);

  let app: INestApplication;
  let dataSource: DataSource;
  let seed: SeedRegistry;
  let a: SeededProvider;
  let b: SeededProvider;
  let otherClient: User;
  let admin: User;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    seed = new SeedRegistry(dataSource);
  });

  beforeEach(async () => {
    a = await seed.provider({
      weeklyWindows: ALL_DAY,
      openUntil: addDays(today, 14),
      cancellationWindowMinutes: WINDOW_MINUTES,
    });
    b = await seed.provider({ weeklyWindows: ALL_DAY, openUntil: addDays(today, 14) });
    otherClient = await seed.user(Role.CLIENT, a.provider.id);
    admin = await seed.user(Role.ADMIN);
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = (req: request.Test, user?: User) => (user ? req.set('Authorization', `Bearer ${seed.token(user)}`) : req);
  const clientCancel = (id: string, user?: User) =>
    auth(request(app.getHttpServer()).post(`/api/client/schedule/appointments/${id}/cancel`), user);
  const providerCancel = (id: string, user: User) =>
    auth(request(app.getHttpServer()).post(`/api/schedule/appointments/${id}/cancel`), user);

  /** A BOOKED row written straight to the database, from an instant (so any time is possible). */
  const insertAt = (seeded: SeededProvider, client: User, startsAt: Date, status: 'BOOKED' | 'CANCELLED' = 'BOOKED') =>
    dataSource.manager.save(
      dataSource.manager.create(AppointmentEntity, {
        providerId: seeded.provider.id,
        clientId: client.id,
        meetingTypeId: seeded.meetingType.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 60 * MINUTE),
        status,
        createdBy: client.id,
      }),
    );
  const outside = () => fromIsraelTime(outsideDate, 10 * 60);
  const reload = (id: string) => dataSource.manager.findOneByOrFail(AppointmentEntity, { id });
  const eventsOf = (id: string) =>
    dataSource.manager.find(AppointmentEventEntity, { where: { appointmentId: id }, order: { createdAt: 'ASC' } });

  it('cancels a future booking outside the window: 204, CANCELLED row, event with the Client, time free again', async () => {
    const row = await insertAt(a, a.client, outside());
    const freeStarts = async () => {
      const res = await auth(
        request(app.getHttpServer()).get(
          `/api/schedule/free-times?from=${outsideDate}&to=${outsideDate}&meetingTypeId=${a.meetingType.id}`,
        ),
        a.provider,
      ).expect(200);
      return (res.body as DayFreeTimes[]).flatMap((day) => day.starts);
    };

    expect(await freeStarts()).not.toContain('10:00');
    await clientCancel(row.id, a.client).expect(204);

    expect((await reload(row.id)).status).toBe('CANCELLED');
    const events = await eventsOf(row.id);
    expect(events.map((event) => event.kind)).toEqual(['CANCELLED']);
    expect(events[0].actorId).toBe(a.client.id);
    expect(await freeStarts()).toContain('10:00');
  });

  it('refuses inside the window with 409 too_late and changes nothing', async () => {
    const row = await insertAt(a, a.client, new Date(Date.now() + 60 * MINUTE));

    const res = await clientCancel(row.id, a.client).expect(409);

    expect(res.body).toMatchObject({
      message: 'Clients cannot cancel within the cancellation window',
      reason: 'too_late',
    });
    expect((await reload(row.id)).status).toBe('BOOKED');
    expect(await eventsOf(row.id)).toHaveLength(0);
  });

  it('refuses an already cancelled appointment with 409', async () => {
    const row = await insertAt(a, a.client, outside(), 'CANCELLED');
    const res = await clientCancel(row.id, a.client).expect(409);
    expect(res.body.message).toBe('The appointment is already cancelled');
  });

  it('refuses an appointment that already started with 409', async () => {
    const row = await insertAt(a, a.client, new Date(Date.now() - 10 * MINUTE));
    const res = await clientCancel(row.id, a.client).expect(409);
    expect(res.body.message).toBe('The appointment has already started');
    expect((await reload(row.id)).status).toBe('BOOKED');
  });

  it("answers the same 404 for a missing, another Client's and another Provider's appointment", async () => {
    const others = await insertAt(a, otherClient, outside());
    const ofB = await insertAt(b, b.client, outside());

    const missing = await clientCancel(MISSING_ID, a.client).expect(404);
    const another = await clientCancel(others.id, a.client).expect(404);
    const foreign = await clientCancel(ofB.id, a.client).expect(404);

    expect(another.body).toEqual(missing.body);
    expect(foreign.body).toEqual(missing.body);
    expect((await reload(others.id)).status).toBe('BOOKED');
    expect((await reload(ofB.id)).status).toBe('BOOKED');
  });

  it('gives a Provider or Admin 403 and no token 401 on the client endpoint', async () => {
    const row = await insertAt(a, a.client, outside());

    await clientCancel(row.id, a.provider).expect(403);
    await clientCancel(row.id, admin).expect(403);
    await clientCancel(row.id).expect(401);
    expect((await reload(row.id)).status).toBe('BOOKED');
  });

  it('lets the Provider cancel the same appointment the Client was refused', async () => {
    const row = await insertAt(a, a.client, new Date(Date.now() + 60 * MINUTE));

    await clientCancel(row.id, a.client).expect(409);
    await providerCancel(row.id, a.provider).expect(204);

    expect((await reload(row.id)).status).toBe('CANCELLED');
    const events = await eventsOf(row.id);
    expect(events[0].actorId).toBe(a.provider.id);
  });
});
