import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AuthUser, Role, addDays } from '@app/shared/types';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { ProviderSettings } from '../../../backend/src/provider-settings/entities/provider-settings.entity';
import { israelNow } from '../../../backend/src/scheduling/availability/israel-time';
import { SeedRegistry } from '../support/seed';
import type { SeededProvider } from '../support/seed.types';
import { createTestApp } from '../support/test-app';

describe('Profile: Provider business name for a Client', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let seed: SeedRegistry;
  let a: SeededProvider;
  let b: SeededProvider;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    seed = new SeedRegistry(dataSource);
  });

  beforeEach(async () => {
    const openUntil = addDays(israelNow().today, 14);
    a = await seed.provider({ weeklyWindows: [], openUntil });
    b = await seed.provider({ weeklyWindows: [], openUntil });
    await dataSource.manager.update(ProviderSettings, { providerId: a.provider.id }, { businessName: 'עסק א' });
    await dataSource.manager.update(ProviderSettings, { providerId: b.provider.id }, { businessName: 'עסק ב' });
  });

  afterEach(async () => {
    await seed.cleanUp();
  });

  afterAll(async () => {
    await app.close();
  });

  const profile = async (user: User): Promise<AuthUser> => {
    const response = await request(app.getHttpServer())
      .get('/api/auth/profile')
      .set('Authorization', `Bearer ${seed.token(user)}`)
      .expect(200);
    return response.body as AuthUser;
  };

  it("a Client's profile carries their own Provider's business name", async () => {
    expect((await profile(a.client)).providerBusinessName).toBe('עסק א');
    expect((await profile(b.client)).providerBusinessName).toBe('עסק ב');
  });

  it('a Provider profile has no business name field value', async () => {
    expect((await profile(a.provider)).providerBusinessName ?? null).toBeNull();
  });

  it('an Admin profile has no business name field value', async () => {
    const admin = await seed.user(Role.ADMIN);
    expect((await profile(admin)).providerBusinessName ?? null).toBeNull();
  });

  it('is null when the Provider has no settings yet', async () => {
    const provider = await seed.user(Role.PROVIDER);
    const client = await seed.user(Role.CLIENT, provider.id);
    expect((await profile(client)).providerBusinessName).toBeNull();
  });
});
