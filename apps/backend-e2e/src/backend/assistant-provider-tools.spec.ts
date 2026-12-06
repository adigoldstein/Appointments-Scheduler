import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { addDays, weekdayOf } from '@app/shared/types';
import { ModelClient } from '../../../backend/src/assistant/model-client';
import { fromIsraelTime, israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { AppointmentEventEntity } from '../../../backend/src/scheduling/entities/appointment-event.entity';
import { RecurringAppointmentEntity } from '../../../backend/src/scheduling/entities/recurring-appointment.entity';
import { FakeModelClient, text, toolUse } from '../support/fake-model';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const MESSAGES = '/api/assistant/messages';
// Every day, all day, so the Provider's own schedule is open whatever the time of day.
const ALL_DAY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:00' }));
const SCRIPTED_REPLY = 'הכנתי את זה.';

/** The Provider's tools (phase B1 reads, phase B2 proposals) against the real services and database, with a scripted model. */
describe('Assistant, Provider tools (B1 and B2)', () => {
  const today = israelNow().today;
  const day = addDays(today, 3);
  const fake = new FakeModelClient();
  let app: INestApplication;
  let dataSource: DataSource;
  let seed: SeedRegistry;
  let p: SeededProvider;

  beforeAll(async () => {
    app = await createTestApp((builder) => builder.overrideProvider(ModelClient).useValue(fake));
    dataSource = app.get(DataSource);
    seed = new SeedRegistry(dataSource);
  });

  beforeEach(async () => {
    fake.requests = [];
    fake.script = () => text('שלום');
    // One Provider with one client: the client's label is "לקוח 1" in every request.
    p = await seed.provider({ weeklyWindows: ALL_DAY, openUntil: addDays(today, 14) });
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const clientName = () => `${p.client.firstName} ${p.client.lastName}`;
  const auth = (req: request.Test, token = seed.token(p.provider)) => req.set('Authorization', `Bearer ${token}`);
  const ask = (message: string) => auth(request(app.getHttpServer()).post(MESSAGES).send({ messages: [{ role: 'user', text: message }] }));
  const confirm = (actionId: string, token?: string) =>
    auth(request(app.getHttpServer()).post(`/api/assistant/actions/${actionId}/confirm`), token);
  const discard = (actionId: string) => auth(request(app.getHttpServer()).post(`/api/assistant/actions/${actionId}/discard`));
  /** The result of the n-th tool call of the conversation, read from the model's last request. */
  const toolContent = (index: number) => JSON.parse(fake.toolResults()[index].content) as Record<string, unknown>;
  const bookAt = (date: string, minutes: number) =>
    dataSource.manager.save(
      dataSource.manager.create(AppointmentEntity, {
        providerId: p.provider.id,
        clientId: p.client.id,
        meetingTypeId: p.meetingType.id,
        startsAt: fromIsraelTime(date, minutes),
        endsAt: fromIsraelTime(date, minutes + 60),
        status: 'BOOKED',
        createdBy: p.client.id,
      }),
    );
  const bookedCount = () => dataSource.manager.count(AppointmentEntity, { where: { providerId: p.provider.id, status: 'BOOKED' } });

  describe('read tools', () => {
    it('get_week shows the day with its appointment by label: no client name, and a series flag', async () => {
      await bookAt(day, 10 * 60);
      fake.script = (_request, call) => (call === 1 ? toolUse('get_week', { from: day, to: day }) : text(SCRIPTED_REPLY));

      await ask('מה השבוע שלי?').expect(200);

      const result = toolContent(0);
      const dayRow = (result.days as Array<{ date: string; appointments: Array<Record<string, unknown>> }>).find((d) => d.date === day);
      expect(dayRow?.appointments).toHaveLength(1);
      expect(dayRow?.appointments[0]).toMatchObject({ client: 'לקוח 1', meetingType: p.meetingType.name, start: '10:00', series: false });
      expect(JSON.stringify(result)).not.toContain(p.client.lastName);
    });

    it('a reply never shows a client or appointment label: the client is named and the appointment is described', async () => {
      await bookAt(day, 10 * 60);
      // The model echoes the labels it was given (a model that writes "תור N" or "לקוח N" by mistake).
      fake.script = (_request, call) => {
        if (call === 1) {
          return toolUse('get_week', { from: day, to: day });
        }
        if (call === 2) {
          const dayRow = (toolContent(0).days as Array<{ date: string; appointments: Array<{ label: string; client: string }> }>).find(
            (d) => d.date === day,
          );
          const appointment = dayRow?.appointments[0] as { label: string; client: string };
          return text(`התור ${appointment.label} של ${appointment.client} נמצא ביום ${day}`);
        }
        return text(SCRIPTED_REPLY);
      };

      const response = await ask('מה השבוע שלי?').expect(200);

      const reply = response.body.reply as string;
      // Whole words only: "לקוח 1" inside a real name (which has an id after the number) is not a label.
      expect(reply).not.toMatch(/(?<![\p{L}\p{N}])תור 1(?![\p{L}\p{N}])/u);
      expect(reply).not.toMatch(/(?<![\p{L}\p{N}])לקוח 1(?![\p{L}\p{N}])/u);
      expect(reply).toContain(clientName());
    });

    it('list_meeting_types then find_gaps: free start times for that type on the day', async () => {
      fake.script = (_request, call) => {
        if (call === 1) {
          return toolUse('list_meeting_types', {});
        }
        if (call === 2) {
          const label = (toolContent(0).meetingTypes as Array<{ label: string }>)[0].label;
          return toolUse('find_gaps', { from: day, to: day, meetingType: label });
        }
        return text(SCRIPTED_REPLY);
      };

      await ask('מתי פנוי לי?').expect(200);

      const days = (toolContent(1).days as Array<{ date: string; starts: string[] }>) ?? [];
      expect(days.find((d) => d.date === day)?.starts.length).toBeGreaterThan(0);
    });

    it('list_clients returns labels only, never the names', async () => {
      fake.script = (_request, call) => (call === 1 ? toolUse('list_clients', {}) : text(SCRIPTED_REPLY));

      await ask('מי הלקוחות שלי?').expect(200);

      const result = toolContent(0);
      expect(result).toEqual({ clients: [{ label: 'לקוח 1' }] });
      expect(JSON.stringify(result)).not.toContain(p.client.lastName);
    });

    it('preview_series and list_series: the preview saves nothing and no series exists afterwards', async () => {
      fake.script = (_request, call) => {
        if (call === 1) {
          return toolUse('list_clients', {});
        }
        if (call === 2) {
          return toolUse('list_meeting_types', {});
        }
        if (call === 3) {
          const client = (toolContent(0).clients as Array<{ label: string }>)[0].label;
          const meetingType = (toolContent(1).meetingTypes as Array<{ label: string }>)[0].label;
          return toolUse('preview_series', {
            client,
            meetingType,
            weekday: weekdayOf(day),
            startTime: '15:00',
            startDate: day,
          });
        }
        if (call === 4) {
          return toolUse('list_series', {});
        }
        return text(SCRIPTED_REPLY);
      };

      await ask('מה יקרה אם אקבע סדרה?').expect(200);

      expect(Array.isArray(toolContent(2).dates)).toBe(true);
      expect(toolContent(3).series).toEqual([]);
      const series = await dataSource.manager.count(RecurringAppointmentEntity, { where: { providerId: p.provider.id } });
      expect(series).toBe(0);
    });
  });

  describe('proposals, confirmed by the Provider', () => {
    /** The model lists the clients and the types, then proposes a booking at 10:00 on `day`. */
    const scriptBookingProposal = (client = 'לקוח 1') => {
      fake.script = (_request, call) => {
        if (call === 1) {
          return toolUse('list_clients', {});
        }
        if (call === 2) {
          return toolUse('list_meeting_types', {});
        }
        if (call === 3) {
          const meetingType = (toolContent(1).meetingTypes as Array<{ label: string }>)[0].label;
          return toolUse('propose_booking', { client, meetingType, date: day, start: '10:00' });
        }
        return text(SCRIPTED_REPLY);
      };
    };

    it('propose_booking shows the client by name in the card, and confirm books it as the Provider', async () => {
      scriptBookingProposal();

      const response = await ask('תקבע תור לקוח 1 ב-10:00').expect(200);

      expect(response.body.pendingActions).toHaveLength(1);
      expect(response.body.pendingActions[0]).toMatchObject({ kind: 'booking', date: day, start: '10:00', client: clientName() });
      expect(await bookedCount()).toBe(0);

      const booked = await confirm(response.body.pendingActions[0].actionId).expect(201);

      expect(booked.body.status).toBe('booked');
      expect(await bookedCount()).toBe(1);
      const events = await dataSource.manager.find(AppointmentEventEntity, {
        where: { appointmentId: booked.body.appointment.id },
        order: { createdAt: 'ASC' },
      });
      expect(events[0].actorId).toBe(p.provider.id);
    });

    it('refuses a client label the request never issued: a tool error and no pending action', async () => {
      scriptBookingProposal('לקוח 99');

      const response = await ask('תקבע תור ללקוח 99').expect(200);

      expect(response.body.pendingActions).toEqual([]);
      // The third tool call is the proposal: its result is the refusal.
      expect(fake.toolResults()[2].is_error).toBe(true);
      expect(await bookedCount()).toBe(0);
    });

    it('discard: nothing is booked, and the action cannot be confirmed afterwards', async () => {
      scriptBookingProposal();
      const response = await ask('תקבע תור').expect(200);
      const actionId = response.body.pendingActions[0].actionId;

      await discard(actionId).expect(200);

      await confirm(actionId).expect(410);
      expect(await bookedCount()).toBe(0);
    });

    it('propose_cancel names the client, and confirm cancels it for the Provider (no cancellation window)', async () => {
      const appointment = await bookAt(day, 10 * 60);
      fake.script = (_request, call) => {
        if (call === 1) {
          return toolUse('get_week', { from: day, to: day });
        }
        if (call === 2) {
          const label = (toolContent(0).days as Array<{ date: string; appointments: Array<{ label: string }> }>)
            .find((d) => d.date === day)?.appointments[0].label as string;
          return toolUse('propose_cancel', { appointment: label });
        }
        return text(SCRIPTED_REPLY);
      };

      const response = await ask('בטל את התור של היום').expect(200);

      expect(response.body.pendingActions[0]).toMatchObject({ kind: 'cancel', date: day, start: '10:00', client: clientName() });
      await confirm(response.body.pendingActions[0].actionId).expect(200);
      const row = await dataSource.manager.findOneByOrFail(AppointmentEntity, { id: appointment.id });
      expect(row.status).toBe('CANCELLED');
    });

    it('confirm by another Provider is 404: a proposal belongs to the Provider who made it', async () => {
      scriptBookingProposal();
      const response = await ask('תקבע תור').expect(200);
      const other = await seed.provider({ weeklyWindows: ALL_DAY, openUntil: addDays(today, 14) });

      await confirm(response.body.pendingActions[0].actionId, seed.token(other.provider)).expect(404);
      expect(await bookedCount()).toBe(0);
    });
  });
});
