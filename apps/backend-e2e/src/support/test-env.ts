import { config as loadEnvironment } from 'dotenv';
import { join } from 'node:path';
import { TEST_DATABASE } from './test-database';

// .env supplies host, credentials and secrets (Nx may already have put them in the environment).
loadEnvironment({ path: join(__dirname, '../../../../.env') });

// The database is never taken from the environment, where it is the development database: the
// tests always run against the test database.
process.env['DB_DATABASE'] = TEST_DATABASE;

if (process.env['DB_DATABASE'] !== TEST_DATABASE) {
  throw new Error(`The e2e tests run only against "${TEST_DATABASE}".`);
}

// The assistant tests use a fake model; the key only has to pass the boot validation.
process.env['ANTHROPIC_API_KEY'] ||= 'e2e-fake-anthropic-key-not-used';
