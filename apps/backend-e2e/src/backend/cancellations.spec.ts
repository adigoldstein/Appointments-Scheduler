import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  CreateRecurringAppointmentResponse,
  DayFreeTimes,
  RecurringRemovalPreviewResponse,
  RemoveRecurringResponse,
  Role,
  ShrinkBlockedResponse,
  addDays,
  eachDate,
  weekdayOf,
} from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { fromIsraelTime, israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { AppointmentEventEntity } from '../../../backend/src/scheduling/entities/appointment-event.entity';
import { ExtraWindowEntity } from '../../../backend/src/scheduling/entities/extra-window.entity';
import { WeeklyWindowEntity } from '../../../backend/src/scheduling/entities/weekly-window.entity';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const RULES = '/api/schedule/recurring-appointments';
/** Sunday to Thursday, 09:00-13:00: Friday and Saturday have no weekly hours. */
const WEEKLY_WINDOWS = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '13:00' }));
const FRIDAY = 5;

describe('Cancellations and the shrink block (step 6b)', () => {
  const today = israelNow().today;
  /** A date within the next week that has weekly hours (Sunday to Thursday). */
  const workDay = eachDate(addDays(today, 1), addDays(today, 7)).find((d) => weekdayOf(d) <= 4) as string;
  const workWeekday = weekdayOf(workDay);
  /** A past date (three days ago), whatever its weekday. */
  const pastDay = addDays(today, -3);
  /** A Friday within the next two weeks: no weekly hours, so an extra window can go there. */
  const friday = eachDate(addDays(today, 1), addDays(today, 14)).find((d) => weekdayOf(d) === FRIDAY) as string;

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

  const send = (method: 'get' | 'post' | 'put' | 'delete', path: string, user: User, query = '', payload?: object) => {
    const call = request(app.getHttpServer())[method](`${path}${query}`).set('Authorization', `Bearer ${seed.token(user)}`);
    return payload ? call.send(payload) : call;
  };
  const cancel = (id: string, user: User, query = '') => send('post', `/api/schedule/appointments/${id}/cancel`, user, query);

  /** A `BOOKED` appointment written straight to the database, so any time and date is possible. */
  const insertAppointment = (
    seeded: SeededProvider,
    date: string,
    startMinutes: number,
    endMinutes: number,
    extra: Partial<AppointmentEntity> = {},
  ) =>
    dataSource.manager.save(
      dataSource.manager.create(AppointmentEntity, {
        providerId: seeded.provider.id,
        clientId: seeded.client.id,
        meetingTypeId: seeded.meetingType.id,
        startsAt: fromIsraelTime(date, startMinutes),
        endsAt: fromIsraelTime(date, endMinutes),
        status: 'BOOKED',
        createdBy: seeded.provider.id,
        ...extra,
      }),
    );
  const reload = (id: string) => dataSource.manager.findOneByOrFail(AppointmentEntity, { id });
  const eventsOf = (appointmentId: string) =>
    dataSource.manager.find(AppointmentEventEntity, { where: { appointmentId }, order: { createdAt: 'ASC' } });
  const createRule = async (seeded: SeededProvider, startTime = '10:00') =>
    (
      await send('post', RULES, seeded.provider, '', {
        clientId: seeded.client.id,
        meetingTypeId: seeded.meetingType.id,
        weekday: workWeekday,
        startTime,
        startDate: addDays(today, 1),
      }).expect(201)
    ).body as CreateRecurringAppointmentResponse;
  const rulesIn = async () => Number((await dataSource.query('SELECT count(*) FROM "recurring_appointments"'))[0].count);
  const weeklyOf = (seeded: SeededProvider) =>
    dataSource.manager.find(WeeklyWindowEntity, { where: { providerId: seeded.provider.id } });

  describe('booking writes a BOOKED event', () => {
    it('writes one per appointment a rule books, with the rule creator as actor', async () => {
      const { rule } = await createRule(a);
      const rows = await dataSource.manager.find(AppointmentEntity, { where: { recurringAppointmentId: rule.id } });

      expect(rows.length).toBeGreaterThan(0);

      for (const row of rows) {
        const events = await eventsOf(row.id);
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({ kind: 'BOOKED', actorId: a.provider.id, providerId: a.provider.id });
      }
    });
  });

  describe('POST appointments/:id/cancel', () => {
    it('marks it CANCELLED, logs the actor, keeps the row and frees the time', async () => {
      const { rule } = await createRule(a);
      const [first] = await dataSource.manager.find(AppointmentEntity, {
        where: { recurringAppointmentId: rule.id },
        order: { startsAt: 'ASC' },
      });
      const date = (await dataSource.query(`SELECT to_char($1::timestamptz AT TIME ZONE 'Asia/Jerusalem', 'YYYY-MM-DD') AS d`, [first.startsAt]))[0].d;
      const freeTimes = async () =>
        ((await send('get', '/api/schedule/free-times', a.provider, `?from=${date}&to=${date}&meetingTypeId=${a.meetingType.id}`).expect(200))
          .body as DayFreeTimes[])[0]?.starts ?? [];

      expect(await freeTimes()).not.toContain('10:00');

      await cancel(first.id, a.provider).expect(204);

      const row = await reload(first.id);
      expect(row.status).toBe('CANCELLED');
      expect(await freeTimes()).toContain('10:00');

      const events = await eventsOf(first.id);
      expect(events.map((event) => event.kind).sort()).toEqual(['BOOKED', 'CANCELLED']);
      expect(events.find((event) => event.kind === 'CANCELLED')).toMatchObject({
        actorId: a.provider.id,
        providerId: a.provider.id,
      });

      // The freed time can be booked again.
      await insertAppointment(a, date, 600, 660);
    });

    it('refuses an appointment that is already cancelled', async () => {
      const appointment = await insertAppointment(a, workDay, 600, 660);
      await cancel(appointment.id, a.provider).expect(204);

      const response = await cancel(appointment.id, a.provider).expect(409);

      expect(response.body.message).toBe('The appointment is already cancelled');
      expect(await eventsOf(appointment.id)).toHaveLength(1);
    });

    it('refuses an appointment that has already started', async () => {
      const past = await insertAppointment(a, pastDay, 600, 660);

      const response = await cancel(past.id, a.provider).expect(409);

      expect(response.body.message).toBe('The appointment has already started');
      expect((await reload(past.id)).status).toBe('BOOKED');
      expect(await eventsOf(past.id)).toHaveLength(0);
    });

    it('treats another Provider\'s appointment exactly like a missing one', async () => {
      const own = await insertAppointment(a, workDay, 600, 660);

      const foreign = await cancel(own.id, b.provider).expect(404);
      const missing = await cancel('00000000-0000-4000-8000-000000000000', b.provider).expect(404);

      expect(foreign.body).toEqual(missing.body);
      expect(foreign.body.message).toBe('Appointment not found');
      expect((await reload(own.id)).status).toBe('BOOKED');
      expect(await eventsOf(own.id)).toHaveLength(0);
      // An Admin has no schedule access at all.
      await cancel(own.id, admin).expect(403);
    });

    it('logs the cancellation under the Provider, and an Admin gets 403', async () => {
      const appointment = await insertAppointment(a, workDay, 600, 660);

      await cancel(appointment.id, admin).expect(403);
      expect((await reload(appointment.id)).status).toBe('BOOKED');
      await cancel(appointment.id, a.provider).expect(204);

      expect((await reload(appointment.id)).status).toBe('CANCELLED');
      expect((await eventsOf(appointment.id))[0]).toMatchObject({ kind: 'CANCELLED', actorId: a.provider.id });
    });

    it('needs a valid id and a Provider', async () => {
      await cancel('not-a-uuid', a.provider).expect(400);
      await cancel(a.client.id, a.client).expect(403);
    });
  });

  describe('removing a recurring rule', () => {
    it('previews the future BOOKED appointments of the rule', async () => {
      const { rule } = await createRule(a);
      const all = await dataSource.manager.find(AppointmentEntity, {
        where: { recurringAppointmentId: rule.id },
        order: { startsAt: 'ASC' },
      });
      await insertAppointment(a, pastDay, 600, 660, { recurringAppointmentId: rule.id });
      await cancel(all[0].id, a.provider).expect(204);

      const preview = (await send('get', `${RULES}/${rule.id}/removal-preview`, a.provider).expect(200))
        .body as RecurringRemovalPreviewResponse;

      expect(preview.count).toBe(all.length - 1);
      expect(preview.appointments.map((item) => item.id)).toEqual(all.slice(1).map((row) => row.id));
      expect(preview.appointments[0]).toMatchObject({
        start: '10:00',
        end: '11:00',
        client: { id: a.client.id },
        meetingType: { id: a.meetingType.id, name: 'פגישה רגילה' },
        recurringRuleId: rule.id,
      });
      expect(await rulesIn()).toBe(1);
    });

    it('cancels only the rule\'s future BOOKED appointments, logs each, and deletes the rule', async () => {
      const { rule } = await createRule(a);
      const { rule: other } = await createRule(a, '11:00');
      const future = await dataSource.manager.find(AppointmentEntity, {
        where: { recurringAppointmentId: rule.id },
        order: { startsAt: 'ASC' },
      });
      const otherRows = await dataSource.manager.find(AppointmentEntity, { where: { recurringAppointmentId: other.id } });
      const past = await insertAppointment(a, pastDay, 600, 660, { recurringAppointmentId: rule.id });
      await cancel(future[0].id, a.provider).expect(204);

      const result = (await send('delete', `${RULES}/${rule.id}`, a.provider).expect(200)).body as RemoveRecurringResponse;

      expect(result.cancelled).toBe(future.length - 1);
      expect(await rulesIn()).toBe(1);

      for (const row of future) {
        expect((await reload(row.id)).status).toBe('CANCELLED');
        const cancelled = (await eventsOf(row.id)).filter((event) => event.kind === 'CANCELLED');
        expect(cancelled).toHaveLength(1);
        expect(cancelled[0].actorId).toBe(a.provider.id);
      }

      expect((await reload(past.id)).status).toBe('BOOKED');
      expect(await eventsOf(past.id)).toHaveLength(0);

      for (const row of otherRows) {
        expect((await reload(row.id)).status).toBe('BOOKED');
        expect((await eventsOf(row.id)).map((event) => event.kind)).toEqual(['BOOKED']);
      }
    });

    it('is refused for another Provider and changes nothing', async () => {
      const { rule } = await createRule(a);

      await send('get', `${RULES}/${rule.id}/removal-preview`, b.provider).expect(404);
      const response = await send('delete', `${RULES}/${rule.id}`, b.provider).expect(404);

      expect(response.body.message).toBe('Recurring appointment not found');
      expect(await rulesIn()).toBe(1);
      expect(
        await dataSource.manager.count(AppointmentEntity, { where: { recurringAppointmentId: rule.id, status: 'CANCELLED' } }),
      ).toBe(0);
    });

    it('logs the removal under the Provider, and an Admin gets 403', async () => {
      const { rule } = await createRule(a);
      const future = await dataSource.manager.find(AppointmentEntity, { where: { recurringAppointmentId: rule.id } });

      await send('delete', `${RULES}/${rule.id}`, admin).expect(403);
      expect(await rulesIn()).toBe(1);
      const result = (await send('delete', `${RULES}/${rule.id}`, a.provider).expect(200))
        .body as RemoveRecurringResponse;

      expect(result.cancelled).toBe(future.length);
      expect((await eventsOf(future[0].id)).find((event) => event.kind === 'CANCELLED')?.actorId).toBe(a.provider.id);
      expect(await rulesIn()).toBe(0);
    });
  });

  describe('the shrink block: weekly windows', () => {
    /** The seeded week, with `workWeekday` replaced by the given windows. */
    const weekWith = (windows: { start: string; end: string }[]) => ({
      windows: [
        ...WEEKLY_WINDOWS.filter((window) => window.weekday !== workWeekday),
        ...windows.map((window) => ({ weekday: workWeekday, ...window })),
      ],
    });
    const put = (user: User, payload: object, query = '') => send('put', '/api/schedule/weekly-windows', user, query, payload);
    const expectBlocked = async (response: request.Response, ids: string[]) => {
      expect(response.status).toBe(409);
      const body = response.body as ShrinkBlockedResponse;
      expect(typeof body.message).toBe('string');
      expect(body.appointments.map((item) => item.id).sort()).toEqual([...ids].sort());
    };

    it('refuses a change that orphans a future booking, lists it, and saves nothing', async () => {
      const booking = await insertAppointment(a, workDay, 600, 660);

      const response = await put(a.provider, weekWith([{ start: '12:00', end: '13:00' }]));

      await expectBlocked(response, [booking.id]);
      expect((response.body as ShrinkBlockedResponse).appointments[0]).toEqual({
        id: booking.id,
        date: workDay,
        start: '10:00',
        end: '11:00',
        client: { id: a.client.id, name: `${a.client.firstName} ${a.client.lastName}` },
        meetingType: { id: a.meetingType.id, name: 'פגישה רגילה' },
        recurringRuleId: null,
      });
      const windows = await weeklyOf(a);
      expect(windows).toHaveLength(WEEKLY_WINDOWS.length);
      expect(windows.every((window) => window.startTime.startsWith('09:00') && window.endTime.startsWith('13:00'))).toBe(true);
      expect((await reload(booking.id)).status).toBe('BOOKED');
      expect(await eventsOf(booking.id)).toHaveLength(0);
    });

    it('never blocks opening a closed day, even over a booking already outside hours', async () => {
      await insertAppointment(a, friday, 600, 660); // no weekly hours on Friday, so already outside

      await put(a.provider, {
        windows: [...WEEKLY_WINDOWS, { weekday: FRIDAY, start: '09:00', end: '13:00' }],
      }).expect(200);

      const opened = (await weeklyOf(a)).filter((window) => window.weekday === FRIDAY);
      expect(opened.map((window) => window.startTime.slice(0, 5))).toEqual(['09:00']);
    });

    it('does not let a booking that was already outside hours block an unrelated change to its day', async () => {
      const orphan = await insertAppointment(a, workDay, 1200, 1230); // 20:00-20:30, outside 09:00-13:00

      await put(a.provider, weekWith([{ start: '09:00', end: '12:00' }])).expect(200);

      expect((await reload(orphan.id)).status).toBe('BOOKED');
    });

    it('still blocks a change that pushes a booking which fitted before outside the hours', async () => {
      const booking = await insertAppointment(a, workDay, 600, 660); // 10:00-11:00, inside 09:00-13:00

      const response = await put(a.provider, weekWith([{ start: '12:00', end: '13:00' }]));

      await expectBlocked(response, [booking.id]);
    });

    it('allows a change that keeps every booking inside a window', async () => {
      const booking = await insertAppointment(a, workDay, 600, 660);

      await put(a.provider, weekWith([{ start: '09:00', end: '12:00' }])).expect(200);

      expect((await reload(booking.id)).status).toBe('BOOKED');
      const changed = (await weeklyOf(a)).filter((window) => window.weekday === workWeekday);
      expect(changed.map((window) => window.endTime.slice(0, 5))).toEqual(['12:00']);
    });

    it('does not block a booking that is off the time-unit grid but still inside a window', async () => {
      await insertAppointment(a, workDay, 570, 630); // 09:30-10:30; the grid is 09:00, 10:00, ...

      await put(a.provider, weekWith([{ start: '09:00', end: '11:00' }])).expect(200);
    });

    it('blocks a booking that spans a break between two windows', async () => {
      const booking = await insertAppointment(a, workDay, 600, 720); // 10:00-12:00

      await expectBlocked(
        await put(a.provider, weekWith([{ start: '09:00', end: '10:30' }, { start: '11:00', end: '13:00' }])),
        [booking.id],
      );
    });

    it('does not treat touching windows as a break', async () => {
      await insertAppointment(a, workDay, 600, 720);

      await put(a.provider, weekWith([{ start: '09:00', end: '11:00' }, { start: '11:00', end: '13:00' }])).expect(200);
    });

    it('lists every orphaned booking, and ignores cancelled and unaffected ones', async () => {
      const first = await insertAppointment(a, workDay, 600, 660);
      const second = await insertAppointment(a, addDays(workDay, 7), 600, 660);
      await insertAppointment(a, addDays(workDay, 14), 600, 660, { status: 'CANCELLED' });
      // Already outside the hours before the change, on a weekday the change leaves alone.
      const otherDay = eachDate(addDays(today, 1), addDays(today, 7)).find(
        (d) => weekdayOf(d) <= 4 && weekdayOf(d) !== workWeekday,
      ) as string;
      await insertAppointment(a, otherDay, 840, 900);

      await expectBlocked(await put(a.provider, weekWith([{ start: '12:00', end: '13:00' }])), [first.id, second.id]);
    });

    it('never lets past bookings block', async () => {
      await insertAppointment(a, pastDay, 600, 660);
      const pastWeekday = weekdayOf(pastDay);
      const windows = [
        ...WEEKLY_WINDOWS.filter((window) => window.weekday !== pastWeekday),
        { weekday: pastWeekday, start: '14:00', end: '16:00' },
      ];

      await put(a.provider, { windows }).expect(200);
    });

    it('is not blocked by another Provider\'s bookings', async () => {
      await insertAppointment(b, workDay, 600, 660);
      await put(a.provider, weekWith([{ start: '12:00', end: '13:00' }])).expect(200);
      expect(await weeklyOf(b)).toHaveLength(WEEKLY_WINDOWS.length);

      const own = await insertAppointment(a, workDay, 750, 780); // 12:30-13:00, inside the new window
      const blocked = await insertAppointment(a, addDays(workDay, 7), 750, 780);

      await expectBlocked(
        await put(a.provider, weekWith([{ start: '09:00', end: '12:00' }])),
        [blocked.id, own.id],
      );
    });
  });

  describe('the shrink block: deleting an extra window', () => {
    const extraWindow = async (seeded: SeededProvider, date: string, start = '09:00', end = '12:00') =>
      (
        await send('post', '/api/schedule/extra-windows', seeded.provider, '', { date, start, end }).expect(201)
      ).body as { id: string };
    const remove = (id: string, user: User, query = '') => send('delete', `/api/schedule/extra-windows/${id}`, user, query);
    const extraExists = (id: string) => dataSource.manager.exists(ExtraWindowEntity, { where: { id } });

    it('refuses while a future booking is inside it, with the list', async () => {
      const window = await extraWindow(a, friday);
      const booking = await insertAppointment(a, friday, 600, 660);

      const response = await remove(window.id, a.provider).expect(409);

      const body = response.body as ShrinkBlockedResponse;
      expect(body.appointments).toEqual([
        {
          id: booking.id,
          date: friday,
          start: '10:00',
          end: '11:00',
          client: { id: a.client.id, name: `${a.client.firstName} ${a.client.lastName}` },
          meetingType: { id: a.meetingType.id, name: 'פגישה רגילה' },
          recurringRuleId: null,
        },
      ]);
      expect(await extraExists(window.id)).toBe(true);
      expect((await reload(booking.id)).status).toBe('BOOKED');
    });

    it('deletes one with no booking inside, even when a cancelled one was', async () => {
      const window = await extraWindow(a, friday);
      await insertAppointment(a, friday, 600, 660, { status: 'CANCELLED' });

      await remove(window.id, a.provider).expect(204);

      expect(await extraExists(window.id)).toBe(false);
    });

    it('never lets a past booking block', async () => {
      const row = await dataSource.manager.save(
        dataSource.manager.create(ExtraWindowEntity, {
          providerId: a.provider.id,
          date: pastDay,
          startTime: '09:00',
          endTime: '12:00',
        }),
      );
      await insertAppointment(a, pastDay, 600, 660);

      await remove(row.id, a.provider).expect(204);
    });

    it('is isolated per Provider', async () => {
      const window = await extraWindow(a, friday);
      const booking = await insertAppointment(a, friday, 600, 660);
      await insertAppointment(b, friday, 600, 660);

      await remove(window.id, b.provider).expect(404);
      expect(await extraExists(window.id)).toBe(true);

      const response = await remove(window.id, a.provider).expect(409);
      expect((response.body as ShrinkBlockedResponse).appointments.map((item) => item.id)).toEqual([booking.id]);

      // Another Provider's booking on that date does not block an empty extra window.
      const empty = await extraWindow(b, addDays(friday, 7));
      await insertAppointment(a, addDays(friday, 7), 600, 660);
      await remove(empty.id, b.provider).expect(204);
    });
  });
});
