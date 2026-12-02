import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  CreateRecurringAppointmentResponse,
  MarkAllReadResponse,
  NotificationsPage,
  Role,
  ScheduleAppointment,
  addDays,
  weekdayOf,
} from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { ClientMeetingTypeEntity } from '../../../backend/src/scheduling/entities/client-meeting-type.entity';
import { NotificationEntity } from '../../../backend/src/scheduling/entities/notification.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const NOTIFICATIONS = '/api/notifications';
const MISSING_ID = '00000000-0000-4000-8000-000000000000';
const DAY = 24 * 60 * 60 * 1000;
// Every day, all day, so the test is valid at any time of day.
const ALL_DAY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:00' }));

describe('Notifications (Epic 7a)', () => {
  const today = israelNow().today;
  /** Three days ahead is always in the future, and open (14 days). */
  const meetingDate = addDays(today, 3);
  const seriesStart = addDays(today, 1);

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
    a = await seed.provider({ weeklyWindows: ALL_DAY, openUntil: addDays(today, 14) });
    b = await seed.provider({ weeklyWindows: ALL_DAY, openUntil: addDays(today, 14) });
    admin = await seed.user(Role.ADMIN);

    for (const seeded of [a, b]) {
      await dataSource.manager.save(
        dataSource.manager.create(ClientMeetingTypeEntity, {
          clientId: seeded.client.id,
          meetingTypeId: seeded.meetingType.id,
        }),
      );
    }
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = (req: request.Test, user?: User) => (user ? req.set('Authorization', `Bearer ${seed.token(user)}`) : req);
  const send = (method: 'get' | 'post' | 'patch' | 'delete', path: string, user?: User, payload?: object) =>
    auth(request(app.getHttpServer())[method](path), user).send(payload);
  const feed = async (user: User, query = ''): Promise<NotificationsPage> =>
    (await send('get', `${NOTIFICATIONS}${query}`, user).expect(200)).body as NotificationsPage;
  const rowsOf = (user: User) =>
    dataSource.manager.find(NotificationEntity, { where: { recipientId: user.id }, order: { createdAt: 'ASC' } });

  const clientBooks = async (seeded: SeededProvider, start = '10:00'): Promise<ScheduleAppointment> =>
    (
      await send('post', '/api/client/schedule/appointments', seeded.client, {
        meetingTypeId: seeded.meetingType.id,
        date: meetingDate,
        start,
      }).expect(201)
    ).body as ScheduleAppointment;
  const providerBooks = async (seeded: SeededProvider, start = '10:00'): Promise<ScheduleAppointment> =>
    (
      await send('post', '/api/schedule/appointments', seeded.provider, {
        clientId: seeded.client.id,
        meetingTypeId: seeded.meetingType.id,
        date: meetingDate,
        start,
      }).expect(201)
    ).body as ScheduleAppointment;
  const createSeries = async (seeded: SeededProvider) =>
    (
      await send('post', '/api/schedule/recurring-appointments', seeded.provider, {
        clientId: seeded.client.id,
        meetingTypeId: seeded.meetingType.id,
        weekday: weekdayOf(seriesStart),
        startTime: '10:00',
        startDate: seriesStart,
      }).expect(201)
    ).body as CreateRecurringAppointmentResponse;

  /** A series-only row written straight to the database (no appointment needed). */
  const insertRow = (recipient: User, createdAt: Date, readAt: Date | null = null) =>
    dataSource.manager.save(
      dataSource.manager.create(NotificationEntity, {
        recipientId: recipient.id,
        appointmentId: null,
        recurringAppointmentId: null,
        series: { weekday: 1, startTime: '10:00', clientName: 'לקוח בדיקה', meetingTypeName: 'פגישה רגילה' },
        kind: 'BOOKED',
        actorId: a.provider.id,
        createdAt,
        readAt,
      }),
    );

  describe('who gets what', () => {
    it('a Client books: the Provider gets one BOOKED, the Client gets nothing', async () => {
      const booked = await clientBooks(a);

      const rows = await rowsOf(a.provider);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: 'BOOKED', appointmentId: booked.id, actorId: a.client.id, readAt: null });
      expect(await rowsOf(a.client)).toHaveLength(0);

      const page = await feed(a.provider);
      expect(page.unreadCount).toBe(1);
      expect(page.nextCursor).toBeNull();
      expect(page.items[0]).toMatchObject({
        kind: 'BOOKED',
        read: false,
        otherPartyName: `${a.client.firstName} ${a.client.lastName}`,
        appointment: { id: booked.id, date: meetingDate, start: '10:00', end: '11:00', meetingType: { name: 'פגישה רגילה' } },
      });
      expect(page.items[0].series).toBeUndefined();
    });

    it('a Client cancels: the Provider gets one CANCELLED (after the BOOKED)', async () => {
      const booked = await clientBooks(a);
      await send('post', `/api/client/schedule/appointments/${booked.id}/cancel`, a.client).expect(204);

      const rows = await rowsOf(a.provider);
      expect(rows.map((row) => row.kind)).toEqual(['BOOKED', 'CANCELLED']);
      expect(rows[1]).toMatchObject({ appointmentId: booked.id, actorId: a.client.id });
      expect(await rowsOf(a.client)).toHaveLength(0);
    });

    it('the Provider books for the Client: the Client gets one BOOKED, the Provider nothing', async () => {
      const booked = await providerBooks(a);

      const rows = await rowsOf(a.client);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: 'BOOKED', appointmentId: booked.id, actorId: a.provider.id });
      expect(await rowsOf(a.provider)).toHaveLength(0);

      const page = await feed(a.client);
      // The Provider's business name, from the seed.
      expect(page.items[0]).toMatchObject({ kind: 'BOOKED', otherPartyName: 'עסק בדיקה' });
    });

    it('the Provider cancels: the Client gets one CANCELLED', async () => {
      const booked = await providerBooks(a);
      await send('post', `/api/schedule/appointments/${booked.id}/cancel`, a.provider).expect(204);

      const rows = await rowsOf(a.client);
      expect(rows.map((row) => row.kind)).toEqual(['BOOKED', 'CANCELLED']);
      expect(rows[1].actorId).toBe(a.provider.id);
      expect(await rowsOf(a.provider)).toHaveLength(0);
    });

    it('an Admin acting for the Provider counts as the Provider side: the Client is told, the Provider is not', async () => {
      await send('post', `/api/schedule/appointments?providerId=${a.provider.id}`, admin, {
        clientId: a.client.id,
        meetingTypeId: a.meetingType.id,
        date: meetingDate,
        start: '10:00',
      }).expect(201);

      const rows = await rowsOf(a.client);
      expect(rows).toHaveLength(1);
      expect(rows[0].actorId).toBe(admin.id);
      expect(await rowsOf(a.provider)).toHaveLength(0);
    });

    it('the Provider edits a meeting: the Client gets ONE CHANGED for the new meeting', async () => {
      const booked = await providerBooks(a);
      const edited = (
        await send('patch', `/api/schedule/appointments/${booked.id}`, a.provider, { start: '12:00' }).expect(200)
      ).body as ScheduleAppointment;

      const rows = await rowsOf(a.client);
      expect(rows.map((row) => row.kind)).toEqual(['BOOKED', 'CHANGED']);
      expect(rows[1]).toMatchObject({ appointmentId: edited.id, actorId: a.provider.id });
      expect(edited.id).not.toBe(booked.id);
      expect(await rowsOf(a.provider)).toHaveLength(0);

      const page = await feed(a.client);
      expect(page.items[0]).toMatchObject({ kind: 'CHANGED', appointment: { id: edited.id, start: '12:00' } });
    });

    it('a series creates ONE notification for the Client and none per date', async () => {
      const { dates } = await createSeries(a);
      const booked = dates.filter((date) => date.outcome === 'booked');
      expect(booked.length).toBeGreaterThan(1);

      const rows = await rowsOf(a.client);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: 'BOOKED', appointmentId: null, actorId: a.provider.id });
      expect(rows[0].recurringAppointmentId).toBeTruthy();
      expect(await rowsOf(a.provider)).toHaveLength(0);

      const page = await feed(a.client);
      expect(page.items).toHaveLength(1);
      expect(page.items[0].appointment).toBeUndefined();
      expect(page.items[0].series).toMatchObject({
        id: rows[0].recurringAppointmentId,
        weekday: weekdayOf(seriesStart),
        startTime: '10:00',
        clientName: `${a.client.firstName} ${a.client.lastName}`,
        meetingTypeName: 'פגישה רגילה',
      });
    });

    it('removing a series creates ONE CANCELLED, which still shows the series', async () => {
      const { rule } = await createSeries(a);
      await send('delete', `/api/schedule/recurring-appointments/${rule.id}`, a.provider).expect(200);

      const rows = await rowsOf(a.client);
      expect(rows.map((row) => row.kind)).toEqual(['BOOKED', 'CANCELLED']);

      const page = await feed(a.client);
      expect(page.items[0]).toMatchObject({ kind: 'CANCELLED', series: { id: null, startTime: '10:00' } });
    });
  });

  describe('the feed', () => {
    it('contains only the rows of the logged-in user (another Provider and Client see none of it)', async () => {
      await clientBooks(a);
      await providerBooks(a, '12:00');
      await clientBooks(b);

      expect((await feed(a.provider)).items).toHaveLength(1);
      expect((await feed(a.client)).items).toHaveLength(1);
      expect((await feed(b.provider)).items).toHaveLength(1);
      expect((await feed(b.client)).items).toHaveLength(0);
      const ids = new Set([...(await feed(a.provider)).items, ...(await feed(a.client)).items].map((item) => item.id));
      expect((await feed(b.provider)).items.some((item) => ids.has(item.id))).toBe(false);
    });

    it('returns an empty array for a user with no notifications', async () => {
      expect(await feed(a.client)).toEqual({ items: [], nextCursor: null, unreadCount: 0 });
    });

    it('shows only the last 30 days', async () => {
      const recent = await insertRow(a.provider, new Date(Date.now() - 29 * DAY));
      await insertRow(a.provider, new Date(Date.now() - 31 * DAY));

      const page = await feed(a.provider);
      expect(page.items.map((item) => item.id)).toEqual([recent.id]);
      expect(page.unreadCount).toBe(1);
    });

    it('pages with the cursor: 28 rows in 20 + 8, newest first, no repeats, ties broken by id', async () => {
      const base = Date.now() - 60 * 60 * 1000;
      const inserted: NotificationEntity[] = [];

      for (let i = 0; i < 25; i += 1) {
        inserted.push(await insertRow(a.provider, new Date(base + i * 60_000)));
      }

      // Three rows with the very same time: only the id can tell them apart.
      const tie = new Date(base + 7.5 * 60_000);

      for (let i = 0; i < 3; i += 1) {
        inserted.push(await insertRow(a.provider, tie));
      }

      const first = await feed(a.provider);
      expect(first.items).toHaveLength(20);
      expect(first.nextCursor).toEqual(expect.any(String));
      expect(first.unreadCount).toBe(28);

      const second = await feed(a.provider, `?cursor=${encodeURIComponent(first.nextCursor as string)}`);
      expect(second.items).toHaveLength(8);
      expect(second.nextCursor).toBeNull();

      const ids = [...first.items, ...second.items].map((item) => item.id);
      expect(new Set(ids).size).toBe(28);
      expect(new Set(ids)).toEqual(new Set(inserted.map((row) => row.id)));
      const times = [...first.items, ...second.items].map((item) => item.createdAt);
      expect(times).toEqual([...times].sort().reverse());

      const small = await feed(a.provider, '?limit=5');
      expect(small.items).toHaveLength(5);
      expect(small.nextCursor).not.toBeNull();
    });

    it('refuses a bad cursor, a bad limit and an unknown query field with 400', async () => {
      await send('get', `${NOTIFICATIONS}?cursor=not-a-cursor`, a.provider).expect(400);
      await send('get', `${NOTIFICATIONS}?limit=0`, a.provider).expect(400);
      await send('get', `${NOTIFICATIONS}?limit=21`, a.provider).expect(400);
      await send('get', `${NOTIFICATIONS}?limit=abc`, a.provider).expect(400);
      await send('get', `${NOTIFICATIONS}?userId=${a.client.id}`, a.provider).expect(400);
    });
  });

  describe('marking as read', () => {
    it('marks one read: the count drops and the item is read; marking again is harmless', async () => {
      await clientBooks(a);
      await clientBooks(a, '12:00');
      const page = await feed(a.provider);
      expect(page.unreadCount).toBe(2);

      await send('post', `${NOTIFICATIONS}/${page.items[0].id}/read`, a.provider).expect(204);
      const after = await feed(a.provider);
      expect(after.unreadCount).toBe(1);
      expect(after.items.find((item) => item.id === page.items[0].id)?.read).toBe(true);

      const stamp = (await rowsOf(a.provider)).find((row) => row.id === page.items[0].id)?.readAt;
      await send('post', `${NOTIFICATIONS}/${page.items[0].id}/read`, a.provider).expect(204);
      expect((await rowsOf(a.provider)).find((row) => row.id === page.items[0].id)?.readAt).toEqual(stamp);
    });

    it('read-all marks every unread one and reports how many', async () => {
      await clientBooks(a);
      await clientBooks(a, '12:00');
      await clientBooks(a, '14:00');
      const [first] = (await feed(a.provider)).items;
      await send('post', `${NOTIFICATIONS}/${first.id}/read`, a.provider).expect(204);

      const res = await send('post', `${NOTIFICATIONS}/read-all`, a.provider).expect(200);
      expect(res.body as MarkAllReadResponse).toEqual({ updated: 2 });
      expect((await feed(a.provider)).unreadCount).toBe(0);
      expect((await send('post', `${NOTIFICATIONS}/read-all`, a.provider).expect(200)).body).toEqual({ updated: 0 });
    });

    it("answers the same 404 for another user's and an unknown notification, and changes nothing", async () => {
      await clientBooks(a);
      const [mine] = (await feed(a.provider)).items;

      const foreign = await send('post', `${NOTIFICATIONS}/${mine.id}/read`, b.provider).expect(404);
      const clientTry = await send('post', `${NOTIFICATIONS}/${mine.id}/read`, a.client).expect(404);
      const missing = await send('post', `${NOTIFICATIONS}/${MISSING_ID}/read`, a.provider).expect(404);

      expect(foreign.body).toEqual(missing.body);
      expect(clientTry.body).toEqual(missing.body);
      expect((await feed(a.provider)).unreadCount).toBe(1);
    });

    it("read-all never touches another user's rows", async () => {
      await clientBooks(a);
      await clientBooks(b);

      await send('post', `${NOTIFICATIONS}/read-all`, a.provider).expect(200);

      expect((await feed(a.provider)).unreadCount).toBe(0);
      expect((await feed(b.provider)).unreadCount).toBe(1);
    });
  });

  describe('access', () => {
    it('gives an Admin 403 and no token 401 on every endpoint', async () => {
      const paths: Array<['get' | 'post', string]> = [
        ['get', NOTIFICATIONS],
        ['post', `${NOTIFICATIONS}/read-all`],
        ['post', `${NOTIFICATIONS}/${MISSING_ID}/read`],
      ];

      for (const [method, path] of paths) {
        await send(method, path, admin).expect(403);
        await send(method, path).expect(401);
      }
    });
  });
});
