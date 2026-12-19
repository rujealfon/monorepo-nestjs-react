import { writeFile } from 'node:fs/promises';

import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';

// Writes the OpenAPI document to apps/api/openapi.json, which the React app
// generates its API types from (`bun run api-types` from the repo root). Boots the
// app without listening; the database pool connects lazily, so no database is
// needed. The document must not depend on environment values.

// ConfigModule requires a Postgres URL and validates it when AppModule is
// imported, so set a placeholder before the dynamic import below.
process.env.DATABASE_URL ??= 'postgres://openapi@localhost/openapi';

const { AppModule } = await import('../app.module.js');
const { buildOpenApiDocument } = await import('../openapi.js');

const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  logger: ['error'],
  // Throw (with a stack and a non-zero exit) instead of process.exit().
  abortOnError: false,
});
try {
  const document = buildOpenApiDocument(app);
  const target = `${import.meta.dirname}/../../openapi.json`;
  await writeFile(target, `${JSON.stringify(document, null, 2)}\n`);
} finally {
  await app.close();
}
