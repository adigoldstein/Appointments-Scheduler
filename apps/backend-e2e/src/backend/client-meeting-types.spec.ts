import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ClientMeetingTypeOption, Role, addDays, eachDate, weekdayOf } from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { ClientMeetingTypeEntity } from '../../../backend/src/scheduling/entities/client-meeting-type.entity';
import { MeetingTypeEntity } from '../../../backend/src/scheduling/entities/meeting-type.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const WEEKLY_WINDOWS = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '13:00' }));

describe('Client meeting types (step 5c)', () => {
  const today = israelNow().today;
  const openUntil = addDays(today, 14);
  const openDay = eachDate(addDays(today, 1), addDays(today, 7)).find((d) => weekdayOf(d) <= 4) as string;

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

  const newType = (seeded: SeededProvider, name: string, lengthMinutes = 60, archived = false) =>
    dataSource.manager.save(
      dataSource.manager.create(MeetingTypeEntity, {
        providerId: seeded.provider.id,
        name,
        lengthMinutes,
        defaultForClients: false,
        archivedAt: archived ? new Date() : null,
      }),
    );
  const allow = (client: User, type: MeetingTypeEntity) =>
    dataSource.manager.save(
      dataSource.manager.create(ClientMeetingTypeEntity, { clientId: client.id, meetingTypeId: type.id }),
    );
  const allowedIds = async (client: User) =>
    (await dataSource.manager.find(ClientMeetingTypeEntity, { where: { clientId: client.id } }))
      .map((link) => link.meetingTypeId)
      .sort();
  const path = (client: User | string) => `/api/schedule/clients/${typeof client === 'string' ? client : client.id}/meeting-types`;
  const auth = (req: request.Test, user?: User) => (user ? req.set('Authorization', `Bearer ${seed.token(user)}`) : req);
  const get = (user: User | undefined, client: User | string, query = '') =>
    auth(request(app.getHttpServer()).get(path(client) + query), user);
  const put = (user: User | undefined, client: User | string, body: object, query = '') =>
    auth(request(app.getHttpServer()).put(path(client) + query), user).send(body);
  const clientBook = (client: User, typeId: string) =>
    auth(request(app.getHttpServer()).post('/api/client/schedule/appointments'), client).send({
      meetingTypeId: typeId,
      date: openDay,
      start: '10:00',
    });

  it('lists all active types with the allowed flag; archived types are not listed', async () => {
    const long = await newType(a, 'ארוכה', 120);
    await newType(a, 'בארכיון', 60, true);
    await newType(b, 'של מטפל אחר');
    await allow(a.client, a.meetingType);

    const res = await get(a.provider, a.client).expect(200);

    expect(res.body as ClientMeetingTypeOption[]).toEqual([
      { id: a.meetingType.id, name: a.meetingType.name, lengthMinutes: 60, allowed: true },
      { id: long.id, name: 'ארוכה', lengthMinutes: 120, allowed: false },
    ]);
  });

  it('replaces the allowed set and answers with the new list', async () => {
    const t2 = await newType(a, 'שנייה', 120);
    const t3 = await newType(a, 'שלישית', 180);
    await allow(a.client, a.meetingType);
    await allow(a.client, t2);

    const res = await put(a.provider, a.client, { meetingTypeIds: [t2.id, t3.id] }).expect(200);

    expect((res.body as ClientMeetingTypeOption[]).map((o) => [o.name, o.allowed])).toEqual([
      [a.meetingType.name, false],
      ['שנייה', true],
      ['שלישית', true],
    ]);
    expect(await allowedIds(a.client)).toEqual([t2.id, t3.id].sort());
    expect((await get(a.provider, a.client).expect(200)).body).toEqual(res.body);

    await put(a.provider, a.client, { meetingTypeIds: [] }).expect(200);
    expect(await allowedIds(a.client)).toEqual([]);
  });

  it('does not touch another Client of the same Provider', async () => {
    const other = await seed.user(Role.CLIENT, a.provider.id);
    await allow(other, a.meetingType);
    await put(a.provider, a.client, { meetingTypeIds: [a.meetingType.id] }).expect(200);
    await put(a.provider, a.client, { meetingTypeIds: [] }).expect(200);
    expect(await allowedIds(other)).toEqual([a.meetingType.id]);
  });

  it('refuses an archived, another Provider\'s or unknown type with one 400, changing nothing', async () => {
    const archived = await newType(a, 'בארכיון', 60, true);
    await allow(a.client, a.meetingType);
    const bodies = [
      (await put(a.provider, a.client, { meetingTypeIds: [archived.id] }).expect(400)).body,
      (await put(a.provider, a.client, { meetingTypeIds: [b.meetingType.id] }).expect(400)).body,
      (await put(a.provider, a.client, { meetingTypeIds: [a.meetingType.id, '00000000-0000-4000-8000-000000000000'] }).expect(400)).body,
    ];

    expect(bodies[0]).toMatchObject({ message: 'Meeting type not found or archived' });
    bodies.forEach((body) => expect(body).toEqual(bodies[0]));
    expect(await allowedIds(a.client)).toEqual([a.meetingType.id]);
  });

  it('rejects duplicate ids and a malformed body with 400', async () => {
    await put(a.provider, a.client, { meetingTypeIds: [a.meetingType.id, a.meetingType.id] }).expect(400);
    await put(a.provider, a.client, { meetingTypeIds: ['nope'] }).expect(400);
    await put(a.provider, a.client, {}).expect(400);
    await put(a.provider, a.client, { meetingTypeIds: [], extra: 1 }).expect(400);
  });

  it('answers a foreign, missing or non-Client user with the same 404', async () => {
    const missing = await get(a.provider, '00000000-0000-4000-8000-000000000000').expect(404);
    const foreignGet = await get(a.provider, b.client).expect(404);
    const foreignPut = await put(a.provider, b.client, { meetingTypeIds: [a.meetingType.id] }).expect(404);
    const nonClient = await get(a.provider, b.provider).expect(404);

    expect(missing.body).toMatchObject({ message: 'Client not found' });
    [foreignGet.body, foreignPut.body, nonClient.body].forEach((body) => expect(body).toEqual(missing.body));
    expect(await allowedIds(b.client)).toEqual([]);
  });

  it('refuses an unauthenticated caller and a Client token with 401 / 403', async () => {
    await get(undefined, a.client).expect(401);
    await get(a.client, a.client).expect(403);
    await put(a.client, a.client, { meetingTypeIds: [a.meetingType.id] }).expect(403);
    expect(await allowedIds(a.client)).toEqual([]);
  });

  it('refuses an Admin with 403, and a providerId query does not reach another Provider', async () => {
    await put(admin, a.client, { meetingTypeIds: [a.meetingType.id] }).expect(403);
    await get(admin, a.client).expect(403);
    await get(b.provider, a.client, `?providerId=${a.provider.id}`).expect(404);
    expect(await allowedIds(a.client)).toEqual([]);

    await put(a.provider, a.client, { meetingTypeIds: [a.meetingType.id] }).expect(200);
    const res = await get(a.provider, a.client).expect(200);
    expect((res.body as ClientMeetingTypeOption[]).map((o) => o.allowed)).toEqual([true]);
  });

  it('a type removed here can no longer be booked by the Client; one added here can', async () => {
    await allow(a.client, a.meetingType);
    const extra = await newType(a, 'חדשה');

    await clientBook(a.client, extra.id).expect(404);

    await put(a.provider, a.client, { meetingTypeIds: [extra.id] }).expect(200);
    await clientBook(a.client, a.meetingType.id).expect(404);
    await clientBook(a.client, extra.id).expect(201);
  });
});
