import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Role, ScheduleAppointment, addDays } from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { fromIsraelTime, israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const URL = '/api/client/schedule/appointments';
const WEEKLY_WINDOWS = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '13:00' }));

describe("Client's own appointments list (step 5d)", () => {
  const today = israelNow().today;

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
    a = await seed.provider({ weeklyWindows: WEEKLY_WINDOWS, openUntil: addDays(today, 14) });
    b = await seed.provider({ weeklyWindows: WEEKLY_WINDOWS, openUntil: addDays(today, 14) });
    otherClient = await seed.user(Role.CLIENT, a.provider.id);
    admin = await seed.user(Role.ADMIN);
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  /** Writes a row straight to the database; `status` defaults to BOOKED. */
  const insert = (
    seeded: SeededProvider,
    client: User,
    date: string,
    hour: number,
    status: 'BOOKED' | 'CANCELLED' = 'BOOKED',
  ) =>
    dataSource.manager.save(
      dataSource.manager.create(AppointmentEntity, {
        providerId: seeded.provider.id,
        clientId: client.id,
        meetingTypeId: seeded.meetingType.id,
        startsAt: fromIsraelTime(date, hour * 60),
        endsAt: fromIsraelTime(date, hour * 60 + 60),
        status,
        createdBy: client.id,
      }),
    );
  const list = (user: User | undefined, scope?: string) => {
    const req = request(app.getHttpServer()).get(URL).query(scope ? { scope } : {});
    return user ? req.set('Authorization', `Bearer ${seed.token(user)}`) : req;
  };

  it('lists upcoming oldest first and past newest first, BOOKED only', async () => {
    const soon = await insert(a, a.client, addDays(today, 3), 10);
    const later = await insert(a, a.client, addDays(today, 5), 9);
    const old = await insert(a, a.client, addDays(today, -10), 9);
    const newer = await insert(a, a.client, addDays(today, -2), 11);
    await insert(a, a.client, addDays(today, 4), 10, 'CANCELLED');
    await insert(a, a.client, addDays(today, -3), 10, 'CANCELLED');

    const upcoming = (await list(a.client, 'upcoming').expect(200)).body as ScheduleAppointment[];
    expect(upcoming.map((row) => row.id)).toEqual([soon.id, later.id]);
    expect(upcoming[0]).toMatchObject({
      date: addDays(today, 3),
      start: '10:00',
      end: '11:00',
      meetingType: { id: a.meetingType.id, name: a.meetingType.name },
    });

    const past = (await list(a.client, 'past').expect(200)).body as ScheduleAppointment[];
    expect(past.map((row) => row.id)).toEqual([newer.id, old.id]);
  });

  it("never lists another Client's or another Provider's meetings", async () => {
    await insert(a, otherClient, addDays(today, 2), 10);
    await insert(b, b.client, addDays(today, 2), 10);
    await insert(a, otherClient, addDays(today, -2), 10);

    expect((await list(a.client, 'upcoming').expect(200)).body).toEqual([]);
    expect((await list(a.client, 'past').expect(200)).body).toEqual([]);
  });

  it('refuses a missing or bad scope and extra query fields with 400', async () => {
    await list(a.client).expect(400);
    await list(a.client, 'all').expect(400);
    await request(app.getHttpServer())
      .get(URL)
      .query({ scope: 'upcoming', clientId: otherClient.id })
      .set('Authorization', `Bearer ${seed.token(a.client)}`)
      .expect(400);
  });

  it('refuses Provider and Admin with 403, no token with 401, a deactivated Client with 401', async () => {
    const deactivated = await seed.user(Role.CLIENT, a.provider.id, true);
    await list(a.provider, 'upcoming').expect(403);
    await list(admin, 'upcoming').expect(403);
    await list(undefined, 'upcoming').expect(401);
    await list(deactivated, 'upcoming').expect(401);
  });
});
