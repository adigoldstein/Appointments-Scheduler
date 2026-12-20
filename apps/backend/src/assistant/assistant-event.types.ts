import type { ModelToolResultBlock } from './assistant.types';

/**
 * One row of the assistant's log (`assistant_events`). Never holds message text, tool results or
 * labels: only what happened, the reason, and the numbers. Written by AssistantEventLog.
 */

/** What the row is about: a chat request, one model call, one tool call, a confirm or discard click, a refused limit check. */
export type AssistantEventKind = 'request' | 'model_call' | 'tool_call' | 'confirm' | 'discard' | 'limit';

/** Why a chat request answered 503. The message the user sees is the same for each reason (see AssistantFailure). */
export type AssistantFailureReason = 'model_error' | 'no_reply' | 'loop_exhausted';

export interface AssistantEventInput {
  userId: string;
  /** `CLIENT` or `PROVIDER`. */
  role: string;
  kind: AssistantEventKind;
  /**
   * What happened, for example `ok`, `error`, `model_error`, `no_reply`, `loop_exhausted`, `rejected`,
   * `refused`, `tool_error`, `unknown_tool`, `invalid_input`, `booked`, `cancelled`, `failed`,
   * `discarded`, `limit_reached`.
   */
  outcome: string;
  toolName?: string | null;
  /** The HTTP status of a failed model call, or of a refused tool call (for example 409). */
  httpStatus?: number | null;
  /** The name of the error (an SDK error class, a Nest exception, `ToolInputError`). Never its message. */
  errorName?: string | null;
  /** Why the model stopped (for example `end_turn`, `max_tokens`). */
  stopReason?: string | null;
  /** Every block type the model sent, including the ones the reply does not show (for example `thinking`). */
  blockTypes?: string[];
  toolCalls?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  durationMs?: number | null;
  /** The chat request the row belongs to (the same id as its trace and its rating). */
  requestId?: string | null;
  /** The browser's id for the chat the request belongs to. */
  conversationId?: string | null;
  /** The pending action a confirm or discard row is about. */
  actionId?: string | null;
}

/** What one tool call answered, and how it went (its row is written from this). */
export interface AssistantToolRun {
  result: ModelToolResultBlock;
  outcome: string;
  httpStatus?: number | null;
  errorName?: string | null;
}

/** The counts of one chat request, so the request's row can say how much work it took. */
export interface AssistantRunTotals {
  toolCalls: number;
  inputTokens: number;
  outputTokens: number;
}
