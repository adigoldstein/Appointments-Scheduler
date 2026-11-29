import { EntityManager } from 'typeorm';
import { OpeningSkippedEntry, RecurringDateResult, eachDate, toMinutes, weekdayOf } from '@app/shared/types';
import { ProviderSettings } from '../../provider-settings/entities/provider-settings.entity';
import {
  groupByDate,
  hhmm,
  loadBookings,
  loadExtraWindows,
  loadWeeklyWindows,
  toLocalBooking,
} from '../availability/availability-data';
import type { ExtraWindowRule, MinuteRange } from '../availability/availability.types';
import { freeStartTimes, isOpenForBooking, windowsForDate } from '../availability/free-times';
import { israelNow } from '../availability/israel-time';
import { bookAppointment, isOverlapViolation } from '../booking/book-appointment';
import { RecurringAppointmentEntity } from '../entities/recurring-appointment.entity';
import type { RuleToPlace } from './recurring.types';

const SAVEPOINT = 'recurring_date';

/** The dates of a rule inside `[from, to]`: its weekday, from its start date up to its end date. */
export function ruleDates(rule: RuleToPlace, from: string, to: string): string[] {
  const first = from > rule.startDate ? from : rule.startDate;
  const last = rule.endDate && rule.endDate < to ? rule.endDate : to;
  return eachDate(first, last).filter((date) => weekdayOf(date) === rule.weekday);
}

/**
 * Books (`apply`) or only checks (a preview) a rule on the given dates, and says what happened on
 * each. A date is booked only when the rule's start time is a free start for that day's windows
 * (the same calculation as the free times); dates after "open until" are left for when the
 * period opens. One taken date never fails the others: each booking runs under a savepoint, so
 * if Postgres' exclusion constraint refuses it (a race the check could not see) only that date
 * is rolled back and reported as taken. With `apply` the manager must be inside a transaction.
 * `planned` lets a dry run over several rules see what the earlier rules would have booked
 * (date -> ranges); it is read at the start and extended with this rule's bookings.
 */
export async function placeRuleDates(
  manager: EntityManager,
  settings: ProviderSettings,
  rule: RuleToPlace,
  lengthMinutes: number,
  dates: readonly string[],
  apply: boolean,
  planned?: Map<string, MinuteRange[]>,
): Promise<RecurringDateResult[]> {
  if (dates.length === 0) {
    return [];
  }

  const { today, notBeforeMinute } = israelNow();
  const open = dates.filter((date) => isOpenForBooking(date, today, settings.openUntil));
  const startMinutes = toMinutes(rule.startTime);
  const bookingsByDate = new Map<string, MinuteRange[]>();
  let weekly: Awaited<ReturnType<typeof loadWeeklyWindows>> = [];
  let extra: ExtraWindowRule[] = [];

  if (open.length > 0) {
    const first = open[0];
    const last = open[open.length - 1];
    const [loadedWeekly, loadedExtra, bookings] = await Promise.all([
      loadWeeklyWindows(manager, rule.providerId),
      loadExtraWindows(manager, rule.providerId, first, last),
      loadBookings(manager, rule.providerId, first, last, false),
    ]);
    weekly = loadedWeekly;
    extra = loadedExtra;

    for (const [date, day] of groupByDate(bookings.map(toLocalBooking))) {
      bookingsByDate.set(
        date,
        day.map((booking) => booking.range),
      );
    }
  }

  for (const [date, ranges] of planned ?? []) {
    bookingsByDate.set(date, [...(bookingsByDate.get(date) ?? []), ...ranges]);
  }

  const results: RecurringDateResult[] = [];

  for (const date of dates) {
    if (!isOpenForBooking(date, today, settings.openUntil)) {
      results.push({ date, outcome: 'skipped', reason: 'not_yet_open' });
      continue;
    }

    const input = {
      windows: windowsForDate(date, weekly, extra),
      timeUnitMinutes: settings.timeUnitMinutes,
      lengthMinutes,
      notBeforeMinute: date === today ? notBeforeMinute : undefined,
    };
    const day = bookingsByDate.get(date) ?? [];

    if (!freeStartTimes({ ...input, bookings: day }).includes(startMinutes)) {
      const fitsWhenEmpty = freeStartTimes({ ...input, bookings: [] }).includes(startMinutes);
      results.push({ date, outcome: 'skipped', reason: fitsWhenEmpty ? 'taken' : 'outside_windows' });
      continue;
    }

    if (apply && !(await bookUnderSavepoint(manager, rule, date, startMinutes, lengthMinutes))) {
      results.push({ date, outcome: 'skipped', reason: 'taken' });
      continue;
    }

    day.push({ start: startMinutes, end: startMinutes + lengthMinutes });
    bookingsByDate.set(date, day);
    planned?.set(date, [...(planned.get(date) ?? []), { start: startMinutes, end: startMinutes + lengthMinutes }]);
    results.push({ date, outcome: 'booked' });
  }

  return results;
}

/** False when Postgres refused the booking as an overlap; the savepoint keeps the rest intact. */
async function bookUnderSavepoint(
  manager: EntityManager,
  rule: RuleToPlace,
  date: string,
  startMinutes: number,
  lengthMinutes: number,
): Promise<boolean> {
  await manager.query(`SAVEPOINT ${SAVEPOINT}`);

  try {
    await bookAppointment(manager, {
      providerId: rule.providerId,
      clientId: rule.clientId,
      meetingTypeId: rule.meetingTypeId,
      date,
      startMinutes,
      lengthMinutes,
      createdBy: rule.createdBy,
      recurringAppointmentId: rule.id ?? undefined,
    });
    await manager.query(`RELEASE SAVEPOINT ${SAVEPOINT}`);
    return true;
  } catch (error) {
    await manager.query(`ROLLBACK TO SAVEPOINT ${SAVEPOINT}`);

    if (isOverlapViolation(error)) {
      return false;
    }

    throw error;
  }
}

/**
 * The opening hook (ADR-0009): books the Provider's recurring rules into the dates `[from, until]`
 * that just became open. Runs inside the opening transaction; "open until" is already set on
 * `settings`. A rule of a deactivated Client is left alone. Skipped dates are not reported yet
 * (the opening preview and Client notifications come later).
 */
export async function bookRulesIntoOpenedDates(
  manager: EntityManager,
  settings: ProviderSettings,
  from: string,
  until: string,
): Promise<void> {
  const rules = await manager.find(RecurringAppointmentEntity, {
    where: { providerId: settings.providerId },
    relations: { client: true, meetingType: true },
    order: { createdAt: 'ASC' },
  });

  for (const row of rules) {
    if (row.client.deactivatedAt) {
      continue;
    }

    const rule = toRuleToPlace(row);
    const dates = ruleDates(rule, from, until);
    await placeRuleDates(manager, settings, rule, row.meetingType.lengthMinutes, dates, true);
  }
}

/**
 * A dry run of `bookRulesIntoOpenedDates`: the dates of the Provider's rules in `[from, until]`
 * that opening would skip, with who and why, sorted by date. Nothing is saved. `settings` must
 * already carry the new "open until" (a copy), so the placement sees the dates as open.
 */
export async function previewRulesInOpenedDates(
  manager: EntityManager,
  settings: ProviderSettings,
  from: string,
  until: string,
): Promise<OpeningSkippedEntry[]> {
  const rules = await manager.find(RecurringAppointmentEntity, {
    where: { providerId: settings.providerId },
    relations: { client: true, meetingType: true },
    order: { createdAt: 'ASC' },
  });
  const planned = new Map<string, MinuteRange[]>();
  const skipped: OpeningSkippedEntry[] = [];

  for (const row of rules) {
    if (row.client.deactivatedAt) {
      continue;
    }

    const rule = toRuleToPlace(row);
    const dates = ruleDates(rule, from, until);
    const results = await placeRuleDates(manager, settings, rule, row.meetingType.lengthMinutes, dates, false, planned);

    for (const result of results) {
      if (result.outcome === 'skipped' && result.reason && result.reason !== 'not_yet_open') {
        skipped.push({
          date: result.date,
          clientName: `${row.client.firstName} ${row.client.lastName}`,
          meetingTypeName: row.meetingType.name,
          reason: result.reason,
        });
      }
    }
  }

  return skipped.sort((x, y) => x.date.localeCompare(y.date) || x.clientName.localeCompare(y.clientName));
}

export function toRuleToPlace(row: RecurringAppointmentEntity): RuleToPlace {
  return {
    id: row.id,
    providerId: row.providerId,
    clientId: row.clientId,
    meetingTypeId: row.meetingTypeId,
    weekday: row.weekday,
    startTime: hhmm(row.startTime),
    startDate: row.startDate,
    endDate: row.endDate,
    createdBy: row.createdBy,
  };
}
