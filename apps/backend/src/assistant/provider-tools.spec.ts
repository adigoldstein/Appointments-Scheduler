import { Role } from '@app/shared/types';
import { AuthService } from '../auth/auth.service';
import { AppointmentsService } from '../scheduling/appointments/appointments.service';
import { AvailabilityService } from '../scheduling/availability/availability.service';
import { RecurringAppointmentsService } from '../scheduling/recurring/recurring-appointments.service';
import { ScheduleSettingsService } from '../scheduling/schedule-settings.service';
import { ToolContext, ToolInputError } from './assistant.types';
import { LabelMapper } from './label-mapper';
import { PendingActionStore } from './pending-action.store';
import { ProviderAssistantTools } from './tools/provider-tools';

describe('Provider tools (phases B1 and B2)', () => {
  const availability = { days: jest.fn(), freeTimes: jest.fn() };
  const recurring = { list: jest.fn(), preview: jest.fn(), create: jest.fn() };
  const settings = { getSettings: jest.fn() };
  const auth = { listUsers: jest.fn() };
  const appointments = { create: jest.fn(), cancel: jest.fn(), previewCreate: jest.fn(), previewCancel: jest.fn() };
  let context: ToolContext;
  let store: PendingActionStore;
  let tools: ProviderAssistantTools;

  const tool = (name: string) => {
    const found = tools.tools().find((candidate) => candidate.definition.name === name);

    if (!found) {
      throw new Error(`no tool ${name}`);
    }

    return found;
  };

  /** Makes the labels of one client ("לקוח 1") and one meeting type ("סוג פגישה 1") known to this request. */
  const issueLabels = async () => {
    auth.listUsers.mockResolvedValue({
      items: [{ id: 'c-1', firstName: 'דנה', lastName: 'כהן' }],
      page: 1,
      limit: 50,
      total: 1,
    });
    settings.getSettings.mockResolvedValue({
      meetingTypes: [{ id: 'mt-1', name: 'פגישה של 30 דקות', lengthMinutes: 30 }],
    });

    await tool('list_clients').run({}, context);
    await tool('list_meeting_types').run({}, context);

    return {
      client: context.labels.labelFor('client', 'c-1'),
      meetingType: context.labels.labelFor('meetingType', 'mt-1'),
    };
  };

  beforeEach(() => {
    jest.resetAllMocks();
    store = new PendingActionStore();
    tools = new ProviderAssistantTools(
      availability as unknown as AvailabilityService,
      recurring as unknown as RecurringAppointmentsService,
      settings as unknown as ScheduleSettingsService,
      auth as unknown as AuthService,
      appointments as unknown as AppointmentsService,
      store,
    );
    context = { userId: 'provider-1', role: Role.PROVIDER, labels: new LabelMapper(), proposals: [] };
  });

  it('offers the read tools and two proposals, with strict schemas and English descriptions', () => {
    const names = tools.tools().map((candidate) => candidate.definition.name);

    expect(names).toEqual([
      'get_week',
      'list_meeting_types',
      'find_gaps',
      'list_clients',
      'list_series',
      'preview_series',
      'propose_booking',
      'propose_cancel',
    ]);

    for (const candidate of tools.tools()) {
      expect(candidate.definition.input_schema.additionalProperties).toBe(false);
      expect(candidate.definition.description.length).toBeGreaterThan(20);
    }
  });

  it('get_week returns client labels, never names, and marks series', async () => {
    availability.days.mockResolvedValue([
      {
        date: '2026-12-10',
        open: true,
        windows: [{ start: '09:00', end: '13:00', extra: false }],
        appointments: [
          {
            id: 'ap-1',
            date: '2026-12-10',
            start: '10:00',
            end: '10:30',
            client: { id: 'c-1', name: 'דנה כהן' },
            meetingType: { id: 'mt-1', name: 'פגישה של 30 דקות' },
            recurringRuleId: 'r-1',
          },
        ],
      },
    ]);

    const result = (await tool('get_week').run({ from: '2026-12-10', to: '2026-12-10' }, context)) as {
      days: Array<{ appointments: Array<Record<string, unknown>> }>;
    };
    const json = JSON.stringify(result);

    expect(availability.days).toHaveBeenCalledWith('provider-1', { from: '2026-12-10', to: '2026-12-10' });
    expect(json).not.toContain('דנה כהן');
    expect(json).not.toContain('c-1');
    expect(result.days[0].appointments[0]).toMatchObject({ client: 'לקוח 1', series: true, meetingType: 'פגישה של 30 דקות' });
  });

  it('find_gaps turns a meeting-type label into the real id and refuses an unknown label', async () => {
    settings.getSettings.mockResolvedValue({
      meetingTypes: [{ id: 'mt-1', name: 'פגישה של 30 דקות', lengthMinutes: 30 }],
    });
    availability.freeTimes.mockResolvedValue([{ date: '2026-12-10', starts: ['09:00', '09:30'] }]);

    await tool('list_meeting_types').run({}, context);
    const label = context.labels.labelFor('meetingType', 'mt-1');

    await tool('find_gaps').run({ from: '2026-12-10', to: '2026-12-10', meetingType: label }, context);
    expect(availability.freeTimes).toHaveBeenCalledWith('provider-1', {
      from: '2026-12-10',
      to: '2026-12-10',
      meetingTypeId: 'mt-1',
    });

    await expect(
      tool('find_gaps').run({ from: '2026-12-10', to: '2026-12-10', meetingType: 'סוג פגישה 99' }, context),
    ).rejects.toBeInstanceOf(ToolInputError);
  });

  it('list_clients asks the user list as the logged-in Provider and returns labels only', async () => {
    auth.listUsers.mockResolvedValue({
      items: [{ id: 'c-1', firstName: 'דנה', lastName: 'כהן', email: 'dana@example.com', phone: '0500000000' }],
      page: 1,
      limit: 50,
      total: 1,
    });

    const result = await tool('list_clients').run({}, context);
    const json = JSON.stringify(result);

    expect(auth.listUsers).toHaveBeenCalledWith({ status: 'active', limit: 50 }, { userId: 'provider-1', role: Role.PROVIDER });
    expect(json).not.toMatch(/דנה|dana@|0500000000|c-1/);
    expect(result).toEqual({ clients: [{ label: 'לקוח 1' }] });
  });

  it('list_series returns the rules with client labels', async () => {
    recurring.list.mockResolvedValue([
      {
        id: 'r-1',
        client: { id: 'c-1', name: 'דנה כהן' },
        meetingType: { id: 'mt-1', name: 'פגישה של 30 דקות' },
        weekday: 3,
        startTime: '15:00',
        startDate: '2026-12-02',
        endDate: null,
      },
    ]);

    const result = (await tool('list_series').run({}, context)) as { series: Array<Record<string, unknown>> };

    expect(recurring.list).toHaveBeenCalledWith('provider-1');
    expect(JSON.stringify(result)).not.toContain('דנה כהן');
    expect(result.series[0]).toMatchObject({ client: 'לקוח 1', weekday: 3, startTime: '15:00' });
  });

  it('preview_series resolves labels, calls only the preview, and never saves', async () => {
    const { client, meetingType } = await issueLabels();
    recurring.preview.mockResolvedValue({ dates: [{ date: '2026-12-10', outcome: 'booked' }] });

    const result = await tool('preview_series').run(
      { client, meetingType, weekday: 3, startTime: '15:00', startDate: '2026-12-10' },
      context,
    );

    expect(recurring.preview).toHaveBeenCalledWith('provider-1', {
      clientId: 'c-1',
      meetingTypeId: 'mt-1',
      weekday: 3,
      startTime: '15:00',
      startDate: '2026-12-10',
      endDate: undefined,
    });
    expect(recurring.create).not.toHaveBeenCalled();
    expect(result).toEqual({ dates: [{ date: '2026-12-10', outcome: 'booked' }] });
  });

  it('propose_booking checks with the real service, stores a proposal, and shows only labels', async () => {
    const { client, meetingType } = await issueLabels();
    appointments.previewCreate.mockResolvedValue({
      date: '2026-12-10',
      start: '09:00',
      end: '09:30',
      meetingType: { id: 'mt-1', name: 'פגישה של 30 דקות', lengthMinutes: 30 },
      client: { id: 'c-1', name: 'דנה כהן' },
    });

    const result = (await tool('propose_booking').run(
      { client, meetingType, date: '2026-12-10', start: '09:00' },
      context,
    )) as Record<string, unknown>;

    expect(appointments.previewCreate).toHaveBeenCalledWith('provider-1', {
      clientId: 'c-1',
      meetingTypeId: 'mt-1',
      date: '2026-12-10',
      start: '09:00',
    });
    expect(appointments.create).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toMatch(/דנה|כהן/);
    expect(result).toMatchObject({ kind: 'booking', client, status: 'awaiting_user_confirmation' });
    expect(context.proposals).toHaveLength(1);

    const stored = store.claim(result['actionId'] as string, 'provider-1');
    expect(stored.state).toBe('ready');
    if (stored.state === 'ready') {
      expect(stored.action.data).toEqual({
        kind: 'provider-booking',
        clientId: 'c-1',
        meetingTypeId: 'mt-1',
        date: '2026-12-10',
        start: '09:00',
      });
    }
  });

  it('propose_booking stores an identical proposal once per request and refuses unknown labels', async () => {
    const { client, meetingType } = await issueLabels();
    appointments.previewCreate.mockResolvedValue({
      date: '2026-12-10',
      start: '09:00',
      end: '09:30',
      meetingType: { id: 'mt-1', name: 'פגישה של 30 דקות', lengthMinutes: 30 },
      client: { id: 'c-1', name: 'דנה כהן' },
    });
    const input = { client, meetingType, date: '2026-12-10', start: '09:00' };

    await tool('propose_booking').run(input, context);
    await tool('propose_booking').run(input, context);
    expect(context.proposals).toHaveLength(1);

    appointments.previewCreate.mockClear();
    await expect(tool('propose_booking').run({ ...input, client: 'לקוח 99' }, context)).rejects.toBeInstanceOf(ToolInputError);
    expect(appointments.previewCreate).not.toHaveBeenCalled();
  });

  it('propose_cancel checks with the real service, writes nothing, and stores the cancel under the label', async () => {
    appointments.previewCancel.mockResolvedValue({
      id: 'ap-9',
      date: '2026-12-10',
      start: '10:00',
      end: '10:30',
      meetingType: { id: 'mt-1', name: 'פגישה של 30 דקות' },
      client: { id: 'c-1', name: 'דנה כהן' },
    });
    availability.days.mockResolvedValue([
      {
        date: '2026-12-10',
        open: true,
        windows: [],
        appointments: [
          {
            id: 'ap-9',
            date: '2026-12-10',
            start: '10:00',
            end: '10:30',
            client: { id: 'c-1', name: 'דנה כהן' },
            meetingType: { id: 'mt-1', name: 'פגישה של 30 דקות' },
            recurringRuleId: null,
          },
        ],
      },
    ]);
    const week = (await tool('get_week').run({ from: '2026-12-10', to: '2026-12-10' }, context)) as {
      days: Array<{ appointments: Array<{ label: string }> }>;
    };
    const label = week.days[0].appointments[0].label;

    const result = (await tool('propose_cancel').run({ appointment: label }, context)) as Record<string, unknown>;

    expect(appointments.previewCancel).toHaveBeenCalledWith('provider-1', 'ap-9');
    expect(appointments.cancel).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toMatch(/דנה|כהן/);
    expect(result).toMatchObject({ kind: 'cancel', client: 'לקוח 1', status: 'awaiting_user_confirmation' });

    await expect(tool('propose_cancel').run({ appointment: 'תור 99' }, context)).rejects.toBeInstanceOf(ToolInputError);
  });

  it('keeps the Provider prompt on proposals and the Client prompt on its own tools', () => {
    const { providerSystemPrompt, clientSystemPrompt } = jest.requireActual('./assistant-prompt');

    expect(providerSystemPrompt('2026-12-06')).toContain('propose_booking');
    expect(providerSystemPrompt('2026-12-06')).toContain('propose_cancel');
    expect(providerSystemPrompt('2026-12-06')).not.toContain('לא יכול עדיין');
    expect(clientSystemPrompt('2026-12-06')).toContain('propose_booking');
  });
});
