# monorepo-nestjs-react

pnpm workspace managed with [Turborepo](https://turborepo.com).

| Path        | What                                       | Dev URL               |
| ----------- | ------------------------------------------ | --------------------- |
| `apps/api`  | NestJS API                                 | http://localhost:3000 |
| `apps/app`  | React + Vite + TanStack Router             | http://localhost:5173 |
| `packages/` | Shared packages (none yet)                 |                       |

## Commands

Run from the repo root (Node >= 22, pnpm 11):

```sh
pnpm install
pnpm dev           # run both apps in watch mode
pnpm build
pnpm lint
pnpm format:check  # verify formatting
pnpm check-types
pnpm test          # unit tests
pnpm test:e2e      # API e2e tests
```

Run a task for one app with a filter, e.g. `pnpm turbo dev --filter=api`.
