import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Not } from 'typeorm';
import { ClientMeetingTypeOption, Role } from '@app/shared/types';
import { User } from '../../auth/entities/user.entity';
import { ReplaceClientMeetingTypesDto } from '../dto/replace-client-meeting-types.dto';
import { ClientMeetingTypeEntity } from '../entities/client-meeting-type.entity';
import { MeetingTypeEntity } from '../entities/meeting-type.entity';
import { requireSettings } from '../provider-settings-access';

/**
 * Which of the Provider's meeting types one Client may book themselves (Epic 5c, ADR-0009). Takes
 * the already-resolved target Provider, like the other schedule services.
 */
@Injectable()
export class ClientMeetingTypesService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async list(providerId: string, clientId: string): Promise<ClientMeetingTypeOption[]> {
    const manager = this.dataSource.manager;
    await requireClient(manager, providerId, clientId);
    return readOptions(manager, providerId, clientId);
  }

  /** Replaces the Client's allowed set; the whole change is one transaction under the settings lock. */
  replace(
    providerId: string,
    clientId: string,
    dto: ReplaceClientMeetingTypesDto,
  ): Promise<ClientMeetingTypeOption[]> {
    return this.dataSource.transaction(async (manager) => {
      await requireSettings(manager, providerId, true);
      await requireClient(manager, providerId, clientId);

      const ids = dto.meetingTypeIds;
      const active =
        ids.length === 0
          ? []
          : await manager.find(MeetingTypeEntity, {
              where: { id: In(ids), providerId, archivedAt: IsNull() },
              select: { id: true },
            });

      // One message for a missing, foreign or archived type: nothing says which case it was.
      if (active.length !== ids.length) {
        throw new BadRequestException('Meeting type not found or archived');
      }

      await manager.delete(ClientMeetingTypeEntity, {
        clientId,
        ...(ids.length > 0 ? { meetingTypeId: Not(In(ids)) } : {}),
      });

      const existing = new Set(
        (await manager.find(ClientMeetingTypeEntity, { where: { clientId } })).map((link) => link.meetingTypeId),
      );
      const added = ids.filter((id) => !existing.has(id));

      if (added.length > 0) {
        await manager.insert(
          ClientMeetingTypeEntity,
          added.map((meetingTypeId) => ({ clientId, meetingTypeId })),
        );
      }

      return readOptions(manager, providerId, clientId);
    });
  }
}

/** A missing, foreign or non-Client user gets the same answer (tenant isolation). */
async function requireClient(manager: EntityManager, providerId: string, clientId: string): Promise<void> {
  const client = await manager.findOne(User, { where: { id: clientId } });

  if (!client || client.role !== Role.CLIENT || client.providerId !== providerId) {
    throw new NotFoundException('Client not found');
  }
}

async function readOptions(
  manager: EntityManager,
  providerId: string,
  clientId: string,
): Promise<ClientMeetingTypeOption[]> {
  const [types, links] = await Promise.all([
    manager.find(MeetingTypeEntity, {
      where: { providerId, archivedAt: IsNull() },
      order: { lengthMinutes: 'ASC', name: 'ASC' },
    }),
    manager.find(ClientMeetingTypeEntity, { where: { clientId } }),
  ]);
  const allowed = new Set(links.map((link) => link.meetingTypeId));

  return types.map((type) => ({
    id: type.id,
    name: type.name,
    lengthMinutes: type.lengthMinutes,
    allowed: allowed.has(type.id),
  }));
}
