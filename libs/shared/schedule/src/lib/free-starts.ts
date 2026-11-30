import { toMinutes, type ScheduleDay } from '@app/shared/types';
import { israelNowMinutes } from './schedule-dates';

/** The day's working windows as minute ranges, sorted, with touching or overlapping ones joined. */
export function mergedWindows(day: ScheduleDay): { start: number; end: number }[] {
  const windows = day.windows
    .map((window) => ({ start: toMinutes(window.start), end: toMinutes(window.end) }))
    .filter((window) => window.start < window.end)
    .sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];

  for (const window of windows) {
    const last = merged[merged.length - 1];

    if (last && window.start <= last.end) {
      last.end = Math.max(last.end, window.end);
    } else {
      merged.push({ ...window });
    }
  }

  return merged;
}

/**
 * When a meeting of `lengthMinutes` can start on a day the weekly view already loaded: for every
 * window the grid `window start + n x unit` where the whole meeting fits in the window, misses
 * every booking and (today) is not in the past. It mirrors the server's free-start calculation
 * (so the grid can offer only real slots without another request); the server stays the
 * authority and checks again when the booking is saved. Minutes since midnight, Israel time.
 */
export function freeStartsOfDay(
  day: ScheduleDay,
  unitMinutes: number,
  lengthMinutes: number,
  today: string,
): number[] {
  if (day.date < today || unitMinutes <= 0 || lengthMinutes <= 0) {
    return [];
  }

  const notBefore = day.date === today ? israelNowMinutes() : 0;
  const bookings = day.appointments.map((appointment) => ({
    start: toMinutes(appointment.start),
    end: toMinutes(appointment.end),
  }));
  const starts: number[] = [];

  for (const window of mergedWindows(day)) {
    for (let start = window.start; start + lengthMinutes <= window.end; start += unitMinutes) {
      const end = start + lengthMinutes;

      if (start >= notBefore && !bookings.some((booking) => booking.start < end && start < booking.end)) {
        starts.push(start);
      }
    }
  }

  return starts;
}
