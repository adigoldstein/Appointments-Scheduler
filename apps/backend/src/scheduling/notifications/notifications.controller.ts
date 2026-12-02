import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { MarkAllReadResponse, NotificationsPage, Role } from '@app/shared/types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../../auth/interfaces';
import { NotificationsQueryDto } from '../dto/notifications-query.dto';
import { NotificationsService } from './notifications.service';

/** The logged-in user's own notifications (Epic 7). Provider and Client only: an Admin has no inbox. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PROVIDER, Role.CLIENT)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(@Query() query: NotificationsQueryDto, @CurrentUser() actor: AuthenticatedUserPayload): Promise<NotificationsPage> {
    return this.notificationsService.list(actor.userId, query);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  readAll(@CurrentUser() actor: AuthenticatedUserPayload): Promise<MarkAllReadResponse> {
    return this.notificationsService.markAllRead(actor.userId);
  }

  @Post(':notificationId/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async read(
    @Param('notificationId', ParseUUIDPipe) notificationId: string,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<void> {
    await this.notificationsService.markRead(actor.userId, notificationId);
  }
}
