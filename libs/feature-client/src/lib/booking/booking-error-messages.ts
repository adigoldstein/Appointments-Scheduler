import { HttpErrorResponse } from '@angular/common/http';
import type { BookingConflictResponse } from '@app/shared/types';

const GENERIC = 'לא הצלחנו לקבוע את התור. נסו שוב.';

/**
 * The Hebrew text for a failed booking (ADR-0006: the backend's English `message` is never shown).
 * 400 = not an open date, 404 = the meeting type is not available to this Client, 409 = the start
 * was taken, is outside the working hours, or is too close to now.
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
      switch ((error.error as Partial<BookingConflictResponse> | null)?.reason) {
        case 'taken':
          return 'השעה הזאת כבר נתפסה, בחרו שעה אחרת';
        case 'too_soon':
          return 'אי אפשר לקבוע תור קרוב מדי. בחרו שעה מאוחרת יותר, או פנו לספק.';
        default:
          return 'השעה הזאת לא זמינה';
      }
    default:
      return GENERIC;
  }
}
