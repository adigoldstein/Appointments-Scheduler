import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedUserPayload } from '../auth/interfaces';
import { AssistantLimitService } from './assistant-limit.service';

/** Runs after the login and role guards: counts the call, refuses the 21st of the day with 429. */
@Injectable()
export class AssistantLimitGuard implements CanActivate {
  constructor(private readonly limit: AssistantLimitService) {}

  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<{ user: AuthenticatedUserPayload }>();

    if (!this.limit.tryConsume(user.userId)) {
      throw new HttpException('Daily assistant limit reached', HttpStatus.TOO_MANY_REQUESTS);
    }

    return true;
  }
}
