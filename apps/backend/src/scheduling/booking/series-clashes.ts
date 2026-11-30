import { EntityManager } from 'typeorm';
import { BookingSeriesClash, toMinutes, weekdayOf } from '@app/shared/types';
import { ProviderSettings } from '../../provider-settings/entities/provider-settings.entity';
import { hhmm, loadExtraWindows, loadWeeklyWindows } from '../availability/availability-data';
import type { MinuteRange } from '../availability/availability.types';
import { freeStartTimes, isOpenForBooking, windowsForDate } from '../availability/free-times';
import { israelNow } from '../availability/israel-time';
import { RecurringAppointmentEntity } from '../entities/recurring-appointment.entity';

/**
 * The recurring rules this one booking would get in the way of (ADR-0009, "a booking beyond open
 * until is warned about the series"). A rule is affected only when that date is NOT open yet (on
 * an open date the rule was already placed, so a taken time is simply "taken"), the rule covers
 * the date (weekday, start and end date), its client is active, its start is a real free start
 * for that day's windows (otherwise it would be skipped anyway), and its meeting overlaps the new
 * booking. At opening the placement finds the time taken and skips that date by itself.
 */
export async function findSeriesClashes(
  manager: EntityManager,
  settings: ProviderSettings,
  date: string,
  booking: MinuteRange,
): Promise<BookingSeriesClash[]> {
  const { today, notBeforeMinute } = israelNow();

  if (isOpenForBooking(date, today, settings.openUntil)) {
    return [];
  }

  const rules = await manager.find(RecurringAppointmentEntity, {
    where: { providerId: settings.providerId, weekday: weekdayOf(date) },
    relations: { client: true, meetingType: true },
    order: { createdAt: 'ASC' },
  });
  const candidates = rules.filter(
    (rule) => !rule.client.deactivatedAt && rule.startDate <= date && (!rule.endDate || rule.endDate >= date),
  );

  if (candidates.length === 0) {
    return [];
  }

  const [weekly, extra] = await Promise.all([
    loadWeeklyWindows(manager, settings.providerId),
    loadExtraWindows(manager, settings.providerId, date, date),
  ]);
  const windows = windowsForDate(date, weekly, extra);

  return candidates
    .filter((rule) => {
      const start = toMinutes(hhmm(rule.startTime));
      const end = start + rule.meetingType.lengthMinutes;
      const placeable = freeStartTimes({
        windows,
        bookings: [],
        timeUnitMinutes: settings.timeUnitMinutes,
        lengthMinutes: rule.meetingType.lengthMinutes,
        notBeforeMinute: date === today ? notBeforeMinute : undefined,
      }).includes(start);

      return placeable && start < booking.end && booking.start < end;
    })
    .map((rule) => ({
      date,
      clientName: `${rule.client.firstName} ${rule.client.lastName}`,
      meetingTypeName: rule.meetingType.name,
    }));
}
