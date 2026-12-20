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
  /** The browser's id for this chat (a UUID; a new one after "שיחה חדשה"). It only groups the requests of one chat in the log. */
  conversationId?: string;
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
  /** This request's id. The browser sends it back with a rating (`PUT /assistant/feedback/:requestId`). */
  requestId: string;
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

/** The two ratings a user can give to one assistant reply. */
export const ASSISTANT_FEEDBACK_RATINGS = ['like', 'dislike'] as const;
export type AssistantFeedbackRating = (typeof ASSISTANT_FEEDBACK_RATINGS)[number];

/** The reasons offered with a dislike (chips). The browser shows each one in Hebrew. */
export const ASSISTANT_FEEDBACK_REASONS = ['wrong_result', 'misunderstood', 'wrong_action', 'slow', 'other'] as const;
export type AssistantFeedbackReason = (typeof ASSISTANT_FEEDBACK_REASONS)[number];

/** The longest optional comment a user may add to a rating, in characters. */
export const ASSISTANT_FEEDBACK_MAX_COMMENT_LENGTH = 500;

/**
 * `PUT /assistant/feedback/:requestId` body: a rating for one assistant reply, and optionally a reason
 * and a comment. Sending it again for the same reply replaces the earlier one (the user may change their mind).
 * Backend: `AssistantFeedbackDto implements AssistantFeedbackRequest`.
 */
export interface AssistantFeedbackRequest {
  rating: AssistantFeedbackRating;
  reason?: AssistantFeedbackReason;
  comment?: string;
}

/** `PUT /assistant/feedback/:requestId` response. */
export interface AssistantFeedbackResult {
  status: 'saved';
}
