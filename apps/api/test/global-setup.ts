import { existsSync } from 'node:fs';

import pg from 'pg';
import { DataSource } from 'typeorm';

import { testDatabaseUrl } from './database-url.js';

const dist = `${import.meta.dirname}/../dist`;

// Recreates the e2e database and applies the built migrations
// (`test:e2e` runs `nest build` first), the same files production runs.
export async function setup() {
  if (!existsSync(`${dist}/data-source.js`)) {
    throw new Error('No build found: run the e2e suite with `pnpm test:e2e`');
  }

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

  const dataSource = new DataSource({
    type: 'postgres',
    url: testDatabaseUrl,
    migrations: [`${dist}/database/migrations/*.js`],
  });
  await dataSource.initialize();
  try {
    await dataSource.runMigrations();
  } finally {
    await dataSource.destroy();
  }
}
