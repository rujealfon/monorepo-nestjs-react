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
    // Separate from the unit report in coverage/, which a unit run clears.
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage-e2e',
      include: ['src/**/*.ts'],
      exclude: [
        '**/*.spec.ts',
        'src/main.ts',
        'src/database/migrate.ts',
        'src/scripts/**',
      ],
      reporter: ['text', 'html', 'json-summary'],
      // CI fails below these. They sit a few points under the measured values
      // so small changes don't trip them; see the root AGENTS.md.
      thresholds: { lines: 85, statements: 85, functions: 87, branches: 70 },
    },
  },
});
