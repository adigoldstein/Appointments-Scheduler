import * as bcrypt from 'bcrypt';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource } from 'typeorm';
import { Role } from '@app/shared/types';
import { CreateUserDto } from '../dto/create-user.dto';
import { User } from '../entities/user.entity';
import { CreateAdminInput, CreatedAdmin } from './create-admin.types';

export const DEFAULT_BCRYPT_SALT_ROUNDS = 12;

/** Thrown for input the user can fix; the message is safe to print (it never contains the password). */
export class CreateAdminError extends Error {}

/**
 * Creates one ADMIN user. Validates with the very same DTO as the create-user endpoint, so the
 * email, name and password rules cannot drift. Never overwrites an existing user.
 */
export async function createAdmin(
  dataSource: DataSource,
  input: CreateAdminInput,
  saltRounds: number = DEFAULT_BCRYPT_SALT_ROUNDS,
): Promise<CreatedAdmin> {
  const dto = plainToInstance(CreateUserDto, { ...input, role: Role.ADMIN });
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  if (errors.length > 0) {
    const messages = errors.flatMap((error) =>
      Object.values(error.constraints ?? {}),
    );
    throw new CreateAdminError(`Invalid input: ${messages.join('; ')}`);
  }

  const users = dataSource.getRepository(User);

  if (await users.findOne({ where: { email: input.email } })) {
    throw new CreateAdminError('A user with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, saltRounds);
  const saved = await users.save(
    users.create({
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      passwordHash,
      role: Role.ADMIN,
      providerId: null,
      phone: null,
      cityId: null,
      deactivatedAt: null,
    }),
  );

  return { id: saved.id, email: saved.email };
}
