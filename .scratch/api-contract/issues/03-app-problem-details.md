# App: parse error bodies as Problem Details

Status: resolved
Blocked by: 01, 02

Spec: `../spec.md` (Decisions → Problem Details)

## What to build

- In `apps/app/src/shared/api/api-client.ts`, parse a failed response's body with the
  generated `zProblemDetails` (exported through `#/shared/api`; 01 added the export as
  `zError`, 02 renamed it). `ApiError.body` becomes `ApiErrorBody | undefined`: `undefined`
  when the body is empty, not JSON, or not Problem Details (e.g. a proxy's HTML 502),
  using `safeParse`. Keep the raw status on `ApiError`, and keep the decoded body as
  `raw: unknown` next to the parsed `body`, so a proxy's HTML 502 or a body that fails
  to parse is still there for debugging.
- Send `Accept: application/json, application/problem+json` by default
  (`api-client.ts`, where it now sets only `application/json`).
- Export the validation `type` URI from `#/shared/api` as one constant (e.g.
  `VALIDATION_PROBLEM_TYPE`), the only copy in the app.
- Rewrite `mutationErrorMessage` in `apps/app/src/pages/home/api/task-mutations.ts`: when
  `body.type` equals that constant, join the `errors` entries' `detail`s; otherwise use
  the top-level `detail`, then the generic fallback. An unknown `type` takes the generic
  path. Keep the 404 message.

## Acceptance

- `api-client.test.ts` covers a Problem Details body, a Problem Details body with an
  unknown extension member (accepted), an empty body and a non-JSON body (`body`
  undefined, `raw` kept), and the default `Accept` header.
- `task-mutations.test.ts` covers a validation failure with `errors`, a 404, a body with
  an unknown `type` URI (generic path, no throw) and a body that is not Problem Details.
- `pnpm check-types` and `pnpm test:coverage` pass; app coverage stays above the
  thresholds in `apps/app/vitest.config.ts`.

## Comments

Implemented in `217fbf0` on `feat/api-contract`, with review cleanup in `110f7b6`.
`ApiError` exposes `body: ApiErrorBody | undefined` via `zProblemDetails.safeParse` and
keeps `raw`; the default `Accept` header is `application/json, application/problem+json`;
`VALIDATION_PROBLEM_TYPE` is exported from `#/shared/api`; `mutationErrorMessage` joins
validation `errors[].detail` values, falls back to `detail` then the generic message, and
keeps the 404 message. `api-client.test.ts` and `task-mutations.test.ts` cover the ticket
cases; `pnpm test:coverage` passes (branches 45.45% against the 45% threshold).
