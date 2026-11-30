import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull } from 'typeorm';
import {
  ClientMeetingType,
  DayFreeTimes,
  Role,
  ScheduleAppointment,
  isValidDate,
  toMinutes,
} from '@app/shared/types';
import { User } from '../../auth/entities/user.entity';
import { AvailabilityService } from '../availability/availability.service';
import { isOpenForBooking } from '../availability/free-times';
import { israelNow } from '../availability/israel-time';
import { assertFreeStart, saveCheckedBooking } from '../booking/checked-booking';
import { ClientCreateAppointmentDto } from '../dto/client-create-appointment.dto';
import { ClientFreeTimesQueryDto } from '../dto/client-free-times-query.dto';
import { ClientMeetingTypeEntity } from '../entities/client-meeting-type.entity';
import { requireSettings } from '../provider-settings-access';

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

    return this.availabilityService.freeTimesForType(
      providerId,
      link.meetingType,
      query,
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
   * Books ONE meeting for the logged-in Client (Epic 5b). Unlike the Provider, a Client may only
   * book an open date (up to "open until"), has no series check and no confirm. Everything runs
   * under the Provider's schedule lock; the BOOKED event carries the Client as actor.
   */
  async createAppointment(
    clientId: string,
    dto: ClientCreateAppointmentDto,
  ): Promise<ScheduleAppointment> {
    const { today } = israelNow();

    if (!isValidDate(dto.date)) {
      throw new BadRequestException('date is not a real date');
    }

    if (dto.date < today) {
      throw new BadRequestException('date cannot be in the past');
    }

    return this.dataSource.transaction(async (manager) => {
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
      const settings = await requireSettings(manager, providerId, true);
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
      await assertFreeStart(manager, settings, meetingType, dto.date, startMinutes);

      return saveCheckedBooking(manager, providerId, clientId, {
        client,
        meetingType,
        date: dto.date,
        startMinutes,
        range: { start: startMinutes, end: startMinutes + meetingType.lengthMinutes },
      });
    });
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
