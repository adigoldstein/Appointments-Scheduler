import { Module } from '@nestjs/common';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { AnthropicModelClient } from './anthropic-model-client';
import { AssistantController } from './assistant.controller';
import { AssistantLimitGuard } from './assistant-limit.guard';
import { AssistantLimitService } from './assistant-limit.service';
import { AssistantService } from './assistant.service';
import { ModelClient } from './model-client';
import { ClientAssistantTools } from './tools/client-tools';

/** The AI assistant (docs/plans/assistant.md). Tools call the existing services; the model never touches the database. */
@Module({
  imports: [SchedulingModule],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    AssistantLimitService,
    AssistantLimitGuard,
    ClientAssistantTools,
    { provide: ModelClient, useClass: AnthropicModelClient },
  ],
})
export class AssistantModule {}
