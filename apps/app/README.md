# app

Client-only single-page app: React 19, Vite, [TanStack Router](https://tanstack.com/router) (file-based routing) and [Tailwind CSS v4](https://tailwindcss.com/).

## Commands

Run from the repo root (`bun run dev` starts this app and the API together), or for this app alone:

```bash
bun run --filter app dev               # http://localhost:5173
bun run --filter app build
bun run --filter app lint             # oxlint + Steiger (FSD structure)
bun run --filter app format            # oxfmt + oxlint --fix
bun run --filter app check-types
bun run --filter app test            # bun test unit tests
bun run --filter app generate-routes   # regenerate src/app/routeTree.gen.ts
```

## Structure

The app follows [Feature-Sliced Design](https://feature-sliced.design) v2.1, starting with pages (the `feature-sliced-design` agent skill is installed in the repo):

- `src/app/` — composition root: Query client, router, global styles, and `routes/` (thin TanStack Router route files).
- `src/pages/<name>/` — one slice per screen, owning its UI (`ui/`), data fetching and mutations (`api/`) and logic, with a public `index.ts`.
- `src/shared/` — business-free infrastructure: `ui/` (shadcn/ui kit), `api/` (HTTP client, generated API types), `lib/`.

Layers import only downward (`app` → `pages` → `shared`), across slices only through their `index.ts`, with `#/...` (the `#/*` import map in `package.json`). [Steiger](https://github.com/feature-sliced/steiger) checks this as part of `lint`. Add a `features/` or `entities/` layer only once code is genuinely reused.

## Data fetching

Server state lives in [TanStack Query](https://tanstack.com/query). Queries are `queryOptions(...)` in the page's `api/` segment (`pages/<name>/api/`) with the API resource as the first key segment. Route loaders load data with `context.queryClient.query({ ...queryOptions, staleTime: 'static' })`, which reuses cached data and fetches only when nothing is cached. Components read it with `useSuspenseQuery`, which refreshes stale data in the background. Call the API through `apiFetch` from `#/shared/api` using relative `/api/...` URLs, passing a `parse` function that validates the response body.

## State management

Shareable UI state belongs in router search params, and everything else stays local until it genuinely needs to be shared. For client-only state shared by unrelated components, add [Zustand](https://zustand.docs.pmnd.rs/) with the first store: put a page's store in its `model/` segment and an app-wide one in `src/app/`, and never duplicate Query data in a store.

## Routing

Each file in `src/app/routes/` is a route (set in `tsr.config.json`); `src/app/routes/__root.tsx` is the layout around all of them. The router plugin regenerates `src/app/routeTree.gen.ts` while `vite dev` or `vite build` runs. Don't edit that file by hand. See the [routing docs](https://tanstack.com/router/latest/docs/framework/react/routing/file-based-routing).

## Calling the API

Use relative `/api/...` URLs. In dev, Vite proxies `/api/*` to the NestJS API at `API_URL` (default `http://localhost:3000`) and strips the `/api` prefix, so `fetch('/api/users')` reaches the API's `/users` route. In production, whatever serves the app must route `/api` the same way.

## Styling

Tailwind v4 is configured in CSS: see `src/app/styles.css`. There is no `tailwind.config.js`.
