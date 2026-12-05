/**
 * In-app notifications API shapes (Epic 7). A notification is written when something happens
 * to a meeting (or a series) that the OTHER side should know about; each user reads only their
 * own. Dates are `YYYY-MM-DD` and times `HH:MM`, Israel time.
 */

/** What happened: booked, cancelled, or edited/moved (an edit is ONE `CHANGED`, not cancel + book). */
export type NotificationKind = 'BOOKED' | 'CANCELLED' | 'CHANGED';

/** The meeting a notification is about (for `CHANGED`, the NEW meeting). */
export interface NotificationAppointment {
  id: string;
  date: string;
  start: string;
  end: string;
  meetingType: { id: string; name: string };
}

/**
 * The recurring series a notification is about (a series creates ONE notification, not one per
 * date). A copy taken when the notification was written, so it stays readable after the series
 * is removed; `id` is then null.
 */
export interface NotificationSeries {
  id: string | null;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  startTime: string;
  clientName: string;
  meetingTypeName: string;
  /** Set when the series ended from this date on (YYYY-MM-DD); absent for a whole-series cancel. */
  endsFrom?: string;
}

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  read: boolean;
  /** ISO instant. */
  createdAt: string;
  /** For a Provider: the Client's name. For a Client: the Provider's business name, else the Provider's name. */
  otherPartyName: string;
  /** Set for a single meeting. */
  appointment?: NotificationAppointment;
  /** Set for a series. */
  series?: NotificationSeries;
}

/**
 * `GET /notifications` query. Backend: `NotificationsQueryDto implements NotificationsQuery`.
 * `limit` is 1 to 20 (default 20); `cursor` is the opaque `nextCursor` of the previous page.
 */
export interface NotificationsQuery {
  cursor?: string;
  limit?: number;
}

/** One page of the last 30 days, newest first. `unreadCount` counts all unread ones in those 30 days. */
export interface NotificationsPage {
  items: NotificationItem[];
  /** Null on the last page. */
  nextCursor: string | null;
  unreadCount: number;
}

/** `POST /notifications/read-all` response. */
export interface MarkAllReadResponse {
  updated: number;
}
