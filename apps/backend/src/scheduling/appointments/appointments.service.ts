import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  BookingClashesResponse,
  BookingConflictResponse,
  Role,
  ScheduleAppointment,
  isValidDate,
  toMinutes,
  toTimeOfDay,
} from '@app/shared/types';
import { User } from '../../auth/entities/user.entity';
import {
  groupByDate,
  loadBookings,
  loadExtraWindows,
  loadWeeklyWindows,
  toLocalBooking,
} from '../availability/availability-data';
import { freeStartTimes, windowsForDate } from '../availability/free-times';
import { israelNow } from '../availability/israel-time';
import { bookAppointment, isOverlapViolation } from '../booking/book-appointment';
import { cancelAppointment } from '../booking/cancel-appointment';
import { findSeriesClashes } from '../booking/series-clashes';
import { CreateAppointmentDto } from '../dto/create-appointment.dto';
import { AppointmentEntity } from '../entities/appointment.entity';
import { MeetingTypeEntity } from '../entities/meeting-type.entity';
import { requireSettings } from '../provider-settings-access';

/**
 * Booking and cancelling one appointment as the Provider (ADR-0009, steps 6b and 8): no
 * cancellation window (that is the Client's own cancel, Epic 6). Takes the already-resolved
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
    const { today, notBeforeMinute } = israelNow();

    if (!isValidDate(dto.date)) {
      throw new BadRequestException('date is not a real date');
    }

    if (dto.date < today) {
      throw new BadRequestException('date cannot be in the past');
    }

    return this.dataSource.transaction(async (manager) => {
      const settings = await requireSettings(manager, providerId, true);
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
      const taken = (groupByDate(bookings.map(toLocalBooking)).get(dto.date) ?? []).map((booking) => booking.range);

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

      try {
        const saved = await bookAppointment(manager, {
          providerId,
          clientId: client.id,
          meetingTypeId: meetingType.id,
          date: dto.date,
          startMinutes,
          lengthMinutes: meetingType.lengthMinutes,
          createdBy: actorId,
        });

        return {
          id: saved.id,
          date: dto.date,
          start: dto.start,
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
}
