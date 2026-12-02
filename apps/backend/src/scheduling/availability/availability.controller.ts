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
  DayFreeTimes,
  ExtraWindow,
  OpeningPreviewResponse,
  OpeningResponse,
  Role,
  ScheduleDay,
} from '@app/shared/types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../../auth/interfaces';
import { CreateExtraWindowDto } from '../dto/create-extra-window.dto';
import { FreeTimesQueryDto } from '../dto/free-times-query.dto';
import { OpenPeriodDto } from '../dto/open-period.dto';
import { ScheduleRangeQueryDto } from '../dto/schedule-range-query.dto';
import { AvailabilityService } from './availability.service';

/** Extra windows, opening a period, free times and the weekly view (ADR-0009). Provider only. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PROVIDER)
@Controller('schedule')
export class AvailabilityController {
  constructor(
    private readonly availabilityService: AvailabilityService,
  ) {}

  @Get('extra-windows')
  async listExtraWindows(
    @Query() query: ScheduleRangeQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ExtraWindow[]> {
    return this.availabilityService.listExtraWindows(actor.userId, query);
  }

  @Post('extra-windows')
  async createExtraWindow(
    @Body() dto: CreateExtraWindowDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ExtraWindow> {
    return this.availabilityService.createExtraWindow(actor.userId, dto);
  }

  @Delete('extra-windows/:extraWindowId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteExtraWindow(
    @Param('extraWindowId', ParseUUIDPipe) extraWindowId: string,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<void> {
    await this.availabilityService.deleteExtraWindow(actor.userId, extraWindowId);
  }

  @Get('opening')
  async getOpening(
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<OpeningResponse> {
    return this.availabilityService.getOpening(actor.userId);
  }

  /** Nothing is saved: what opening up to `until` would do. */
  @Post('opening/preview')
  @HttpCode(HttpStatus.OK)
  async previewOpening(
    @Body() dto: OpenPeriodDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<OpeningPreviewResponse> {
    return this.availabilityService.previewOpening(actor.userId, dto);
  }

  @Post('opening')
  @HttpCode(HttpStatus.OK)
  async openPeriod(
    @Body() dto: OpenPeriodDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<OpeningResponse> {
    return this.availabilityService.openPeriod(actor.userId, dto);
  }

  @Get('free-times')
  async freeTimes(
    @Query() query: FreeTimesQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<DayFreeTimes[]> {
    return this.availabilityService.freeTimes(actor.userId, query);
  }

  @Get('days')
  async days(
    @Query() query: ScheduleRangeQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ScheduleDay[]> {
    return this.availabilityService.days(actor.userId, query);
  }

}
