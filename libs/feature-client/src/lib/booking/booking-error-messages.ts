import { HttpErrorResponse } from '@angular/common/http';
import type { BookingConflictResponse } from '@app/shared/types';

const GENERIC = 'לא הצלחנו לקבוע את התור. נסו שוב.';

/**
 * The Hebrew text for a failed booking (ADR-0006: the backend's English `message` is never shown).
 * 400 = not an open date, 404 = the meeting type is not available to this Client, 409 = the start
 * was taken or is outside the working hours.
 */
export function bookingErrorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return GENERIC;
  }

  switch (error.status) {
    case 400:
      return 'אפשר לקבוע רק בימים הפתוחים להזמנה';
    case 404:
      return 'סוג הפגישה הזה כבר לא זמין לקביעה. בחרו סוג אחר.';
    case 409:
      return (error.error as Partial<BookingConflictResponse> | null)?.reason === 'taken'
        ? 'השעה הזאת כבר נתפסה, בחרו שעה אחרת'
        : 'השעה הזאת לא זמינה';
    default:
      return GENERIC;
  }
}
