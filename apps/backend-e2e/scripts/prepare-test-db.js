/* Creates the e2e test database if it is missing and applies the migrations to it. */
const { config } = require('dotenv');
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { Client } = require('pg');

const TEST_DATABASE = 'appointments_test';

config({ path: join(__dirname, '../../../.env') });

async function main() {
  const admin = new Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: 'postgres',
  });
  await admin.connect();
  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [TEST_DATABASE]);

  if (rowCount === 0) {
    await admin.query(`CREATE DATABASE "${TEST_DATABASE}"`);
    console.log(`Created database ${TEST_DATABASE}`);
  }

  await admin.end();

  // The TypeORM data source reads DB_DATABASE; point it at the test database for this run only.
  const result = spawnSync('npm', ['run', 'migration:run'], {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, DB_DATABASE: TEST_DATABASE },
  });
  process.exit(result.status ?? 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
