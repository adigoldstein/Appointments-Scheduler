import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { DeactivationSummary, Role } from '@app/shared/types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../../auth/interfaces';
import { DeactivationSummaryService } from './deactivation-summary.service';

/** Counts for the deactivate dialog: an Admin asks about a Provider, a Provider about their Client. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.PROVIDER)
@Controller('schedule/deactivation-summary')
export class DeactivationSummaryController {
  constructor(private readonly deactivationSummaryService: DeactivationSummaryService) {}

  @Get(':userId')
  summarize(
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<DeactivationSummary> {
    return this.deactivationSummaryService.summarize(actor, userId);
  }
}
