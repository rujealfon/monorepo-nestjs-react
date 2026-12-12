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
    env: { DATABASE_URL: testDatabaseUrl },
    // The suites share one database.
    fileParallelism: false,
  },
});
