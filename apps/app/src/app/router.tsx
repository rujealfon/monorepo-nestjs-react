import { createRouter as createTanStackRouter } from '@tanstack/react-router'

import { routeTree } from '#/routeTree.gen'

import type { RouterContext } from './router-context'

export function getRouter(context: RouterContext) {
  return createTanStackRouter({
    routeTree,
    context,
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
