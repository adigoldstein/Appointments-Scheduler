import { ServiceUnavailableException } from '@nestjs/common';
import type { AssistantFailureReason } from './assistant-event.types';

/**
 * A chat request that could not be answered (503). The reason goes to the log; the user sees only
 * the message, which is the same text as before.
 */
export class AssistantFailure extends ServiceUnavailableException {
  constructor(
    readonly reason: AssistantFailureReason,
    message: string,
  ) {
    super(message);
  }
}
