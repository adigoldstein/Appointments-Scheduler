import { Module } from '@nestjs/common';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { AnthropicModelClient } from './anthropic-model-client';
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

/** The AI assistant (docs/plans/assistant.md). Tools call the existing services; the model never touches the database. */
@Module({
  imports: [SchedulingModule],
  controllers: [AssistantController, AssistantActionsController],
  providers: [
    AssistantService,
    AssistantActionsService,
    PendingActionStore,
    ConfirmedOutcomeStore,
    { provide: PENDING_ACTION_TTL, useValue: PENDING_ACTION_TTL_MS },
    AssistantLimitService,
    AssistantLimitGuard,
    ClientAssistantTools,
    { provide: ModelClient, useClass: AnthropicModelClient },
  ],
})
export class AssistantModule {}
