import { useQueryErrorResetBoundary } from '@tanstack/react-query'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { useEffect } from 'react'

import { Button } from '#/components/ui/button'
import { Greeting, greetingQueryOptions } from '#/features/greeting'

export const Route = createFileRoute('/')({
  loader: ({ context: { queryClient } }) =>
    queryClient.ensureQueryData(greetingQueryOptions),
  component: HomePage,
  errorComponent: HomeError,
})

function HomePage() {
  return (
    <main className="p-8">
      <h1 className="text-4xl font-bold">Welcome</h1>
      <Greeting />
    </main>
  )
}

function HomeError({ error }: ErrorComponentProps) {
  const router = useRouter()
  const queryErrorResetBoundary = useQueryErrorResetBoundary()

  useEffect(() => {
    queryErrorResetBoundary.reset()
  }, [queryErrorResetBoundary])

  return (
    <main className="p-8">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-red-600">
        {error instanceof Error ? error.message : String(error)}
      </p>
      <Button
        className="mt-4"
        onClick={() => {
          void router.invalidate()
        }}
      >
        Try again
      </Button>
    </main>
  )
}
