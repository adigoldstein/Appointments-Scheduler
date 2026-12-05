import type { NotificationItem } from '@app/shared/types';

/** Notifications that were written on one Israel date, newest first. */
export interface NotificationDayGroup {
  /** The Israel date (YYYY-MM-DD) the notifications were written on. */
  date: string;
  items: NotificationItem[];
}
