import { HttpErrorResponse } from '@angular/common/http';
import type { CancelConflictResponse } from '@app/shared/types';

const GENERIC = 'לא הצלחנו לבטל את התור. נסו שוב.';

/**
 * The Hebrew text for a failed cancel (ADR-0006: the backend's English `message` is never shown).
 * 404 = not found (or already gone), 409 `too_late` = inside the cancellation window, any other
 * 409 = already cancelled or already started.
 */
export function cancelErrorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return GENERIC;
  }

  switch (error.status) {
    case 404:
      return 'הרשומה לא נמצאה. ייתכן שהתור כבר בוטל.';
    case 409:
      return (error.error as Partial<CancelConflictResponse> | null)?.reason === 'too_late'
        ? 'אי אפשר לבטל תור בתוך חלון הביטול. לביטול פנו למטפל.'
        : 'אי אפשר לבטל את התור הזה.';
    default:
      return GENERIC;
  }
}
