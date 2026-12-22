import { useQueryErrorResetBoundary } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { useEffect } from 'react'

import { Button } from '#/shared/ui'

import { failureMessage } from '../api/failure-message'
import { TaskList } from './task-list'

export function HomePage() {
  return (
    <main className="p-8">
      <h1 className="text-4xl font-bold">Tasks</h1>
      <TaskList />
    </main>
  )
}

export function HomeError({ error }: ErrorComponentProps) {
  const router = useRouter()
  const queryErrorResetBoundary = useQueryErrorResetBoundary()

  useEffect(() => {
    queryErrorResetBoundary.reset()
  }, [queryErrorResetBoundary])

  return (
    <main className="p-8">
      <h1 className="text-2xl font-bold">Couldn’t load your tasks</h1>
      <p className="mt-2 text-destructive">{failureMessage(error)}</p>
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
