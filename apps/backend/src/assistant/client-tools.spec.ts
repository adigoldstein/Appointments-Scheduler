import { NotFoundException } from '@nestjs/common';
import { Role } from '@app/shared/types';
import { ClientScheduleService } from '../scheduling/client/client-schedule.service';
import { ToolContext, ToolInputError } from './assistant.types';
import { LabelMapper } from './label-mapper';
import { PendingActionStore } from './pending-action.store';
import { validateToolInput } from './validate-tool-input';
import { ClientAssistantTools } from './tools/client-tools';

describe('Client write tools (propose_booking, propose_cancel)', () => {
  const schedule = {
    previewBooking: jest.fn(),
    previewCancel: jest.fn(),
    createAppointment: jest.fn(),
    cancelAppointment: jest.fn(),
  };
  let store: PendingActionStore;
  let context: ToolContext;
  let tools: ClientAssistantTools;
  const tool = (name: string) => {
    const found = tools.tools().find((candidate) => candidate.definition.name === name);

    if (!found) {
      throw new Error(`no tool ${name}`);
    }

    return found;
  };
  const meetingTypeLabel = () => context.labels.labelFor('meetingType', 'mt-real-id');
  const appointmentLabel = () => context.labels.labelFor('appointment', 'ap-real-id');

  beforeEach(() => {
    jest.resetAllMocks();
    store = new PendingActionStore();
    tools = new ClientAssistantTools(schedule as unknown as ClientScheduleService, store);
    context = { userId: 'u1', role: Role.CLIENT, labels: new LabelMapper(), proposals: [] };
    schedule.previewBooking.mockResolvedValue({
      date: '2026-12-10',
      start: '10:00',
      end: '11:00',
      meetingType: { id: 'mt-real-id', name: 'ייעוץ', lengthMinutes: 60 },
    });
    schedule.previewCancel.mockResolvedValue({
      id: 'ap-real-id',
      date: '2026-12-10',
      start: '10:00',
      end: '11:00',
      meetingType: { id: 'mt-real-id', name: 'ייעוץ' },
    });
  });

  it('declares strict schemas (no extra fields) and English descriptions', () => {
    for (const name of ['propose_booking', 'propose_cancel']) {
      const { definition } = tool(name);
      expect(definition.input_schema.additionalProperties).toBe(false);
      expect(definition.description).toMatch(/does NOT/);
    }

    expect(Object.keys(tool('propose_cancel').definition.input_schema.properties ?? {})).toEqual(['appointment']);
    // The schema refuses an id field the model might invent.
    expect(
      validateToolInput(tool('propose_cancel').definition.input_schema, { appointment: 'תור 1', clientId: 'x' }),
    ).toContain('not allowed');
  });

  it('propose_booking runs the checks with the resolved id, stores a pending action and writes nothing', async () => {
    const result = (await tool('propose_booking').run(
      { meetingType: meetingTypeLabel(), date: '2026-12-10', start: '10:00' },
      context,
    )) as Record<string, unknown>;

    expect(schedule.previewBooking).toHaveBeenCalledWith('u1', { meetingTypeId: 'mt-real-id', date: '2026-12-10', start: '10:00' });
    expect(schedule.createAppointment).not.toHaveBeenCalled();
    expect(schedule.cancelAppointment).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      kind: 'booking',
      date: '2026-12-10',
      start: '10:00',
      meetingType: 'ייעוץ',
      otherDetails: { weekday: 'חמישי', end: '11:00', lengthMinutes: 60 },
      status: 'awaiting_user_confirmation',
    });
    expect(context.proposals).toHaveLength(1);

    const stored = store.lookup(result['actionId'] as string, 'u1');
    expect(stored.state).toBe('ready');
    expect(stored.state === 'ready' && stored.action.data).toEqual({
      kind: 'booking',
      meetingTypeId: 'mt-real-id',
      date: '2026-12-10',
      start: '10:00',
    });
  });

  it('propose_booking refuses a meeting-type label this request never issued, before any check', async () => {
    await expect(
      tool('propose_booking').run({ meetingType: 'סוג פגישה 7', date: '2026-12-10', start: '10:00' }, context),
    ).rejects.toBeInstanceOf(ToolInputError);
    expect(schedule.previewBooking).not.toHaveBeenCalled();
    expect(context.proposals).toHaveLength(0);
  });

  it('propose_booking passes a real id to the service (which re-checks it) and stores nothing when the check fails', async () => {
    schedule.previewBooking.mockRejectedValue(new NotFoundException('Meeting type not found'));
    const uuid = '123e4567-e89b-42d3-a456-426614174000';

    await expect(tool('propose_booking').run({ meetingType: uuid, date: '2026-12-10', start: '10:00' }, context)).rejects.toThrow(
      'Meeting type not found',
    );
    expect(schedule.previewBooking).toHaveBeenCalledWith('u1', { meetingTypeId: uuid, date: '2026-12-10', start: '10:00' });
    expect(context.proposals).toHaveLength(0);
  });

  it('propose_cancel accepts labels only (a raw id is refused) and stores a cancel action', async () => {
    await expect(tool('propose_cancel').run({ appointment: 'ap-real-id' }, context)).rejects.toBeInstanceOf(ToolInputError);
    await expect(
      tool('propose_cancel').run({ appointment: '123e4567-e89b-42d3-a456-426614174000' }, context),
    ).rejects.toBeInstanceOf(ToolInputError);
    expect(schedule.previewCancel).not.toHaveBeenCalled();

    const result = (await tool('propose_cancel').run({ appointment: appointmentLabel() }, context)) as Record<string, unknown>;

    expect(schedule.previewCancel).toHaveBeenCalledWith('u1', 'ap-real-id');
    expect(schedule.cancelAppointment).not.toHaveBeenCalled();
    expect(result).toMatchObject({ kind: 'cancel', date: '2026-12-10', start: '10:00', otherDetails: { lengthMinutes: 60 } });
    const stored = store.lookup(result['actionId'] as string, 'u1');
    expect(stored.state === 'ready' && stored.action.data).toEqual({ kind: 'cancel', appointmentId: 'ap-real-id' });
  });

  it('propose_cancel stores nothing when the rules refuse it', async () => {
    schedule.previewCancel.mockRejectedValue(new Error('too late'));

    await expect(tool('propose_cancel').run({ appointment: appointmentLabel() }, context)).rejects.toThrow('too late');
    expect(context.proposals).toHaveLength(0);
  });

  it('does not create a second pending action for the identical proposal in one request', async () => {
    const input = { meetingType: meetingTypeLabel(), date: '2026-12-10', start: '10:00' };
    const first = (await tool('propose_booking').run(input, context)) as Record<string, unknown>;
    const second = (await tool('propose_booking').run(input, context)) as Record<string, unknown>;

    expect(second['actionId']).toBe(first['actionId']);
    expect(context.proposals).toHaveLength(1);
  });
});
