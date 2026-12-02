import { GoneException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { AssistantActionErrorBody, AssistantConfirmResult, AssistantDiscardResult } from '@app/shared/types';
import { ClientScheduleService } from '../scheduling/client/client-schedule.service';
import { PendingActionStore } from './pending-action.store';
import { PendingActionLookup } from './pending-action.types';

/**
 * Executes or drops a pending action after the user's click (decision 3). The write goes through
 * the existing Client service as the logged-in user, so every booking and cancellation rule is
 * checked again at this moment; nothing is trusted from the time of the proposal.
 */
@Injectable()
export class AssistantActionsService {
  constructor(
    private readonly store: PendingActionStore,
    private readonly schedule: ClientScheduleService,
  ) {}

  async confirm(userId: string, actionId: string): Promise<AssistantConfirmResult> {
    const action = this.readyOrThrow(this.store.claim(actionId, userId));

    try {
      let result: AssistantConfirmResult;

      if (action.data.kind === 'booking') {
        const { meetingTypeId, date, start } = action.data;
        result = { status: 'booked', appointment: await this.schedule.createAppointment(userId, { meetingTypeId, date, start }) };
      } else {
        await this.schedule.cancelAppointment(userId, action.data.appointmentId);
        result = { status: 'cancelled' };
      }

      this.store.markUsed(action);
      return result;
    } catch (error) {
      // The real rules refused (or something failed): the action was not used, the user may retry or discard.
      this.store.release(action);

      if (error instanceof HttpException) {
        throw new HttpException(refusalBody(error), error.getStatus());
      }

      throw error;
    }
  }

  discard(userId: string, actionId: string): AssistantDiscardResult {
    this.readyOrThrow(this.store.discard(actionId, userId));
    return { status: 'discarded' };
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
