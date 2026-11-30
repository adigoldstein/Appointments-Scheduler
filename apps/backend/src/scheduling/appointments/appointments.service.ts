import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import {
  BookingClashesResponse,
  BookingConflictResponse,
  CreateAppointmentRequest,
  Role,
  ScheduleAppointment,
  isValidDate,
  toMinutes,
  toTimeOfDay,
} from '@app/shared/types';
import { User } from '../../auth/entities/user.entity';
import { ProviderSettings } from '../../provider-settings/entities/provider-settings.entity';
import {
  groupByDate,
  loadBookings,
  loadExtraWindows,
  loadWeeklyWindows,
  toLocalBooking,
} from '../availability/availability-data';
import { freeStartTimes, windowsForDate } from '../availability/free-times';
import { israelNow, toIsraelTime } from '../availability/israel-time';
import { bookAppointment, isOverlapViolation } from '../booking/book-appointment';
import { cancelAppointment } from '../booking/cancel-appointment';
import { findSeriesClashes } from '../booking/series-clashes';
import { CreateAppointmentDto } from '../dto/create-appointment.dto';
import { UpdateAppointmentDto } from '../dto/update-appointment.dto';
import { AppointmentEntity } from '../entities/appointment.entity';
import { MeetingTypeEntity } from '../entities/meeting-type.entity';
import { requireSettings } from '../provider-settings-access';
import type { CheckedBooking } from './appointments.types';

/**
 * Booking, editing and cancelling one appointment as the Provider (ADR-0009, steps 6b, 8 and 9):
 * no cancellation window (that is the Client's own cancel, Epic 6). Takes the already-resolved
 * target Provider (ADR-0004).
 */
@Injectable()
export class AppointmentsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Books one meeting for one of the Provider's Clients. Unlike a Client, the Provider may book
   * beyond "open until"; the working hours, the time grid and other bookings still apply (the
   * same free-start calculation as the free times). A date that a recurring rule has not been
   * placed on yet is refused with the list of clashes unless `confirm` is true. Writes through
   * the shared `bookAppointment`, so the BOOKED event carries the real actor.
   */
  create(providerId: string, actorId: string, dto: CreateAppointmentDto): Promise<ScheduleAppointment> {
    const { today } = israelNow();

    if (!isValidDate(dto.date)) {
      throw new BadRequestException('date is not a real date');
    }

    if (dto.date < today) {
      throw new BadRequestException('date cannot be in the past');
    }

    return this.dataSource.transaction(async (manager) => {
      const settings = await requireSettings(manager, providerId, true);
      const checked = await this.checkBooking(manager, settings, dto);

      return this.bookChecked(manager, providerId, actorId, checked);
    });
  }

  /**
   * Edits one appointment as the Provider (Epic 4 step 9). The row is never edited in place
   * (ADR-0009): the old row is marked `CANCELLED` (with its event) and a new `BOOKED` row is
   * written through the shared `bookAppointment`, all in one transaction under the Provider's
   * schedule lock. The new values are checked exactly like a new booking, except that the old row
   * does not count as "taken" (it is about to be freed) and does not clash with itself. The series
   * link is kept only while the Client stays the same (ending the series still cancels it).
   */
  update(
    providerId: string,
    actorId: string,
    appointmentId: string,
    dto: UpdateAppointmentDto,
  ): Promise<ScheduleAppointment> {
    const { today } = israelNow();

    if (dto.date !== undefined && !isValidDate(dto.date)) {
      throw new BadRequestException('date is not a real date');
    }

    if (dto.date !== undefined && dto.date < today) {
      throw new BadRequestException('date cannot be in the past');
    }

    return this.dataSource.transaction(async (manager) => {
      const settings = await requireSettings(manager, providerId, true);
      // Another Provider's appointment is "not found", the same as one that doesn't exist.
      const old = await manager.findOne(AppointmentEntity, { where: { id: appointmentId, providerId } });

      if (!old) {
        throw new NotFoundException('Appointment not found');
      }

      if (old.status === 'CANCELLED') {
        throw new ConflictException('The appointment is already cancelled');
      }

      if (old.startsAt.getTime() <= Date.now()) {
        throw new ConflictException('The appointment has already started');
      }

      const current = toIsraelTime(old.startsAt);
      const checked = await this.checkBooking(
        manager,
        settings,
        {
          clientId: dto.clientId ?? old.clientId,
          meetingTypeId: dto.meetingTypeId ?? old.meetingTypeId,
          date: dto.date ?? current.date,
          start: dto.start ?? toTimeOfDay(current.minutes),
          confirm: dto.confirm,
        },
        old.id,
      );

      // Free the old time first, so the exclusion constraint sees only the new row.
      await cancelAppointment(manager, old, actorId);

      return this.bookChecked(
        manager,
        providerId,
        actorId,
        checked,
        checked.client.id === old.clientId ? (old.recurringAppointmentId ?? undefined) : undefined,
      );
    });
  }

  cancel(providerId: string, actorId: string, appointmentId: string): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      await requireSettings(manager, providerId, true);
      // Another Provider's appointment is "not found", the same as one that doesn't exist.
      const appointment = await manager.findOne(AppointmentEntity, { where: { id: appointmentId, providerId } });

      if (!appointment) {
        throw new NotFoundException('Appointment not found');
      }

      if (appointment.status === 'CANCELLED') {
        throw new ConflictException('The appointment is already cancelled');
      }

      if (appointment.startsAt.getTime() <= Date.now()) {
        throw new ConflictException('The appointment has already started');
      }

      await cancelAppointment(manager, appointment, actorId);
    });
  }

  /**
   * The checks for one booking, shared by `create` and `update`: the Client and meeting type, the
   * free start (windows, time grid, length, other bookings; `ignoreAppointmentId` is not counted)
   * and the series clashes unless confirmed. Throws the 404, 400 and 409 answers.
   */
  private async checkBooking(
    manager: EntityManager,
    settings: ProviderSettings,
    dto: CreateAppointmentRequest,
    ignoreAppointmentId?: string,
  ): Promise<CheckedBooking> {
    const providerId = settings.providerId;
    const { today, notBeforeMinute } = israelNow();
    const client = await manager.findOne(User, { where: { id: dto.clientId } });

    // A missing, foreign or non-Client user gets the same answer (tenant isolation).
    if (!client || client.role !== Role.CLIENT || client.providerId !== providerId) {
      throw new NotFoundException('Client not found');
    }

    if (client.deactivatedAt) {
      throw new BadRequestException('The client is deactivated');
    }

    const meetingType = await manager.findOne(MeetingTypeEntity, { where: { id: dto.meetingTypeId, providerId } });

    if (!meetingType) {
      throw new NotFoundException('Meeting type not found');
    }

    if (meetingType.archivedAt) {
      throw new BadRequestException('The meeting type is archived');
    }

    const startMinutes = toMinutes(dto.start);
    const [weekly, extra, bookings] = await Promise.all([
      loadWeeklyWindows(manager, providerId),
      loadExtraWindows(manager, providerId, dto.date, dto.date),
      loadBookings(manager, providerId, dto.date, dto.date, false),
    ]);
    const input = {
      windows: windowsForDate(dto.date, weekly, extra),
      timeUnitMinutes: settings.timeUnitMinutes,
      lengthMinutes: meetingType.lengthMinutes,
      notBeforeMinute: dto.date === today ? notBeforeMinute : undefined,
    };
    const others = bookings.filter((row) => row.id !== ignoreAppointmentId).map(toLocalBooking);
    const taken = (groupByDate(others).get(dto.date) ?? []).map((booking) => booking.range);

    if (!freeStartTimes({ ...input, bookings: taken }).includes(startMinutes)) {
      const fitsWhenEmpty = freeStartTimes({ ...input, bookings: [] }).includes(startMinutes);
      const body: BookingConflictResponse = fitsWhenEmpty
        ? { message: 'That time is already taken', reason: 'taken' }
        : { message: 'That time is outside the working hours', reason: 'outside_windows' };
      throw new ConflictException(body);
    }

    const range = { start: startMinutes, end: startMinutes + meetingType.lengthMinutes };

    if (!dto.confirm) {
      const clashes = await findSeriesClashes(manager, settings, dto.date, range);

      if (clashes.length > 0) {
        const body: BookingClashesResponse = {
          message: 'The booking would take a date of a recurring series; confirm to book anyway',
          reason: 'series_clash',
          requiresConfirmation: true,
          clashes,
        };
        throw new ConflictException(body);
      }
    }

    return { client, meetingType, date: dto.date, startMinutes, range };
  }

  /** Writes the checked booking through the shared primitive and returns it as the schedule shows it. */
  private async bookChecked(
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
}
