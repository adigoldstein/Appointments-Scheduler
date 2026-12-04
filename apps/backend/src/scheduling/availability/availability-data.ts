import { Between, EntityManager, LessThan, MoreThan } from 'typeorm';
import { ScheduleAppointment, WeeklyWindow, addDays, daysBetween, toTimeOfDay } from '@app/shared/types';
import { AppointmentEntity } from '../entities/appointment.entity';
import { ExtraWindowEntity } from '../entities/extra-window.entity';
import { WeeklyWindowEntity } from '../entities/weekly-window.entity';
import type { ExtraWindowRule, LocalBooking } from './availability.types';
import { fromIsraelTime, toIsraelTime } from './israel-time';

/** Loading the data the free-time calculation needs; shared by availability and recurring placement. */

export async function loadWeeklyWindows(
  manager: EntityManager,
  providerId: string,
): Promise<WeeklyWindow[]> {
  const rows = await manager.find(WeeklyWindowEntity, { where: { providerId } });
  return rows.map((row) => ({ weekday: row.weekday, start: hhmm(row.startTime), end: hhmm(row.endTime) }));
}

export async function loadExtraWindows(
  manager: EntityManager,
  providerId: string,
  from: string,
  to: string,
): Promise<ExtraWindowRule[]> {
  const rows = await manager.find(ExtraWindowEntity, {
    where: { providerId, date: Between(from, to) },
  });
  return rows.map((row) => ({ id: row.id, date: row.date, start: hhmm(row.startTime), end: hhmm(row.endTime) }));
}

/** `BOOKED` appointments that touch the range (from its first midnight to the midnight after it). */
export function loadBookings(
  manager: EntityManager,
  providerId: string,
  from: string,
  to: string,
  withDetails: boolean,
): Promise<AppointmentEntity[]> {
  return manager.find(AppointmentEntity, {
    where: {
      providerId,
      status: 'BOOKED',
      startsAt: LessThan(fromIsraelTime(addDays(to, 1), 0)),
      endsAt: MoreThan(fromIsraelTime(from, 0)),
    },
    relations: withDetails ? { client: true, meetingType: true } : undefined,
    order: { startsAt: 'ASC' },
  });
}

/**
 * An appointment in Israel wall-clock terms: its date and minutes since that midnight. The end is
 * converted on its own (not start + duration), so it's right on the nights the clocks change.
 */
export function toLocalBooking(appointment: AppointmentEntity): LocalBooking {
  const start = toIsraelTime(appointment.startsAt);
  const end = toIsraelTime(appointment.endsAt);
  return {
    appointment,
    date: start.date,
    range: { start: start.minutes, end: end.minutes + daysBetween(start.date, end.date) * 1440 },
  };
}

/** An appointment (loaded with its client and meeting type) as the schedule shows it. */
export function toScheduleAppointment({ appointment, date, range }: LocalBooking): ScheduleAppointment {
  return {
    id: appointment.id,
    date,
    start: toTimeOfDay(range.start),
    end: toTimeOfDay(range.end),
    client: { id: appointment.clientId, name: `${appointment.client.firstName} ${appointment.client.lastName}` },
    meetingType: { id: appointment.meetingTypeId, name: appointment.meetingType.name },
    recurringRuleId: appointment.recurringAppointmentId,
  };
}

export function groupByDate(bookings: LocalBooking[]): Map<string, LocalBooking[]> {
  const byDate = new Map<string, LocalBooking[]>();

  for (const booking of bookings) {
    const day = byDate.get(booking.date);

    if (day) {
      day.push(booking);
    } else {
      byDate.set(booking.date, [booking]);
    }
  }

  return byDate;
}

/** Postgres `time` comes back as `HH:MM:SS`. */
export function hhmm(time: string): string {
  return time.slice(0, 5);
}
