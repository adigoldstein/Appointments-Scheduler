import type { ScheduleAppointment } from './schedule-availability';

/** How many of the last chat messages the browser sends with one request (the server stores nothing between requests). */
export const ASSISTANT_MAX_MESSAGES = 12;

/** The longest text of one chat message, in characters. */
export const ASSISTANT_MAX_TEXT_LENGTH = 2000;

/** One chat message as the browser sends it. */
export interface AssistantTurn {
  role: 'user' | 'assistant';
  text: string;
}

/** `POST /assistant/messages` body. The last message must be from the user. Backend: `AssistantMessagesDto implements AssistantMessagesRequest`. */
export interface AssistantMessagesRequest {
  messages: AssistantTurn[];
}

/** What a pending action would do once the user confirms it. */
export type PendingActionKind = 'booking' | 'cancel';

/**
 * A proposal the assistant made and the server holds until the user clicks "אישור" (or discards it).
 * Nothing has been written yet. Values are the real display values of the logged-in client's own data.
 */
export interface PendingActionPreview {
  actionId: string;
  kind: PendingActionKind;
  date: string;
  start: string;
  meetingType: string;
  /** The Provider's proposals only: the client's label (never the name). */
  client?: string;
  otherDetails: {
    weekday: string;
    end: string;
    lengthMinutes: number;
  };
}

/** `POST /assistant/messages` response: the assistant's final text and the proposals waiting for confirmation. */
export interface AssistantReply {
  reply: string;
  pendingActions: PendingActionPreview[];
}

/** `POST /assistant/actions/:actionId/confirm` response: 201 for `booked`, 200 for `cancelled`. */
export type AssistantConfirmResult =
  | { status: 'booked'; appointment: ScheduleAppointment }
  | { status: 'cancelled' };

/** `POST /assistant/actions/:actionId/discard` response. */
export interface AssistantDiscardResult {
  status: 'discarded';
}

/**
 * Error body when the existing rules refuse a confirmed action (409 taken, 409 too late, ...): the
 * service's own body plus `actionUsed: false` (the action was not consumed). 410 bodies carry `reason`.
 */
export interface AssistantActionErrorBody {
  message: string;
  reason?: string;
  actionUsed?: false;
}
