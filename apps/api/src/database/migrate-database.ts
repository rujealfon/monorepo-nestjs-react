import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

// The SQL migrations drizzle-kit generates into apps/api/drizzle, resolved from
// this file in src/database/.
export const migrationsFolder = `${import.meta.dirname}/../../drizzle`;

// Applies pending migrations. Shared by the release step (migrate.ts) and the
// e2e preload (test/e2e-preload.ts), so both run the same files.
export async function runMigrations(url: string): Promise<void> {
  const db = drizzle({ connection: url });
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await db.$client.end();
  }
}
