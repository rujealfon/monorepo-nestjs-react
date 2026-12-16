import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  // SWC emits decorator metadata, which Nest's DI needs. The module type is
  // set explicitly so it is not inherited from a .swcrc.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      // Listing the sources reports untested files as 0% instead of omitting them.
      include: ['src/**/*.ts'],
      exclude: [
        '**/*.spec.ts',
        'src/main.ts',
        'src/database/migrate.ts',
        'src/scripts/**',
      ],
      reporter: ['text', 'html', 'json-summary'],
      // Report only, no thresholds: the e2e suite (vitest.config.e2e.ts) is the
      // API's coverage gate, and features tested only there would fail this one.
    },
  },
});
