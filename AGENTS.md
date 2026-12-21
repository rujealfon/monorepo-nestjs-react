# AGENTS.md

pnpm + Turborepo monorepo: `apps/api` (NestJS) and `apps/app` (React SPA). Each app has its own AGENTS.md with its own rules; read it before working there.

## Commands

- Use pnpm only (version pinned in `packageManager`). Run tasks from the repo root through Turbo; scope to one app with `--filter`, e.g. `pnpm turbo test --filter=api`.
- Dependencies both apps must share at one version (currently `typescript` and `zod`) live in the `catalog:` of `pnpm-workspace.yaml`, and each app depends on them as `"catalog:"`. Change the version there, not in an app's `package.json`.
- Local Postgres runs in Docker (`compose.yaml`), driven by root scripts: `pnpm db:up` (waits until healthy), `pnpm db:down`, `pnpm db:reset` (deletes all local data), `pnpm db:logs`, `pnpm db:psql`, and `pnpm db:studio` (opt-in: builds and starts Drizzle Studio from `docker/drizzle-studio/` at https://local.drizzle.studio; `db:down` stops it too). Connection settings are in `apps/api/.env.example`. With `pnpm dev` running, the API's OpenAPI document is at http://localhost:3000/openapi.json and its Swagger UI at http://localhost:3000/reference (not in production; see `apps/api/AGENTS.md`). The API's e2e tests need it running: they drop and recreate the `app_test` database on every run.
- The React app's API types and response schemas are generated from the API's OpenAPI document. After changing a route or a request or response schema in `apps/api`, run `pnpm api-types`: it writes `apps/api/openapi.json` (no database needed) and regenerates `apps/app/src/shared/api/api-schema.gen.ts` and the Zod Mini schemas in `apps/app/src/shared/api/zod-schemas/zod.gen.ts`. Commit all three. CI fails if any of them is stale, and the API's e2e suite checks `openapi.json` against what the API serves.
- Before handing off, run `pnpm lint && pnpm format:check && pnpm check-types && pnpm react-doctor && pnpm test:coverage` from the root. `pnpm test` runs the Vitest unit tests of both apps.
- `pnpm test:coverage` runs the same unit tests with v8 coverage (the HTML report is at `apps/<app>/coverage/index.html`), so a hand-off catches a drop below the thresholds before CI does. CI runs it in place of `pnpm test`. CI also runs `pnpm test:e2e:coverage` in place of `pnpm test:e2e`: the API's e2e suite, with its own report in `apps/api/coverage-e2e/`. The two reports are not merged. CI fails when coverage drops below the `coverage.thresholds` in `apps/app/vitest.config.ts` (app unit tests) or `apps/api/vitest.config.e2e.ts` (API e2e tests). The API's unit coverage is reported but has no thresholds, because a feature tested only end to end would lower it. Keep each threshold a few points below the measured value, raise it when coverage rises well above it, and never lower it to make CI pass.
- `pnpm react-doctor` runs React Doctor over `apps/app` with telemetry and the score upload disabled. It is advisory in CI (`--blocking none`); naming the script `doctor` would collide with pnpm's built-in `doctor` command, so use `react-doctor`.
- Commits run `lint-staged` (`oxlint --fix` then Oxfmt) on staged files under `apps/`; CI still runs the full checks. `.git-blame-ignore-revs` lists formatting-only commits (add a mass-formatting commit's SHA once it is on `main`, since squash merges change SHAs): GitHub honors it, and local clones can enable it with `git config blame.ignoreRevsFile .git-blame-ignore-revs`.
- Commit messages and PR titles follow Conventional Commits: `.husky/commit-msg` runs commitlint with `@commitlint/config-conventional` (`commitlint.config.mjs`), which enforces the conventional type list and its lower case, a subject with no sentence, start, Pascal or upper casing and no trailing period, and 100-character header, body and footer lines; scopes are unrestricted. The `pr-title` workflow (`.github/workflows/pr-title.yml`, its own required check) lints the PR title, which lands on `main` because the repo allows only squash merges and uses the PR title as the commit subject (and the PR body as its body).
- Releases are cut by `semantic-release` (`release.config.mjs`: parser options that add `feat!`/`fix!` and both breaking-change spellings to the default preset, plus a revert patch rule) from `.github/workflows/release.yml`, which runs only after the `ci` workflow succeeds on a push to `main`. It tags `vX.Y.Z` and creates a GitHub release; nothing is published to npm and no version or changelog file is committed. The squashed commit drives the bump; the bump table and PR-writing rules are in the README's "Releases" section, so change them there.

## The two apps use different toolchains

Don't carry conventions across the boundary:

| | `apps/api` | `apps/app` |
| --- | --- | --- |
| Lint | oxlint (type-aware) | oxlint (type-aware) |
| Format | Oxfmt, semicolons | Oxfmt, no semicolons |
| Modules | Node ESM: relative imports end in `.js` | Vite bundler: imports have no extension |
| Tests | Vitest | Vitest (unit, Node environment) |

A shared package under `packages/` would be consumed by both, so it must resolve under Node ESM (explicit `.js` extensions) and under Vite.

## Agent files and skills

- Each `CLAUDE.md` holds only `@AGENTS.md`. Put guidance in the AGENTS.md next to it, not in CLAUDE.md.
- Skills are installed into `.agents/skills/` and pinned in `skills-lock.json`. `.claude/skills/` holds symlinks to them. Don't hand-edit installed skills: update them through their installer (e.g. `npx @nestjs/skills add --agent all` for the NestJS ones), or local edits are lost on the next update.
- Project rules in an `AGENTS.md` override an installed skill where they conflict. Put conflict resolutions in the relevant `AGENTS.md`, not in `.agents/skills/`.

## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/` (committed with the repo). See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), recorded as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.
