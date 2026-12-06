import { config as loadEnvironment } from 'dotenv';
import { join } from 'node:path';
import {
  DEFAULT_ASSISTANT_DAILY_LIMIT,
  DEFAULT_ASSISTANT_MAX_OUTPUT_TOKENS,
  DEFAULT_ASSISTANT_MAX_TOOL_CALLS,
  DEFAULT_ASSISTANT_MODEL_RETRIES,
  DEFAULT_ASSISTANT_MODEL_TIMEOUT_MS,
} from '../../../backend/src/config/assistant-limits.constants';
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

// The assistant's limits are pinned to their production defaults: the tests expect them, whatever
// the development .env says (a higher daily limit there is for manual testing only).
process.env['ASSISTANT_DAILY_LIMIT'] = String(DEFAULT_ASSISTANT_DAILY_LIMIT);
process.env['ASSISTANT_MAX_TOOL_CALLS'] = String(DEFAULT_ASSISTANT_MAX_TOOL_CALLS);
process.env['ASSISTANT_MAX_OUTPUT_TOKENS'] = String(DEFAULT_ASSISTANT_MAX_OUTPUT_TOKENS);
process.env['ASSISTANT_MODEL_TIMEOUT_MS'] = String(DEFAULT_ASSISTANT_MODEL_TIMEOUT_MS);
process.env['ASSISTANT_MODEL_RETRIES'] = String(DEFAULT_ASSISTANT_MODEL_RETRIES);
