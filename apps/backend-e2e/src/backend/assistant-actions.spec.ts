import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Role, addDays } from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { DEFAULT_ASSISTANT_DAILY_LIMIT } from '../../../backend/src/config/assistant-limits.constants';
import { ModelClient } from '../../../backend/src/assistant/model-client';
import { TOOL_FIRST_RULE, clientSystemPrompt } from '../../../backend/src/assistant/assistant-prompt';
import { PENDING_ACTION_TTL } from '../../../backend/src/assistant/pending-action.store';
import { AssistantEventEntity } from '../../../backend/src/assistant/entities/assistant-event.entity';
import { AssistantFeedbackEntity } from '../../../backend/src/assistant/entities/assistant-feedback.entity';
import { AssistantTraceEntity } from '../../../backend/src/assistant/entities/assistant-trace.entity';
import { fromIsraelTime, israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { AppointmentEventEntity } from '../../../backend/src/scheduling/entities/appointment-event.entity';
import { ClientMeetingTypeEntity } from '../../../backend/src/scheduling/entities/client-meeting-type.entity';
import { FakeModelClient, text, toolUse } from '../support/fake-model';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const MESSAGES = '/api/assistant/messages';
const MINUTE = 60_000;
const WINDOW_MINUTES = 300;
// Every day, all day, so the tests are valid at any time of day.
const ALL_DAY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:00' }));
const SCRIPTED_REPLY = 'הכנתי הצעה. לחץ על "אישור" כדי לקבוע.';

/** The Client's chat flow against the real services and database, with a scripted model (no network). */
function describeActions(title: string, ttlMs: number | undefined, tests: (ctx: ActionsContext) => void) {
  describe(title, () => {
    const today = israelNow().today;
    const day = addDays(today, 3);
    const fake = new FakeModelClient();
    const ctx = { today, day, fake } as ActionsContext;

    beforeAll(async () => {
      ctx.app = await createTestApp((builder) => {
        const configured = builder.overrideProvider(ModelClient).useValue(fake);
        return ttlMs === undefined ? configured : configured.overrideProvider(PENDING_ACTION_TTL).useValue(ttlMs);
      });
      ctx.dataSource = ctx.app.get(DataSource);
      ctx.seed = new SeedRegistry(ctx.dataSource);
    });

    beforeEach(async () => {
      fake.requests = [];
      fake.script = () => text('שלום');
      ctx.a = await ctx.seed.provider({
        weeklyWindows: ALL_DAY,
        openUntil: addDays(today, 14),
        cancellationWindowMinutes: WINDOW_MINUTES,
      });
      ctx.b = await ctx.seed.provider({ weeklyWindows: ALL_DAY, openUntil: addDays(today, 14) });
      ctx.otherClient = await ctx.seed.user(Role.CLIENT, ctx.a.provider.id);
      ctx.admin = await ctx.seed.user(Role.ADMIN);
      for (const client of [ctx.a.client, ctx.otherClient]) {
        await ctx.dataSource.manager.save(
          ctx.dataSource.manager.create(ClientMeetingTypeEntity, { clientId: client.id, meetingTypeId: ctx.a.meetingType.id }),
        );
      }
    });

    afterEach(async () => {
      await ctx.seed.cleanUp();
    });

    afterAll(async () => {
      await ctx.app.close();
    });

    tests(ctx);
  });
}

interface ActionsContext {
  app: INestApplication;
  dataSource: DataSource;
  seed: SeedRegistry;
  fake: FakeModelClient;
  today: string;
  day: string;
  a: SeededProvider;
  b: SeededProvider;
  otherClient: User;
  admin: User;
}

/** Helpers that need the live context. */
function helpers(ctx: ActionsContext) {
  const auth = (req: request.Test, user?: User) => (user ? req.set('Authorization', `Bearer ${ctx.seed.token(user)}`) : req);
  const chat = (user?: User) =>
    auth(request(ctx.app.getHttpServer()).post(MESSAGES).send({ messages: [{ role: 'user', text: 'בקשה' }] }), user);
  const confirm = (actionId: string, user?: User) =>
    auth(request(ctx.app.getHttpServer()).post(`/api/assistant/actions/${actionId}/confirm`), user);
  const discard = (actionId: string, user?: User) =>
    auth(request(ctx.app.getHttpServer()).post(`/api/assistant/actions/${actionId}/discard`), user);
  const count = (provider: User) => ctx.dataSource.manager.count(AppointmentEntity, { where: { providerId: provider.id } });
  const events = (appointmentId: string) =>
    ctx.dataSource.manager.find(AppointmentEventEntity, { where: { appointmentId }, order: { createdAt: 'ASC' } });
  const insertAt = (client: User, startsAt: Date, seeded: SeededProvider = ctx.a) =>
    ctx.dataSource.manager.save(
      ctx.dataSource.manager.create(AppointmentEntity, {
        providerId: seeded.provider.id,
        clientId: client.id,
        meetingTypeId: seeded.meetingType.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 60 * MINUTE),
        status: 'BOOKED',
        createdBy: client.id,
      }),
    );
  const toolContent = (index: number) => JSON.parse(ctx.fake.toolResults()[index].content) as Record<string, unknown>;

  /** The model lists the types, proposes a booking at `start` on `date`, then answers in text. */
  const scriptBookingProposal = (start = '10:00', date = ctx.day) => {
    ctx.fake.script = (_request, call) => {
      if (call === 1) {
        return toolUse('list_meeting_types', {});
      }

      if (call === 2) {
        const label = (toolContent(0).meetingTypes as Array<{ label: string }>)[0].label;
        return toolUse('propose_booking', { meetingType: label, date, start });
      }

      return text(SCRIPTED_REPLY);
    };
  };
  /** The model lists the appointments, proposes to cancel the first, then answers in text. */
  const scriptCancelProposal = () => {
    ctx.fake.script = (_request, call) => {
      if (call === 1) {
        return toolUse('list_my_appointments', { scope: 'upcoming' });
      }

      if (call === 2) {
        const label = (toolContent(0).appointments as Array<{ label: string }>)[0].label;
        return toolUse('propose_cancel', { appointment: label });
      }

      return text(SCRIPTED_REPLY);
    };
  };

  return { auth, chat, confirm, discard, count, events, insertAt, toolContent, scriptBookingProposal, scriptCancelProposal };
}

describeActions('Assistant pending actions (step A2)', undefined, (ctx) => {
  const h = helpers(ctx);
  const MISSING_ID = '00000000-0000-4000-8000-000000000000';

  describe('booking', () => {
    it('does NOT book from the chat message: it only returns a pending action and the scripted reply', async () => {
      h.scriptBookingProposal();

      const res = await h.chat(ctx.a.client).expect(200);

      expect(res.body.reply).toBe(SCRIPTED_REPLY);
      expect(res.body.pendingActions).toEqual([
        {
          actionId: expect.any(String),
          kind: 'booking',
          date: ctx.day,
          start: '10:00',
          meetingType: ctx.a.meetingType.name,
          otherDetails: { weekday: expect.any(String), end: '11:00', lengthMinutes: 60 },
        },
      ]);
      // The server added no claim of its own: only the scripted reply and the cards.
      expect(Object.keys(res.body).sort()).toEqual(['pendingActions', 'reply', 'requestId']);
      expect(await h.count(ctx.a.provider)).toBe(0);
      expect(h.toolContent(1)).toMatchObject({ status: 'awaiting_user_confirmation', kind: 'booking' });
    });

    it('writes one trace for the request, and its log rows and its confirm row carry the same ids', async () => {
      h.scriptBookingProposal();
      const conversationId = '11111111-1111-4111-8111-111111111111';

      const res = await request(ctx.app.getHttpServer())
        .post(MESSAGES)
        .set('Authorization', `Bearer ${ctx.seed.token(ctx.a.client)}`)
        .send({ messages: [{ role: 'user', text: 'בקשה' }], conversationId })
        .expect(200);
      const { requestId } = res.body as { requestId: string };
      const { actionId } = res.body.pendingActions[0] as { actionId: string };
      await h.confirm(actionId, ctx.a.client).expect(201);

      const trace = await ctx.dataSource.manager.findOneByOrFail(AssistantTraceEntity, { requestId });
      expect(trace).toMatchObject({
        userId: ctx.a.client.id,
        role: Role.CLIENT,
        conversationId,
        outcome: 'ok',
        reply: SCRIPTED_REPLY,
        messages: [{ role: 'user', text: 'בקשה' }],
      });
      expect(trace.promptHash).toMatch(/^[0-9a-f]{64}$/);
      // Three model calls: list the types, propose, answer. The proposal is in the second round.
      expect(trace.rounds.map((round) => round.toolCalls.map((call) => call.name))).toEqual([
        ['list_meeting_types'],
        ['propose_booking'],
        [],
      ]);
      expect(trace.rounds[1].toolCalls[0]).toMatchObject({ outcome: 'ok', input: { date: ctx.day, start: '10:00' } });
      expect(trace.labels['סוג פגישה 1']).toMatchObject({ kind: 'meetingType', id: ctx.a.meetingType.id });

      const rows = await ctx.dataSource.manager.find(AssistantEventEntity, { where: { requestId } });
      const kinds = rows.map((row) => row.kind).sort();
      expect(kinds).toEqual(['confirm', 'model_call', 'model_call', 'model_call', 'request', 'tool_call', 'tool_call']);
      expect(rows.every((row) => row.conversationId === conversationId)).toBe(true);
      expect(rows.find((row) => row.kind === 'confirm')).toMatchObject({ actionId, outcome: 'booked' });
    });

    it('refuses a chat id that is not a UUID', async () => {
      await request(ctx.app.getHttpServer())
        .post(MESSAGES)
        .set('Authorization', `Bearer ${ctx.seed.token(ctx.a.client)}`)
        .send({ messages: [{ role: 'user', text: 'בקשה' }], conversationId: 'not-a-uuid' })
        .expect(400);
    });

    it('confirm books it: 201, the BOOKED event actor is the Client, and the time is taken', async () => {
      h.scriptBookingProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];

      const res = await h.confirm(actionId, ctx.a.client).expect(201);

      expect(res.body).toMatchObject({
        status: 'booked',
        appointment: { date: ctx.day, start: '10:00', end: '11:00', meetingType: { id: ctx.a.meetingType.id } },
      });
      expect(await h.count(ctx.a.provider)).toBe(1);
      const events = await h.events(res.body.appointment.id);
      expect(events.map((event) => event.kind)).toEqual(['BOOKED']);
      expect(events[0].actorId).toBe(ctx.a.client.id);
    });

    it('answers 410 when the same action is confirmed twice, and books once', async () => {
      h.scriptBookingProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];

      await h.confirm(actionId, ctx.a.client).expect(201);
      const second = await h.confirm(actionId, ctx.a.client).expect(410);

      expect(second.body).toMatchObject({ reason: 'used' });
      expect(await h.count(ctx.a.provider)).toBe(1);
    });

    it('refuses by the real rules when the slot became taken: 409, says the action was not used, and it can still be confirmed', async () => {
      h.scriptBookingProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];
      const clash = await h.insertAt(ctx.otherClient, fromIsraelTime(ctx.day, 10 * 60));

      const refused = await h.confirm(actionId, ctx.a.client).expect(409);

      expect(refused.body).toMatchObject({ reason: 'taken', actionUsed: false, message: 'That time is already taken' });
      expect(await h.count(ctx.a.provider)).toBe(1);

      // The action was not consumed: once the time is free again, the same click works.
      await ctx.dataSource.manager.update(AppointmentEntity, { id: clash.id }, { status: 'CANCELLED' });
      await h.confirm(actionId, ctx.a.client).expect(201);
      await h.confirm(actionId, ctx.a.client).expect(410);
    });

    it('refuses a proposal for a taken time at proposal time: a tool error and no pending action', async () => {
      await h.insertAt(ctx.otherClient, fromIsraelTime(ctx.day, 10 * 60));
      h.scriptBookingProposal();

      const res = await h.chat(ctx.a.client).expect(200);

      expect(res.body.pendingActions).toEqual([]);
      expect(ctx.fake.toolResults()[1].is_error).toBe(true);
      expect(ctx.fake.toolResults()[1].content).toBe('That time is already taken');
    });

    it('refuses a date that is not open (beyond "open until") at proposal time', async () => {
      h.scriptBookingProposal('10:00', addDays(ctx.today, 20));

      const res = await h.chat(ctx.a.client).expect(200);

      expect(res.body.pendingActions).toEqual([]);
      expect(ctx.fake.toolResults()[1].is_error).toBe(true);
      expect(ctx.fake.toolResults()[1].content).toBe('Clients can only book dates that are open');
    });

    it('refuses a meeting-type label the request never issued, and a bad time format, with no pending action', async () => {
      for (const input of [
        { meetingType: 'סוג פגישה 5', date: ctx.day, start: '10:00' },
        { meetingType: 'סוג פגישה 1', date: ctx.day, start: '25:99' },
        { meetingType: 'סוג פגישה 1', date: ctx.day, start: '10:00', clientId: ctx.otherClient.id },
      ]) {
        ctx.fake.requests = [];
        ctx.fake.script = (_request, call) => (call === 1 ? toolUse('propose_booking', input) : text('לא הצלחתי'));

        const res = await h.chat(ctx.a.client).expect(200);

        expect(res.body.pendingActions).toEqual([]);
        expect(ctx.fake.toolResults()[0].is_error).toBe(true);
      }
    });
  });

  describe('cancellation', () => {
    it('proposes a cancel without cancelling, and confirm cancels: 200 JSON, CANCELLED row and event by the Client', async () => {
      const row = await h.insertAt(ctx.a.client, fromIsraelTime(ctx.day, 10 * 60));
      h.scriptCancelProposal();

      const res = await h.chat(ctx.a.client).expect(200);

      expect(res.body.pendingActions).toEqual([
        {
          actionId: expect.any(String),
          kind: 'cancel',
          date: ctx.day,
          start: '10:00',
          meetingType: ctx.a.meetingType.name,
          otherDetails: { weekday: expect.any(String), end: '11:00', lengthMinutes: 60 },
        },
      ]);
      expect((await ctx.dataSource.manager.findOneByOrFail(AppointmentEntity, { id: row.id })).status).toBe('BOOKED');
      expect(await h.events(row.id)).toHaveLength(0);

      const done = await h.confirm(res.body.pendingActions[0].actionId, ctx.a.client).expect(200);

      expect(done.body).toEqual({ status: 'cancelled' });
      expect((await ctx.dataSource.manager.findOneByOrFail(AppointmentEntity, { id: row.id })).status).toBe('CANCELLED');
      const events = await h.events(row.id);
      expect(events.map((event) => event.kind)).toEqual(['CANCELLED']);
      expect(events[0].actorId).toBe(ctx.a.client.id);
    });

    it('refuses a cancel inside the cancellation window at proposal time: tool error, no pending action, nothing changed', async () => {
      const row = await h.insertAt(ctx.a.client, new Date(Date.now() + 60 * MINUTE));
      h.scriptCancelProposal();

      const res = await h.chat(ctx.a.client).expect(200);

      expect(res.body.pendingActions).toEqual([]);
      expect(ctx.fake.toolResults()[1].is_error).toBe(true);
      expect(ctx.fake.toolResults()[1].content).toBe('Clients cannot cancel within the cancellation window');
      expect((await ctx.dataSource.manager.findOneByOrFail(AppointmentEntity, { id: row.id })).status).toBe('BOOKED');
    });

    it('accepts labels only: a label never issued, or a real appointment id, is refused with no pending action', async () => {
      const row = await h.insertAt(ctx.a.client, fromIsraelTime(ctx.day, 10 * 60));

      for (const appointment of ['תור 1', row.id]) {
        ctx.fake.requests = [];
        ctx.fake.script = (_request, call) => (call === 1 ? toolUse('propose_cancel', { appointment }) : text('לא הצלחתי'));

        const res = await h.chat(ctx.a.client).expect(200);

        expect(res.body.pendingActions).toEqual([]);
        expect(ctx.fake.toolResults()[0].is_error).toBe(true);
      }
    });

    it('confirm re-checks the rules: a cancel that became too late is refused with 409 and the action is not used', async () => {
      const row = await h.insertAt(ctx.a.client, fromIsraelTime(ctx.day, 10 * 60));
      h.scriptCancelProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];
      // The appointment is moved inside the window after the proposal.
      await ctx.dataSource.manager.update(
        AppointmentEntity,
        { id: row.id },
        { startsAt: new Date(Date.now() + 60 * MINUTE), endsAt: new Date(Date.now() + 120 * MINUTE) },
      );

      const res = await h.confirm(actionId, ctx.a.client).expect(409);

      expect(res.body).toMatchObject({ reason: 'too_late', actionUsed: false });
      expect((await ctx.dataSource.manager.findOneByOrFail(AppointmentEntity, { id: row.id })).status).toBe('BOOKED');
    });
  });

  describe('ownership and access', () => {
    it("answers another client's action id with the same 404 body as an unknown id, and leaves the action usable", async () => {
      h.scriptBookingProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];

      const unknown = await h.confirm(MISSING_ID, ctx.otherClient).expect(404);
      const foreign = await h.confirm(actionId, ctx.otherClient).expect(404);
      const foreignDiscard = await h.discard(actionId, ctx.otherClient).expect(404);
      const unknownDiscard = await h.discard(MISSING_ID, ctx.otherClient).expect(404);

      expect(foreign.body).toEqual(unknown.body);
      expect(foreignDiscard.body).toEqual(unknownDiscard.body);
      expect(await h.count(ctx.a.provider)).toBe(0);
      await h.confirm(actionId, ctx.a.client).expect(201);
    });

    it('gives an Admin 403, another Provider 404 (not theirs) and no token 401 on confirm and discard, and writes nothing', async () => {
      h.scriptBookingProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];

      for (const call of [h.confirm, h.discard]) {
        // Providers may confirm their own proposals now; a Client's proposal is "not found" to them.
        await call(actionId, ctx.a.provider).expect(404);
        await call(actionId, ctx.admin).expect(403);
        await call(actionId).expect(401);
      }

      expect(await h.count(ctx.a.provider)).toBe(0);
      await h.confirm(actionId, ctx.a.client).expect(201);
    });
  });

  describe('discard', () => {
    it('discards an own action: 200, then confirm and discard answer 410, and nothing is booked', async () => {
      h.scriptBookingProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];

      const res = await h.discard(actionId, ctx.a.client).expect(200);

      expect(res.body).toEqual({ status: 'discarded' });
      expect((await h.confirm(actionId, ctx.a.client).expect(410)).body).toMatchObject({ reason: 'discarded' });
      await h.discard(actionId, ctx.a.client).expect(410);
      expect(await h.count(ctx.a.provider)).toBe(0);
    });
  });

  describe('confirmed outcomes reach the next model call', () => {
    const NEXT = 'יכול לבטל אותו?';
    const second = (user: User) =>
      h.auth(
        request(ctx.app.getHttpServer())
          .post(MESSAGES)
          .send({
            messages: [
              { role: 'user', text: 'בקשה' },
              { role: 'assistant', text: SCRIPTED_REPLY },
              { role: 'user', text: NEXT },
            ],
          }),
        user,
      );
    /** The model lists the appointments, then answers from the list result only. */
    const scriptListThenAnswer = () => {
      ctx.fake.script = (_request, call) =>
        call === 1
          ? toolUse('list_my_appointments', { scope: 'upcoming' })
          : text(`יש לך ${(h.toolContent(0).appointments as unknown[]).length} תורים`);
    };

    it('after a confirmed booking the next call carries the outcome block, and the model lists the appointment before it answers', async () => {
      h.scriptBookingProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];
      await h.confirm(actionId, ctx.a.client).expect(201);
      ctx.fake.requests = [];
      scriptListThenAnswer();

      const res = await second(ctx.a.client).expect(200);

      const block = `[עדכון מערכת: התור ${ctx.a.meetingType.name} בתאריך ${ctx.day} בשעה 10:00 נקבע בהצלחה`;
      expect(ctx.fake.requests[0].system).toContain(block);
      expect(ctx.fake.requests[0].system).toContain('עדכוני מערכת (עובדות');
      // The tool ran before the reply, and the reply comes from its result (one appointment), not from memory.
      expect(ctx.fake.requests).toHaveLength(2);
      expect(ctx.fake.toolResults()).toHaveLength(1);
      expect(h.toolContent(0).appointments).toHaveLength(1);
      expect(res.body.reply).toBe('יש לך 1 תורים');
      expect(res.body.reply).not.toContain('לא נקבע');
      expect(res.body.reply).not.toContain('אין');
    });

    it('after a confirmed cancel the next call says it was cancelled, and the outcome is not shown to another user', async () => {
      await h.insertAt(ctx.a.client, fromIsraelTime(ctx.day, 10 * 60));
      h.scriptCancelProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];
      await h.confirm(actionId, ctx.a.client).expect(200);
      ctx.fake.requests = [];
      scriptListThenAnswer();

      await second(ctx.a.client).expect(200);
      expect(ctx.fake.requests[0].system).toContain(`התור ${ctx.a.meetingType.name} בתאריך ${ctx.day} בשעה 10:00 בוטל בהצלחה`);
      expect(h.toolContent(0).appointments).toHaveLength(0);

      ctx.fake.requests = [];
      await second(ctx.otherClient).expect(200);
      expect(ctx.fake.requests[0].system).not.toContain('[עדכון מערכת:');
    });

    it('reports a discarded proposal as a discard, and nothing when no click happened', async () => {
      h.scriptBookingProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];
      expect(ctx.fake.requests[0].system).not.toContain('[עדכון מערכת:');
      await h.discard(actionId, ctx.a.client).expect(200);
      ctx.fake.requests = [];
      ctx.fake.script = () => text('בסדר');

      await second(ctx.a.client).expect(200);

      expect(ctx.fake.requests[0].system).toContain('המשתמש דחה את ההצעה לקביעת התור');
      expect(ctx.fake.requests[0].system).toContain('לא בוצע שינוי');
    });

    it('puts the tool-first rule in the system prompt', async () => {
      ctx.fake.script = () => text('שלום');

      await h.chat(ctx.a.client).expect(200);

      expect(TOOL_FIRST_RULE).toContain('חובה לקרוא קודם לכלי המתאים');
      expect(ctx.fake.requests[0].system).toContain('חובה לקרוא קודם לכלי המתאים באותה תשובה');
      expect(ctx.fake.requests[0].system).toContain('list_my_appointments לתורים קיימים');
      expect(clientSystemPrompt('2026-12-02')).toContain(TOOL_FIRST_RULE);
    });
  });

  describe('daily limit', () => {
    it('does not charge confirm and discard to the chat limit, but still needs authentication', async () => {
      h.scriptBookingProposal();
      const { actionId } = (await h.chat(ctx.a.client)).body.pendingActions[0];
      ctx.fake.script = () => text('שלום');

      for (let call = 2; call <= DEFAULT_ASSISTANT_DAILY_LIMIT; call += 1) {
        await h.chat(ctx.a.client).expect(200);
      }

      await h.chat(ctx.a.client).expect(429);
      await h.confirm(actionId, ctx.a.client).expect(201);
      await h.discard(MISSING_ID, ctx.a.client).expect(404);
    });
  });
});

describeActions('Assistant pending actions: expiry (step A2)', 0, (ctx) => {
  const h = helpers(ctx);

  it('answers 410 for an expired action (an expiry of 0 injected, no sleeping) and books nothing', async () => {
    h.scriptBookingProposal();
    const res = await h.chat(ctx.a.client).expect(200);
    expect(res.body.pendingActions).toHaveLength(1);

    const confirmed = await h.confirm(res.body.pendingActions[0].actionId, ctx.a.client).expect(410);

    expect(confirmed.body).toMatchObject({ reason: 'expired' });
    expect(await h.count(ctx.a.provider)).toBe(0);
  });
});

describeActions('Assistant feedback (step 1c)', undefined, (ctx) => {
  const h = helpers(ctx);
  const rate = (requestId: string, body: object, user?: User) =>
    h.auth(request(ctx.app.getHttpServer()).put(`/api/assistant/feedback/${requestId}`).send(body), user);
  const rows = (requestId: string) => ctx.dataSource.manager.findBy(AssistantFeedbackEntity, { requestId });
  const reply = async (user: User = ctx.a.client) => (await h.chat(user).expect(200)).body.requestId as string;

  it('saves a like for the reply of the logged-in user', async () => {
    const requestId = await reply();

    const res = await rate(requestId, { rating: 'like' }, ctx.a.client).expect(200);

    expect(res.body).toEqual({ status: 'saved' });
    expect(await rows(requestId)).toEqual([
      expect.objectContaining({ userId: ctx.a.client.id, rating: 'like', reason: null, comment: null }),
    ]);
  });

  it('saves a dislike with a reason and a trimmed comment, and rating again replaces it (one row)', async () => {
    const requestId = await reply();

    await rate(requestId, { rating: 'dislike', reason: 'wrong_result', comment: '  ביקשתי יוני וקיבלתי יובל  ' }, ctx.a.client).expect(200);
    expect(await rows(requestId)).toEqual([
      expect.objectContaining({ rating: 'dislike', reason: 'wrong_result', comment: 'ביקשתי יוני וקיבלתי יובל' }),
    ]);

    await rate(requestId, { rating: 'like' }, ctx.a.client).expect(200);
    expect(await rows(requestId)).toEqual([expect.objectContaining({ rating: 'like', reason: null, comment: null })]);
  });

  it('stores an empty comment as null', async () => {
    const requestId = await reply();

    await rate(requestId, { rating: 'dislike', comment: '   ' }, ctx.a.client).expect(200);

    expect((await rows(requestId))[0].comment).toBeNull();
  });

  it('lets the Provider rate their own reply', async () => {
    const requestId = await reply(ctx.a.provider);

    await rate(requestId, { rating: 'dislike', reason: 'misunderstood' }, ctx.a.provider).expect(200);

    expect(await rows(requestId)).toEqual([expect.objectContaining({ userId: ctx.a.provider.id, rating: 'dislike' })]);
  });

  it("answers 404 for another user's reply and for an unknown one, the same way, and writes nothing", async () => {
    const requestId = await reply(ctx.a.client);

    const foreign = await rate(requestId, { rating: 'like' }, ctx.otherClient).expect(404);
    const unknown = await rate('00000000-0000-4000-8000-000000000000', { rating: 'like' }, ctx.a.client).expect(404);

    expect(foreign.body).toEqual(unknown.body);
    expect(await rows(requestId)).toEqual([]);
  });

  it.each([
    ['an unknown rating', { rating: 'meh' }],
    ['no rating', {}],
    ['a reason that is not offered', { rating: 'dislike', reason: 'boring' }],
    ['a reason with a like', { rating: 'like', reason: 'slow' }],
    ['a comment over 500 characters', { rating: 'dislike', comment: 'א'.repeat(501) }],
    ['a field that is not part of the request', { rating: 'like', userId: 'someone-else' }],
  ])('refuses %s with 400', async (_name, body) => {
    const requestId = await reply();

    await rate(requestId, body, ctx.a.client).expect(400);

    expect(await rows(requestId)).toEqual([]);
  });

  it('refuses a request id that is not a UUID with 400', async () => {
    await rate('not-a-uuid', { rating: 'like' }, ctx.a.client).expect(400);
  });

  it('is for the Client and the Provider only, with a token', async () => {
    const requestId = await reply();

    await rate(requestId, { rating: 'like' }).expect(401);
    await rate(requestId, { rating: 'like' }, ctx.admin).expect(403);
  });

  it('is not charged to the daily chat limit (no model call)', async () => {
    const requestId = await reply();
    const before = await ctx.dataSource.manager.countBy(AssistantEventEntity, { userId: ctx.a.client.id });

    await rate(requestId, { rating: 'like' }, ctx.a.client).expect(200);

    expect(await ctx.dataSource.manager.countBy(AssistantEventEntity, { userId: ctx.a.client.id })).toBe(before);
  });
});
