import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { PaginatedUsersResponse, Role, addDays } from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const MISSING_ID = '00000000-0000-4000-8000-000000000000';
const WEEKLY_WINDOWS = [{ weekday: 1, start: '09:00', end: '17:00' }];

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Every Provider-only endpoint of the schedule and the settings: an Admin has no access to any of them. */
const PROVIDER_ONLY: ReadonlyArray<[Method, string]> = [
  ['get', '/api/provider-settings'],
  ['post', '/api/provider-settings'],
  ['put', '/api/provider-settings'],
  ['get', '/api/schedule/settings'],
  ['put', '/api/schedule/settings'],
  ['post', '/api/schedule/meeting-types'],
  ['patch', `/api/schedule/meeting-types/${MISSING_ID}`],
  ['delete', `/api/schedule/meeting-types/${MISSING_ID}`],
  ['put', '/api/schedule/weekly-windows'],
  ['get', '/api/schedule/extra-windows?from=2030-01-01&to=2030-01-07'],
  ['post', '/api/schedule/extra-windows'],
  ['delete', `/api/schedule/extra-windows/${MISSING_ID}`],
  ['get', '/api/schedule/opening'],
  ['post', '/api/schedule/opening/preview'],
  ['post', '/api/schedule/opening'],
  ['get', `/api/schedule/free-times?from=2030-01-01&to=2030-01-07&meetingTypeId=${MISSING_ID}`],
  ['get', '/api/schedule/days?from=2030-01-01&to=2030-01-07'],
  ['post', '/api/schedule/appointments'],
  ['patch', `/api/schedule/appointments/${MISSING_ID}`],
  ['post', `/api/schedule/appointments/${MISSING_ID}/cancel`],
  ['get', '/api/schedule/recurring-appointments'],
  ['post', '/api/schedule/recurring-appointments/preview'],
  ['post', '/api/schedule/recurring-appointments'],
  ['get', `/api/schedule/recurring-appointments/${MISSING_ID}/removal-preview`],
  ['delete', `/api/schedule/recurring-appointments/${MISSING_ID}`],
  ['get', `/api/schedule/clients/${MISSING_ID}/meeting-types`],
  ['put', `/api/schedule/clients/${MISSING_ID}/meeting-types`],
];

describe('An Admin manages Providers only', () => {
  const today = israelNow().today;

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

  const send = (method: Method, path: string, user?: User, body?: object) => {
    const req = request(app.getHttpServer())[method](path);
    return (user ? req.set('Authorization', `Bearer ${seed.token(user)}`) : req).send(body);
  };

  describe('the schedule and the settings', () => {
    it('gives an Admin 403, a Client 403 and no token 401 on every Provider endpoint', async () => {
      for (const [method, path] of PROVIDER_ONLY) {
        await send(method, path, admin, {}).expect(403);
        await send(method, path, a.client, {}).expect(403);
        await send(method, path, undefined, {}).expect(401);
      }
    });

    it('does not let a providerId query choose another Provider', async () => {
      const other = `?providerId=${b.provider.id}`;

      // Endpoints with a query DTO refuse the unknown field.
      await send('get', `/api/schedule/days?from=${today}&to=${today}&providerId=${b.provider.id}`, a.provider).expect(400);
      await send('get', `/api/schedule/extra-windows?from=${today}&to=${today}&providerId=${b.provider.id}`, a.provider).expect(400);
      // The others have no query at all: the field is ignored and the caller's own data is served.
      const settings = await send('get', `/api/provider-settings${other}`, a.provider).expect(200);
      expect(settings.body.providerId).toBe(a.provider.id);
      await send('get', `/api/schedule/clients/${a.client.id}/meeting-types${other}`, b.provider).expect(404);
    });

    it('serves a Provider only their own data', async () => {
      const settings = await send('get', '/api/provider-settings', a.provider).expect(200);
      expect(settings.body.providerId).toBe(a.provider.id);

      const scheduleSettings = await send('get', '/api/schedule/settings', b.provider).expect(200);
      expect(JSON.stringify(scheduleSettings.body)).not.toContain(a.provider.id);
    });
  });

  describe('the users endpoints', () => {
    const list = (user: User, query = '') => send('get', `/api/auth/users${query}`, user);

    it('lists the Providers for an Admin, and never a Client', async () => {
      const res = await list(admin, '?limit=100').expect(200);
      const ids = (res.body as PaginatedUsersResponse).items.map((item) => item.id);

      expect(ids).toEqual(expect.arrayContaining([a.provider.id, b.provider.id]));
      expect(ids).not.toContain(a.client.id);
      expect(ids).not.toContain(b.client.id);
    });

    it('refuses the role and providerId filters: nobody chooses another scope', async () => {
      await list(admin, '?role=CLIENT').expect(400);
      await list(admin, `?providerId=${a.provider.id}`).expect(400);
      await list(a.provider, '?role=CLIENT').expect(400);
      await list(a.provider, `?providerId=${b.provider.id}`).expect(400);
    });

    it('lists only their own Clients for a Provider', async () => {
      const res = await list(a.provider, '?limit=100').expect(200);
      expect((res.body as PaginatedUsersResponse).items.map((item) => item.id)).toEqual([a.client.id]);
      await list(a.client).expect(403);
    });

    it('lets an Admin read and edit a Provider but not a Client', async () => {
      await send('get', `/api/auth/users/${a.provider.id}`, admin).expect(200);
      await send('get', `/api/auth/users/${a.client.id}`, admin).expect(403);

      await send('patch', `/api/auth/users/${a.provider.id}`, admin, { firstName: 'שם חדש' }).expect(200);
      expect((await dataSource.manager.findOneByOrFail(User, { id: a.provider.id })).firstName).toBe('שם חדש');
      await send('patch', `/api/auth/users/${a.client.id}`, admin, { firstName: 'שם חדש' }).expect(403);
      expect((await dataSource.manager.findOneByOrFail(User, { id: a.client.id })).firstName).toBe('לקוח');
    });

    it('lets an Admin deactivate and reactivate a Provider, but not a Client', async () => {
      await send('patch', `/api/auth/users/${a.provider.id}`, admin, { deactivate: true }).expect(200);
      expect((await dataSource.manager.findOneByOrFail(User, { id: a.provider.id })).deactivatedAt).not.toBeNull();
      await send('patch', `/api/auth/users/${a.provider.id}`, admin, { deactivate: false }).expect(200);
      expect((await dataSource.manager.findOneByOrFail(User, { id: a.provider.id })).deactivatedAt).toBeNull();

      await send('patch', `/api/auth/users/${a.client.id}`, admin, { deactivate: true }).expect(403);
      expect((await dataSource.manager.findOneByOrFail(User, { id: a.client.id })).deactivatedAt).toBeNull();
    });

    it('lets an Admin create a Provider only, and a Provider create their own Clients only', async () => {
      const person = (role: Role) => ({
        firstName: 'בדיקה',
        lastName: 'חדשה',
        email: `e2e-new-${role.toLowerCase()}-${Date.now()}@test.local`,
        password: 'Passw0rd123',
        role,
      });

      await send('post', '/api/auth/create-user', admin, person(Role.CLIENT)).expect(403);
      await send('post', '/api/auth/create-user', admin, person(Role.ADMIN)).expect(403);
      await send('post', '/api/auth/create-user', admin, { ...person(Role.CLIENT), providerId: a.provider.id }).expect(400);

      const provider = await send('post', '/api/auth/create-user', admin, person(Role.PROVIDER)).expect(201);
      const client = await send('post', '/api/auth/create-user', a.provider, person(Role.CLIENT)).expect(201);
      // Registered for clean-up (the rows are created through the API, not the seed).
      await dataSource.query('DELETE FROM "users" WHERE "id" = ANY($1)', [[provider.body.id, client.body.id]]);

      await send('post', '/api/auth/create-user', a.provider, person(Role.PROVIDER)).expect(403);
    });
  });
});
