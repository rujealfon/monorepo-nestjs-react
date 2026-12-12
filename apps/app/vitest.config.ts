import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    // Node provides fetch, Response and Headers; add jsdom only when a test renders components.
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
