import { GoneException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { AssistantActionErrorBody, AssistantConfirmResult, AssistantDiscardResult, Role } from '@app/shared/types';
import { AppointmentsService } from '../scheduling/appointments/appointments.service';
import { ClientScheduleService } from '../scheduling/client/client-schedule.service';
import { AssistantEventLog } from './assistant-event-log.service';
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
    private readonly events: AssistantEventLog,
  ) {}

  async confirm(userId: string, actionId: string): Promise<AssistantConfirmResult> {
    const action = this.readyOrThrow(this.store.claim(actionId, userId));

    try {
      const result = await this.execute(userId, action.data);

      this.store.markUsed(action);
      this.record(userId, action, result.status);
      await this.logClick(userId, action, 'confirm', result.status);
      return result;
    } catch (error) {
      // The real rules refused (or something failed): the action was not used, the user may retry or discard.
      this.store.release(action);
      this.record(userId, action, 'failed');
      await this.logClick(userId, action, 'confirm', 'failed', error);

      if (error instanceof HttpException) {
        throw new HttpException(refusalBody(error), error.getStatus());
      }

      throw error;
    }
  }

  async discard(userId: string, actionId: string): Promise<AssistantDiscardResult> {
    const action = this.readyOrThrow(this.store.discard(actionId, userId));
    this.record(userId, action, 'discarded');
    await this.logClick(userId, action, 'discard', 'discarded');
    return { status: 'discarded' };
  }

  /** One row per click: what the user confirmed or discarded, and why a refusal happened (no preview text). */
  private async logClick(
    userId: string,
    action: PendingAction,
    kind: 'confirm' | 'discard',
    outcome: string,
    error?: unknown,
  ): Promise<void> {
    await this.events.record({
      userId,
      role: action.data.kind.startsWith('provider') ? Role.PROVIDER : Role.CLIENT,
      kind,
      outcome,
      requestId: action.requestId,
      conversationId: action.conversationId,
      actionId: action.id,
      httpStatus: error instanceof HttpException ? error.getStatus() : null,
      errorName: error === undefined ? null : error instanceof HttpException ? refusalName(error) : nameOf(error),
    });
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

/** The refusal's reason (for example `series_clash`) when the rules gave one, else the exception's class name. */
function refusalName(error: HttpException): string {
  const body = error.getResponse();
  const reason = typeof body === 'object' && body !== null ? (body as { reason?: unknown }).reason : undefined;
  return typeof reason === 'string' ? reason : error.constructor.name;
}

function nameOf(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error';
}
