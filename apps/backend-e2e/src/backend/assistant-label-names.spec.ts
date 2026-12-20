import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Role, addDays, weekdayOf } from '@app/shared/types';
import { ModelClient } from '../../../backend/src/assistant/model-client';
import type { ModelRequest } from '../../../backend/src/assistant/assistant.types';
import { hebrewWeekday, shortDate } from '../../../backend/src/assistant/tools/client-tools';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { fromIsraelTime, israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { ClientMeetingTypeEntity } from '../../../backend/src/scheduling/entities/client-meeting-type.entity';
import { AppointmentEntity } from '../../../backend/src/scheduling/entities/appointment.entity';
import { FakeModelClient, text, toolUse } from '../support/fake-model';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

const MESSAGES = '/api/assistant/messages';
const ALL_DAY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:00' }));

/** Client names that are hard for the label swap: they look like labels, contain each other, or hold odd characters. */
const NASTY_NAMES: Array<[string, string]> = [
  ['לקוח 2', 'של עדי'],
  ['לקוח', 'של עדי'],
  ['לקוח', '1'],
  ['תור', '1'],
  ['יוני', 'כהן'],
  ['יוני', 'לוי'],
  ['דנה', '(VIP)'],
  ['A.B$', "O'Brien"],
  ['סוג', 'פגישה 1'],
];

interface NamedClient {
  user: User;
  name: string;
}

/** Every assistant tool that uses labels, with clients whose names try to break the name-label swap. */
describe('Assistant, labels with tricky client names (every tool)', () => {
  const today = israelNow().today;
  const day = addDays(today, 3);
  const otherDay = addDays(today, 4);
  const fake = new FakeModelClient();
  let app: INestApplication;
  let dataSource: DataSource;
  let seed: SeedRegistry;
  let p: SeededProvider;
  let clients: NamedClient[];

  beforeAll(async () => {
    app = await createTestApp((builder) => builder.overrideProvider(ModelClient).useValue(fake));
    dataSource = app.get(DataSource);
    seed = new SeedRegistry(dataSource);
  });

  beforeEach(async () => {
    fake.requests = [];
    fake.script = () => text('שלום');
    p = await seed.provider({ weeklyWindows: ALL_DAY, openUntil: addDays(today, 14) });
    clients = [];

    for (const [firstName, lastName] of NASTY_NAMES) {
      const user = await seed.user(Role.CLIENT, p.provider.id);
      await dataSource.manager.update(User, user.id, { firstName, lastName });
      clients.push({ user, name: `${firstName} ${lastName}` });
    }
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = (req: request.Test, user: User) => req.set('Authorization', `Bearer ${seed.token(user)}`);
  const ask = (user: User, message: string) =>
    auth(request(app.getHttpServer()).post(MESSAGES).send({ messages: [{ role: 'user', text: message }] }), user);
  const confirm = (user: User, actionId: string) =>
    auth(request(app.getHttpServer()).post(`/api/assistant/actions/${actionId}/confirm`), user);
  const post = (user: User, path: string, payload: object) => auth(request(app.getHttpServer()).post(path).send(payload), user);
  const toolContent = (index: number) => JSON.parse(fake.toolResults()[index].content) as Record<string, unknown>;
  const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

  /** The text of the user's (first) message as the model received it: labels in place of names. */
  const userTextSeenByModel = (modelRequest: ModelRequest): string => {
    const content = modelRequest.messages[0].content;
    return typeof content === 'string' ? content : '';
  };

  const book = (clientId: string, date: string, minutes: number) =>
    dataSource.manager.save(
      dataSource.manager.create(AppointmentEntity, {
        providerId: p.provider.id,
        clientId,
        meetingTypeId: p.meetingType.id,
        startsAt: fromIsraelTime(date, minutes),
        endsAt: fromIsraelTime(date, minutes + 60),
        status: 'BOOKED',
        createdBy: clientId,
      }),
    );

  describe('Provider reads', () => {
    it('list_clients and the model requests hold labels only: no client name reaches the model', async () => {
      fake.script = (_request, call) => (call === 1 ? toolUse('list_clients', {}) : text('בוצע'));

      await ask(p.provider, 'מי הלקוחות שלי?').expect(200);

      const labels = (toolContent(0).clients as Array<{ label: string }>).map((client) => client.label);
      expect(labels.length).toBeGreaterThanOrEqual(NASTY_NAMES.length);
      const seen = JSON.stringify(fake.requests);
      for (const { name } of clients) {
        // A name that is itself label-like text ("לקוח 1") may legitimately appear as a label.
        if (!/^(לקוח|תור|סוג פגישה)( \d+)?$/.test(name) && !/^(לקוח|תור|סוג) \d+$/.test(name)) {
          expect(seen).not.toContain(name);
        }
      }
    });

    it('get_week: each appointment reply shows its own client and description, never another one or a label', async () => {
      for (const [index, client] of clients.entries()) {
        await book(client.user.id, day, (8 + index) * 60);
      }
      fake.script = (_request, call) => {
        if (call === 1) {
          return toolUse('get_week', { from: day, to: day });
        }
        const rows = (toolContent(0).days as Array<{ date: string; appointments: Array<{ label: string; client: string }> }>).find(
          (d) => d.date === day,
        )?.appointments as Array<{ label: string; client: string }>;
        return text(rows.map((row) => `${row.label} של ${row.client}`).join(' | '));
      };

      const response = await ask(p.provider, 'מה השבוע שלי?').expect(200);

      const expected = clients.map(
        (client, index) =>
          `${client.name}, ${p.meetingType.name}, ${hebrewWeekday(day)} ${shortDate(day)} ${clock((8 + index) * 60)} של ${client.name}`,
      );
      expect(response.body.reply).toBe(expected.join(' | '));
    });

    it('list_series: each series shows its own client by name', async () => {
      for (const client of clients.slice(0, 4)) {
        await post(p.provider, '/api/schedule/recurring-appointments', {
          clientId: client.user.id,
          meetingTypeId: p.meetingType.id,
          weekday: weekdayOf(day),
          startTime: '15:00',
          startDate: day,
          endDate: day,
        }).expect(201);
      }
      fake.script = (_request, call) => {
        if (call === 1) {
          return toolUse('list_series', {});
        }
        return text((toolContent(0).series as Array<{ client: string }>).map((rule) => rule.client).join(' | '));
      };

      const response = await ask(p.provider, 'אילו סדרות יש לי?').expect(200);

      expect((response.body.reply as string).split(' | ').sort()).toEqual(clients.slice(0, 4).map((client) => client.name).sort());
    });

    it('preview_series resolves the label of every tricky client, and saves nothing', async () => {
      for (const client of clients) {
        fake.requests = [];
        fake.script = (modelRequest, call) => {
          if (call === 1) {
            return toolUse('list_meeting_types', {});
          }
          if (call === 2) {
            const label = /הסדרה של (.+) ביום/.exec(userTextSeenByModel(modelRequest))?.[1] ?? 'NOT-LABELLED';
            const meetingType = (toolContent(0).meetingTypes as Array<{ label: string }>)[0].label;
            return toolUse('preview_series', { client: label, meetingType, weekday: weekdayOf(day), startTime: '15:00', startDate: day });
          }
          return text('בוצע');
        };

        await ask(p.provider, `מה תהיה הסדרה של ${client.name} ביום`).expect(200);

        expect(toolContent(1)).toHaveProperty('dates');
        expect(toolContent(1)).not.toHaveProperty('error');
      }
    });
  });

  describe('meeting type labels', () => {
    it('a reply that shows a meeting type label shows its name instead, for the Provider and for a Client', async () => {
      const echoTypes = (_modelRequest: ModelRequest, call: number) => {
        if (call === 1) {
          return toolUse('list_meeting_types', {});
        }
        const types = toolContent(0).meetingTypes as Array<{ label: string; lengthMinutes: number }>;
        return text(types.map((type) => `${type.label} (${type.lengthMinutes})`).join(' | '));
      };
      fake.script = echoTypes;

      const asProvider = await ask(p.provider, 'אילו סוגי פגישה יש לי?').expect(200);
      expect(asProvider.body.reply).toBe(`${p.meetingType.name} (60)`);

      fake.requests = [];
      fake.script = echoTypes;
      await dataSource.manager.save(
        dataSource.manager.create(ClientMeetingTypeEntity, { clientId: clients[8].user.id, meetingTypeId: p.meetingType.id }),
      );
      const asClient = await ask(clients[8].user, 'אילו סוגי פגישה יש?').expect(200);
      expect(asClient.body.reply).toBe(`${p.meetingType.name} (60)`);
    });
  });

  describe('Provider proposals, confirmed by a click', () => {
    it('propose_booking for each tricky client: the card names that client and confirm books that client', async () => {
      for (const client of clients) {
        fake.requests = [];
        fake.script = (modelRequest, call) => {
          if (call === 1) {
            return toolUse('list_meeting_types', {});
          }
          if (call === 2) {
            const label = /תקבע תור ל(.+) ב-10:00/.exec(userTextSeenByModel(modelRequest))?.[1] ?? 'NOT-LABELLED';
            const meetingType = (toolContent(0).meetingTypes as Array<{ label: string }>)[0].label;
            return toolUse('propose_booking', { client: label, meetingType, date: otherDay, start: '10:00' });
          }
          return text('הכנתי את זה.');
        };

        const response = await ask(p.provider, `תקבע תור ל${client.name} ב-10:00`).expect(200);

        expect(response.body.pendingActions).toHaveLength(1);
        expect(response.body.pendingActions[0].client).toBe(client.name);
        await confirm(p.provider, response.body.pendingActions[0].actionId).expect(201);
        const booked = await dataSource.manager.find(AppointmentEntity, { where: { providerId: p.provider.id, clientId: client.user.id } });
        expect(booked.map((row) => row.status)).toEqual(['BOOKED']);

        // The slot is taken now: move the next proposal to another hour by cancelling it again.
        await dataSource.manager.update(AppointmentEntity, { id: booked[0].id }, { status: 'CANCELLED' });
      }
    });

    it('propose_cancel for each tricky client cancels exactly that client\'s appointment', async () => {
      const rows = new Map<string, AppointmentEntity>();
      for (const [index, client] of clients.entries()) {
        rows.set(client.user.id, await book(client.user.id, day, (8 + index) * 60));
      }

      for (const client of clients) {
        fake.requests = [];
        fake.script = (modelRequest, call) => {
          if (call === 1) {
            return toolUse('get_week', { from: day, to: day });
          }
          if (call === 2) {
            const label = /תבטל את התור של (.+) היום/.exec(userTextSeenByModel(modelRequest))?.[1] ?? 'NOT-LABELLED';
            const appointments = (
              toolContent(0).days as Array<{ date: string; appointments: Array<{ label: string; client: string }> }>
            ).find((d) => d.date === day)?.appointments as Array<{ label: string; client: string }>;
            const found = appointments.find((appointment) => appointment.client === label);
            return toolUse('propose_cancel', { appointment: found?.label ?? 'NOT-FOUND' });
          }
          return text('הכנתי את זה.');
        };

        const response = await ask(p.provider, `תבטל את התור של ${client.name} היום`).expect(200);

        expect(response.body.pendingActions).toHaveLength(1);
        expect(response.body.pendingActions[0].client).toBe(client.name);
        await confirm(p.provider, response.body.pendingActions[0].actionId).expect(200);

        const statuses = new Map(
          (await dataSource.manager.find(AppointmentEntity, { where: { providerId: p.provider.id } })).map((row) => [row.id, row.status]),
        );
        expect(statuses.get((rows.get(client.user.id) as AppointmentEntity).id)).toBe('CANCELLED');
        rows.delete(client.user.id);
        for (const remaining of rows.values()) {
          expect(statuses.get(remaining.id)).toBe('BOOKED');
        }
      }
    });
  });

  describe('Client tools', () => {
    it('list_my_appointments and propose_cancel: a client with a tricky name sees and cancels the right appointment', async () => {
      const self = clients[0];
      const mine = [await book(self.user.id, day, 9 * 60), await book(self.user.id, day, 11 * 60), await book(self.user.id, day, 13 * 60)];
      fake.script = (_request, call) => {
        if (call === 1) {
          return toolUse('list_my_appointments', { scope: 'upcoming' });
        }
        const rows = toolContent(0).appointments as Array<{ label: string; client: string }>;
        return text(rows.map((row) => `${row.label} של ${row.client}`).join(' | '));
      };

      const listed = await ask(self.user, 'מה התורים שלי?').expect(200);

      const description = (minutes: number) => `${p.meetingType.name}, ${hebrewWeekday(day)} ${shortDate(day)} ${clock(minutes)}`;
      expect(listed.body.reply).toBe([9, 11, 13].map((hour) => `${description(hour * 60)} של ${self.name}`).join(' | '));

      fake.requests = [];
      fake.script = (_request, call) => {
        if (call === 1) {
          return toolUse('list_my_appointments', { scope: 'upcoming' });
        }
        if (call === 2) {
          const rows = toolContent(0).appointments as Array<{ label: string; start: string }>;
          return toolUse('propose_cancel', { appointment: (rows.find((row) => row.start === '11:00') as { label: string }).label });
        }
        return text('הכנתי את זה.');
      };

      const proposal = await ask(self.user, 'תבטל את התור של 11:00').expect(200);
      await confirm(self.user, proposal.body.pendingActions[0].actionId).expect(200);

      const statuses = new Map((await dataSource.manager.find(AppointmentEntity, { where: { clientId: self.user.id } })).map((row) => [row.id, row.status]));
      expect(statuses.get(mine[0].id)).toBe('BOOKED');
      expect(statuses.get(mine[1].id)).toBe('CANCELLED');
      expect(statuses.get(mine[2].id)).toBe('BOOKED');
    });
  });
});
