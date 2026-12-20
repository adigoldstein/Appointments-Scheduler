import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { DeactivationSummary, Role, addDays, eachDate, weekdayOf } from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { fromIsraelTime, israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { RecurringAppointmentEntity } from '../../../backend/src/scheduling/entities/recurring-appointment.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const SUMMARY = '/api/schedule/deactivation-summary';
/** Sunday to Thursday, 09:00-13:00. */
const WEEKLY_WINDOWS = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '13:00' }));

describe('Deactivation summary (what is still open before a deactivate)', () => {
  const today = israelNow().today;
  const days = eachDate(addDays(today, 1), addDays(today, 10)).filter((d) => weekdayOf(d) <= 4);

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
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const ask = (user: User | undefined, userId: string) => {
    const call = request(app.getHttpServer()).get(`${SUMMARY}/${userId}`);
    return user ? call.set('Authorization', `Bearer ${seed.token(user)}`) : call;
  };
  const book = (seeded: SeededProvider, client: User, date: string, startMinutes: number, status: 'BOOKED' | 'CANCELLED' = 'BOOKED') =>
    dataSource.manager.save(
      dataSource.manager.create(AppointmentEntity, {
        providerId: seeded.provider.id,
        clientId: client.id,
        meetingTypeId: seeded.meetingType.id,
        startsAt: fromIsraelTime(date, startMinutes),
        endsAt: fromIsraelTime(date, startMinutes + 60),
        status,
        createdBy: seeded.provider.id,
      }),
    );
  const rule = (seeded: SeededProvider, client: User, endDate: string | null, startDate = days[0]) =>
    dataSource.manager.save(
      dataSource.manager.create(RecurringAppointmentEntity, {
        providerId: seeded.provider.id,
        clientId: client.id,
        meetingTypeId: seeded.meetingType.id,
        weekday: weekdayOf(startDate),
        startTime: '10:00',
        startDate,
        endDate,
        createdBy: seeded.provider.id,
      }),
    );

  it('counts a Client\'s booked appointments that have not started and their series that have not ended', async () => {
    await book(a, a.client, days[0], 600);
    await book(a, a.client, days[1], 600);
    await book(a, a.client, days[2], 600, 'CANCELLED');
    await book(a, a.client, addDays(today, -3), 600);
    await rule(a, a.client, null);
    await rule(a, a.client, addDays(today, 30));
    await rule(a, a.client, addDays(today, -1), addDays(today, -30));
    const other = await seed.user(Role.CLIENT, a.provider.id);
    await book(a, other, days[3], 600);
    await rule(a, other, null);

    const res = await ask(a.provider, a.client.id).expect(200);

    expect(res.body).toEqual({ futureAppointments: 2, openSeries: 2 } satisfies DeactivationSummary);
  });

  it('says zero for a Client with nothing open', async () => {
    const res = await ask(a.provider, a.client.id).expect(200);

    expect(res.body).toEqual({ futureAppointments: 0, openSeries: 0 });
  });

  it('counts everything of a Provider\'s Clients for an Admin, as numbers only', async () => {
    const other = await seed.user(Role.CLIENT, a.provider.id);
    await book(a, a.client, days[0], 600);
    await book(a, other, days[1], 600);
    await rule(a, other, null);
    await book(b, b.client, days[0], 600);

    const res = await ask(admin, a.provider.id).expect(200);

    expect(res.body).toEqual({ futureAppointments: 2, openSeries: 1 });
  });

  it('answers "not found" to anything the caller could not deactivate', async () => {
    await ask(a.provider, b.client.id).expect(404);
    await ask(a.provider, b.provider.id).expect(404);
    await ask(a.provider, a.provider.id).expect(404);
    await ask(admin, a.client.id).expect(404);
    await ask(admin, admin.id).expect(404);
    await ask(a.provider, '00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('is for Providers and Admins: a Client gets 403, no token 401, a bad id 400', async () => {
    await ask(a.client, a.client.id).expect(403);
    await ask(undefined, a.client.id).expect(401);
    await ask(a.provider, 'not-a-uuid').expect(400);
  });
});
