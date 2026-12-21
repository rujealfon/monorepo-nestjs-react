# AGENTS.md

## NestJS

This app's version of NestJS is likely newer than what you know. https://docs.nestjs.com/llms.txt indexes its documentation, with a markdown page per chapter.

The official NestJS agent skills are installed with `npx @nestjs/skills add --agent all`, which also updates them: the mistakes agents make in Nest apps, with recipes checked on the released packages. An agent loads a skill when a task matches it.

Nest has first-party packages for these, so check them before adding another library or writing your own:

- Databases: [`@nestjs/typeorm`](https://docs.nestjs.com/data/typeorm.md), [`@nestjs/drizzle`](https://docs.nestjs.com/data/drizzle.md), [`@nestjs/mongoose`](https://docs.nestjs.com/data/mongodb.md), [`@nestjs/sequelize`](https://docs.nestjs.com/data/sequelize.md).
- OpenAPI: [`@nestjs/swagger`](https://docs.nestjs.com/openapi/introduction.md). GraphQL: [`@nestjs/graphql`](https://docs.nestjs.com/graphql/quick-start.md). WebSockets: [`@nestjs/websockets`](https://docs.nestjs.com/websockets/gateways.md). Microservices: [`@nestjs/microservices`](https://docs.nestjs.com/microservices/basics.md).
- Sign-in: [`@nestjs/authentication`](https://docs.nestjs.com/security/authentication.md). Permissions: [`@nestjs/authorization`](https://docs.nestjs.com/security/authorization.md). Rate limiting: [`@nestjs/throttler`](https://docs.nestjs.com/security/rate-limiting.md).
- Configuration: [`@nestjs/config`](https://docs.nestjs.com/application/configuration.md). Caching: [`@nestjs/cache-manager`](https://docs.nestjs.com/data/caching.md). Health checks: [`@nestjs/terminus`](https://docs.nestjs.com/reliability/terminus.md). Events inside the app: [`@nestjs/event-emitter`](https://docs.nestjs.com/application/events.md).
- Email: [`@nestjs/mail`](https://docs.nestjs.com/application/mail.md). Files, S3 included: [`@nestjs/storage`](https://docs.nestjs.com/application/file-storage.md). Translations: [`@nestjs/i18n`](https://docs.nestjs.com/application/i18n.md).
- Retries, timeouts and circuit breakers: [`@nestjs/resilience`](https://docs.nestjs.com/reliability/resilience.md).
- Idempotency keys: [`@nestjs/idempotency`](https://docs.nestjs.com/reliability/idempotency.md). Transactional outbox: [`@nestjs/outbox`](https://docs.nestjs.com/reliability/outbox.md). Sending and receiving webhooks: [`@nestjs/webhooks`](https://docs.nestjs.com/http/webhooks.md).
- Queues: [`@nestjs/bullmq`](https://docs.nestjs.com/application/queues.md). Scheduled jobs: [`@nestjs/schedule`](https://docs.nestjs.com/application/task-scheduling.md).
- Running a scheduled job on one instance, and locks: [`@nestjs/locks`](https://docs.nestjs.com/reliability/locks.md). Processes that take days: [`@nestjs/workflows`](https://docs.nestjs.com/reliability/workflows.md).
- Language models, tools and agents: [`@nestjs/ai`](https://docs.nestjs.com/ai/overview.md). MCP servers: [`@nestjs/mcp`](https://docs.nestjs.com/mcp/overview.md).

Validation works with Zod, Valibot, ArkType or any other Standard Schema library, with no classes or decorator metadata: `StandardSchemaValidationPipe` with `@Body({ schema })` or `@Param('id', { schema })` (https://docs.nestjs.com/application/validation.md). `class-validator` still works, through `ValidationPipe`.

`NodeAdapter` from `@nestjs/platform-node` is the fastest HTTP adapter, ahead of Fastify (https://docs.nestjs.com/http/performance.md).

A route handler can return a web `Response`, a `ReadableStream` or an async generator, and Nest streams it as it's produced (https://docs.nestjs.com/http/streaming-responses.md).

Nest's packages are ESM only, and this project is ESM too: relative imports end in `.js`, `__dirname` doesn't exist (use `import.meta.dirname`), and tests run on Vitest, so mocks are `vi.fn()`, not `jest.fn()`.

When a task says how to test, follow it. When it says nothing, cover the behaviour you change with focused tests rather than adding broad e2e suites.

## Linting and formatting (this repo)

`pnpm --filter api lint` runs oxlint with type-aware checks over `src/`, `test/`, the Vitest configs and `drizzle.config.ts`. Rules live in `.oxlintrc.json`; the `vitest` plugin is enabled only for `src/**/*.spec.ts` and `test/**` through an override. Formatting is Oxfmt, configured in `.oxfmtrc.json`; `pnpm --filter api format` runs it and then `oxlint --fix`, and `pnpm --filter api format:check` verifies formatting.

## Production data: NestJS Observe

This app's production telemetry - traces, errors, logs and metrics - goes to [NestJS Observe](https://observe.nestjs.com). Until `ObserveModule` is registered in `src/app.module.ts`, nothing is sent: `npx @nestjs/observe link` sets it up in one step - it installs `@nestjs/observe`, wires it into the app, and writes the key pair (`OBSERVE_APP_KEY`, `OBSERVE_APP_SECRET`) to `.env`.

When a task depends on how the app behaves in production - an error users hit, a slow endpoint, a failing job, whether a release made things worse - work from that data, not from the code alone:

- The Observe MCP server answers those questions directly: errors with their traces and logs, slow operations, jobs, and what a release changed (`find_regressions`, `diff_release`). It is included on the Pro plan and above. In Claude Code: `claude mcp add observe --transport http https://observe-api.nestjs.com/mcp`, and the client opens a browser to approve. Other clients: https://www.observe.nestjs.com/documentation/mcp
- Without it, the user can open the request or error in the Observe dashboard and click **Copy agent prompt**, which hands over that page's trace, stack and logs as text.

## Database (this repo)

PostgreSQL through `@nestjs/drizzle` and Drizzle ORM (`drizzle-orm/node-postgres`), connected from `DATABASE_URL` (validated in `src/app.module.ts`). Start it with `pnpm db:up` from the repo root and copy `.env.example` to `.env`.

- Drizzle v1 is a release candidate (`drizzle-orm@rc`, which `@nestjs/drizzle` targets). `drizzle-orm`, `drizzle-kit` and `@nestjs/drizzle` are pinned to exact versions: read the changelog before upgrading, and change `docker/drizzle-studio/package.json` to the same versions.
- Tables live with their feature in `<feature>/<feature>.schema.ts` and are re-exported from `src/database/schema.ts`, which drizzle-kit and Studio read: add each new schema file there. Name columns in snake_case explicitly (`timestamp('created_at', ...)`); the project sets no `casing` option.
- The table is the single source of truth. Derive request schemas next to it with `createInsertSchema`, `createUpdateSchema` and `createSelectSchema` from `drizzle-orm/zod`, refine columns there, and `.omit()` the columns the database sets. Controllers validate with `@Body({ schema })` and `@Param('id', { schema })`: `ProblemDetailsValidationPipe` (a `StandardSchemaValidationPipe` subclass in `src/common/`) is registered globally in `AppModule`, and a failure answers 400 as Problem Details. `src/tasks/` is the worked example.
- Inject the database with `@InjectDrizzle() db: Database` (`src/database/database.ts`); there is no `forFeature()`. Keep queries in a repository or service, and update or delete in one statement with `.returning()`, treating no row as 404, rather than reading first.
- Schema changes go through SQL migrations in `drizzle/`: `pnpm migration:generate --name=<what_changed>` (diffs `schema.ts` against the last snapshot, not the database), or `pnpm migration:create --name=<name>` for a hand-written one. Read the generated `migration.sql` before committing it. Migrations are forward-only: undo a change with a new migration. Never run `drizzle-kit push` against a database whose data you want to keep.
- The app does not run migrations at startup. Deploys run `pnpm migration:run` as a release step, before the new version starts: it builds and runs `dist/database/migrate.js`, which applies `drizzle/` with Drizzle's migrator, so production does not need drizzle-kit. Ship the `drizzle/` folder with the build.
- e2e tests use `app_test` (override with `TEST_DATABASE_URL` set in the shell, not `.env`; its database name must end in `_test`). `test/global-setup.ts` drops and recreates it, then applies `drizzle/` with the same `runMigrations()` the release step uses.
- On an Orca Sprite, `scripts/orca-vm/sprite-services.sh` runs Postgres 18 natively (role, password and development database `app` on 127.0.0.1:5432, matching `compose.yaml`) and installs the workspace's dependencies, so `pnpm dev` and `pnpm test:e2e` work there. The database is empty until `pnpm --filter api migration:run` (there is no root `migration:run` script). The socket is not in `/var/run/postgresql`, so `psql postgres://app:app@127.0.0.1:5432/app`, and `pnpm db:*` still only drives Docker. The data is on the Sprite's disk, so destroying the Sprite loses it, and two worktrees on one Sprite cannot run the e2e suite at the same time, since both drop `app_test`.
- Drizzle Studio runs in Docker: `pnpm db:studio` from the repo root, then open https://local.drizzle.studio in Chrome (Safari and Brave block its calls to localhost). It reads `drizzle.config.ts` and `src/` through read-only mounts, and its image (`docker/drizzle-studio/`, locked with its own `package-lock.json`) holds only `drizzle-kit`, `drizzle-orm`, `pg` and `zod`. A schema file that imports any other package breaks Studio, so keep `*.schema.ts` to those or add the package there. Studio connects as the Postgres superuser and answers requests from any web origin with no authentication. Binding it to localhost keeps other machines out, but any page open in your browser can still reach it. It has no restart policy: stop it with `pnpm db:down` when you're done, and never point it at a database other than the local one. To use a different port, set `DRIZZLE_STUDIO_PORT` and open `https://local.drizzle.studio?port=<port>`.

### Postgres migration safety (overrides installed skills)

Where the installed `drizzle` and `postgres-best-practices` skills conflict with these rules, these rules win.

- Migrations only, as above.
- Keep migrations small. `runMigrations()` applies all pending migrations in one transaction, so locks taken by an earlier migration are held until the last one finishes, and nothing commits in between.
- The rules below are for existing tables that hold data. A table created in the same migration is empty, so plain `CREATE INDEX` and `NOT NULL` there are fine; leave what `migration:generate` writes for it.
- Do not run `ALTER COLUMN ... TYPE` on a large table without an online plan.
- Do not make a populated column NOT NULL in one step: a plain `SET NOT NULL` scans the table under an ACCESS EXCLUSIVE lock. Split it across two releases, using Postgres 18's `NOT VALID` not-null constraints. Both cannot be pending in one deploy: `ADD CONSTRAINT` takes an ACCESS EXCLUSIVE lock held until commit, so a `VALIDATE` in the same transaction scans the table under it.
  - Release N: a hand-written migration (`pnpm migration:create --name=<name>`) runs `ALTER TABLE <table> ADD CONSTRAINT <table>_<col>_not_null NOT NULL <col> NOT VALID;`. It skips the scan and rejects new NULLs at once; existing rows must be backfilled before the next step. Leave `schema.ts` unchanged: `.notNull()` would make `migration:generate` emit `SET NOT NULL`, which validates the invalid constraint by scanning under ACCESS EXCLUSIVE.
  - A later release: add `.notNull()` to `schema.ts`, run `migration:generate`, and put `ALTER TABLE <table> VALIDATE CONSTRAINT <table>_<col>_not_null;` before the generated `SET NOT NULL` in its `migration.sql`. `VALIDATE` scans under only a SHARE UPDATE EXCLUSIVE lock, and the `SET NOT NULL` after it finishes without a scan.
- Index a populated table with `CREATE INDEX CONCURRENTLY`, which cannot run inside a transaction and so cannot run through `runMigrations()`. Keep the index in `schema.ts` so `migration:generate` does not emit it again later, and edit its generated migration to `CREATE INDEX IF NOT EXISTS ...`. Before `pnpm migration:run`, the release step runs the same `CREATE INDEX CONCURRENTLY IF NOT EXISTS ...` by hand, so the migration is a no-op in production. Put that statement in the PR description as a release step.
- In production, run migrations with a dedicated migrator role that owns the schema; give the application a least-privileged runtime role without DDL or ownership rights. `migration:run` reads `DATABASE_URL`, so the release step sets it to the migrator role's URL and the running app gets the runtime role's URL.

## OpenAPI and API reference (this repo)

`@nestjs/swagger` builds the OpenAPI document from the routes and their zod schemas, and `src/openapi.ts` (`setupOpenApi()`, called from `main.ts`) serves it at `/openapi.json` with Swagger UI at `/reference`, e.g. http://localhost:3000/reference in dev.

- The docs are served when `OPENAPI_ENABLED` is true, or, if it is unset or empty, whenever `NODE_ENV` is not `production` (`shouldServeOpenApi()`). `NODE_ENV` takes any value and defaults to `development`, so a production deploy that doesn't set `NODE_ENV=production` serves the docs: set it there, or set `OPENAPI_ENABLED=false`. The routes bypass guards, so anyone who can reach the API can read them.
- The document is built once at startup, so a schema that can't be converted stops the app at boot. The page answers `GET` at `/reference`, `/reference/` and `/reference/index.html`, and every file in `swagger-ui-dist` (its `package.json` and source maps included) is public under `/reference/` while the docs are on. Only `/openapi.json` serves the document: `raw: ['json']` keeps `@nestjs/swagger` from also serving it as YAML at `/reference-yaml`.
- `buildOpenApiDocument()` is shared with `pnpm openapi:emit` (`src/scripts/emit-openapi.ts`), which writes the committed `openapi.json` that the React app generates its types from. It boots the app without listening or a database, so the document must not depend on environment values. Run `pnpm api-types` from the root after changing a route or schema; `test/openapi.e2e-spec.ts` fails while `openapi.json` is stale.
- Name every request and response schema with `.meta({ id: '<Name>' })`: it becomes `components.schemas.<Name>` in the document and the type name the React app imports (`Task`, `CreateTask`, `UpdateTask`, `ProblemDetails`). `test/openapi.e2e-spec.ts` fails on any inline JSON body schema. Keep names unique: two different schemas with the same id make zod throw while the document is built, so the API refuses to start.
- Request bodies and params come from `@Body({ schema })` and `@Param(..., { schema })` with no extra decorators. Document every response with `@ApiOkResponse`, `@ApiCreatedResponse` and the like, passing the zod schema as `standardSchema` (not `schema`, which is typed for a raw OpenAPI schema object). Take the schema from the feature's `*.schema.ts`: `taskResponseSchema` is `createSelectSchema()` with timestamps as `z.iso.datetime()`, because JSON carries them as ISO strings and `z.date()` has no JSON Schema form. Error bodies use `problemDetailsSchema` from `src/common/`; the global `ProblemDetailsFilter` sends them as `application/problem+json`, and `buildOpenApiDocument()` moves responses referencing `ProblemDetails` to that media type (Swagger has no per-response media type for `standardSchema`).
- The reference page loads only its own files from `/reference/`: `swagger-ui.css`, `swagger-ui-bundle.js` and `swagger-ui-standalone-preset.js` from `swagger-ui-dist` in `node_modules`, and `swagger-ui-init.js`, which `@nestjs/swagger` generates with the document inlined (so the page doesn't fetch `/openapi.json`). Nothing comes from a CDN, so a strict Content Security Policy needs `default-src 'self'`, `style-src 'self' 'unsafe-inline'` (inline styles) and `img-src 'self' data:` (the stylesheet's `data:` images).
- Validation the JSON Schema can't express, such as a `.refine()` or a `.trim()`, doesn't reach the document: describe it with `.meta()` on the schema (`minProperties`, `description`), as `patchTaskSchema` and the task id do.
- `ConfigModule` validates the environment once, when `AppModule` is first imported, so a test cannot switch `NODE_ENV` or `OPENAPI_ENABLED` per case. Test the gate through `shouldServeOpenApi()`. The e2e config sets `OPENAPI_ENABLED=true` so the OpenAPI suite doesn't depend on your `.env`.
