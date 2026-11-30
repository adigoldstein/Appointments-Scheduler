import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Role, ScheduleAppointment } from '@app/shared/types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../../auth/interfaces';
import { ProviderTargetQueryDto } from '../../provider-settings/dto/provider-target-query.dto';
import { ProviderSettingsService } from '../../provider-settings/provider-settings.service';
import { CreateAppointmentDto } from '../dto/create-appointment.dto';
import { UpdateAppointmentDto } from '../dto/update-appointment.dto';
import { AppointmentsService } from './appointments.service';

/** Appointments (ADR-0009). Provider, and Admin acting with `?providerId=` (ADR-0004). */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PROVIDER, Role.ADMIN)
@Controller('schedule/appointments')
export class AppointmentsController {
  constructor(
    private readonly appointmentsService: AppointmentsService,
    private readonly providerSettingsService: ProviderSettingsService,
  ) {}

  /** Books one meeting for a Client of the Provider, also beyond "open until". */
  @Post()
  async create(
    @Body() dto: CreateAppointmentDto,
    @Query() query: ProviderTargetQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ScheduleAppointment> {
    const providerId = await this.providerSettingsService.resolveTargetProviderId(actor, query.providerId);
    return this.appointmentsService.create(providerId, actor.userId, dto);
  }

  /** Moves or changes one appointment: the old row is cancelled and a new one booked, in one transaction. */
  @Patch(':appointmentId')
  async update(
    @Param('appointmentId', ParseUUIDPipe) appointmentId: string,
    @Body() dto: UpdateAppointmentDto,
    @Query() query: ProviderTargetQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ScheduleAppointment> {
    const providerId = await this.providerSettingsService.resolveTargetProviderId(actor, query.providerId);
    return this.appointmentsService.update(providerId, actor.userId, appointmentId, dto);
  }

  /** Marks the appointment `CANCELLED` (it is kept) and frees its time. */
  @Post(':appointmentId/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancel(
    @Param('appointmentId', ParseUUIDPipe) appointmentId: string,
    @Query() query: ProviderTargetQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<void> {
    const providerId = await this.providerSettingsService.resolveTargetProviderId(actor, query.providerId);
    await this.appointmentsService.cancel(providerId, actor.userId, appointmentId);
  }
}
