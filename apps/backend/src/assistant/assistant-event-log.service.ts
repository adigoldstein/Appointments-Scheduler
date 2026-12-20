import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AssistantEventEntity } from './entities/assistant-event.entity';
import type { AssistantEventInput } from './assistant-event.types';

/**
 * Writes the assistant's log (`assistant_events`). A failed write is logged and swallowed: the log
 * must never make a chat or a confirm fail.
 */
@Injectable()
export class AssistantEventLog {
  private readonly logger = new Logger(AssistantEventLog.name);

  constructor(@InjectRepository(AssistantEventEntity) private readonly events: Repository<AssistantEventEntity>) {}

  async record(input: AssistantEventInput): Promise<void> {
    try {
      await this.events.insert({
        userId: input.userId,
        role: input.role,
        kind: input.kind,
        outcome: input.outcome,
        toolName: input.toolName ?? null,
        httpStatus: input.httpStatus ?? null,
        errorName: input.errorName ?? null,
        stopReason: input.stopReason ?? null,
        blockTypes: input.blockTypes && input.blockTypes.length > 0 ? input.blockTypes.join(',') : null,
        toolCalls: input.toolCalls ?? null,
        inputTokens: input.inputTokens ?? null,
        outputTokens: input.outputTokens ?? null,
        durationMs: input.durationMs ?? null,
        requestId: input.requestId ?? null,
        conversationId: input.conversationId ?? null,
        actionId: input.actionId ?? null,
      });
    } catch (error) {
      this.logger.warn(`assistant event not saved: ${error instanceof Error ? error.name : 'unknown error'}`);
    }
  }
}
