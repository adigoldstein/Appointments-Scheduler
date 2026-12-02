/**
 * Creates the first ADMIN user (a fresh install has none, and only an Admin can create a Provider).
 *
 *   npm run admin:create -- --email a@b.com --password Secret1 --first-name Ada --last-name Admin
 */
import 'reflect-metadata';
import {
  DEFAULT_BCRYPT_SALT_ROUNDS,
  CreateAdminError,
  createAdmin,
} from '../src/auth/admin/create-admin';
import dataSource from '../src/database/data-source';

const USAGE = `Usage: npm run admin:create -- --email <email> --password <password> --first-name <name> --last-name <name>`;

const FLAGS = {
  '--email': 'email',
  '--password': 'password',
  '--first-name': 'firstName',
  '--last-name': 'lastName',
} as const;

type Parsed = Partial<Record<(typeof FLAGS)[keyof typeof FLAGS], string>>;

function parseArgs(argv: string[]): Parsed {
  const parsed: Parsed = {};

  for (let i = 0; i < argv.length; i += 2) {
    const key = FLAGS[argv[i] as keyof typeof FLAGS];
    const value = argv[i + 1];

    if (!key || value === undefined || value.startsWith('--')) {
      throw new CreateAdminError(`Bad or incomplete argument: ${argv[i]}`);
    }

    parsed[key] = value;
  }

  return parsed;
}

function parseSaltRounds(): number {
  const raw = process.env['BCRYPT_SALT_ROUNDS'];

  if (raw === undefined || raw === '') {
    return DEFAULT_BCRYPT_SALT_ROUNDS;
  }

  const rounds = Number(raw);

  if (!Number.isInteger(rounds) || rounds <= 0) {
    throw new CreateAdminError('BCRYPT_SALT_ROUNDS must be a positive integer');
  }

  return rounds;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const { email, password, firstName, lastName } = args;

  if (!email || !password || !firstName || !lastName) {
    throw new CreateAdminError('Missing required arguments');
  }

  const saltRounds = parseSaltRounds();

  await dataSource.initialize();

  try {
    const admin = await createAdmin(
      dataSource,
      { email, password, firstName, lastName },
      saltRounds,
    );
    console.log(`Created ADMIN id=${admin.id} email=${admin.email}`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  if (error instanceof CreateAdminError) {
    console.error(`Error: ${error.message}\n${USAGE}`);
  } else {
    console.error('Error: could not create the admin (check the database settings).');
  }
  process.exit(1);
});
