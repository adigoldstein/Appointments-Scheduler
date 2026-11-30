import { HttpErrorResponse } from '@angular/common/http';
import type {
  BookingClashesResponse,
  BookingConflictReason,
  ScheduleAppointment,
  ShrinkBlockedResponse,
} from '@app/shared/types';
import { GENERIC_ERROR_MESSAGE } from '@app/shared/utils';

/** The HTTP status of a failed call, or null when it wasn't an HTTP error (e.g. offline). */
export function httpStatus(error: unknown): number | null {
  return error instanceof HttpErrorResponse ? error.status : null;
}

/**
 * The 409 body of a change refused because bookings would fall outside the new hours
 * (decision 5), or null for any other error. Only the appointment list is used: the English
 * `message` is never shown (ADR-0006).
 */
export function shrinkBlocked(error: unknown): Pick<ShrinkBlockedResponse, 'appointments'> | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) {
    return null;
  }

  const appointments = (error.error as { appointments?: unknown } | null)?.appointments;
  return Array.isArray(appointments) ? { appointments: appointments as ScheduleAppointment[] } : null;
}

/**
 * The server's reason in Hebrew (ADR-0006) for the recurring-rule and cancellation calls. The
 * backend's English messages are matched by their known wording; anything else gets a generic text.
 */
export function toScheduleErrorMessage(error: unknown): string {
  const status = httpStatus(error);
  const message = String((error as HttpErrorResponse | undefined)?.error?.message ?? '');

  if (status === 404) {
    return 'הרשומה לא נמצאה. ייתכן שהיא כבר נמחקה.';
  }

  if (status === 409) {
    if (message.includes('already cancelled')) {
      return 'התור כבר בוטל.';
    }

    if (message.includes('already started')) {
      return 'התור כבר התחיל, ולכן אי אפשר לבטל אותו.';
    }

    return 'אי אפשר לבצע את הפעולה כרגע. רעננו את היומן ונסו שוב.';
  }

  if (status === 400) {
    if (message.includes('Client not found')) {
      return 'הלקוח לא נמצא.';
    }

    if (message.includes('deactivated')) {
      return 'הלקוח לא פעיל, ולכן אי אפשר לקבוע לו תורים.';
    }

    if (message.includes('Meeting type not found') || message.includes('archived')) {
      return 'סוג הפגישה לא נמצא או שהוסר.';
    }

    if (message.includes('no weekly hours')) {
      return 'אין שעות פעילות ביום הזה בשבוע.';
    }

    if (message.includes('in the past')) {
      return 'תאריך ההתחלה לא יכול להיות בעבר.';
    }

    if (message.includes('endDate must not be before')) {
      return 'תאריך הסיום חייב להיות אחרי תאריך ההתחלה.';
    }

    return 'חלק מהפרטים אינם תקינים. בדקו ונסו שוב.';
  }

  return GENERIC_ERROR_MESSAGE;
}

/**
 * The 409 body of a booking that would take dates of a recurring series, or null for any other
 * error. Only `clashes` is used: the English `message` is never shown (ADR-0006).
 */
export function bookingClashes(error: unknown): BookingClashesResponse['clashes'] | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) {
    return null;
  }

  const body = error.error as Partial<BookingClashesResponse> | null;
  return body?.reason === 'series_clash' && Array.isArray(body.clashes) ? body.clashes : null;
}

/** The Hebrew reason a booking was refused (ADR-0006); the backend's English text is never shown. */
export function toBookingErrorMessage(error: unknown): string {
  const status = httpStatus(error);
  const body = (error as HttpErrorResponse | undefined)?.error as
    { message?: unknown; reason?: BookingConflictReason } | null | undefined;
  const message = String(body?.message ?? '');

  if (status === 409) {
    if (body?.reason === 'taken') {
      return 'השעה הזאת כבר תפוסה.';
    }

    if (body?.reason === 'outside_windows') {
      return 'השעה מחוץ לשעות הפעילות.';
    }

    // Editing or moving: the appointment itself changed since the calendar loaded.
    if (message.includes('already cancelled')) {
      return 'התור כבר בוטל. רעננו את היומן.';
    }

    if (message.includes('already started')) {
      return 'התור כבר התחיל, ולכן אי אפשר לשנות אותו.';
    }

    return 'אי אפשר לקבוע את התור כרגע. רעננו את היומן ונסו שוב.';
  }

  if (status === 404) {
    return message.includes('Appointment') ? 'התור לא נמצא. ייתכן שהוא כבר בוטל.' : 'הלקוח או סוג הפגישה לא נמצאו.';
  }

  if (status === 400) {
    if (message.includes('deactivated')) {
      return 'הלקוח לא פעיל, ולכן אי אפשר לקבוע לו תורים.';
    }

    if (message.includes('archived')) {
      return 'סוג הפגישה הוסר.';
    }

    if (message.includes('in the past')) {
      return 'אי אפשר לקבוע תור בזמן שעבר.';
    }

    return 'חלק מהפרטים אינם תקינים. בדקו ונסו שוב.';
  }

  return GENERIC_ERROR_MESSAGE;
}
