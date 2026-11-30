import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ClientMeetingType, DayFreeTimes, Role, ScheduleAppointment } from '@app/shared/types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../../auth/interfaces';
import { ClientAppointmentsQueryDto } from '../dto/client-appointments-query.dto';
import { ClientCreateAppointmentDto } from '../dto/client-create-appointment.dto';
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

  /** The logged-in Client's own booked meetings, upcoming or past (Epic 5d). */
  @Get('appointments')
  appointments(
    @Query() query: ClientAppointmentsQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ScheduleAppointment[]> {
    return this.clientScheduleService.appointments(actor.userId, query.scope);
  }

  /** Books ONE meeting on an open date; the Client and Provider come from the login (Epic 5b). */
  @Post('appointments')
  createAppointment(
    @Body() dto: ClientCreateAppointmentDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ScheduleAppointment> {
    return this.clientScheduleService.createAppointment(actor.userId, dto);
  }

  /** The Client cancels one of their own meetings; refused inside the cancellation window (Epic 6). */
  @Post('appointments/:appointmentId/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancelAppointment(
    @Param('appointmentId', ParseUUIDPipe) appointmentId: string,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<void> {
    await this.clientScheduleService.cancelAppointment(actor.userId, appointmentId);
  }
}
