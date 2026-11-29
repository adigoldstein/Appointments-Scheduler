import { hasStarted } from '@app/shared/schedule';
import type { ScheduleAppointment, ScheduleDay } from '@app/shared/types';
import type { UpcomingGroup } from './upcoming.types';

/** Appointments from now on, in date and time order, at most `limit` of them. */
export function upcomingAppointments(
  days: readonly ScheduleDay[],
  limit: number,
  now: Date = new Date(),
): { appointments: ScheduleAppointment[]; hasMore: boolean } {
  const all = days
    .flatMap((day) => day.appointments)
    .filter((appointment) => !hasStarted(appointment.date, appointment.start, now))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  return { appointments: all.slice(0, limit), hasMore: all.length > limit };
}

/** Groups an ordered list by date. */
export function groupByDate(appointments: readonly ScheduleAppointment[]): UpcomingGroup[] {
  const groups: UpcomingGroup[] = [];

  for (const appointment of appointments) {
    const last = groups[groups.length - 1];

    if (last && last.date === appointment.date) {
      last.appointments.push(appointment);
    } else {
      groups.push({ date: appointment.date, appointments: [appointment] });
    }
  }

  return groups;
}
