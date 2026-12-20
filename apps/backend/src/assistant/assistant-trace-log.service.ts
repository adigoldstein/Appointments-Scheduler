import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import type { AssistantTraceInput } from './assistant-trace.types';
import { AssistantTraceEntity } from './entities/assistant-trace.entity';

/**
 * Writes one trace row per chat request (`assistant_traces`). Like the event log, a failed write is
 * logged and swallowed: a trace must never make a chat fail.
 */
@Injectable()
export class AssistantTraceLog {
  private readonly logger = new Logger(AssistantTraceLog.name);

  constructor(@InjectRepository(AssistantTraceEntity) private readonly traces: Repository<AssistantTraceEntity>) {}

  async record(input: AssistantTraceInput): Promise<void> {
    try {
      // The jsonb columns hold plain data; TypeORM's deep-partial type cannot describe `unknown` inside them.
      await this.traces.insert(input as QueryDeepPartialEntity<AssistantTraceEntity>);
    } catch (error) {
      this.logger.warn(`assistant trace not saved: ${error instanceof Error ? error.name : 'unknown error'}`);
    }
  }
}
