# API contract: runtime response schemas and Problem Details errors

Status: ready-for-agent

## Why

- **Responses.** The app gets the API's types from `openapi.json` (`pnpm api-types`),
  but runtime checks are hand-written: `parseTask` / `parseTasks` in
  `apps/app/src/pages/home/api/get-tasks.ts`, kept in step with the generated type by
  an `Exact` assertion. Every new endpoint needs another hand parser.
- **Errors.** Every API error is Nest's default body, `{ statusCode, message, error? }`
  (`apps/api/src/common/error-response.schema.ts`, published as
  `components.schemas.Error`). The app probes it by hand: `mutationErrorMessage` in
  `apps/app/src/pages/home/api/task-mutations.ts` reads `body.message` as a string or a
  list, and `ApiError.body` stays `unknown`.

Goal: one documented contract for responses and errors, with generated runtime parsers
in the app and no hand-written ones.

## Decided against

A shared `packages/` schema package imported by both apps (the "one Zod schema, two
sides" pattern, often with `nestjs-zod`'s `createZodDto`). Here the Drizzle table is the
source of truth (`apps/api/AGENTS.md`), Drizzle Studio's image constrains `*.schema.ts`,
Nest 12's `@Body({ schema })` already validates with Zod without DTO classes, and the
OpenAPI document has to exist anyway for Swagger UI and the CI staleness check.
Generating from `openapi.json` keeps one pipeline.

## Decisions

### Generated response schemas

- Generator: `@hey-api/openapi-ts`, pinned exactly (tried `0.99.0`; pre-1.0, so a minor
  can change output), `zod` plugin with `compatibilityVersion: 'mini'`, component
  schemas only (`definitions: true, requests: false, responses: false`).
- Zod Mini (`zod/mini`). Measured: about 7.7 KB gzipped for `zTask.parse`, against
  92.6 KB with classic `zod`; the app's JS is about 129 KB gzipped today (+6%).
- Keep `openapi-typescript` for types. The generated schemas' inferred types equal them
  exactly (checked with `Exact`, strict tsc), and an `Exact` assertion keeps it so.
- `zod` becomes a dependency of both apps, so it moves into the `catalog:` of
  `pnpm-workspace.yaml` (root `AGENTS.md`), at the API's current range.

### Problem Details (RFC 9457)

- Content type `application/problem+json`. `readBody` in
  `apps/app/src/shared/api/api-client.ts` already parses any `+json` type.
- Members: `type`, `title`, `status`, `detail`. `type` is always sent, never omitted.
  Plain HTTP errors use `about:blank` (RFC 9457 §4.2.1, `title` = the status phrase).
- Validation failures (400) use one custom type:
  `https://github.com/rujealfon/monorepo-nestjs-react/blob/main/docs/problems/validation-error.md`,
  a page in this repo that describes the `errors` list (`title`: "Validation failed").
  Add further custom types only when a client needs to branch on one. Changing a `type`
  URI later (e.g. if the app gets its own domain) is a breaking contract change.
- `type` is a plain URI string in the schema, never an enum or literal union, so a type
  the API adds later still parses in old bundles and falls through to generic handling.
  The schema's description lists the known URIs; the app keeps the validation URI as
  one exported constant in `#/shared/api` and compares against it.
- No `instance`. A relative `instance` resolves against the browser's request URL
  (RFC 9457 §3.1.5), and behind the `/api`-stripping proxy the API only sees `/tasks`,
  so it would point at the wrong URL. Add a request id (`urn:uuid:…`) later, once logs
  can be matched against it.
- Validation failures (from `StandardSchemaValidationPipe`) add the `errors`
  extension in the shape of RFC 9457 §3's own example: a list of `{ detail, pointer }`,
  `pointer` being a JSON Pointer into the request body (e.g. `#/name`), so the UI can
  attach messages to fields. A failure in a route parameter (e.g. `@Param('id')`) has
  no body location: it carries `{ detail, parameter: 'id' }` instead of `pointer`.
- Any status ≥ 500 says only its status phrase in `title` and has no `detail`: no stack
  traces, SQL or internal messages, even when the thrown `HttpException` carried a
  custom message. The filter still logs every 5xx with its stack.
- Clients ignore members they do not recognise (RFC 9457 §3.2): the app's parser strips
  unknown keys and never rejects a body for having extras.
- The OpenAPI schema id becomes `ProblemDetails` (was `Error`): the generated schema is
  `zProblemDetails`, and `ApiErrorBody` aliases `components.schemas.ProblemDetails`. The
  shape and every consumer change in 02 and 03 anyway, so the rename costs nothing more.

Owner decisions (schema id, validation `type`, pointer form `#/name`, `type` as a plain
string) were settled with the repo owner on 2026-12-16 after a consultant review.

## Out of scope

- Custom `type` URIs beyond validation; i18n of `title` / `detail`; `instance`.
- Validating request bodies in the app with the generated schemas (they do not carry
  `UpdateTask`'s `minProperties: 1`).

## Research record

Tried on 2026-12-16 against the committed `apps/api/openapi.json`, Zod 4 Mini output:

|           | `@hey-api/openapi-ts` 0.99.0                 | `orval` 8.53.0                                                                                                 |
| --------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Output    | one file, the four component schemas         | component schemas plus a schema per route's params, body and response, and `zod.unknown()` for `/openapi.json` |
| Names     | `zTask`, `zError`, …                         | `Task`, `Error`, … (`Error` shadows the global)                                                                |
| Peer deps | `typescript` (the app has it via `catalog:`) | none extra                                                                                                     |

Both emit the same checks: `id` as `int` within ±2^53-1, timestamps as
`iso.datetime()` plus the API's regex, `name` length 1..500. Hey API's output:

```ts
import * as z from "zod/mini";

export const zTask = z.object({
  id: z.int().check(z.gte(-9007199254740991), z.lte(9007199254740991)),
  name: z.string(),
  done: z.boolean(),
  createdAt: z.iso.datetime().check(z.regex(/* the API's ISO 8601 UTC regex */)),
  updatedAt: z.iso.datetime().check(z.regex(/* same */)),
});

export const zError = z.object({
  statusCode: z.int().check(z.gte(-9007199254740991), z.lte(9007199254740991)),
  message: z.union([z.string(), z.array(z.string())]),
  error: z.optional(z.string()),
});
```

## Issues

1. `issues/01-generated-response-schemas.md`
2. `issues/02-api-problem-details.md`
3. `issues/03-app-problem-details.md` (blocked by 01, 02; ship 02 and 03 in one PR)
4. `issues/04-adr-api-contract.md` (blocked by 03)
