import type { PendingActionPreview } from '@app/shared/types';

/** idle: buttons shown; busy: a request is in flight; done / discarded / closed: buttons removed. */
export type ActionCardState = 'idle' | 'busy' | 'done' | 'discarded' | 'closed';

export interface ActionCard {
  preview: PendingActionPreview;
  state: ActionCardState;
  /** Hebrew text of the last refusal, shown inside the card. */
  note: string | null;
}

/** `normal` is a real turn (sent to the server); `status` and `error` are shown only in this browser. */
export type ChatMessageKind = 'normal' | 'status' | 'error';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  kind: ChatMessageKind;
  cards: ActionCard[];
}

export interface AssistantState {
  messages: ChatMessage[];
  sending: boolean;
  /** The daily limit (429) was hit: the input stays off for the rest of this session. */
  limitReached: boolean;
  /** Counts clears, so a response that arrives after a logout is dropped. */
  generation: number;
}

/** What a failed confirm or discard means for the card. */
export interface ActionFailure {
  text: string;
  /** The action was not consumed: the card stays for a retry. */
  retry: boolean;
}
