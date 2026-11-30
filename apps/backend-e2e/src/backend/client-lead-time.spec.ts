import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { DayFreeTimes, addDays, toMinutes, toTimeOfDay } from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { fromIsraelTime, israelNow, toIsraelTime } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { ClientMeetingTypeEntity } from '../../../backend/src/scheduling/entities/client-meeting-type.entity';
import { MeetingTypeEntity } from '../../../backend/src/scheduling/entities/meeting-type.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const WINDOW_MINUTES = 300;
const MINUTE = 60_000;
// Every day, all day (30-minute meetings fit at 23:00), so the test is valid at any time of day.
const ALL_DAY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:30' }));

/** An hourly start as Israel date and `HH:MM`, from an instant (rounded down to the hour). */
const hourlyStart = (instant: Date) => {
  const { date, minutes } = toIsraelTime(instant);
  return { date, start: toTimeOfDay(Math.floor(minutes / 60) * 60) };
};
const instantOf = ({ date, start }: { date: string; start: string }) => fromIsraelTime(date, toMinutes(start));

describe('Client booking lead time = cancellation window (clients only)', () => {
  const today = israelNow().today;
  // Taken once, at the start: the last hourly start inside the window, and one safely after it.
  const now = Date.now();
  const inside = hourlyStart(new Date(now + (WINDOW_MINUTES - 1) * MINUTE));
  const after = hourlyStart(new Date(now + (WINDOW_MINUTES + 120) * MINUTE));
  const earliestInstant = now + WINDOW_MINUTES * MINUTE;

  let app: INestApplication;
  let dataSource: DataSource;
  let seed: SeedRegistry;
  let a: SeededProvider;
  let type: MeetingTypeEntity;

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
    type = await dataSource.manager.save(
      dataSource.manager.create(MeetingTypeEntity, {
        providerId: a.provider.id,
        name: 'חצי שעה',
        lengthMinutes: 30,
        defaultForClients: false,
        archivedAt: null,
      }),
    );
    await dataSource.manager.save(
      dataSource.manager.create(ClientMeetingTypeEntity, { clientId: a.client.id, meetingTypeId: type.id }),
    );
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = (req: request.Test, user: User) => req.set('Authorization', `Bearer ${seed.token(user)}`);
  const freeStarts = async (user: User, url: string): Promise<Date[]> => {
    const res = await auth(
      request(app.getHttpServer()).get(
        `${url}?from=${today}&to=${addDays(today, 2)}&meetingTypeId=${type.id}`,
      ),
      user,
    ).expect(200);
    return (res.body as DayFreeTimes[]).flatMap((day) =>
      day.starts.map((start) => instantOf({ date: day.date, start })),
    );
  };
  const clientBook = (slot: { date: string; start: string }) =>
    auth(request(app.getHttpServer()).post('/api/client/schedule/appointments'), a.client).send({
      meetingTypeId: type.id,
      ...slot,
    });
  const providerBook = (slot: { date: string; start: string }) =>
    auth(request(app.getHttpServer()).post('/api/schedule/appointments'), a.provider).send({
      clientId: a.client.id,
      meetingTypeId: type.id,
      ...slot,
    });
  const count = () => dataSource.manager.count(AppointmentEntity, { where: { providerId: a.provider.id } });

  it('the test times are as intended: inside is ahead of now but within the window, after is beyond it', () => {
    expect(instantOf(inside).getTime()).toBeGreaterThan(now);
    expect(instantOf(inside).getTime()).toBeLessThan(earliestInstant);
    expect(instantOf(after).getTime()).toBeGreaterThan(earliestInstant);
  });

  it('does not offer a Client any start inside the window, but offers the first one after it', async () => {
    const starts = await freeStarts(a.client, '/api/client/schedule/free-times');

    expect(starts.length).toBeGreaterThan(0);
    expect(starts.every((start) => start.getTime() >= earliestInstant)).toBe(true);
    expect(starts.map(Number)).toContain(instantOf(after).getTime());
    expect(starts.map(Number)).not.toContain(instantOf(inside).getTime());
  });

  it('still offers the Provider the starts inside the window', async () => {
    const starts = await freeStarts(a.provider, '/api/schedule/free-times');
    expect(starts.map(Number)).toContain(instantOf(inside).getTime());
  });

  it('refuses a Client booking inside the window with 409 too_soon and saves nothing', async () => {
    const res = await clientBook(inside).expect(409);

    expect(res.body).toMatchObject({
      message: 'Clients cannot book within the cancellation window',
      reason: 'too_soon',
    });
    expect(await count()).toBe(0);
  });

  it('accepts a Client booking just after the window', async () => {
    await clientBook(after).expect(201);
    expect(await count()).toBe(1);
  });

  it('lets the Provider book the same time the Client was refused', async () => {
    await clientBook(inside).expect(409);
    await providerBook(inside).expect(201);
    expect(await count()).toBe(1);
  });
});
