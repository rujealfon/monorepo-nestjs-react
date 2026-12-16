import { TanStackDevtools } from '@tanstack/react-devtools'
import { ReactQueryDevtoolsPanel } from '@tanstack/react-query-devtools'
import {
  Link,
  Outlet,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'

import type { RouterContext } from '../router-context'

import '../styles.css'

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootComponent,
})

function RootComponent() {
  return (
    <>
      <div className="flex min-h-dvh flex-col">
        <header className="flex items-center justify-between gap-6 border-b border-border bg-background px-8 py-4">
          <Link to="/" className="font-semibold">
            Tasks
          </Link>
          <nav className="flex items-center gap-6 text-sm">
            <Link
              to="/"
              className="transition-colors hover:text-foreground"
              activeProps={{ className: 'text-foreground' }}
              inactiveProps={{ className: 'text-muted-foreground' }}
            >
              Home
            </Link>
            <Link
              to="/about"
              className="transition-colors hover:text-foreground"
              activeProps={{ className: 'text-foreground' }}
              inactiveProps={{ className: 'text-muted-foreground' }}
            >
              About
            </Link>
          </nav>
        </header>
        <div className="flex-1">
          <Outlet />
        </div>
        <footer className="border-t border-border bg-background px-8 py-4 text-sm text-muted-foreground">
          © 2026 Tasks
        </footer>
      </div>
      <TanStackDevtools
        config={{
          position: 'bottom-right',
        }}
        plugins={[
          {
            name: 'TanStack Query',
            render: <ReactQueryDevtoolsPanel />,
          },
          {
            name: 'TanStack Router',
            render: <TanStackRouterDevtoolsPanel />,
          },
        ]}
      />
    </>
  )
}
