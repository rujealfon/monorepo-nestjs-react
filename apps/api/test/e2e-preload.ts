import pg from 'pg';

import { runMigrations } from '../src/database/migrate-database.js';
import { testDatabaseUrl } from './database-url.js';

// Preloaded once by `bun test` under bunfig.e2e.toml, before any spec loads.

// Takes precedence over DATABASE_URL in .env, which Bun has already loaded.
// OPENAPI_ENABLED: the OpenAPI suite needs the docs, whatever .env says.
process.env.DATABASE_URL = testDatabaseUrl;
process.env.OPENAPI_ENABLED = 'true';

// Recreates the e2e database and applies the SQL migrations in drizzle/, the
// same files the release step runs in production.
async function resetDatabase() {
  let url: URL;
  try {
    url = new URL(testDatabaseUrl);
  } catch {
    // Not rethrown or attached as cause: Node's error carries the full URL,
    // password included.
    throw new Error('TEST_DATABASE_URL is not a valid URL');
  }
  const database = decodeURIComponent(url.pathname.slice(1));
  // Postgres truncates identifiers past 63 bytes, which would cut off the
  // _test suffix and drop a database with the shorter name.
  if (!database.endsWith('_test') || Buffer.byteLength(database) > 63) {
    throw new Error(
      `Refusing to reset "${database}": the e2e database name must end in _test and fit in 63 bytes`,
    );
  }

  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const name = pg.escapeIdentifier(database);
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end();
  }

  await runMigrations(testDatabaseUrl);
}

await resetDatabase();
