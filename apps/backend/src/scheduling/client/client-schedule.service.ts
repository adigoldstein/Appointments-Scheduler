import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, LessThan, MoreThan } from 'typeorm';
import {
  BookingConflictResponse,
  CancelConflictResponse,
  ClientAppointmentsScope,
  ClientMeetingType,
  DayFreeTimes,
  Role,
  ScheduleAppointment,
  isValidDate,
  toMinutes,
  toTimeOfDay,
} from '@app/shared/types';
import { User } from '../../auth/entities/user.entity';
import { AvailabilityService } from '../availability/availability.service';
import { toLocalBooking, toScheduleAppointment } from '../availability/availability-data';
import { isOpenForBooking } from '../availability/free-times';
import { earliestClientBooking, israelNow, toIsraelTime } from '../availability/israel-time';
import { cancelAppointment } from '../booking/cancel-appointment';
import { assertFreeStart, saveCheckedBooking } from '../booking/checked-booking';
import { notifyProvider } from '../notifications/notify';
import { ClientCreateAppointmentDto } from '../dto/client-create-appointment.dto';
import { ClientFreeTimesQueryDto } from '../dto/client-free-times-query.dto';
import { AppointmentEntity } from '../entities/appointment.entity';
import { ClientMeetingTypeEntity } from '../entities/client-meeting-type.entity';
import { requireSettings } from '../provider-settings-access';
import { ClientBookingPreview, ClientCancelPreview } from './client-schedule.types';

/** How many of the Client's own meetings one list returns (a POC cap, not paging). */
const MAX_OWN_APPOINTMENTS = 100;

/**
 * What a Client may see of the schedule (Epic 5a): only their own Provider's open dates, only the
 * meeting types the Provider allowed them. The Provider is read from the logged-in Client's row,
 * never from the request.
 */
@Injectable()
export class ClientScheduleService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly availabilityService: AvailabilityService,
  ) {}

  async freeTimes(
    clientId: string,
    query: ClientFreeTimesQueryDto,
  ): Promise<DayFreeTimes[]> {
    const providerId = await this.providerIdOf(clientId);
    // Allowed for this Client, and an active type of their Provider; otherwise the same 404.
    const link = await this.dataSource.manager.findOne(
      ClientMeetingTypeEntity,
      {
        where: {
          clientId,
          meetingTypeId: query.meetingTypeId,
          meetingType: { providerId, archivedAt: IsNull() },
        },
        relations: { meetingType: true },
      },
    );

    if (!link) {
      throw new NotFoundException('Meeting type not found');
    }

    const settings = await requireSettings(this.dataSource.manager, providerId);

    // A Client's free starts begin after the cancellation window, counted from now.
    return this.availabilityService.freeTimesForType(
      providerId,
      link.meetingType,
      query,
      earliestClientBooking(settings.cancellationWindowMinutes),
    );
  }

  async meetingTypes(clientId: string): Promise<ClientMeetingType[]> {
    const providerId = await this.providerIdOf(clientId);
    const links = await this.dataSource.manager.find(ClientMeetingTypeEntity, {
      where: { clientId, meetingType: { providerId, archivedAt: IsNull() } },
      relations: { meetingType: true },
    });

    return links
      .map(({ meetingType }) => ({
        id: meetingType.id,
        name: meetingType.name,
        lengthMinutes: meetingType.lengthMinutes,
      }))
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name) || a.lengthMinutes - b.lengthMinutes,
      );
  }

  /**
   * The Client's own BOOKED meetings (Epic 5d). Upcoming = starts after now, oldest first; past =
   * started before now, newest first. Only rows of this Client with their own Provider; capped.
   */
  async appointments(
    clientId: string,
    scope: ClientAppointmentsScope,
  ): Promise<ScheduleAppointment[]> {
    const providerId = await this.providerIdOf(clientId);
    const now = new Date();
    const rows = await this.dataSource.manager.find(AppointmentEntity, {
      where: {
        providerId,
        clientId,
        status: 'BOOKED',
        startsAt: scope === 'upcoming' ? MoreThan(now) : LessThan(now),
      },
      relations: { client: true, meetingType: true },
      order: { startsAt: scope === 'upcoming' ? 'ASC' : 'DESC' },
      take: MAX_OWN_APPOINTMENTS,
    });

    return rows.map(toLocalBooking).map(toScheduleAppointment);
  }

  /**
   * Books ONE meeting for the logged-in Client (Epic 5b). Unlike the Provider, a Client may only
   * book an open date (up to "open until"), has no series check and no confirm. Everything runs
   * under the Provider's schedule lock; the BOOKED event carries the Client as actor.
   */
  async createAppointment(
    clientId: string,
    dto: ClientCreateAppointmentDto,
  ): Promise<ScheduleAppointment> {
    return this.dataSource.transaction(async (manager) => {
      const { client, providerId, meetingType, startMinutes } = await this.checkBooking(manager, clientId, dto, true);
      const saved = await saveCheckedBooking(manager, providerId, clientId, {
        client,
        meetingType,
        date: dto.date,
        startMinutes,
        range: { start: startMinutes, end: startMinutes + meetingType.lengthMinutes },
      });
      await notifyProvider(manager, { providerId, appointmentId: saved.id, kind: 'BOOKED', actorId: clientId });

      return saved;
    });
  }

  /**
   * Runs exactly the checks of `createAppointment` and writes nothing (the assistant uses it to
   * validate a proposal before asking the Client to confirm). Throws the same errors.
   */
  async previewBooking(clientId: string, dto: ClientCreateAppointmentDto): Promise<ClientBookingPreview> {
    const { meetingType, startMinutes } = await this.checkBooking(this.dataSource.manager, clientId, dto, false);

    return {
      date: dto.date,
      start: dto.start,
      end: toTimeOfDay(startMinutes + meetingType.lengthMinutes),
      meetingType: { id: meetingType.id, name: meetingType.name, lengthMinutes: meetingType.lengthMinutes },
    };
  }

  /**
   * Cancels one of the logged-in Client's own BOOKED meetings (Epic 6). Unlike the Provider, a
   * Client may not cancel inside the cancellation window. Another Client's or Provider's
   * appointment is the same 404 as a missing one. The CANCELLED event carries the Client as actor.
   */
  async cancelAppointment(clientId: string, appointmentId: string): Promise<void> {
    const providerId = await this.providerIdOf(clientId);

    await this.dataSource.transaction(async (manager) => {
      const appointment = await this.checkCancel(manager, clientId, providerId, appointmentId, true);

      await cancelAppointment(manager, appointment, clientId);
      await notifyProvider(manager, { providerId, appointmentId: appointment.id, kind: 'CANCELLED', actorId: clientId });
    });
  }

  /** Runs exactly the checks of `cancelAppointment` and writes nothing (assistant proposals). */
  async previewCancel(clientId: string, appointmentId: string): Promise<ClientCancelPreview> {
    const providerId = await this.providerIdOf(clientId);
    const appointment = await this.checkCancel(this.dataSource.manager, clientId, providerId, appointmentId, false);
    const start = toIsraelTime(appointment.startsAt);
    const end = toIsraelTime(appointment.endsAt);

    return {
      id: appointment.id,
      date: start.date,
      start: toTimeOfDay(start.minutes),
      end: toTimeOfDay(end.minutes),
      meetingType: { id: appointment.meetingType.id, name: appointment.meetingType.name },
    };
  }

  /** The booking rules, shared by the real booking (`forWrite`: under the Provider's lock) and the preview. */
  private async checkBooking(manager: EntityManager, clientId: string, dto: ClientCreateAppointmentDto, forWrite: boolean) {
    const { today } = israelNow();

    if (!isValidDate(dto.date)) {
      throw new BadRequestException('date is not a real date');
    }

    if (dto.date < today) {
      throw new BadRequestException('date cannot be in the past');
    }

    const client = await manager.findOne(User, {
      where: { id: clientId, role: Role.CLIENT },
    });

    if (!client || client.deactivatedAt) {
      throw new ForbiddenException('This account is not active');
    }

    if (!client.providerId) {
      throw new ForbiddenException('This account has no provider');
    }

    const providerId = client.providerId;
    const settings = await requireSettings(manager, providerId, forWrite);
    // Allowed for this Client, and an active type of their Provider; otherwise the same 404.
    const link = await manager.findOne(ClientMeetingTypeEntity, {
      where: {
        clientId,
        meetingTypeId: dto.meetingTypeId,
        meetingType: { providerId, archivedAt: IsNull() },
      },
      relations: { meetingType: true },
    });

    if (!link) {
      throw new NotFoundException('Meeting type not found');
    }

    if (!isOpenForBooking(dto.date, today, settings.openUntil)) {
      throw new BadRequestException('Clients can only book dates that are open');
    }

    const meetingType = link.meetingType;
    const startMinutes = toMinutes(dto.start);
    const earliest = earliestClientBooking(settings.cancellationWindowMinutes);

    if (dto.date < earliest.today || (dto.date === earliest.today && startMinutes < earliest.notBeforeMinute)) {
      const body: BookingConflictResponse = {
        message: 'Clients cannot book within the cancellation window',
        reason: 'too_soon',
      };
      throw new ConflictException(body);
    }

    await assertFreeStart(manager, settings, meetingType, dto.date, startMinutes);

    return { client, providerId, meetingType, startMinutes };
  }

  /** The cancel rules, shared by the real cancel (`forWrite`: under the Provider's lock) and the preview. */
  private async checkCancel(
    manager: EntityManager,
    clientId: string,
    providerId: string,
    appointmentId: string,
    forWrite: boolean,
  ): Promise<AppointmentEntity> {
    const settings = await requireSettings(manager, providerId, forWrite);
    const appointment = await manager.findOne(AppointmentEntity, {
      where: { id: appointmentId, providerId, clientId },
      relations: { meetingType: true },
    });

    if (!appointment) {
      throw new NotFoundException('Appointment not found');
    }

    if (appointment.status === 'CANCELLED') {
      throw new ConflictException('The appointment is already cancelled');
    }

    const now = new Date();

    if (appointment.startsAt.getTime() <= now.getTime()) {
      throw new ConflictException('The appointment has already started');
    }

    const earliest = earliestClientBooking(settings.cancellationWindowMinutes, now);
    const { date, minutes } = toIsraelTime(appointment.startsAt);

    if (date < earliest.today || (date === earliest.today && minutes < earliest.notBeforeMinute)) {
      const body: CancelConflictResponse = {
        message: 'Clients cannot cancel within the cancellation window',
        reason: 'too_late',
      };
      throw new ConflictException(body);
    }

    return appointment;
  }

  /** The Client's own Provider; a deactivated Client, or one without a Provider, is refused (403). */
  private async providerIdOf(clientId: string): Promise<string> {
    const client = await this.dataSource.manager.findOne(User, {
      where: { id: clientId, role: Role.CLIENT },
    });

    if (!client || client.deactivatedAt) {
      throw new ForbiddenException('This account is not active');
    }

    if (!client.providerId) {
      throw new ForbiddenException('This account has no provider');
    }

    return client.providerId;
  }
}
