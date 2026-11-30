import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ClientMeetingType, DayFreeTimes, Role } from '@app/shared/types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../../auth/interfaces';
import { ClientFreeTimesQueryDto } from '../dto/client-free-times-query.dto';
import { ClientScheduleService } from './client-schedule.service';

/** The Client's read access to their own Provider's schedule (Epic 5a). CLIENT only. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CLIENT)
@Controller('client/schedule')
export class ClientScheduleController {
  constructor(private readonly clientScheduleService: ClientScheduleService) {}

  @Get('free-times')
  freeTimes(
    @Query() query: ClientFreeTimesQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<DayFreeTimes[]> {
    return this.clientScheduleService.freeTimes(actor.userId, query);
  }

  @Get('meeting-types')
  meetingTypes(
    @Query() query: Record<string, unknown>,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ClientMeetingType[]> {
    // No query is accepted (no providerId / clientId); the ValidationPipe cannot check a DTO-less query.
    if (Object.keys(query).length > 0) {
      throw new BadRequestException('This endpoint takes no query parameters');
    }

    return this.clientScheduleService.meetingTypes(actor.userId);
  }
}
