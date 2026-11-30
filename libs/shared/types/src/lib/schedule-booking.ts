/**
 * Single-appointment booking API shapes (ADR-0009, Epic 4 step 8): the Provider books one meeting
 * for a Client, also beyond "open until". Dates are `YYYY-MM-DD` and times `HH:MM`, Israel time.
 */

/**
 * `POST /schedule/appointments` body. Backend: `CreateAppointmentDto implements CreateAppointmentRequest`.
 */
export interface CreateAppointmentRequest {
  clientId: string;
  meetingTypeId: string;
  date: string;
  start: string;
  /** True once the Provider approved the series clashes the first attempt listed. Default false. */
  confirm?: boolean;
}

/**
 * `PATCH /schedule/appointments/:appointmentId` body (step 9). Every field is optional; what is
 * left out keeps its current value. Answers with the new `ScheduleAppointment` (an edit writes a
 * new row and cancels the old one, so the id changes). Same 409 bodies as the booking.
 * Backend: `UpdateAppointmentDto implements UpdateAppointmentRequest`.
 */
export interface UpdateAppointmentRequest {
  clientId?: string;
  meetingTypeId?: string;
  date?: string;
  start?: string;
  /** True once the Provider approved the series clashes the first attempt listed. Default false. */
  confirm?: boolean;
}

/** One date of a recurring rule that this booking would take (the rule will skip it when opening). */
export interface BookingSeriesClash {
  date: string;
  /** The Client of the series. */
  clientName: string;
  meetingTypeName: string;
}

/**
 * Why a booking is refused with 409 (besides the series clash, which can be confirmed).
 * `too_soon`: a Client's start is inside the Provider's cancellation window, counted from now.
 */
export type BookingConflictReason = 'taken' | 'outside_windows' | 'too_soon';

/** Why a Client's cancel is refused because of the window: `too_late` = inside the cancellation window. */
export type CancelConflictReason = 'too_late';

/** The 409 body when a Client cancels inside the cancellation window. English `message`. */
export interface CancelConflictResponse {
  message: string;
  reason: CancelConflictReason;
}

/** The 409 body when the start is not a free start for that date. English `message`. */
export interface BookingConflictResponse {
  message: string;
  reason: BookingConflictReason;
}

/**
 * The 409 body when the booking would take a date of an active recurring rule that is not booked
 * yet. Nothing was saved; send the same request with `confirm: true` to book anyway (the series
 * then skips that date when the period opens).
 */
export interface BookingClashesResponse {
  message: string;
  reason: 'series_clash';
  requiresConfirmation: true;
  clashes: BookingSeriesClash[];
}

/**
 * `POST /client/schedule/appointments` body (Epic 5b): a Client books ONE meeting, only on an open
 * date. The Client and their Provider come from the login, never from the body; there is no series
 * and no `confirm`. Answers 201 with a `ScheduleAppointment`; 409 bodies are `BookingConflictResponse`.
 * Backend: `ClientCreateAppointmentDto implements ClientCreateAppointmentRequest`.
 */
export interface ClientCreateAppointmentRequest {
  meetingTypeId: string;
  date: string;
  start: string;
}

/** Which of the Client's own meetings to list: those starting after now, or before it. */
export type ClientAppointmentsScope = 'upcoming' | 'past';

/**
 * `GET /client/schedule/appointments` query. Answers `ScheduleAppointment[]` (BOOKED only): upcoming
 * oldest first, past newest first. Backend: `ClientAppointmentsQueryDto implements ClientAppointmentsQuery`.
 */
export interface ClientAppointmentsQuery {
  scope: ClientAppointmentsScope;
}
