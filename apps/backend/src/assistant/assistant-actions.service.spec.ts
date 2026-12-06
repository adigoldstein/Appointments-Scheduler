import { ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import { AppointmentsService } from '../scheduling/appointments/appointments.service';
import { ClientScheduleService } from '../scheduling/client/client-schedule.service';
import { AssistantActionsService } from './assistant-actions.service';
import { AssistantEventLog } from './assistant-event-log.service';
import { ConfirmedOutcomeStore } from './confirmed-outcome.store';
import { PendingActionStore } from './pending-action.store';

describe('AssistantActionsService: the Provider\'s proposals', () => {
  const schedule = { createAppointment: jest.fn(), cancelAppointment: jest.fn() };
  const appointments = { create: jest.fn(), cancel: jest.fn() };
  const events = { record: jest.fn() };
  let store: PendingActionStore;
  let outcomes: ConfirmedOutcomeStore;
  let service: AssistantActionsService;

  const bookingPreview = {
    kind: 'booking' as const,
    date: '2026-12-10',
    start: '09:00',
    meetingType: 'פגישה של 30 דקות',
    client: 'לקוח 1',
    otherDetails: { weekday: 'חמישי', end: '09:30', lengthMinutes: 30 },
  };
  const cancelPreview = {
    kind: 'cancel' as const,
    date: '2026-12-10',
    start: '10:00',
    meetingType: 'פגישה של 30 דקות',
    client: 'לקוח 1',
    otherDetails: { weekday: 'חמישי', end: '10:30', lengthMinutes: 30 },
  };

  beforeEach(() => {
    jest.resetAllMocks();
    store = new PendingActionStore();
    outcomes = new ConfirmedOutcomeStore();
    service = new AssistantActionsService(
      store,
      schedule as unknown as ClientScheduleService,
      appointments as unknown as AppointmentsService,
      outcomes,
      events as unknown as AssistantEventLog,
    );
  });

  it('a confirmed Provider booking goes through the Provider service, as the Provider', async () => {
    const appointment = { id: 'ap-1' };
    appointments.create.mockResolvedValue(appointment);
    const action = store.create(
      'provider-1',
      { kind: 'provider-booking', clientId: 'c-1', meetingTypeId: 'mt-1', date: '2026-12-10', start: '09:00' },
      bookingPreview,
    );

    const result = await service.confirm('provider-1', action.preview.actionId);

    expect(appointments.create).toHaveBeenCalledWith('provider-1', 'provider-1', {
      clientId: 'c-1',
      meetingTypeId: 'mt-1',
      date: '2026-12-10',
      start: '09:00',
    });
    expect(schedule.createAppointment).not.toHaveBeenCalled();
    expect(result).toEqual({ status: 'booked', appointment });
    expect(outcomes.recent('provider-1')).toEqual([expect.objectContaining({ result: 'booked', kind: 'booking' })]);
  });

  it('a confirmed Provider cancellation goes through the Provider service', async () => {
    const action = store.create('provider-1', { kind: 'provider-cancel', appointmentId: 'ap-1' }, cancelPreview);

    const result = await service.confirm('provider-1', action.preview.actionId);

    expect(appointments.cancel).toHaveBeenCalledWith('provider-1', 'provider-1', 'ap-1');
    expect(schedule.cancelAppointment).not.toHaveBeenCalled();
    expect(result).toEqual({ status: 'cancelled' });
  });

  it('another user cannot confirm the Provider\'s proposal', async () => {
    const action = store.create('provider-1', { kind: 'provider-cancel', appointmentId: 'ap-1' }, cancelPreview);

    await expect(service.confirm('provider-2', action.preview.actionId)).rejects.toBeInstanceOf(NotFoundException);
    expect(appointments.cancel).not.toHaveBeenCalled();
  });

  it('a Provider booking that the rules refuse is not used, so the Provider can retry or discard it', async () => {
    appointments.create.mockRejectedValue(new ConflictException({ message: 'The time is taken' }));
    const action = store.create(
      'provider-1',
      { kind: 'provider-booking', clientId: 'c-1', meetingTypeId: 'mt-1', date: '2026-12-10', start: '09:00' },
      bookingPreview,
    );

    await expect(service.confirm('provider-1', action.preview.actionId)).rejects.toBeInstanceOf(HttpException);
    expect(outcomes.recent('provider-1')).toEqual([expect.objectContaining({ result: 'failed' })]);
    expect(store.discard(action.preview.actionId, 'provider-1').state).toBe('ready');
  });
});
