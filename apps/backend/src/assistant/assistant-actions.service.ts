import { GoneException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { AssistantActionErrorBody, AssistantConfirmResult, AssistantDiscardResult } from '@app/shared/types';
import { AppointmentsService } from '../scheduling/appointments/appointments.service';
import { ClientScheduleService } from '../scheduling/client/client-schedule.service';
import { ConfirmedOutcomeResult, ConfirmedOutcomeStore } from './confirmed-outcome.store';
import { PendingActionStore } from './pending-action.store';
import { PendingAction, PendingActionData, PendingActionLookup } from './pending-action.types';

/**
 * Executes or drops a pending action after the user's click (decision 3). The write goes through
 * the existing service of the logged-in user (the Client's or the Provider's), so every booking and
 * cancellation rule is checked again at this moment; nothing is trusted from the time of the proposal.
 */
@Injectable()
export class AssistantActionsService {
  constructor(
    private readonly store: PendingActionStore,
    private readonly schedule: ClientScheduleService,
    private readonly appointments: AppointmentsService,
    private readonly outcomes: ConfirmedOutcomeStore,
  ) {}

  async confirm(userId: string, actionId: string): Promise<AssistantConfirmResult> {
    const action = this.readyOrThrow(this.store.claim(actionId, userId));

    try {
      const result = await this.execute(userId, action.data);

      this.store.markUsed(action);
      this.record(userId, action, result.status);
      return result;
    } catch (error) {
      // The real rules refused (or something failed): the action was not used, the user may retry or discard.
      this.store.release(action);
      this.record(userId, action, 'failed');

      if (error instanceof HttpException) {
        throw new HttpException(refusalBody(error), error.getStatus());
      }

      throw error;
    }
  }

  discard(userId: string, actionId: string): AssistantDiscardResult {
    this.record(userId, this.readyOrThrow(this.store.discard(actionId, userId)), 'discarded');
    return { status: 'discarded' };
  }

  /** Runs the write as the logged-in user, through the service of their own role. */
  private async execute(userId: string, data: PendingActionData): Promise<AssistantConfirmResult> {
    if (data.kind === 'booking') {
      const { meetingTypeId, date, start } = data;
      return { status: 'booked', appointment: await this.schedule.createAppointment(userId, { meetingTypeId, date, start }) };
    }

    if (data.kind === 'cancel') {
      await this.schedule.cancelAppointment(userId, data.appointmentId);
      return { status: 'cancelled' };
    }

    if (data.kind === 'provider-booking') {
      const { clientId, meetingTypeId, date, start } = data;
      return {
        status: 'booked',
        appointment: await this.appointments.create(userId, userId, { clientId, meetingTypeId, date, start }),
      };
    }

    await this.appointments.cancel(userId, userId, data.appointmentId);
    return { status: 'cancelled' };
  }

  /** Tells the next model call what the click really did (the server knows; the browser is not asked). */
  private record(userId: string, action: PendingAction, result: ConfirmedOutcomeResult): void {
    const { kind, date, start, meetingType } = action.preview;
    this.outcomes.record(userId, { result, kind, date, start, meetingType });
  }

  /** Unknown and someone else's are the same 404; expired, used or discarded are 410. */
  private readyOrThrow(found: PendingActionLookup) {
    if (found.state === 'missing') {
      throw new NotFoundException('Action not found');
    }

    if (found.state === 'gone') {
      throw new GoneException({ message: 'Action is expired, used or discarded', reason: found.reason });
    }

    return found.action;
  }
}

/** The service's own error body, plus a flag that the action was not consumed. */
function refusalBody(error: HttpException): AssistantActionErrorBody {
  const body = error.getResponse();
  const base = typeof body === 'string' ? { message: body } : (body as { message: string; reason?: string });

  return { message: base.message, ...(base.reason ? { reason: base.reason } : {}), actionUsed: false };
}
