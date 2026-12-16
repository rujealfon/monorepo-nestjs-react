# API: answer every error as Problem Details

Status: resolved

Spec: `../spec.md` (Decisions → Problem Details)

## What to build

- A global exception filter in `apps/api/src/common/` registered in `AppModule` (next to
  the `APP_PIPE` provider) that turns every `HttpException`, and any unknown error as a
  500, into the body in the spec, sent as `application/problem+json` with the original
  status.
  - Reply through `HttpAdapterHost.httpAdapter` (`reply`, `setHeader`): the app runs
    `NodeAdapter` (`apps/api/src/main.ts`), not Express. Check that `reply` keeps the
    content type you set.
  - Keep Nest's logging of unknown errors and every 5xx with its stack: extend
    `BaseExceptionFilter` or log explicitly. A catch-all filter otherwise drops it.
  - Any status ≥ 500 loses its message, including a custom one
    (`new InternalServerErrorException('db down')` answers only the status phrase).
- Map the 400 from `StandardSchemaValidationPipe` to the `errors` extension. Check what
  that pipe actually throws before designing the mapping: its response body, whether the
  Standard Schema issues are reachable, and whether it records if a body or a param
  failed (`ArgumentMetadata.type`), which decides `pointer` versus `parameter`. If the
  issues are not reachable, say so in `## Comments` and fall back to `detail` only.
- Errors raised before a route runs must come out as Problem Details too.
  `@nestjs/platform-node`'s `mapException` turns body-parser errors (malformed JSON, too
  large) into `HttpException`s; confirm with the e2e cases below that the filter sees
  them.
- Rewrite `errorResponseSchema` to the new shape (rename it, e.g.
  `problemDetailsSchema`), with `.meta({ id: 'ProblemDetails' })`. `type` is
  `z.string()` (a URI), never an enum or literal; its description lists the known URIs.
  Keep the validation URI in one constant in `apps/api/src/common/`. Update every place
  that names the old `Error` id: the `apps/api/AGENTS.md` OpenAPI section (it lists
  `Task`, `CreateTask`, `UpdateTask`, `Error`), `ApiErrorBody` in
  `apps/app/src/shared/api/api-types.ts` (now `components.schemas.ProblemDetails`), and
  the app's export of the generated schema (`zError` becomes `zProblemDetails`, with its
  `Exact` assertion).
- Add `docs/problems/validation-error.md`, the page the validation `type` URI points at:
  when it is returned, the `errors` list (`detail` with `pointer` as `#/<field>` for body
  fields, or `parameter` for route parameters), and an example body.
  The `@ApiBadRequestResponse` / `@ApiNotFoundResponse` documentation in
  `tasks.controller.ts` should declare the `application/problem+json` media type if
  `@nestjs/swagger` allows it per response; otherwise note it.
- Run `pnpm api-types` and commit `apps/api/openapi.json` and the app's generated files
  (types and, after 01, the Zod schemas: the generator now emits `zProblemDetails`).
- Update `apps/api/AGENTS.md` (the line "Error bodies use `errorResponseSchema`").

## Acceptance

- `apps/api/test/tasks.e2e-spec.ts`: the existing 400 and 404 cases also assert the
  content type `application/problem+json` and the body shape (`status` matches the HTTP
  status; a body validation failure has `errors` with the failing field's `pointer`; an
  invalid id has `errors` with `parameter: 'id'`).
- New e2e cases, each asserting status, content type and shape: an unknown route (404),
  malformed JSON (400), a body over the size limit (413).
- A unit test for the filter covers an `HttpException`, a validation failure, an unknown
  error (500, no internal message), a 5xx `HttpException` with a custom message (message
  not sent), and that unknown errors and 5xx are logged with their stack.
- `test/openapi.e2e-spec.ts` passes against the regenerated `openapi.json`.
- Root hand-off checks pass: `pnpm lint && pnpm format:check && pnpm check-types && pnpm
  react-doctor && pnpm test:coverage`, plus `pnpm test:e2e`.

Merging this alone breaks the app's 400 messages (`mutationErrorMessage` reads
`message`, which no longer exists) until 03 lands. Ship 02 and 03 in one PR. One PR
does not make the deploy atomic: if the SPA and API deploy separately, tabs still on the
old bundle show the generic error message until reloaded. That degrades without
crashing; say so in the PR body.

## Comments

Implemented in `e9153bc` on `feat/api-contract`, with follow-up review fixes in
`110f7b6` and `2d7f3db`. `ProblemDetailsValidationPipe` subclasses
`StandardSchemaValidationPipe` because its default exception discards the raw Standard
Schema issues and argument metadata; it maps body issues to `{ detail, pointer }`
(prefixed for named `@Body('field')`), params to `{ detail, parameter }`, and keeps an
equivalent `maxErrorMessagesLength` cap with an omitted entry. `ProblemDetailsFilter`
emits `application/problem+json` with `about:blank` errors, strips 5xx detail and logs
every 5xx stack; `problemDetailsSchema` uses `ProblemDetails` and plain-string `type`,
and `docs/problems/validation-error.md` documents the validation type. Filter/pipe unit
tests and e2e cases (existing 400/404 including past-32-bit 404s, unknown route,
malformed JSON, oversized body, real-adapter 5xx/named body) pass, along with
`test/openapi.e2e-spec.ts` and root hand-off checks.
