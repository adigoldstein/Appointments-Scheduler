import { Role } from '@app/shared/types';
import { AuthService } from '../auth/auth.service';
import { AvailabilityService } from '../scheduling/availability/availability.service';
import { RecurringAppointmentsService } from '../scheduling/recurring/recurring-appointments.service';
import { ScheduleSettingsService } from '../scheduling/schedule-settings.service';
import { ToolContext, ToolInputError } from './assistant.types';
import { LabelMapper } from './label-mapper';
import { ProviderAssistantTools } from './tools/provider-tools';

describe('Provider read tools (phase B1)', () => {
  const availability = { days: jest.fn(), freeTimes: jest.fn() };
  const recurring = { list: jest.fn(), preview: jest.fn(), create: jest.fn() };
  const settings = { getSettings: jest.fn() };
  const auth = { listUsers: jest.fn() };
  let context: ToolContext;
  let tools: ProviderAssistantTools;

  const tool = (name: string) => {
    const found = tools.tools().find((candidate) => candidate.definition.name === name);

    if (!found) {
      throw new Error(`no tool ${name}`);
    }

    return found;
  };

  beforeEach(() => {
    jest.resetAllMocks();
    tools = new ProviderAssistantTools(
      availability as unknown as AvailabilityService,
      recurring as unknown as RecurringAppointmentsService,
      settings as unknown as ScheduleSettingsService,
      auth as unknown as AuthService,
    );
    context = { userId: 'provider-1', role: Role.PROVIDER, labels: new LabelMapper(), proposals: [] };
  });

  it('offers only read tools, with strict schemas and English descriptions', () => {
    const names = tools.tools().map((candidate) => candidate.definition.name);

    expect(names).toEqual(['get_week', 'list_meeting_types', 'find_gaps', 'list_clients', 'list_series', 'preview_series']);
    expect(names.some((name) => name.startsWith('propose_') || name.includes('create') || name.includes('cancel'))).toBe(false);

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
    auth.listUsers.mockResolvedValue({
      items: [{ id: 'c-1', firstName: 'דנה', lastName: 'כהן' }],
      page: 1,
      limit: 50,
      total: 1,
    });
    settings.getSettings.mockResolvedValue({
      meetingTypes: [{ id: 'mt-1', name: 'פגישה של 30 דקות', lengthMinutes: 30 }],
    });
    recurring.preview.mockResolvedValue({ dates: [{ date: '2026-12-10', outcome: 'booked' }] });

    await tool('list_clients').run({}, context);
    await tool('list_meeting_types').run({}, context);
    const client = context.labels.labelFor('client', 'c-1');
    const meetingType = context.labels.labelFor('meetingType', 'mt-1');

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

  it('keeps Provider tools out of the Client prompt and the Client prompt out of the Provider prompt', () => {
    const { providerSystemPrompt, clientSystemPrompt } = jest.requireActual('./assistant-prompt');

    expect(providerSystemPrompt('2026-12-06')).toContain('לא יכול עדיין לקבוע');
    expect(clientSystemPrompt('2026-12-06')).toContain('propose_booking');
    expect(providerSystemPrompt('2026-12-06')).not.toContain('propose_booking');
  });
});
