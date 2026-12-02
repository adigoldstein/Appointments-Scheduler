import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, MoreThan } from 'typeorm';
import {
  CreateRecurringAppointmentResponse,
  RecurringAppointment,
  RecurringPreviewResponse,
  RecurringRemovalPreviewResponse,
  RemoveRecurringResponse,
  Role,
  addDays,
  isValidDate,
} from '@app/shared/types';
import { User } from '../../auth/entities/user.entity';
import { ProviderSettings } from '../../provider-settings/entities/provider-settings.entity';
import { hhmm, toLocalBooking, toScheduleAppointment } from '../availability/availability-data';
import { israelNow } from '../availability/israel-time';
import { cancelAppointment } from '../booking/cancel-appointment';
import { notifyClientOfSeries } from '../notifications/notify';
import { CreateRecurringAppointmentDto } from '../dto/create-recurring-appointment.dto';
import { AppointmentEntity } from '../entities/appointment.entity';
import { MeetingTypeEntity } from '../entities/meeting-type.entity';
import { RecurringAppointmentEntity } from '../entities/recurring-appointment.entity';
import { WeeklyWindowEntity } from '../entities/weekly-window.entity';
import { requireSettings } from '../provider-settings-access';
import type { NotificationSeriesCopy } from '../notifications/notifications.types';
import { placeRuleDates, ruleDates, toRuleToPlace } from './recurring-placement';
import type { RuleToPlace } from './recurring.types';

/**
 * Recurring rules (ADR-0009, step 6a): list, preview and create. Creating saves the rule and
 * books every date that is already open; later dates are booked when the period opens
 * (`bookRulesIntoOpenedDates`, called by `AvailabilityService.openPeriod`). Every method takes
 * the already-resolved target Provider (ADR-0004).
 */
@Injectable()
export class RecurringAppointmentsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async list(providerId: string): Promise<RecurringAppointment[]> {
    const rows = await this.dataSource.manager.find(RecurringAppointmentEntity, {
      where: { providerId },
      relations: { client: true, meetingType: true },
      order: { weekday: 'ASC', startTime: 'ASC', startDate: 'ASC' },
    });
    return rows.map(toRecurringAppointment);
  }

  /** What creating the rule would do, date by date; nothing is saved. */
  async preview(providerId: string, dto: CreateRecurringAppointmentDto): Promise<RecurringPreviewResponse> {
    const manager = this.dataSource.manager;
    const { settings, meetingType } = await validate(manager, providerId, dto);
    const rule = toNewRule(providerId, dto, providerId);
    const dates = ruleDates(rule, rule.startDate, horizon(settings, rule));
    return { dates: await placeRuleDates(manager, settings, rule, meetingType.lengthMinutes, dates, false) };
  }

  /** Saves the rule and books it into the open dates; a date that can't be booked is skipped and reported. */
  create(
    providerId: string,
    actorId: string,
    dto: CreateRecurringAppointmentDto,
  ): Promise<CreateRecurringAppointmentResponse> {
    return this.dataSource.transaction(async (manager) => {
      // The Provider's schedule lock first: no other schedule write interleaves with the placement.
      await requireSettings(manager, providerId, true);
      const { settings, client, meetingType } = await validate(manager, providerId, dto);
      const saved = await manager.save(
        manager.create(RecurringAppointmentEntity, {
          providerId,
          clientId: client.id,
          meetingTypeId: meetingType.id,
          weekday: dto.weekday,
          startTime: dto.startTime,
          startDate: dto.startDate,
          endDate: dto.endDate ?? null,
          createdBy: actorId,
        }),
      );
      const rule = toRuleToPlace(saved);
      const dates = ruleDates(rule, rule.startDate, horizon(settings, rule));
      const results = await placeRuleDates(manager, settings, rule, meetingType.lengthMinutes, dates, true);
      // ONE notification for the whole series; the per-date bookings above write none.
      await notifyClientOfSeries(manager, {
        clientId: client.id,
        recurringAppointmentId: saved.id,
        kind: 'BOOKED',
        actorId,
        series: toSeriesCopy({ ...saved, client, meetingType }),
      });

      return { rule: toRecurringAppointment({ ...saved, client, meetingType }), dates: results };
    });
  }

  /** What removing the rule would cancel: its `BOOKED` appointments that start after now. */
  async removalPreview(providerId: string, ruleId: string): Promise<RecurringRemovalPreviewResponse> {
    const manager = this.dataSource.manager;
    await requireRule(manager, providerId, ruleId);
    const appointments = (await futureBookings(manager, providerId, ruleId)).map(toLocalBooking).map(toScheduleAppointment);
    return { count: appointments.length, appointments };
  }

  /**
   * Cancels every future `BOOKED` appointment of the rule (each with its event) and deletes the
   * rule, in one transaction. Past and already cancelled appointments stay (their link to the
   * rule is cleared by the foreign key).
   */
  remove(providerId: string, actorId: string, ruleId: string): Promise<RemoveRecurringResponse> {
    return this.dataSource.transaction(async (manager) => {
      await requireSettings(manager, providerId, true);
      const rule = await requireRule(manager, providerId, ruleId);
      const future = await futureBookings(manager, providerId, ruleId);

      for (const appointment of future) {
        await cancelAppointment(manager, appointment, actorId);
      }

      // ONE notification for the whole series, with a copy of it: the rule is deleted just below.
      await notifyClientOfSeries(manager, {
        clientId: rule.clientId,
        recurringAppointmentId: rule.id,
        kind: 'CANCELLED',
        actorId,
        series: toSeriesCopy(rule),
      });
      await manager.remove(rule);
      return { cancelled: future.length };
    });
  }
}

/** The Provider's own rule; a missing or foreign one gets the same answer (tenant isolation). */
async function requireRule(
  manager: EntityManager,
  providerId: string,
  ruleId: string,
): Promise<RecurringAppointmentEntity> {
  const rule = await manager.findOne(RecurringAppointmentEntity, {
    where: { id: ruleId, providerId },
    relations: { client: true, meetingType: true },
  });

  if (!rule) {
    throw new NotFoundException('Recurring appointment not found');
  }

  return rule;
}

function futureBookings(manager: EntityManager, providerId: string, ruleId: string): Promise<AppointmentEntity[]> {
  return manager.find(AppointmentEntity, {
    where: { providerId, recurringAppointmentId: ruleId, status: 'BOOKED', startsAt: MoreThan(new Date()) },
    relations: { client: true, meetingType: true },
    order: { startsAt: 'ASC' },
  });
}

/**
 * Everything a rule needs to be true before it is previewed or saved. The Client must be one of
 * this Provider's (tenant isolation): a missing, foreign or non-Client user gets the same answer.
 */
async function validate(
  manager: EntityManager,
  providerId: string,
  dto: CreateRecurringAppointmentDto,
): Promise<{ settings: ProviderSettings; client: User; meetingType: MeetingTypeEntity }> {
  assertDates(dto, israelNow().today);
  const settings = await requireSettings(manager, providerId);
  const client = await manager.findOne(User, { where: { id: dto.clientId } });

  if (!client || client.role !== Role.CLIENT || client.providerId !== providerId) {
    throw new BadRequestException('Client not found');
  }

  if (client.deactivatedAt) {
    throw new BadRequestException('The client is deactivated');
  }

  const meetingType = await manager.findOne(MeetingTypeEntity, {
    where: { id: dto.meetingTypeId, providerId },
  });

  if (!meetingType) {
    throw new BadRequestException('Meeting type not found');
  }

  if (meetingType.archivedAt) {
    throw new BadRequestException('The meeting type is archived');
  }

  const hasWeeklyHours = await manager.exists(WeeklyWindowEntity, {
    where: { providerId, weekday: dto.weekday },
  });

  if (!hasWeeklyHours) {
    throw new BadRequestException('The provider has no weekly hours on that weekday');
  }

  return { settings, client, meetingType };
}

function assertDates(dto: CreateRecurringAppointmentDto, today: string): void {
  if (!isValidDate(dto.startDate)) {
    throw new BadRequestException('startDate is not a real date');
  }

  if (dto.startDate < today) {
    throw new BadRequestException('startDate cannot be in the past');
  }

  if (dto.endDate !== undefined) {
    if (!isValidDate(dto.endDate)) {
      throw new BadRequestException('endDate is not a real date');
    }

    if (dto.endDate < dto.startDate) {
      throw new BadRequestException('endDate must not be before startDate');
    }
  }
}

/**
 * The last date a report lists: the rule's end date, or without one, as far as the calendar could
 * ever be opened today (the opening limit) so an endless rule has a finite report.
 */
function horizon(settings: ProviderSettings, rule: RuleToPlace): string {
  const limit = addDays(israelNow().today, settings.maxOpenWeeks * 7);
  const furthest = settings.openUntil && settings.openUntil > limit ? settings.openUntil : limit;
  return rule.endDate && rule.endDate < furthest ? rule.endDate : furthest;
}

function toNewRule(providerId: string, dto: CreateRecurringAppointmentDto, createdBy: string): RuleToPlace {
  return {
    id: null,
    providerId,
    clientId: dto.clientId,
    meetingTypeId: dto.meetingTypeId,
    weekday: dto.weekday,
    startTime: dto.startTime,
    startDate: dto.startDate,
    endDate: dto.endDate ?? null,
    createdBy,
  };
}

function toSeriesCopy(
  row: Pick<RecurringAppointmentEntity, 'client' | 'meetingType' | 'weekday' | 'startTime'>,
): NotificationSeriesCopy {
  return {
    weekday: row.weekday,
    startTime: hhmm(row.startTime),
    clientName: `${row.client.firstName} ${row.client.lastName}`,
    meetingTypeName: row.meetingType.name,
  };
}

function toRecurringAppointment(
  row: Pick<
    RecurringAppointmentEntity,
    'id' | 'client' | 'meetingType' | 'weekday' | 'startTime' | 'startDate' | 'endDate'
  >,
): RecurringAppointment {
  return {
    id: row.id,
    client: { id: row.client.id, name: `${row.client.firstName} ${row.client.lastName}` },
    meetingType: { id: row.meetingType.id, name: row.meetingType.name },
    weekday: row.weekday,
    startTime: hhmm(row.startTime),
    startDate: row.startDate,
    endDate: row.endDate,
  };
}
