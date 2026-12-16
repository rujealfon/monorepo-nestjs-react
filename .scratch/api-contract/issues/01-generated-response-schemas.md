# Generate response schemas in `pnpm api-types` and replace the hand parsers

Status: resolved

Spec: `../spec.md` (Decisions → Generated response schemas; output in Research record)

## What to build

- Move `zod` into the `catalog:` of `pnpm-workspace.yaml` at the API's current range and
  depend on it as `"catalog:"` from both `apps/api` and `apps/app`.
- Add `@hey-api/openapi-ts` to `apps/app` devDependencies, pinned exactly. Add an
  `openapi-ts.config.ts` (or `.mjs`) with input `../api/openapi.json` and plugins
  `[{ name: 'zod', compatibilityVersion: 'mini', definitions: true, requests: false,
  responses: false }]`. Make `api-types:generate` run it after `openapi-typescript`, so
  the root `pnpm api-types` writes both. Check that the output lands at one stable path
  under `src/shared/api/` (e.g. `src/shared/api/zod-schemas/zod.gen.ts`) and that the
  tool writes nothing else, or clean the extra files.
- Exclude the generated file in `apps/app/.oxlintrc.json`, `apps/app/.oxfmtrc.json` and
  `apps/app/doctor.config.json`, next to `api-schema.gen.ts`, and check the Steiger
  config and the coverage `include`/`exclude` in `apps/app/vitest.config.ts` for the new
  path. Add it to the stale check in `.github/workflows/ci.yml` (the
  `git status --porcelain` line and its error message).
- Add an oxlint `no-restricted-imports` rule in `apps/app/.oxlintrc.json` that forbids
  `zod` and allows `zod/mini`: classic Zod would add about 92.6 KB gzipped instead of
  7.7 KB, and a lint rule catches it where a bundle-size line in a PR body may not.
- In `apps/app/src/shared/api/api-types.ts` (or a sibling the index re-exports), export
  the schemas the app uses (`zTask`, `zError`; 02 renames the latter `zProblemDetails`)
  with an `Exact` assertion of each one's
  `z.infer` against the generated type. Export them through
  `apps/app/src/shared/api/index.ts`; nothing imports the generated file directly.
- Replace `parseTask` / `parseTasks` in `apps/app/src/pages/home/api/get-tasks.ts` with
  `zTask.parse` / `z.array(zTask).parse`, and use the schema anywhere else `parseTask` is
  passed (`task-mutations.ts`). Import `z` from `zod/mini` there. The generated schemas
  must strip unknown keys like `parseTask` did: `openapi.json` marks `Task` and `Error`
  `additionalProperties: false`, and Hey API 0.99.0 still emits a plain (stripping)
  `z.object`. A later version that emits `z.strictObject` would make every field the API
  adds break the app; the tests below catch that.
- Rewrite `apps/app/AGENTS.md` line 48 (it mandates hand-written parse functions with
  `satisfies Exact<...>` and points at `parseTask`): parse with the generated schemas
  from `#/shared/api`; the `Exact` check lives in `api-types.ts`; unknown keys are
  stripped; never import the generated files directly; never import `zod`, only
  `zod/mini`. Update line 49 if it still says "a `parse` function that checks…", and the
  root `AGENTS.md` "API types" bullet.

## Acceptance

- `get-tasks.test.ts` still rejects malformed tasks (missing field, wrong type, a
  non-ISO timestamp), and accepts a task with an extra field, dropping it.
- A test parses an error body with an extra member through `zError`: accepted, member
  dropped.
- Removing `done` from the API's task schema and running `pnpm api-types` fails
  `pnpm check-types` where the app reads `done` (try it, then revert). An added field
  does not fail: both generated files change together, which is intended.
- `import { z } from 'zod'` anywhere in `apps/app/src` fails `pnpm --filter app lint`.
- `pnpm api-types` twice in a row leaves the tree clean.
- Root hand-off checks pass: `pnpm lint && pnpm format:check && pnpm check-types && pnpm
  react-doctor && pnpm test:coverage`; app coverage stays above its thresholds.
- PR body states the gzipped JS before and after `pnpm --filter app build` (expected
  about +7.7 KB).

## Comments

Implemented in `06f708e` on `feat/api-contract`. `zod` moved into the catalog,
`@hey-api/openapi-ts@0.99.0` generates `src/shared/api/zod-schemas/zod.gen.ts` after
`openapi-typescript`, `api-types.ts` exports `zTask`/`zProblemDetails` with `Exact`
checks, hand parsers are gone, and lint/CI/ignore configs cover the generated file and
forbid classic `zod`. Acceptance checks (malformed/extra-field tasks, extra-member error
body, temporary `done` removal failure and revert, lint probe, idempotent `api-types`)
passed. Measured app JS gzip: 129,491 → 135,711 bytes (~+6.2 KB; Vite 130.91 → 137.19 kB).
