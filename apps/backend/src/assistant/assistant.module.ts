import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { AnthropicModelClient } from './anthropic-model-client';
import { AssistantEventLog } from './assistant-event-log.service';
import { AssistantEventEntity } from './entities/assistant-event.entity';
import { AssistantActionsController } from './assistant-actions.controller';
import { AssistantActionsService } from './assistant-actions.service';
import { AssistantController } from './assistant.controller';
import { AssistantLimitGuard } from './assistant-limit.guard';
import { AssistantLimitService } from './assistant-limit.service';
import { AssistantService } from './assistant.service';
import { ConfirmedOutcomeStore } from './confirmed-outcome.store';
import { ModelClient } from './model-client';
import { PENDING_ACTION_TTL, PENDING_ACTION_TTL_MS, PendingActionStore } from './pending-action.store';
import { ClientAssistantTools } from './tools/client-tools';
import { ProviderAssistantTools } from './tools/provider-tools';

/** The AI assistant (docs/plans/assistant.md). Tools call the existing services; the model never touches the database. */
@Module({
  // The log's table: the assistant writes one row per request, model call, tool call and click.
  imports: [SchedulingModule, AuthModule, TypeOrmModule.forFeature([AssistantEventEntity])],
  controllers: [AssistantController, AssistantActionsController],
  providers: [
    AssistantService,
    AssistantEventLog,
    AssistantActionsService,
    PendingActionStore,
    ConfirmedOutcomeStore,
    { provide: PENDING_ACTION_TTL, useValue: PENDING_ACTION_TTL_MS },
    AssistantLimitService,
    AssistantLimitGuard,
    ClientAssistantTools,
    ProviderAssistantTools,
    { provide: ModelClient, useClass: AnthropicModelClient },
  ],
})
export class AssistantModule {}
