# app

Client-only single-page app: React 19, Vite, [TanStack Router](https://tanstack.com/router) (file-based routing) and [Tailwind CSS v4](https://tailwindcss.com/).

## Commands

Run from the repo root (`pnpm dev` starts this app and the API together), or for this app alone:

```bash
pnpm --filter app dev               # http://localhost:5173
pnpm --filter app build
pnpm --filter app lint
pnpm --filter app format            # oxfmt + oxlint --fix
pnpm --filter app check-types
pnpm --filter app test            # Vitest unit tests
pnpm --filter app generate-routes   # regenerate src/routeTree.gen.ts
```

## Structure

- `src/app/` — composition root: Query client, router and mount.
- `src/features/<name>/` — vertical feature slices, each with `api/`, `components/`, `hooks/` and a public `index.ts`.
- `src/components/ui/` — shared, business-free UI primitives.
- `src/lib/` — cross-cutting helpers such as the HTTP client.
- `src/routes/` — thin route files that compose features.

Import across folders with `#/...` (the `#/*` import map in `package.json`); use relative imports inside a feature, and import other features only through their `index.ts`.

## Data fetching

Server state lives in [TanStack Query](https://tanstack.com/query). Queries are `queryOptions(...)` in `features/<name>/api/` with the feature name as the first key segment. Route loaders prefetch with `ensureQueryData` on `context.queryClient`, and components read it with `useSuspenseQuery`. Call the API through `apiFetch` from `#/lib/api-client` using relative `/api/...` URLs, passing a `parse` function that validates the response body.

## State management

Shareable UI state belongs in router search params, and everything else stays local until it genuinely needs to be shared. For client-only state shared by unrelated components, add [Zustand](https://zustand.docs.pmnd.rs/) with the first store: put app-wide stores in `src/lib/stores/`, feature-scoped ones in `src/features/<name>/store.ts`, and never duplicate Query data in a store.

## Routing

Each file in `src/routes/` is a route; `src/routes/__root.tsx` is the layout around all of them. The router plugin regenerates `src/routeTree.gen.ts` while `vite dev` or `vite build` runs. Don't edit that file by hand. See the [routing docs](https://tanstack.com/router/latest/docs/framework/react/routing/file-based-routing).

## Calling the API

Use relative `/api/...` URLs. In dev, Vite proxies `/api/*` to the NestJS API at `API_URL` (default `http://localhost:3000`) and strips the `/api` prefix, so `fetch('/api/users')` reaches the API's `/users` route. In production, whatever serves the app must route `/api` the same way.

## Styling

Tailwind v4 is configured in CSS: see `src/styles.css`. There is no `tailwind.config.js`.
