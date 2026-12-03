import { HttpErrorResponse } from '@angular/common/http';
import type { AssistantActionErrorBody, PendingActionKind } from '@app/shared/types';
import { ASSISTANT_TEXT } from './assistant-messages';
import type { ActionFailure } from './assistant.types';

/** The Hebrew text for a failed `POST /assistant/messages`; `limit` is true for the daily limit (429). */
export function sendFailure(error: unknown): { text: string; limit: boolean } {
  if (error instanceof HttpErrorResponse && error.status === 429) {
    return { text: ASSISTANT_TEXT.limitReached, limit: true };
  }

  // 503 and a network error read the same. Anything else is unexpected, and also not a raw message.
  return { text: ASSISTANT_TEXT.unavailable, limit: false };
}

/**
 * The Hebrew text for a refused confirm or a failed discard. `actionUsed: false` means the real
 * rule refused and the action is still pending, so the card stays for a retry. 410 and a plain 404
 * mean the action is gone.
 */
export function actionFailure(error: unknown, kind: PendingActionKind): ActionFailure {
  if (!(error instanceof HttpErrorResponse)) {
    return { text: ASSISTANT_TEXT.actionFailed, retry: true };
  }

  const body = error.error as Partial<AssistantActionErrorBody> | null;

  if (body?.actionUsed === false) {
    return { text: refusalText(error.status, body.reason, kind), retry: true };
  }

  switch (error.status) {
    case 410:
      return { text: ASSISTANT_TEXT.gone, retry: false };
    case 404:
      return { text: ASSISTANT_TEXT.notFound, retry: false };
    case 429:
      return { text: ASSISTANT_TEXT.limitReached, retry: true };
    default:
      return { text: ASSISTANT_TEXT.actionFailed, retry: true };
  }
}

function refusalText(status: number, reason: string | undefined, kind: PendingActionKind): string {
  if (status === 409) {
    switch (reason) {
      case 'taken':
        return ASSISTANT_TEXT.taken;
      case 'too_late':
        return ASSISTANT_TEXT.tooLate;
      case 'outside_windows':
        return ASSISTANT_TEXT.notAvailable;
      default:
        return kind === 'cancel' ? ASSISTANT_TEXT.cannotCancel : ASSISTANT_TEXT.notAvailable;
    }
  }

  return status === 404 || status === 400 ? ASSISTANT_TEXT.notAvailable : ASSISTANT_TEXT.actionFailed;
}
