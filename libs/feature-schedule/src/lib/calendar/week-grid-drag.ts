import { israelNowMinutes, mergedWindows } from '@app/shared/schedule';
import { toMinutes, type ScheduleDay } from '@app/shared/types';

/**
 * Pure geometry for dragging in the week grid. Everything is minutes since midnight, Israel time,
 * on the day's grid: `window start + n x unit`. The server stays the authority and checks again.
 */

/** The start of the time-unit cell that holds `minute`, or null when it is outside the working windows. */
export function cellStartAt(day: ScheduleDay, unit: number, minute: number): number | null {
  for (const window of mergedWindows(day)) {
    if (minute >= window.start && minute < window.end) {
      const start = window.start + Math.floor((minute - window.start) / unit) * unit;
      return start + unit <= window.end ? start : null;
    }
  }

  return null;
}

/**
 * Whether every time-unit cell from `fromCell` to `toCell` (both cell starts, any order) is inside
 * the working windows, free of bookings and not in the past.
 */
export function rangeIsFree(day: ScheduleDay, unit: number, today: string, fromCell: number, toCell: number): boolean {
  if (day.date < today || unit <= 0) {
    return false;
  }

  const notBefore = day.date === today ? israelNowMinutes() : 0;
  const windows = mergedWindows(day);
  const bookings = day.appointments.map((appointment) => ({
    start: toMinutes(appointment.start),
    end: toMinutes(appointment.end),
  }));

  for (let cell = Math.min(fromCell, toCell); cell <= Math.max(fromCell, toCell); cell += unit) {
    const inWindow = windows.some((window) => cell >= window.start && cell + unit <= window.end);
    const taken = bookings.some((booking) => booking.start < cell + unit && cell < booking.end);

    if (!inWindow || taken || cell < notBefore) {
      return false;
    }
  }

  return true;
}

/** The free start nearest to `minute`, when it is within half a unit; otherwise null. */
export function nearestFreeStart(starts: readonly number[], unit: number, minute: number): number | null {
  let best: number | null = null;

  for (const start of starts) {
    if (best === null || Math.abs(start - minute) < Math.abs(best - minute)) {
      best = start;
    }
  }

  return best !== null && Math.abs(best - minute) <= unit / 2 ? best : null;
}
