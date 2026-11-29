import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CreateRecurringAppointmentResponse,
  RecurringAppointment,
  RecurringPreviewResponse,
  RecurringRemovalPreviewResponse,
  RemoveRecurringResponse,
  Role,
} from '@app/shared/types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../../auth/interfaces';
import { ProviderTargetQueryDto } from '../../provider-settings/dto/provider-target-query.dto';
import { ProviderSettingsService } from '../../provider-settings/provider-settings.service';
import { CreateRecurringAppointmentDto } from '../dto/create-recurring-appointment.dto';
import { RecurringAppointmentsService } from './recurring-appointments.service';

/** Recurring rules (ADR-0009). Provider, and Admin acting with `?providerId=` (ADR-0004). */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PROVIDER, Role.ADMIN)
@Controller('schedule/recurring-appointments')
export class RecurringAppointmentsController {
  constructor(
    private readonly recurringAppointmentsService: RecurringAppointmentsService,
    private readonly providerSettingsService: ProviderSettingsService,
  ) {}

  @Get()
  async list(
    @Query() query: ProviderTargetQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<RecurringAppointment[]> {
    return this.recurringAppointmentsService.list(await this.target(actor, query));
  }

  /** Nothing is saved: per date, booked or skipped with the reason. */
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  async preview(
    @Body() dto: CreateRecurringAppointmentDto,
    @Query() query: ProviderTargetQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<RecurringPreviewResponse> {
    return this.recurringAppointmentsService.preview(await this.target(actor, query), dto);
  }

  @Post()
  async create(
    @Body() dto: CreateRecurringAppointmentDto,
    @Query() query: ProviderTargetQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<CreateRecurringAppointmentResponse> {
    return this.recurringAppointmentsService.create(await this.target(actor, query), actor.userId, dto);
  }

  /** Nothing is changed: the future appointments that removing the rule would cancel. */
  @Get(':ruleId/removal-preview')
  async removalPreview(
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @Query() query: ProviderTargetQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<RecurringRemovalPreviewResponse> {
    return this.recurringAppointmentsService.removalPreview(await this.target(actor, query), ruleId);
  }

  /** Cancels the rule's future appointments and deletes the rule, in one transaction. */
  @Delete(':ruleId')
  async remove(
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @Query() query: ProviderTargetQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<RemoveRecurringResponse> {
    return this.recurringAppointmentsService.remove(await this.target(actor, query), actor.userId, ruleId);
  }

  private target(actor: AuthenticatedUserPayload, query: ProviderTargetQueryDto): Promise<string> {
    return this.providerSettingsService.resolveTargetProviderId(actor, query.providerId);
  }
}
