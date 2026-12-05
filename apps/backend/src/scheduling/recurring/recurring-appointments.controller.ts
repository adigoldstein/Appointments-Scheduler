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
  EndRecurringAppointmentResponse,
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
import { CreateRecurringAppointmentDto } from '../dto/create-recurring-appointment.dto';
import { EndRecurringAppointmentDto } from '../dto/end-recurring-appointment.dto';
import { RecurringRemovalPreviewQueryDto } from '../dto/recurring-removal-preview.query';
import { RecurringAppointmentsService } from './recurring-appointments.service';

/** Recurring rules (ADR-0009). Provider only; the Provider is the logged-in user. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PROVIDER)
@Controller('schedule/recurring-appointments')
export class RecurringAppointmentsController {
  constructor(
    private readonly recurringAppointmentsService: RecurringAppointmentsService,
  ) {}

  @Get()
  async list(
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<RecurringAppointment[]> {
    return this.recurringAppointmentsService.list(actor.userId);
  }

  /** Nothing is saved: per date, booked or skipped with the reason. */
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  async preview(
    @Body() dto: CreateRecurringAppointmentDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<RecurringPreviewResponse> {
    return this.recurringAppointmentsService.preview(actor.userId, dto);
  }

  @Post()
  async create(
    @Body() dto: CreateRecurringAppointmentDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<CreateRecurringAppointmentResponse> {
    return this.recurringAppointmentsService.create(actor.userId, actor.userId, dto);
  }

  /** Nothing is changed: the future appointments that removing the rule (or ending it from `fromDate`) would cancel. */
  @Get(':ruleId/removal-preview')
  async removalPreview(
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @Query() query: RecurringRemovalPreviewQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<RecurringRemovalPreviewResponse> {
    return this.recurringAppointmentsService.removalPreview(actor.userId, ruleId, query.fromDate);
  }

  /** Ends the series from a date: cancels its appointments from that date on and sets its last date. */
  @Post(':ruleId/end')
  @HttpCode(HttpStatus.OK)
  async endFrom(
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @Body() dto: EndRecurringAppointmentDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<EndRecurringAppointmentResponse> {
    return this.recurringAppointmentsService.endFrom(actor.userId, actor.userId, ruleId, dto.fromDate);
  }

  /** Cancels the rule's future appointments and deletes the rule, in one transaction. */
  @Delete(':ruleId')
  async remove(
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<RemoveRecurringResponse> {
    return this.recurringAppointmentsService.remove(actor.userId, actor.userId, ruleId);
  }

}
