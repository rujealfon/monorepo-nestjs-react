import { testDatabaseUrl } from './database-url.js';
import { setup } from './global-setup.js';

// Preloaded by `bun run test:e2e:bun` (bunfig.e2e.toml) before any spec loads: the
// e2e suite again, compiled by Bun's transpiler, which production runs, instead
// of SWC (vitest.config.e2e.ts). Mirrors that config's `env` and `globalSetup`.

// Takes precedence over DATABASE_URL in .env, which Bun has already loaded.
// OPENAPI_ENABLED: the OpenAPI suite needs the docs, whatever .env says.
process.env.DATABASE_URL = testDatabaseUrl;
process.env.OPENAPI_ENABLED = 'true';

await setup();
