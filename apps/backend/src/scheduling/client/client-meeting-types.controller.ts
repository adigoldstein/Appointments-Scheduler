import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Query, UseGuards } from '@nestjs/common';
import { ClientMeetingTypeOption, Role } from '@app/shared/types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../../auth/interfaces';
import { ProviderTargetQueryDto } from '../../provider-settings/dto/provider-target-query.dto';
import { ProviderSettingsService } from '../../provider-settings/provider-settings.service';
import { ReplaceClientMeetingTypesDto } from '../dto/replace-client-meeting-types.dto';
import { ClientMeetingTypesService } from './client-meeting-types.service';

/**
 * The meeting types a Client may book (Epic 5c). A Provider works on their own Clients; an Admin
 * names the Provider with `?providerId=` (ADR-0004).
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PROVIDER, Role.ADMIN)
@Controller('schedule/clients/:clientId/meeting-types')
export class ClientMeetingTypesController {
  constructor(
    private readonly clientMeetingTypesService: ClientMeetingTypesService,
    private readonly providerSettingsService: ProviderSettingsService,
  ) {}

  @Get()
  async list(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Query() query: ProviderTargetQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ClientMeetingTypeOption[]> {
    return this.clientMeetingTypesService.list(await this.target(actor, query), clientId);
  }

  @Put()
  async replace(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: ReplaceClientMeetingTypesDto,
    @Query() query: ProviderTargetQueryDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ClientMeetingTypeOption[]> {
    return this.clientMeetingTypesService.replace(await this.target(actor, query), clientId, dto);
  }

  private target(actor: AuthenticatedUserPayload, query: ProviderTargetQueryDto): Promise<string> {
    return this.providerSettingsService.resolveTargetProviderId(actor, query.providerId);
  }
}
