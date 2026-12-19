import { defineConfig } from '@hey-api/openapi-ts'

// Runtime response schemas for the app, generated alongside the types by
// `bun run api-types` from the committed OpenAPI document. Only component schemas
// are emitted, as Zod Mini (`zod/mini`) code; requests and responses stay out.
export default defineConfig({
  input: '../api/openapi.json',
  output: 'src/shared/api/zod-schemas',
  plugins: [
    {
      name: 'zod',
      compatibilityVersion: 'mini',
      definitions: true,
      requests: false,
      responses: false,
    },
  ],
})
