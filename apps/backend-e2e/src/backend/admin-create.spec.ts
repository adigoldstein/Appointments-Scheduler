import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Role } from '@app/shared/types';
import { CreateAdminError, createAdmin } from '../../../backend/src/auth/admin/create-admin';
import { User } from '../../../backend/src/auth/entities/user.entity';
import { createTestApp } from '../support/test-app';

const EMAIL = 'first-admin-e2e@example.com';
const PASSWORD = 'Secret123';
const NAMES = { firstName: 'Ada', lastName: 'Admin' };

describe('Creating the first Admin', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  const cleanup = () => dataSource.getRepository(User).delete({ email: EMAIL });

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await app.close();
  });

  it('creates an ADMIN with a usable bcrypt hash who can log in', async () => {
    const created = await createAdmin(dataSource, { email: EMAIL, password: PASSWORD, ...NAMES }, 4);
    expect(created.email).toBe(EMAIL);

    const user = await dataSource.getRepository(User).findOneByOrFail({ id: created.id });
    expect(user.role).toBe(Role.ADMIN);
    expect(user.providerId).toBeNull();
    expect(user.deactivatedAt).toBeNull();
    expect(user.passwordHash).not.toBe(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, user.passwordHash)).toBe(true);

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    expect(login.status).toBe(201);
    expect(login.body.accessToken).toBeTruthy();
  });

  it('refuses a second call with the same email and keeps the first user', async () => {
    const before = await dataSource.getRepository(User).findOneByOrFail({ email: EMAIL });

    await expect(
      createAdmin(dataSource, { email: EMAIL, password: 'Another123', ...NAMES }, 4),
    ).rejects.toThrow(/already exists/);

    const after = await dataSource.getRepository(User).findOneByOrFail({ email: EMAIL });
    expect(after.id).toBe(before.id);
    expect(after.passwordHash).toBe(before.passwordHash);
  });

  it.each([
    ['too short', 'a1'],
    ['no digit', 'OnlyLetters'],
    ['no letter', '123456'],
    ['non-English characters', 'סיסמה123'],
    ['too long', `a1${'x'.repeat(71)}`],
  ])('refuses an invalid password (%s) with the create-user rules', async (_label, password) => {
    const email = 'bad-password-e2e@example.com';

    await expect(
      createAdmin(dataSource, { email, password, ...NAMES }, 4),
    ).rejects.toBeInstanceOf(CreateAdminError);
    expect(await dataSource.getRepository(User).findOneBy({ email })).toBeNull();
  });

  it('refuses an invalid email and empty names', async () => {
    await expect(
      createAdmin(dataSource, { email: 'not-an-email', password: PASSWORD, ...NAMES }, 4),
    ).rejects.toThrow(/Invalid email/);
    await expect(
      createAdmin(dataSource, { email: 'x-e2e@example.com', password: PASSWORD, firstName: '', lastName: 'A' }, 4),
    ).rejects.toThrow(/First name/);
  });
});
