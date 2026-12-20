import { PendingActionPreview } from '@app/shared/types';
import { ToolContext } from '../assistant.types';
import { PendingActionStore } from '../pending-action.store';
import { PendingActionData } from '../pending-action.types';

/**
 * Stores a proposal and answers the model with its preview. Shared by the Client's and the
 * Provider's write tools. Nothing is written here: the write happens only when the user confirms.
 * An identical proposal in the same request is stored once.
 */
export function proposeAction(
  pending: PendingActionStore,
  context: ToolContext,
  data: PendingActionData,
  preview: Omit<PendingActionPreview, 'actionId'>,
): Record<string, unknown> {
  const same = context.proposals.find(
    (known) =>
      known.kind === preview.kind &&
      known.date === preview.date &&
      known.start === preview.start &&
      known.client === preview.client,
  );
  const stored =
    same ??
    pending.create(context.userId, data, preview, new Date(), {
      requestId: context.requestId ?? null,
      conversationId: context.conversationId ?? null,
    }).preview;

  if (!same) {
    context.proposals.push(stored);
  }

  return {
    ...stored,
    status: 'awaiting_user_confirmation',
    note: 'Nothing has been done yet. The user must press the confirm button; tell them so, and do not say it is done.',
  };
}
