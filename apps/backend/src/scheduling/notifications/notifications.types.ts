import type { NotificationKind } from '@app/shared/types';

/** The series as stored on a notification (jsonb): what the rule said when the notification was written. */
export interface NotificationSeriesCopy {
  weekday: number;
  startTime: string;
  clientName: string;
  meetingTypeName: string;
  /** Set when the series ended from this date on (YYYY-MM-DD); absent for a whole-series cancel. */
  endsFrom?: string;
}

/** What a Client's action tells the Provider. */
export interface NotifyProviderInput {
  providerId: string;
  appointmentId: string;
  kind: 'BOOKED' | 'CANCELLED';
  /** The Client. */
  actorId: string;
}

/** What the Provider's (or an Admin's) action tells a Client about one meeting. */
export interface NotifyClientInput {
  clientId: string;
  appointmentId: string;
  kind: NotificationKind;
  /** The Provider or the Admin. */
  actorId: string;
}

/** What the Provider's (or an Admin's) action on a whole series tells its Client. */
export interface NotifyClientOfSeriesInput {
  clientId: string;
  recurringAppointmentId: string;
  kind: 'BOOKED' | 'CANCELLED';
  actorId: string;
  series: NotificationSeriesCopy;
}

/** The decoded paging cursor: the last item of the previous page. */
export interface NotificationCursor {
  /** Postgres' own text of `created_at` (full microseconds). */
  createdAt: string;
  id: string;
}
