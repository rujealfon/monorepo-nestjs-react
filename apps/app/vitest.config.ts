import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    // Node provides fetch, Response and Headers; add jsdom only when a test renders components.
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      // Listing the sources reports untested files as 0% instead of omitting them.
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.test.ts',
        'src/app/routeTree.gen.ts',
        'src/shared/api/api-schema.gen.ts',
        'src/shared/api/zod-schemas/zod.gen.ts',
      ],
      reporter: ['text', 'html'],
      // CI fails below these. They sit a few points under the measured values
      // so small changes don't trip them; see the root AGENTS.md.
      thresholds: { lines: 35, statements: 35, functions: 10, branches: 45 },
    },
  },
})
