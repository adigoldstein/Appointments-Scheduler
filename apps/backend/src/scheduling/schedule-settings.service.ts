import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, MoreThanOrEqual } from 'typeorm';
import {
  MEETING_TYPES_MAX_COUNT,
  MeetingType,
  Role,
  ScheduleSettingsResponse,
  WEEKLY_WINDOWS_MAX_PER_DAY,
  WeeklyWindow,
  toMinutes,
  weekdayOf,
} from '@app/shared/types';
import { User } from '../auth/entities/user.entity';
import { ProviderSettings } from '../provider-settings/entities/provider-settings.entity';
import { CreateMeetingTypeDto } from './dto/create-meeting-type.dto';
import { ReplaceWeeklyWindowsDto } from './dto/replace-weekly-windows.dto';
import { UpdateMeetingTypeDto } from './dto/update-meeting-type.dto';
import { UpdateScheduleSettingsDto } from './dto/update-schedule-settings.dto';
import { israelNow } from './availability/israel-time';
import { loadWeeklyWindows } from './availability/availability-data';
import { overlapsOrTouches } from './availability/free-times';
import { assertBookingsStillFit } from './availability/shrink-guard';
import { AppointmentEntity } from './entities/appointment.entity';
import { ClientMeetingTypeEntity } from './entities/client-meeting-type.entity';
import { ExtraWindowEntity } from './entities/extra-window.entity';
import { MeetingTypeEntity } from './entities/meeting-type.entity';
import { RecurringAppointmentEntity } from './entities/recurring-appointment.entity';
import { WeeklyWindowEntity } from './entities/weekly-window.entity';
import { requireSettings } from './provider-settings-access';

/**
 * Appointment settings (ADR-0009): time unit, cancellation window, meeting types, weekly windows.
 * Every method takes the already-resolved target Provider (ADR-0004); the controller resolves it.
 *
 * Writes run in a transaction that first locks the Provider's settings row, so two of them for the
 * same Provider (e.g. an Admin and the Provider in two tabs) run one after the other. That keeps
 * the invariants checked here true: every type is on the time unit's grid, the type limit holds,
 * and a new Client gets exactly the defaults that exist when they're created.
 */
@Injectable()
export class ScheduleSettingsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  getSettings(providerId: string): Promise<ScheduleSettingsResponse> {
    return this.readSettings(this.dataSource.manager, providerId);
  }

  /** A new time unit must divide every active meeting type's length, or those types would be off-grid. */
  updateSettings(providerId: string, dto: UpdateScheduleSettingsDto): Promise<ScheduleSettingsResponse> {
    return this.dataSource.transaction(async (manager) => {
      const settings = await this.lockSettings(manager, providerId);
      const offGrid = (await activeMeetingTypes(manager, providerId)).filter(
        (type) => type.lengthMinutes % dto.timeUnitMinutes !== 0,
      );

      if (offGrid.length > 0) {
        throw new BadRequestException(
          `Time unit ${dto.timeUnitMinutes} does not divide the length of: ${offGrid.map((type) => type.name).join(', ')}`,
        );
      }

      settings.timeUnitMinutes = dto.timeUnitMinutes;
      settings.cancellationWindowMinutes = dto.cancellationWindowMinutes;

      if (dto.maxOpenWeeks !== undefined) {
        settings.maxOpenWeeks = dto.maxOpenWeeks;
      }
      await manager.save(settings);

      return this.readSettings(manager, providerId);
    });
  }

  /** A type marked default is also given to the Provider's existing Clients, so it's bookable right away. */
  createMeetingType(providerId: string, dto: CreateMeetingTypeDto): Promise<MeetingType> {
    return this.dataSource.transaction(async (manager) => {
      const settings = await this.lockSettings(manager, providerId);
      assertFitsTimeUnit(dto.lengthMinutes, settings.timeUnitMinutes);

      const count = await manager.count(MeetingTypeEntity, {
        where: { providerId, archivedAt: IsNull() },
      });

      if (count >= MEETING_TYPES_MAX_COUNT) {
        throw new BadRequestException(`No more than ${MEETING_TYPES_MAX_COUNT} meeting types`);
      }

      const saved = await manager.save(
        manager.create(MeetingTypeEntity, { providerId, ...dto, archivedAt: null }),
      );

      if (saved.defaultForClients) {
        const clients = await manager.find(User, {
          where: { providerId, role: Role.CLIENT },
          select: { id: true },
        });

        if (clients.length > 0) {
          await manager.insert(
            ClientMeetingTypeEntity,
            clients.map((client) => ({ clientId: client.id, meetingTypeId: saved.id })),
          );
        }
      }

      return toMeetingType(saved);
    });
  }

  /** Changing `defaultForClients` affects Clients created from now on only. */
  updateMeetingType(
    providerId: string,
    meetingTypeId: string,
    dto: UpdateMeetingTypeDto,
  ): Promise<MeetingType> {
    if (dto.name === undefined && dto.lengthMinutes === undefined && dto.defaultForClients === undefined) {
      throw new BadRequestException('Nothing to update');
    }

    return this.dataSource.transaction(async (manager) => {
      const settings = await this.lockSettings(manager, providerId);
      const meetingType = await requireActiveMeetingType(manager, providerId, meetingTypeId);

      if (dto.lengthMinutes !== undefined) {
        assertFitsTimeUnit(dto.lengthMinutes, settings.timeUnitMinutes);
      }

      return toMeetingType(await manager.save(MeetingTypeEntity, { ...meetingType, ...dto }));
    });
  }

  /**
   * A type that has appointments (of any status) is archived: hidden for new bookings, kept on
   * the existing ones (ADR-0009, decision 4). One that never had any is deleted.
   */
  removeMeetingType(providerId: string, meetingTypeId: string): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      await this.lockSettings(manager, providerId);
      const meetingType = await requireActiveMeetingType(manager, providerId, meetingTypeId);
      const inUse =
        (await manager.exists(AppointmentEntity, { where: { meetingTypeId } })) ||
        (await manager.exists(RecurringAppointmentEntity, { where: { meetingTypeId } }));

      if (inUse) {
        meetingType.archivedAt = new Date();
        await manager.save(meetingType);
      } else {
        await manager.remove(meetingType);
      }
    });
  }

  /** Replaces the whole week at once: what the settings screen edits is the week as a whole. */
  replaceWeeklyWindows(providerId: string, dto: ReplaceWeeklyWindowsDto): Promise<ScheduleSettingsResponse> {
    assertValidWeek(dto.windows);

    return this.dataSource.transaction(async (manager) => {
      await this.lockSettings(manager, providerId);
      await assertApartFromExtraWindows(manager, providerId, dto.windows);
      await assertBookingsStillFit(manager, providerId, {
        weekly: dto.windows,
        affects: await changedWeekdays(manager, providerId, dto.windows),
      });
      await manager.delete(WeeklyWindowEntity, { providerId });

      if (dto.windows.length > 0) {
        await manager.insert(
          WeeklyWindowEntity,
          dto.windows.map((window) => ({
            providerId,
            weekday: window.weekday,
            startTime: window.start,
            endTime: window.end,
          })),
        );
      }

      return this.readSettings(manager, providerId);
    });
  }

  /**
   * A new Client may book the Provider's default meeting types (ADR-0009). Runs inside the
   * caller's create-user transaction, so the Client never exists without their types.
   */
  async grantDefaultMeetingTypes(
    manager: EntityManager,
    clientId: string,
    providerId: string,
  ): Promise<void> {
    // Same lock as the writes above: a type created at this moment is either seen here or
    // sees this Client. No settings row (not onboarded yet) means no types to grant.
    await manager.findOne(ProviderSettings, {
      where: { providerId },
      lock: { mode: 'pessimistic_write' },
    });

    const defaults = await manager.find(MeetingTypeEntity, {
      where: { providerId, defaultForClients: true, archivedAt: IsNull() },
      select: { id: true },
    });

    if (defaults.length > 0) {
      await manager.insert(
        ClientMeetingTypeEntity,
        defaults.map((type) => ({ clientId, meetingTypeId: type.id })),
      );
    }
  }

  private async readSettings(
    manager: EntityManager,
    providerId: string,
  ): Promise<ScheduleSettingsResponse> {
    const settings = await requireSettings(manager, providerId);
    const [meetingTypes, windows] = await Promise.all([
      activeMeetingTypes(manager, providerId),
      manager.find(WeeklyWindowEntity, {
        where: { providerId },
        order: { weekday: 'ASC', startTime: 'ASC' },
      }),
    ]);

    return {
      timeUnitMinutes: settings.timeUnitMinutes,
      cancellationWindowMinutes: settings.cancellationWindowMinutes,
      maxOpenWeeks: settings.maxOpenWeeks,
      openUntil: settings.openUntil,
      meetingTypes: meetingTypes.map(toMeetingType),
      weeklyWindows: windows.map(toWeeklyWindow),
    };
  }

  private lockSettings(manager: EntityManager, providerId: string): Promise<ProviderSettings> {
    return requireSettings(manager, providerId, true);
  }
}

async function requireActiveMeetingType(
  manager: EntityManager,
  providerId: string,
  meetingTypeId: string,
): Promise<MeetingTypeEntity> {
  const meetingType = await manager.findOne(MeetingTypeEntity, {
    where: { id: meetingTypeId, providerId, archivedAt: IsNull() },
  });

  if (!meetingType) {
    throw new NotFoundException('Meeting type not found');
  }

  return meetingType;
}

function activeMeetingTypes(manager: EntityManager, providerId: string): Promise<MeetingTypeEntity[]> {
  return manager.find(MeetingTypeEntity, {
    where: { providerId, archivedAt: IsNull() },
    order: { lengthMinutes: 'ASC', name: 'ASC' },
  });
}

/**
 * Extra windows keep their own grid (ADR-0009): new weekly hours may not overlap or touch an
 * extra window from today on. Past ones don't matter any more.
 */
async function assertApartFromExtraWindows(
  manager: EntityManager,
  providerId: string,
  windows: readonly WeeklyWindow[],
): Promise<void> {
  const extras = await manager.find(ExtraWindowEntity, {
    where: { providerId, date: MoreThanOrEqual(israelNow().today) },
    order: { date: 'ASC' },
  });

  for (const extra of extras) {
    const extraRange = { start: toMinutes(extra.startTime), end: toMinutes(extra.endTime) };
    const clash = windows.some(
      (window) =>
        window.weekday === weekdayOf(extra.date) &&
        overlapsOrTouches(extraRange, { start: toMinutes(window.start), end: toMinutes(window.end) }),
    );

    if (clash) {
      throw new BadRequestException(
        `The weekly hours overlap or touch the extra window on ${extra.date}; delete or move it first`,
      );
    }
  }
}

/** A predicate for the dates whose weekday has different weekly windows after the change. */
async function changedWeekdays(
  manager: EntityManager,
  providerId: string,
  windows: readonly WeeklyWindow[],
): Promise<(date: string) => boolean> {
  const signature = (list: readonly WeeklyWindow[], weekday: number) =>
    list
      .filter((window) => window.weekday === weekday)
      .map((window) => `${window.start}-${window.end}`)
      .sort()
      .join();
  const before = await loadWeeklyWindows(manager, providerId);
  const changed = new Set(
    [0, 1, 2, 3, 4, 5, 6].filter((weekday) => signature(before, weekday) !== signature(windows, weekday)),
  );
  return (date) => changed.has(weekdayOf(date));
}

function assertFitsTimeUnit(lengthMinutes: number, timeUnitMinutes: number): void {
  if (lengthMinutes % timeUnitMinutes !== 0) {
    throw new BadRequestException(
      `Meeting length must be a multiple of the time unit (${timeUnitMinutes} minutes)`,
    );
  }
}

/** Per day: each window starts before it ends, no more than the limit, and none overlap (touching is fine). */
function assertValidWeek(windows: readonly WeeklyWindow[]): void {
  for (let weekday = 0; weekday <= 6; weekday++) {
    const day = windows
      .filter((window) => window.weekday === weekday)
      .sort((a, b) => a.start.localeCompare(b.start));

    if (day.length > WEEKLY_WINDOWS_MAX_PER_DAY) {
      throw new BadRequestException(`No more than ${WEEKLY_WINDOWS_MAX_PER_DAY} windows per day`);
    }

    day.forEach((window, index) => {
      if (window.start >= window.end) {
        throw new BadRequestException('A window must start before it ends');
      }

      const previous = day[index - 1];

      if (previous && window.start < previous.end) {
        throw new BadRequestException('Windows on the same day must not overlap');
      }
    });
  }
}

function toMeetingType(entity: MeetingTypeEntity): MeetingType {
  return {
    id: entity.id,
    name: entity.name,
    lengthMinutes: entity.lengthMinutes,
    defaultForClients: entity.defaultForClients,
  };
}

/** Postgres `time` comes back as `HH:MM:SS`; the API speaks `HH:MM`. */
function toWeeklyWindow(entity: WeeklyWindowEntity): WeeklyWindow {
  return {
    weekday: entity.weekday,
    start: entity.startTime.slice(0, 5),
    end: entity.endTime.slice(0, 5),
  };
}
