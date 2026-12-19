import { runMigrations } from './migrate-database.js';

// Release step: `bun run migration:run` runs this before a new version
// starts. The app itself never migrates at startup.
const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL is not set: copy .env.example to .env');
}

await runMigrations(url);
