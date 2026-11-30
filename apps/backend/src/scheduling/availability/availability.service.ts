import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Between, DataSource, IsNull } from 'typeorm';
import {
  DayFreeTimes,
  ExtraWindow,
  OpeningPreviewResponse,
  OpeningResponse,
  SCHEDULE_RANGE_MAX_DAYS,
  ScheduleDay,
  addDays,
  addMonths,
  daysBetween,
  eachDate,
  earlierOf,
  isValidDate,
  toMinutes,
  toTimeOfDay,
  weekdayOf,
} from '@app/shared/types';
import { ProviderSettings } from '../../provider-settings/entities/provider-settings.entity';
import { CreateExtraWindowDto } from '../dto/create-extra-window.dto';
import { FreeTimesQueryDto } from '../dto/free-times-query.dto';
import { OpenPeriodDto } from '../dto/open-period.dto';
import { ScheduleRangeQueryDto } from '../dto/schedule-range-query.dto';
import { ExtraWindowEntity } from '../entities/extra-window.entity';
import { MeetingTypeEntity } from '../entities/meeting-type.entity';
import { WeeklyWindowEntity } from '../entities/weekly-window.entity';
import { requireSettings } from '../provider-settings-access';
import { bookRulesIntoOpenedDates, previewRulesInOpenedDates } from '../recurring/recurring-placement';
import {
  groupByDate,
  hhmm,
  loadBookings,
  loadExtraWindows,
  loadWeeklyWindows,
  toLocalBooking,
  toScheduleAppointment,
} from './availability-data';
import type { MinuteRange } from './availability.types';
import {
  freeStartTimes,
  isOpenForBooking,
  overlapsOrTouches,
  windowsForDate,
  windowsOnDate,
} from './free-times';
import { israelNow } from './israel-time';
import { assertBookingsStillFit } from './shrink-guard';

/**
 * Availability (ADR-0009, step 4b): one-off extra windows, opening a period, free times and the
 * Provider's days. The calculation itself is pure (free-times.ts); this service loads the data,
 * supplies "today" / "now" in Israel time, and locks the Provider's settings row for every write.
 * Every method takes the already-resolved target Provider (ADR-0004).
 */
@Injectable()
export class AvailabilityService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // --- extra windows ---

  async listExtraWindows(providerId: string, query: ScheduleRangeQueryDto): Promise<ExtraWindow[]> {
    assertRange(query.from, query.to);
    const rows = await this.dataSource.manager.find(ExtraWindowEntity, {
      where: { providerId, date: Between(query.from, query.to) },
      order: { date: 'ASC', startTime: 'ASC' },
    });
    return rows.map(toExtraWindow);
  }

  /** On a date from today on; never overlapping or touching that date's weekly or extra windows. */
  createExtraWindow(providerId: string, dto: CreateExtraWindowDto): Promise<ExtraWindow> {
    assertDate(dto.date, 'date');

    if (dto.start >= dto.end) {
      throw new BadRequestException('An extra window must start before it ends');
    }

    return this.dataSource.transaction(async (manager) => {
      await requireSettings(manager, providerId, true);

      if (dto.date < israelNow().today) {
        throw new BadRequestException('An extra window cannot be in the past');
      }

      const candidate = { start: toMinutes(dto.start), end: toMinutes(dto.end) };
      const weekly = await manager.find(WeeklyWindowEntity, {
        where: { providerId, weekday: weekdayOf(dto.date) },
      });

      if (weekly.some((window) => overlapsOrTouches(candidate, toRange(window)))) {
        throw new BadRequestException('An extra window must not overlap or touch the weekly hours');
      }

      const sameDate = await manager.find(ExtraWindowEntity, { where: { providerId, date: dto.date } });

      if (sameDate.some((window) => overlapsOrTouches(candidate, toRange(window)))) {
        throw new BadRequestException('An extra window must not overlap or touch another one on that date');
      }

      const saved = await manager.save(
        manager.create(ExtraWindowEntity, {
          providerId,
          date: dto.date,
          startTime: dto.start,
          endTime: dto.end,
        }),
      );

      return toExtraWindow(saved);
    });
  }

  /** Refused (409 with the list) while future booked appointments on its date would no longer fit (decision 5). */
  deleteExtraWindow(providerId: string, extraWindowId: string): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      await requireSettings(manager, providerId, true);
      const window = await manager.findOne(ExtraWindowEntity, {
        where: { id: extraWindowId, providerId },
      });

      if (!window) {
        throw new NotFoundException('Extra window not found');
      }

      await assertBookingsStillFit(manager, providerId, {
        weekly: await loadWeeklyWindows(manager, providerId),
        removedExtraWindowId: window.id,
        affects: (date) => date === window.date,
      });
      await manager.remove(window);
    });
  }

  // --- opening ---

  async getOpening(providerId: string): Promise<OpeningResponse> {
    const settings = await requireSettings(this.dataSource.manager, providerId);
    return toOpening(settings, israelNow().today);
  }

  /** What opening up to `until` would do; nothing is saved. */
  async previewOpening(providerId: string, dto: OpenPeriodDto): Promise<OpeningPreviewResponse> {
    const manager = this.dataSource.manager;
    const settings = await requireSettings(manager, providerId);
    const from = assertCanOpen(settings, dto.until, israelNow().today);
    const [weekly, extra] = await Promise.all([
      loadWeeklyWindows(manager, providerId),
      loadExtraWindows(manager, providerId, from, dto.until),
    ]);
    const workingDays = eachDate(from, dto.until).filter(
      (date) => windowsForDate(date, weekly, extra).length > 0,
    ).length;

    const skipped = await previewRulesInOpenedDates(manager, { ...settings, openUntil: dto.until }, from, dto.until);

    return { from, until: dto.until, workingDays, skipped };
  }

  /**
   * Moves "open until" forward (ADR-0009) and books the Provider's recurring rules into the newly
   * open dates, all in one transaction; the future automatic job calls this same method.
   */
  openPeriod(providerId: string, dto: OpenPeriodDto): Promise<OpeningResponse> {
    return this.dataSource.transaction(async (manager) => {
      const settings = await requireSettings(manager, providerId, true);
      const today = israelNow().today;
      const from = assertCanOpen(settings, dto.until, today);
      settings.openUntil = dto.until;
      await manager.save(settings);
      await bookRulesIntoOpenedDates(manager, settings, from, dto.until);
      return toOpening(settings, today);
    });
  }

  // --- free times and days ---

  /** For each open date in the range, when a meeting of the given type can start. */
  async freeTimes(providerId: string, query: FreeTimesQueryDto): Promise<DayFreeTimes[]> {
    assertRange(query.from, query.to);
    const manager = this.dataSource.manager;
    await requireSettings(manager, providerId);
    const meetingType = await manager.findOne(MeetingTypeEntity, {
      where: { id: query.meetingTypeId, providerId, archivedAt: IsNull() },
    });

    if (!meetingType) {
      throw new NotFoundException('Meeting type not found');
    }

    return this.freeTimesForType(providerId, meetingType, query);
  }

  /**
   * The free-times calculation for an already-checked meeting type of the Provider. Shared by the
   * Provider's endpoint and the Client's (Epic 5), which differ only in how the type is checked.
   */
  async freeTimesForType(
    providerId: string,
    meetingType: MeetingTypeEntity,
    range: { from: string; to: string },
    earliest?: { today: string; notBeforeMinute: number },
  ): Promise<DayFreeTimes[]> {
    assertRange(range.from, range.to);
    const manager = this.dataSource.manager;
    const settings = await requireSettings(manager, providerId);
    const { today, notBeforeMinute } = israelNow();
    const dates = eachDate(range.from, range.to).filter((date) =>
      isOpenForBooking(date, today, settings.openUntil),
    );

    if (dates.length === 0) {
      return [];
    }

    const first = dates[0];
    const last = dates[dates.length - 1];
    const [weekly, extra, bookings] = await Promise.all([
      loadWeeklyWindows(manager, providerId),
      loadExtraWindows(manager, providerId, first, last),
      loadBookings(manager, providerId, first, last, false),
    ]);
    const bookingsByDate = groupByDate(bookings.map(toLocalBooking));

    return dates.map((date) => ({
      date,
      // `earliest` (the Client's lead time) is never before now: earlier dates have no starts.
      starts: earliest && date < earliest.today ? [] : freeStartTimes({
        windows: windowsForDate(date, weekly, extra),
        bookings: (bookingsByDate.get(date) ?? []).map((booking) => booking.range),
        timeUnitMinutes: settings.timeUnitMinutes,
        lengthMinutes: meetingType.lengthMinutes,
        notBeforeMinute: earliest
          ? date === earliest.today
            ? earliest.notBeforeMinute
            : undefined
          : date === today
            ? notBeforeMinute
            : undefined,
      }).map(toTimeOfDay),
    }));
  }

  /** The Provider's weekly view: per date, open or not, its windows and its booked appointments. */
  async days(providerId: string, query: ScheduleRangeQueryDto): Promise<ScheduleDay[]> {
    assertRange(query.from, query.to);
    const manager = this.dataSource.manager;
    const settings = await requireSettings(manager, providerId);
    const today = israelNow().today;
    const [weekly, extra, bookings] = await Promise.all([
      loadWeeklyWindows(manager, providerId),
      loadExtraWindows(manager, providerId, query.from, query.to),
      loadBookings(manager, providerId, query.from, query.to, true),
    ]);
    const bookingsByDate = groupByDate(bookings.map(toLocalBooking));

    return eachDate(query.from, query.to).map((date) => ({
      date,
      open: isOpenForBooking(date, today, settings.openUntil),
      windows: windowsOnDate(date, weekly, extra),
      appointments: (bookingsByDate.get(date) ?? []).map(toScheduleAppointment),
    }));
  }
}

// --- validation ---

function assertDate(date: string, field: string): void {
  if (!isValidDate(date)) {
    throw new BadRequestException(`${field} is not a real date`);
  }
}

function assertRange(from: string, to: string): void {
  assertDate(from, 'from');
  assertDate(to, 'to');

  if (to < from) {
    throw new BadRequestException('to must not be before from');
  }

  if (daysBetween(from, to) + 1 > SCHEDULE_RANGE_MAX_DAYS) {
    throw new BadRequestException(`A range may cover at most ${SCHEDULE_RANGE_MAX_DAYS} days`);
  }
}

/**
 * Opening only moves forward, and not past today + the opening limit. Returns the first date that
 * becomes open: the day after the current "open until", or today when nothing ahead is open.
 */
function assertCanOpen(settings: ProviderSettings, until: string, today: string): string {
  assertDate(until, 'until');
  const from = firstNewlyOpenDate(settings, today);

  if (until < from) {
    throw new BadRequestException(`until must be on or after ${from}`);
  }

  const latest = latestUntil(settings, today);

  if (until > latest) {
    throw new BadRequestException(`until is beyond the opening limit (${latest})`);
  }

  return from;
}

function firstNewlyOpenDate(settings: ProviderSettings, today: string): string {
  return settings.openUntil && settings.openUntil >= today ? addDays(settings.openUntil, 1) : today;
}

function latestUntil(settings: ProviderSettings, today: string): string {
  return addDays(today, settings.maxOpenWeeks * 7);
}

/**
 * The dialog proposes one month past what's open now (or today), within the limit; null when the
 * limit is already reached (or was lowered below "open until"), so nothing can be opened now.
 */
function toOpening(settings: ProviderSettings, today: string): OpeningResponse {
  const latest = latestUntil(settings, today);
  const base = settings.openUntil && settings.openUntil >= today ? settings.openUntil : today;
  return {
    openUntil: settings.openUntil,
    maxOpenWeeks: settings.maxOpenWeeks,
    latestUntil: latest,
    suggestedUntil: base >= latest ? null : earlierOf(addMonths(base, 1), latest),
  };
}

// --- mapping ---

function toExtraWindow(row: ExtraWindowEntity): ExtraWindow {
  return { id: row.id, date: row.date, start: hhmm(row.startTime), end: hhmm(row.endTime) };
}

function toRange(window: { startTime: string; endTime: string }): MinuteRange {
  return { start: toMinutes(window.startTime), end: toMinutes(window.endTime) };
}
