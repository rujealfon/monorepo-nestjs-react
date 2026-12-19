import { defineConfig } from 'drizzle-kit';

// Used by drizzle-kit: `bun run migration:generate` here, and Drizzle Studio in
// Docker (`bun run db:studio` from the repo root), which sets DATABASE_URL itself.
// drizzle-kit loads .env from this directory.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
});
