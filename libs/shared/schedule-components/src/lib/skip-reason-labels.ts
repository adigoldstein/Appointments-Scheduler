import type { RecurringSkipReason } from '@app/shared/types';

/** Why a rule's date is not booked, in Hebrew. */
export const SKIP_REASON_LABELS: Record<RecurringSkipReason, string> = {
  taken: 'השעה תפוסה',
  outside_windows: 'מחוץ לשעות הפעילות',
  not_yet_open: 'עוד לא נפתח',
};
