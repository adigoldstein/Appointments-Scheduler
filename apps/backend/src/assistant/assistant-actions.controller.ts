import { Controller, HttpCode, HttpStatus, Param, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AssistantConfirmResult, AssistantDiscardResult, Role } from '@app/shared/types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../auth/interfaces';
import { AssistantActionsService } from './assistant-actions.service';

/**
 * Confirm or discard a proposal of the assistant (the Client's or the Provider's own). Authenticated
 * and CLIENT or PROVIDER only, but NOT charged to the daily chat limit (no model call happens here).
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CLIENT, Role.PROVIDER)
@Controller('assistant/actions')
export class AssistantActionsController {
  constructor(private readonly actions: AssistantActionsService) {}

  /** 201 `{ status: 'booked', appointment }` or 200 `{ status: 'cancelled' }` (the 204 of the real cancel, as JSON). */
  @Post(':actionId/confirm')
  async confirm(
    @Param('actionId') actionId: string,
    @CurrentUser() actor: AuthenticatedUserPayload,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AssistantConfirmResult> {
    const result = await this.actions.confirm(actor.userId, actionId);
    response.status(result.status === 'booked' ? HttpStatus.CREATED : HttpStatus.OK);
    return result;
  }

  @Post(':actionId/discard')
  @HttpCode(HttpStatus.OK)
  discard(@Param('actionId') actionId: string, @CurrentUser() actor: AuthenticatedUserPayload): Promise<AssistantDiscardResult> {
    return this.actions.discard(actor.userId, actionId);
  }
}
