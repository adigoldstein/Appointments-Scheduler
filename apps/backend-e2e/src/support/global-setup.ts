import { config as loadEnvironment } from 'dotenv';
import { join } from 'node:path';
import { Client } from 'pg';
import { TEST_DATABASE } from './test-database';

/**
 * Before any test: the run must point at the test database, and its schema must be current.
 * (`npm run e2e:db` creates the database and applies the migrations.)
 */
module.exports = async function () {
  loadEnvironment({ path: join(__dirname, '../../../../.env') });
  // Never the environment's DB_DATABASE (the development database): always the test database.
  const database = TEST_DATABASE;

  const client = new Client({
    host: process.env['DB_HOST'],
    port: Number(process.env['DB_PORT']),
    user: process.env['DB_USERNAME'],
    password: process.env['DB_PASSWORD'],
    database,
  });

  try {
    await client.connect();
    const { rows } = await client.query(
      `SELECT to_regclass('public.appointment_events') AS recurring`,
    );

    if (!rows[0]?.recurring) {
      throw new Error('The test database schema is out of date');
    }
  } catch (error) {
    throw Object.assign(
      new Error(
        `Test database "${TEST_DATABASE}" is not ready (${(error as Error).message}). Run: npm run e2e:db`,
      ),
      { cause: error },
    );
  } finally {
    await client.end().catch(() => undefined);
  }
};
