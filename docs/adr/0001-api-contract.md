# ADR 0001: The API contract (generated schemas, Problem Details errors)

- Status: accepted
- Date: 2026-12-16

## Context

The app already generated its API types from the API's committed
`apps/api/openapi.json` (`pnpm api-types`), but runtime validation was
hand-written: `parseTask` / `parseTasks` in
`apps/app/src/pages/home/api/get-tasks.ts`, kept in step with the generated
types by an `Exact` assertion. Every new endpoint would need another parser.

Errors had no documented contract either. Every API error was Nest's default
body, `{ statusCode, message, error? }`
(`apps/api/src/common/error-response.schema.ts`, published as
`components.schemas.Error`). The app probed it by hand: `mutationErrorMessage`
in `apps/app/src/pages/home/api/task-mutations.ts` read `body.message` as a
string or a list, and `ApiError.body` stayed `unknown`.

Goal: one documented contract for responses and errors, with generated runtime
parsers in the app and no hand-written ones.

### Decided against: a shared schema package

A shared `packages/` schema package imported by both apps (the "one Zod
schema, two sides" pattern, often with `nestjs-zod`'s `createZodDto`) was
decided against:

- The Drizzle table is the source of truth (`apps/api/AGENTS.md`).
- Drizzle Studio's image constrains `*.schema.ts` to `drizzle-kit`,
  `drizzle-orm`, `pg` and `zod`.
- Nest 12's `@Body({ schema })` already validates with Zod without DTO
  classes.
- The OpenAPI document has to exist anyway, for Swagger UI and the CI
  staleness check.

Generating from `openapi.json` keeps one pipeline.

## Decision

### Generated response schemas

- Generate the app's runtime schemas with `@hey-api/openapi-ts`, pinned
  exactly to `0.99.0` (pre-1.0, so a minor can change the output). Its `zod`
  plugin runs with `compatibilityVersion: 'mini'` and emits component schemas
  only (`definitions: true, requests: false, responses: false`), to one file,
  `apps/app/src/shared/api/zod-schemas/zod.gen.ts`.
- Use Zod Mini (`zod/mini`), not classic `zod`. `zod` moves into the `catalog:`
  of `pnpm-workspace.yaml` (`^4.6.7`) and both apps depend on it as
  `"catalog:"`; an oxlint rule rejects importing `zod` in the app.
- Keep `openapi-typescript` (`7.13.0`) for the app's types. The generated
  schemas' inferred types equal them exactly (checked with `Exact`, strict
  `tsc`), and an `Exact` assertion in
  `apps/app/src/shared/api/api-types.ts` keeps it so. The app exports the
  schemas it uses (`zTask`, `zProblemDetails`) from `#/shared/api` and never
  imports the generated files directly. `pnpm api-types` runs both generators;
  CI fails while `openapi.json` or either generated file is stale.
- Generated schemas are plain `z.object`, so they accept unknown fields and
  strip them, as the hand parsers did.

### Problem Details errors (RFC 9457)

- The API answers errors as RFC 9457 Problem Details with content type
  `application/problem+json`. `readBody` in
  `apps/app/src/shared/api/api-client.ts` already parses any `+json` type, and
  `apiFetch` sends `Accept: application/json, application/problem+json` by
  default.
- Body members are `type`, `title`, `status` and optional `detail`. `type` is
  always sent. Plain HTTP errors use `about:blank` (RFC 9457 §4.2.1) with the
  status phrase as `title`. Any status ≥ 500 says only its status phrase in
  `title` and has no `detail`, even when the thrown `HttpException` carried a
  custom message: no stack traces, SQL or internal messages leak. The filter
  still logs every 5xx with its stack.
- Validation failures (400) use one custom type:
  `https://github.com/rujealfon/monorepo-nestjs-react/blob/main/docs/problems/validation-error.md`,
  a page in this repo that documents the `errors` extension (`title`:
  `Validation failed`, no `detail`). Add further custom types only when a
  client needs to branch on one. The app keeps this URI as one constant,
  `VALIDATION_PROBLEM_TYPE`, in `#/shared/api` and compares against it.
- `type` is a plain URI string in the schema, never an enum or literal union,
  so a type the API adds later still parses in old bundles and falls through
  to generic handling. The schema's description lists the known URIs.
- Validation failures add the `errors` extension in the shape of RFC 9457
  §3's own example: a list of `{ detail, pointer }` or
  `{ detail, parameter }`, one entry per failing issue, with very large lists
  truncated and ended by an omitted-errors entry. `pointer` is a JSON
  Pointer into the request body as a URI fragment (e.g. `#/name`, `#` for the
  whole body, with `~` and `/` escaped as `~0` and `~1` and each segment
  percent-encoded, RFC 6901 §6), so the UI can attach messages to fields. A
  failure in a route or query parameter (e.g. `@Param('id')`) has no body
  location and carries `parameter: 'id'` instead; for a whole-object query or
  route schema, `parameter` is the failing field. The schema publishes an
  entry as one object with optional `pointer` and `parameter`, not a union of
  the two shapes, so an entry located some other way later still parses in old
  clients that ignore unknown members (as the app does), as an unknown `type`
  does.
- Omit `instance`. A relative `instance` resolves against the browser's
  request URL (RFC 9457 §3.1.5), and behind the `/api`-stripping proxy the API
  only sees `/tasks`, so it would point at the wrong URL. Add a request id
  (`urn:uuid:…`) later, once logs can be matched against it.
- Clients ignore members they do not recognise (RFC 9457 §3.2): the app's
  `zProblemDetails` parser strips unknown keys and never rejects a body for
  having extras. An unknown `type` uses the generic path.
- The OpenAPI schema id becomes `ProblemDetails` (was `Error`): the generated
  schema is `zProblemDetails` and `ApiErrorBody` aliases
  `components.schemas.ProblemDetails`. Its `type` property stays a plain
  `string`; its description names the `about:blank` and validation URIs.

These decisions were reviewed by a consultant and settled with the repo owner
on 2026-12-16 (schema id `ProblemDetails`, the validation URI, `#/<field>`
pointers, and `type` as a plain string).

## Consequences

- There is one contract in `apps/api/openapi.json` for responses and errors.
  Its component schemas are `Task`, `CreateTask`, `UpdateTask` and
  `ProblemDetails`; success responses use `application/json`, and the 400 and
  404 responses use `application/problem+json` referencing `ProblemDetails`.
  `buildOpenApiDocument()` moves responses that reference `ProblemDetails` to
  the problem media type.
- The app parses all responses with generated Zod Mini schemas instead of
  hand-written parsers. Measured: about 7.7 KB gzipped for `zTask.parse`
  alone (about 92.6 KB with classic `zod`). Replacing the hand-written
  parsers with the generated schemas added about 6.2 KB gzipped to the
  production JS: all JS assets went from about 129.5 kB to about 135.7 kB
  with `gzip -c` (the build's own per-chunk estimate is about 138.0 kB).
- `ApiError.body` is `ApiErrorBody | undefined` and is populated only when
  the failed response body parses as `ProblemDetails`; the decoded body stays
  available as `raw`. `mutationErrorMessage` joins `errors` details when
  `type` is the validation URI, otherwise uses the top-level `detail` and
  falls back to a generic message.
- Changing a `type` URI is a breaking contract change (for example, moving the
  app to its own domain, or renaming the repo, which moves the GitHub URL of
  `docs/problems/validation-error.md`). Because `type` is a plain string, new
  types themselves never break old clients; they fall through to generic
  handling.
- Known gaps, accepted until something triggers them:
  - A non-`HttpException` error that carries an HTTP status (for example
    `http-errors`' `createError(401)`) thrown in a handler, guard or
    interceptor answers 500 and is logged, where Nest's default filter kept
    its 4xx status. Nothing in the API throws such errors; throw Nest's
    `HttpException` subclasses instead, or map them in the filter when a
    library needs it.
  - `ProblemDetails` and each of its `errors` entries have
    `additionalProperties: false` in `openapi.json`, although RFC 9457 §3.2
    allows extension members. The app's parser strips unknown members rather
    than rejecting them, so a new member (an entry located by a header, say)
    still parses there; a stricter client generated from the document would
    reject it.
- Out of scope for now: custom `type` URIs beyond validation, `instance`,
  i18n of `title` / `detail`, and validating request bodies in the app with
  the generated schemas (they do not carry `UpdateTask`'s `minProperties: 1`).
