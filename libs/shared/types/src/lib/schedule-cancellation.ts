/**
 * Cancellation API shapes (ADR-0009, Epic 4 step 6b). A cancelled appointment is marked
 * `CANCELLED`, never deleted. Dates are `YYYY-MM-DD` and times `HH:MM`, all Israel time.
 */
import type { ScheduleAppointment } from './schedule-availability';

/** What an `AppointmentEvent` records (an immutable log; one row per change). */
export type AppointmentEventKind = 'BOOKED' | 'CANCELLED';

/**
 * `GET /schedule/recurring-appointments/:ruleId/removal-preview` response: the future `BOOKED`
 * appointments that removing the rule would cancel (nothing is changed).
 */
export interface RecurringRemovalPreviewResponse {
  count: number;
  appointments: ScheduleAppointment[];
}

/** `DELETE /schedule/recurring-appointments/:ruleId` response. */
export interface RemoveRecurringResponse {
  /** How many future appointments were cancelled with the rule. */
  cancelled: number;
}

/**
 * The 409 body of `PUT /schedule/weekly-windows` and `DELETE /schedule/extra-windows/:id` when the
 * change would leave future `BOOKED` appointments outside the windows (decision 5: blocked, never
 * auto-cancelled). Nothing was saved or cancelled.
 */
export interface ShrinkBlockedResponse {
  /** English; the frontend shows its own Hebrew text. */
  message: string;
  appointments: ScheduleAppointment[];
}
