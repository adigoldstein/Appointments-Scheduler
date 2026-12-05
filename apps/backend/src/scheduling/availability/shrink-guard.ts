import { ConflictException } from '@nestjs/common';
import { EntityManager, MoreThan } from 'typeorm';
import { ShrinkBlockedResponse, WeeklyWindow } from '@app/shared/types';
import { AppointmentEntity } from '../entities/appointment.entity';
import { loadExtraWindows, loadWeeklyWindows, toLocalBooking, toScheduleAppointment } from './availability-data';
import type { ExtraWindowRule } from './availability.types';
import { mergeRanges, windowsForDate } from './free-times';

/** What a windows change would leave in place, so the bookings it touches can be checked. */
export interface WindowsAfterChange {
  /** The Provider's whole weekly hours after the change. */
  weekly: readonly WeeklyWindow[];
  /** An extra window that is going away. */
  removedExtraWindowId?: string;
  /** Only bookings on these dates can be hurt by the change (the others are left alone). */
  affects: (date: string) => boolean;
}

/**
 * Decision 5 (ADR-0009): shrinking the windows is blocked, never auto-cancelled. Throws 409 with
 * the list when a `BOOKED` appointment from now on, on an affected date, lay inside a window
 * before the change and would no longer lie fully inside a single window after it. Only bookings
 * the change itself pushes out are listed: one that was already outside the hours (e.g. inserted
 * directly into the database) does not block an unrelated change, and opening a closed day never
 * blocks. Touching windows count as one stretch (as in the free-time calculation); a booking that
 * spans a break does not fit. Off-grid bookings that still fit are fine, and past appointments
 * are never looked at. Run it inside the Provider's schedule lock, before saving the change.
 */
export async function assertBookingsStillFit(
  manager: EntityManager,
  providerId: string,
  change: WindowsAfterChange,
): Promise<void> {
  const future = await manager.find(AppointmentEntity, {
    where: { providerId, status: 'BOOKED', startsAt: MoreThan(new Date()) },
    relations: { client: true, meetingType: true },
    order: { startsAt: 'ASC' },
  });
  const affected = future.map(toLocalBooking).filter((booking) => change.affects(booking.date));

  if (affected.length === 0) {
    return;
  }

  const dates = affected.map((booking) => booking.date).sort();
  const from = dates[0];
  const to = dates[dates.length - 1];
  const weeklyBefore = await loadWeeklyWindows(manager, providerId);
  const extraBefore = await loadExtraWindows(manager, providerId, from, to);
  const extraAfter = extraBefore.filter((window) => window.id !== change.removedExtraWindowId);

  const fits = (
    booking: { date: string; range: { start: number; end: number } },
    weekly: readonly WeeklyWindow[],
    extra: readonly ExtraWindowRule[],
  ) =>
    mergeRanges(windowsForDate(booking.date, weekly, extra)).some(
      (window) => window.start <= booking.range.start && booking.range.end <= window.end,
    );

  const outside = affected.filter(
    (booking) =>
      fits(booking, weeklyBefore, extraBefore) && !fits(booking, change.weekly, extraAfter),
  );

  if (outside.length > 0) {
    const body: ShrinkBlockedResponse = {
      message: 'The change would leave booked appointments outside the working hours; cancel them first',
      appointments: outside.map(toScheduleAppointment),
    };
    throw new ConflictException(body);
  }
}
