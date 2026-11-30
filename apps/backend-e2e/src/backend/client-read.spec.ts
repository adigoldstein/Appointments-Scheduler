import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  ClientMeetingType,
  DayFreeTimes,
  Role,
  addDays,
  eachDate,
  weekdayOf,
} from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { ClientMeetingTypeEntity } from '../../../backend/src/scheduling/entities/client-meeting-type.entity';
import { MeetingTypeEntity } from '../../../backend/src/scheduling/entities/meeting-type.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const BASE = '/api/client/schedule';
const WEEKLY_WINDOWS = [0, 1, 2, 3, 4].map((weekday) => ({
  weekday,
  start: '09:00',
  end: '13:00',
}));

describe('Client read access (step 5a)', () => {
  const today = israelNow().today;
  const openUntil = addDays(today, 14);
  const openDay = eachDate(addDays(today, 1), addDays(today, 7)).find(
    (d) => weekdayOf(d) <= 4,
  ) as string;
  const farDay = eachDate(addDays(openUntil, 3), addDays(openUntil, 12)).find(
    (d) => weekdayOf(d) <= 4,
  ) as string;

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
      dataSource.manager.create(ClientMeetingTypeEntity, {
        clientId: client.id,
        meetingTypeId: type.id,
      }),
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
  const get = (path: string, user?: User) => {
    const req = request(app.getHttpServer()).get(`${BASE}/${path}`);
    return user ? req.set('Authorization', `Bearer ${seed.token(user)}`) : req;
  };
  const freeTimes = (
    user: User | undefined,
    typeId: string,
    from = openDay,
    to = farDay,
    extra = '',
  ) =>
    get(
      `free-times?from=${from}&to=${to}&meetingTypeId=${typeId}${extra}`,
      user,
    );

  it('returns free times only for open dates', async () => {
    const res = await freeTimes(a.client, a.meetingType.id).expect(200);
    const days = res.body as DayFreeTimes[];

    expect(days.some((d) => d.date === openDay && d.starts.length > 0)).toBe(
      true,
    );
    expect(days.every((d) => d.date <= openUntil)).toBe(true);
    expect(days.some((d) => d.date === farDay)).toBe(false);
  });

  it('matches the Provider response for the same date and type', async () => {
    const asClient = await freeTimes(
      a.client,
      a.meetingType.id,
      openDay,
      openDay,
    ).expect(200);
    const asProvider = await request(app.getHttpServer())
      .get(
        `/api/schedule/free-times?from=${openDay}&to=${openDay}&meetingTypeId=${a.meetingType.id}`,
      )
      .set('Authorization', `Bearer ${seed.token(a.provider)}`)
      .expect(200);

    expect(asClient.body).toEqual(asProvider.body);
    expect((asClient.body as DayFreeTimes[])[0].starts).toEqual([
      '09:00',
      '10:00',
      '11:00',
      '12:00',
    ]);
  });

  it('refuses a type that is not allowed, archived, or of another Provider, with one identical 404', async () => {
    const notAllowed = await newType(a, 'לא מותר');
    const archived = await newType(a, 'בארכיון', true);
    await allow(a.client, archived);
    const missing = await freeTimes(
      a.client,
      '00000000-0000-4000-8000-000000000000',
    ).expect(404);
    const bodies = [
      (await freeTimes(a.client, notAllowed.id).expect(404)).body,
      (await freeTimes(a.client, archived.id).expect(404)).body,
      (await freeTimes(a.client, b.meetingType.id).expect(404)).body,
    ];

    expect(missing.body).toMatchObject({ message: 'Meeting type not found' });
    bodies.forEach((body) => expect(body).toEqual(missing.body));
  });

  it('refuses providerId, clientId and a too long range with 400', async () => {
    await freeTimes(
      a.client,
      a.meetingType.id,
      openDay,
      openDay,
      `&providerId=${b.provider.id}`,
    ).expect(400);
    await freeTimes(
      a.client,
      a.meetingType.id,
      openDay,
      openDay,
      `&clientId=${b.client.id}`,
    ).expect(400);
    await get(`meeting-types?providerId=${b.provider.id}`, a.client).expect(
      400,
    );
    await get(`meeting-types?clientId=${b.client.id}`, a.client).expect(400);
    await freeTimes(
      a.client,
      a.meetingType.id,
      openDay,
      addDays(openDay, 400),
    ).expect(400);
  });

  it('refuses Provider and Admin with 403, and no token with 401', async () => {
    for (const user of [a.provider, admin]) {
      await freeTimes(user, a.meetingType.id).expect(403);
      await get('meeting-types', user).expect(403);
    }

    await freeTimes(undefined, a.meetingType.id).expect(401);
    await get('meeting-types').expect(401);
  });

  it('refuses a deactivated Client with 401 (the JWT strategy) and a Client without a provider with 403', async () => {
    const deactivated = await seed.user(Role.CLIENT, a.provider.id, true);
    await allow(deactivated, a.meetingType);
    const orphan = await seed.user(Role.CLIENT, null);

    await freeTimes(deactivated, a.meetingType.id).expect(401);
    await get('meeting-types', deactivated).expect(401);
    await freeTimes(orphan, a.meetingType.id).expect(403);
    await get('meeting-types', orphan).expect(403);
  });


  it("lists only the allowed, active types of the Client's own Provider", async () => {
    const archived = await newType(a, 'בארכיון', true);
    const second = await newType(a, 'פגישה נוספת');
    await newType(a, 'לא מותר');
    await allow(a.client, archived);
    await allow(a.client, second);
    const types = (await get('meeting-types', a.client).expect(200)).body as ClientMeetingType[];

    expect(types.map((t) => t.id).sort()).toEqual([a.meetingType.id, second.id].sort());
    expect(Object.keys(types[0]).sort()).toEqual(['id', 'lengthMinutes', 'name']);
    const other = (await get('meeting-types', b.client).expect(200)).body as ClientMeetingType[];
    expect(other.map((t) => t.id)).toEqual([b.meetingType.id]);
  });

  it('never shows Provider B windows or bookings to a Client of Provider A', async () => {
    // B books 10:00; A's Client still sees A's full list, B's Client sees B's reduced list.
    await request(app.getHttpServer())
      .post('/api/schedule/appointments')
      .set('Authorization', `Bearer ${seed.token(b.provider)}`)
      .send({ clientId: b.client.id, meetingTypeId: b.meetingType.id, date: openDay, start: '10:00' })
      .expect(201);
    const seenByA = (await freeTimes(a.client, a.meetingType.id, openDay, openDay).expect(200)).body as DayFreeTimes[];
    const seenByB = (await freeTimes(b.client, b.meetingType.id, openDay, openDay).expect(200)).body as DayFreeTimes[];

    expect(seenByA[0].starts).toEqual(['09:00', '10:00', '11:00', '12:00']);
    expect(seenByB[0].starts).toEqual(['09:00', '11:00', '12:00']);
  });
});
