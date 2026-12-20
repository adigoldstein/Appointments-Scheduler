import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { AssistantReply, Role } from '@app/shared/types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../auth/interfaces';
import { AssistantLimitGuard } from './assistant-limit.guard';
import { AssistantService } from './assistant.service';
import { AssistantMessagesDto } from './dto/assistant-messages.dto';

/** The chat assistant (phases A and B): the Client's or the Provider's own tools. Admin gets 403. */
@UseGuards(JwtAuthGuard, RolesGuard, AssistantLimitGuard)
@Roles(Role.CLIENT, Role.PROVIDER)
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  @Post('messages')
  @HttpCode(HttpStatus.OK)
  messages(
    @Body() dto: AssistantMessagesDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<AssistantReply> {
    return this.assistantService.reply(actor.userId, actor.role, dto.messages, dto.conversationId ?? null);
  }
}
