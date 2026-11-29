import type { ScheduleAppointment } from '@app/shared/types';

/** One date of the upcoming list with its appointments, earliest first. */
export interface UpcomingGroup {
  date: string;
  appointments: ScheduleAppointment[];
}
