import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

import { testDatabaseUrl } from './test/database-url.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // Takes precedence over DATABASE_URL in .env.
    // OPENAPI_ENABLED: the OpenAPI suite needs the docs, whatever .env says.
    env: { DATABASE_URL: testDatabaseUrl, OPENAPI_ENABLED: 'true' },
    // The suites share one database.
    fileParallelism: false,
  },
});
