import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Put, UseGuards } from '@nestjs/common';
import { AssistantFeedbackResult, Role } from '@app/shared/types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../auth/interfaces';
import { AssistantFeedbackService } from './assistant-feedback.service';
import { AssistantFeedbackDto } from './dto/assistant-feedback.dto';

/**
 * Rate an assistant reply (👍 / 👎, with an optional reason and comment). Authenticated and CLIENT or
 * PROVIDER only, and NOT charged to the daily chat limit (no model call happens here).
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CLIENT, Role.PROVIDER)
@Controller('assistant/feedback')
export class AssistantFeedbackController {
  constructor(private readonly feedback: AssistantFeedbackService) {}

  /** Creates the rating of the reply `requestId`, or replaces the earlier one. */
  @Put(':requestId')
  @HttpCode(HttpStatus.OK)
  save(
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: AssistantFeedbackDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<AssistantFeedbackResult> {
    return this.feedback.save(actor.userId, requestId, dto);
  }
}
