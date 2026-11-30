import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { sign } from 'jsonwebtoken';
import { Role } from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { ProviderSettings } from '../../../backend/src/provider-settings/entities/provider-settings.entity';
import { MeetingTypeEntity } from '../../../backend/src/scheduling/entities/meeting-type.entity';
import { WeeklyWindowEntity } from '../../../backend/src/scheduling/entities/weekly-window.entity';
import type { SeededProvider, SeedProviderOptions } from './seed.types';

/**
 * Test data: users are created straight in the database (random e-mails), tokens are signed with
 * the app's secret, and `SeedRegistry.cleanUp` removes everything the file created (deleting a
 * user cascades to its settings, windows, meeting types, rules and appointments).
 */
export class SeedRegistry {
  private readonly userIds: string[] = [];

  constructor(private readonly dataSource: DataSource) {}

  async user(role: Role, providerId: string | null = null, deactivated = false): Promise<User> {
    const id = randomUUID();
    const user = await this.dataSource.manager.save(
      this.dataSource.manager.create(User, {
        id,
        email: `e2e-${id}@test.local`,
        firstName: role === Role.CLIENT ? 'לקוח' : 'בדיקה',
        lastName: id.slice(0, 8),
        passwordHash: 'not-a-real-hash',
        role,
        providerId,
        deactivatedAt: deactivated ? new Date() : null,
      }),
    );
    this.userIds.push(user.id);
    return user;
  }

  /** A Provider that finished onboarding, with weekly windows, one 60-minute meeting type and an open period. */
  async provider(options: SeedProviderOptions): Promise<SeededProvider> {
    const provider = await this.user(Role.PROVIDER);
    const manager = this.dataSource.manager;
    await manager.save(
      manager.create(ProviderSettings, {
        providerId: provider.id,
        businessName: 'עסק בדיקה',
        clientLabel: 'לקוח',
        timeUnitMinutes: 60,
        openUntil: options.openUntil,
        cancellationWindowMinutes: options.cancellationWindowMinutes ?? 0,
      }),
    );
    await manager.save(
      options.weeklyWindows.map((window) =>
        manager.create(WeeklyWindowEntity, {
          providerId: provider.id,
          weekday: window.weekday,
          startTime: window.start,
          endTime: window.end,
        }),
      ),
    );
    const meetingType = await manager.save(
      manager.create(MeetingTypeEntity, {
        providerId: provider.id,
        name: 'פגישה רגילה',
        lengthMinutes: 60,
        defaultForClients: true,
        archivedAt: null,
      }),
    );
    const client = await this.user(Role.CLIENT, provider.id);
    return { provider, meetingType, client };
  }

  token(user: User): string {
    return sign({ sub: user.id, role: user.role }, process.env['JWT_ACCESS_SECRET'] as string, {
      expiresIn: '10m',
    });
  }

  async cleanUp(): Promise<void> {
    if (this.userIds.length > 0) {
      await this.dataSource.query('DELETE FROM "users" WHERE "id" = ANY($1)', [this.userIds]);
      this.userIds.length = 0;
    }
  }
}
