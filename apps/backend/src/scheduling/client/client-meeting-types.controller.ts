import { Body, Controller, Get, Param, ParseUUIDPipe, Put, UseGuards } from '@nestjs/common';
import { ClientMeetingTypeOption, Role } from '@app/shared/types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuthenticatedUserPayload } from '../../auth/interfaces';
import { ReplaceClientMeetingTypesDto } from '../dto/replace-client-meeting-types.dto';
import { ClientMeetingTypesService } from './client-meeting-types.service';

/**
 * The meeting types a Client may book (Epic 5c). A Provider works on their own Clients.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PROVIDER)
@Controller('schedule/clients/:clientId/meeting-types')
export class ClientMeetingTypesController {
  constructor(
    private readonly clientMeetingTypesService: ClientMeetingTypesService,
  ) {}

  @Get()
  async list(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ClientMeetingTypeOption[]> {
    return this.clientMeetingTypesService.list(actor.userId, clientId);
  }

  @Put()
  async replace(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: ReplaceClientMeetingTypesDto,
    @CurrentUser() actor: AuthenticatedUserPayload,
  ): Promise<ClientMeetingTypeOption[]> {
    return this.clientMeetingTypesService.replace(actor.userId, clientId, dto);
  }

}
