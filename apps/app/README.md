# app

Client-only single-page app: React 19, Vite, [TanStack Router](https://tanstack.com/router) (file-based routing) and [Tailwind CSS v4](https://tailwindcss.com/).

## Commands

Run from the repo root (`pnpm dev` starts this app and the API together), or for this app alone:

```bash
pnpm --filter app dev               # http://localhost:5173
pnpm --filter app build
pnpm --filter app lint
pnpm --filter app format            # prettier --write + eslint --fix
pnpm --filter app check-types
pnpm --filter app generate-routes   # regenerate src/routeTree.gen.ts
```

## Routing

Each file in `src/routes/` is a route; `src/routes/__root.tsx` is the layout around all of them. The router plugin regenerates `src/routeTree.gen.ts` while `vite dev` or `vite build` runs. Don't edit that file by hand. See the [routing docs](https://tanstack.com/router/latest/docs/framework/react/routing/file-based-routing).

## Calling the API

Use relative `/api/...` URLs. In dev, Vite proxies `/api/*` to the NestJS API at `API_URL` (default `http://localhost:3000`) and strips the `/api` prefix, so `fetch('/api/users')` reaches the API's `/users` route. In production, whatever serves the app must route `/api` the same way.

## Styling

Tailwind v4 is configured in CSS: see `src/styles.css`. There is no `tailwind.config.js`.
