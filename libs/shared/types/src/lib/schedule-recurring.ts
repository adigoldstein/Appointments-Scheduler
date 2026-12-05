/**
 * Recurring appointment API shapes (ADR-0009, Epic 4 step 6a). Dates are `YYYY-MM-DD` and times
 * `HH:MM`, all Israel time.
 */

/** Why a date of a recurring rule is not booked. A fixed set; the frontend maps each to Hebrew. */
export const RECURRING_SKIP_REASONS = ['taken', 'outside_windows', 'not_yet_open'] as const;

export type RecurringSkipReason = (typeof RECURRING_SKIP_REASONS)[number];

/**
 * `POST /schedule/recurring-appointments` and `.../preview` body. Backend:
 * `CreateRecurringAppointmentDto implements CreateRecurringAppointmentRequest`.
 */
export interface CreateRecurringAppointmentRequest {
  clientId: string;
  meetingTypeId: string;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  startTime: string;
  /** First date the rule may book; not in the past. */
  startDate: string;
  /** Last date the rule may book; omitted = no end. */
  endDate?: string;
}

/** A stored recurring rule ("Dana, every Wednesday at 15:00, regular meeting"). */
export interface RecurringAppointment {
  id: string;
  client: { id: string; name: string };
  meetingType: { id: string; name: string };
  weekday: number;
  startTime: string;
  startDate: string;
  endDate: string | null;
}

/**
 * What happens (or, in a preview, would happen) on one date of a rule. A `booked` row carries no
 * reason; a `skipped` row always does. `not_yet_open` dates are booked when the period opens.
 */
export interface RecurringDateResult {
  date: string;
  outcome: 'booked' | 'skipped';
  reason?: RecurringSkipReason;
}

/** `POST /schedule/recurring-appointments/preview` response: nothing was saved. */
export interface RecurringPreviewResponse {
  dates: RecurringDateResult[];
}

/** `POST /schedule/recurring-appointments` response: the saved rule and what happened per date. */
export interface CreateRecurringAppointmentResponse {
  rule: RecurringAppointment;
  dates: RecurringDateResult[];
}

/** `POST /schedule/recurring-appointments/:ruleId/end` body: the series takes no date from this one on. */
export interface EndRecurringAppointmentRequest {
  /** The first date that is cancelled and no longer taken, YYYY-MM-DD (Israel time). */
  fromDate: string;
}

/** `POST /schedule/recurring-appointments/:ruleId/end` response. */
export interface EndRecurringAppointmentResponse {
  /** How many future appointments were cancelled. */
  cancelled: number;
  /** The rule's last date after the change, YYYY-MM-DD; null when the rule has no end. */
  endDate: string | null;
}

/** Query of `GET /schedule/recurring-appointments/:ruleId/removal-preview`: from this date on; default is from now. */
export interface RecurringRemovalPreviewQuery {
  /** YYYY-MM-DD (Israel time). */
  fromDate?: string;
}
