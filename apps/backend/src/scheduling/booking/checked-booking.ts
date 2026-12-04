import { ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { BookingConflictResponse, ScheduleAppointment, toTimeOfDay } from '@app/shared/types';
import { ProviderSettings } from '../../provider-settings/entities/provider-settings.entity';
import { groupByDate, loadBookings, loadExtraWindows, loadWeeklyWindows, toLocalBooking } from '../availability/availability-data';
import { freeStartTimes, windowsForDate } from '../availability/free-times';
import { israelNow } from '../availability/israel-time';
import { MeetingTypeEntity } from '../entities/meeting-type.entity';
import { bookAppointment, isOverlapViolation } from './book-appointment';
import type { CheckedBooking } from '../appointments/appointments.types';

/**
 * Throws 409 (`taken` / `outside_windows`) unless `startMinutes` is a free start of the Provider on
 * `date` for the meeting type: windows of the day, time grid, length, other BOOKED rows (except
 * `ignoreAppointmentId`) and, for today, the "not before now" rule. Shared by the Provider's and
 * the Client's booking.
 */
export async function assertFreeStart(
  manager: EntityManager,
  settings: ProviderSettings,
  meetingType: MeetingTypeEntity,
  date: string,
  startMinutes: number,
  ignoreAppointmentId?: string,
): Promise<void> {
  const providerId = settings.providerId;
  const { today, notBeforeMinute } = israelNow();
  const [weekly, extra, bookings] = await Promise.all([
    loadWeeklyWindows(manager, providerId),
    loadExtraWindows(manager, providerId, date, date),
    loadBookings(manager, providerId, date, date, false),
  ]);
  const input = {
    windows: windowsForDate(date, weekly, extra),
    timeUnitMinutes: settings.timeUnitMinutes,
    lengthMinutes: meetingType.lengthMinutes,
    notBeforeMinute: date === today ? notBeforeMinute : undefined,
  };
  const others = bookings.filter((row) => row.id !== ignoreAppointmentId).map(toLocalBooking);
  const taken = (groupByDate(others).get(date) ?? []).map((booking) => booking.range);

  if (!freeStartTimes({ ...input, bookings: taken }).includes(startMinutes)) {
    const fitsWhenEmpty = freeStartTimes({ ...input, bookings: [] }).includes(startMinutes);
    const body: BookingConflictResponse = fitsWhenEmpty
      ? { message: 'That time is already taken', reason: 'taken' }
      : { message: 'That time is outside the working hours', reason: 'outside_windows' };
    throw new ConflictException(body);
  }
}

/** Writes the checked booking through `bookAppointment` and returns it as the schedule shows it. */
export async function saveCheckedBooking(
  manager: EntityManager,
  providerId: string,
  actorId: string,
  { client, meetingType, date, startMinutes, range }: CheckedBooking,
  recurringAppointmentId?: string,
): Promise<ScheduleAppointment> {
  try {
    const saved = await bookAppointment(manager, {
      providerId,
      clientId: client.id,
      meetingTypeId: meetingType.id,
      date,
      startMinutes,
      lengthMinutes: meetingType.lengthMinutes,
      createdBy: actorId,
      recurringAppointmentId,
    });

    return {
      id: saved.id,
      date,
      start: toTimeOfDay(startMinutes),
      end: toTimeOfDay(range.end),
      client: { id: client.id, name: `${client.firstName} ${client.lastName}` },
      meetingType: { id: meetingType.id, name: meetingType.name },
      recurringRuleId: recurringAppointmentId ?? null,
    };
  } catch (error) {
    // A race the check could not see: Postgres' exclusion constraint is the backstop.
    if (isOverlapViolation(error)) {
      const body: BookingConflictResponse = { message: 'That time is already taken', reason: 'taken' };
      throw new ConflictException(body);
    }

    throw error;
  }
}

