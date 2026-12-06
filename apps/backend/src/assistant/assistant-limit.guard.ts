import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedUserPayload } from '../auth/interfaces';
import { AssistantEventLog } from './assistant-event-log.service';
import { AssistantLimitService } from './assistant-limit.service';

/** Runs after the login and role guards: counts the call, refuses the 21st of the day with 429 (and logs the refusal). */
@Injectable()
export class AssistantLimitGuard implements CanActivate {
  constructor(
    private readonly limit: AssistantLimitService,
    private readonly events: AssistantEventLog,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<{ user: AuthenticatedUserPayload }>();

    if (!this.limit.tryConsume(user.userId)) {
      await this.events.record({
        userId: user.userId,
        role: user.role,
        kind: 'limit',
        outcome: 'limit_reached',
        httpStatus: HttpStatus.TOO_MANY_REQUESTS,
      });
      throw new HttpException('Daily assistant limit reached', HttpStatus.TOO_MANY_REQUESTS);
    }

    return true;
  }
}
