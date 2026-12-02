import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
 
  UseGuards,
} from '@nestjs/common';
import { MeetingType, Role, ScheduleSettingsResponse } from '@app/shared/types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../auth/interfaces';
import { CreateMeetingTypeDto } from './dto/create-meeting-type.dto';
import { ReplaceWeeklyWindowsDto } from './dto/replace-weekly-windows.dto';
import { UpdateMeetingTypeDto } from './dto/update-meeting-type.dto';
import { UpdateScheduleSettingsDto } from './dto/update-schedule-settings.dto';
import { ScheduleSettingsService } from './schedule-settings.service';

/**
 * Appointment settings (ADR-0009). Provider only; the Provider is the logged-in user.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PROVIDER)
@Controller('schedule')
export class ScheduleSettingsController {
  constructor(
    private readonly scheduleSettingsService: ScheduleSettingsService,
  ) {}

  @Get('settings')
  async getSettings(
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ScheduleSettingsResponse> {
    return this.scheduleSettingsService.getSettings(actor.userId);
  }

  @Put('settings')
  async updateSettings(
    @Body() dto: UpdateScheduleSettingsDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ScheduleSettingsResponse> {
    return this.scheduleSettingsService.updateSettings(actor.userId, dto);
  }

  @Post('meeting-types')
  async createMeetingType(
    @Body() dto: CreateMeetingTypeDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<MeetingType> {
    return this.scheduleSettingsService.createMeetingType(actor.userId, dto);
  }

  @Patch('meeting-types/:meetingTypeId')
  async updateMeetingType(
    @Param('meetingTypeId', ParseUUIDPipe) meetingTypeId: string,
    @Body() dto: UpdateMeetingTypeDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<MeetingType> {
    return this.scheduleSettingsService.updateMeetingType(
      actor.userId,
      meetingTypeId,
      dto,
    );
  }

  @Delete('meeting-types/:meetingTypeId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMeetingType(
    @Param('meetingTypeId', ParseUUIDPipe) meetingTypeId: string,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<void> {
    await this.scheduleSettingsService.removeMeetingType(
      actor.userId,
      meetingTypeId,
    );
  }

  @Put('weekly-windows')
  async replaceWeeklyWindows(
    @Body() dto: ReplaceWeeklyWindowsDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ScheduleSettingsResponse> {
    return this.scheduleSettingsService.replaceWeeklyWindows(actor.userId, dto);
  }

}
