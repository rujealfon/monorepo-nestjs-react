import { mutationOptions, useMutation } from '@tanstack/react-query'
import type { Dispatch, SetStateAction } from 'react'

import { ApiError, apiFetch, zTask } from '#/shared/api'
import type { Task, UpdateTask } from '#/shared/api'

import { failureMessage } from './failure-message'
import { tasksQueryOptions } from './get-tasks'

export type TaskAction =
  | { type: 'update'; changes: UpdateTask }
  | { type: 'delete' }

/**
 * Sets the tasks whose update was lost because the task is gone. Actions on
 * different tasks can overlap, so each lost update adds its task, and the next
 * action to start clears them all. Keep the state above the tasks' rows, which
 * the refetch removes.
 */
export type SetLostChanges = Dispatch<SetStateAction<Task[]>>

async function runTaskAction(
  id: Task['id'],
  action: TaskAction,
): Promise<'done' | 'gone'> {
  try {
    if (action.type === 'delete') {
      await apiFetch(`/api/tasks/${id}`, {
        method: 'DELETE',
        parse: () => undefined,
      })
    } else {
      await apiFetch(`/api/tasks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action.changes),
        parse: (body) => zTask.parse(body),
      })
    }
    return 'done'
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return 'gone'
    }
    throw error
  }
}

/**
 * One mutation for every action on a task, so it holds only the latest
 * action's failure. Exported for tests; the UI uses `useTaskActions`.
 */
export function taskActionOptions(task: Task, setLostChanges: SetLostChanges) {
  return mutationOptions({
    mutationFn: (action: TaskAction) => runTaskAction(task.id, action),
    onMutate: () => setLostChanges([]),
    // Awaited, so the action stays pending until the list shows its result.
    onSuccess: (outcome, action, _result, { client }) => {
      if (outcome === 'gone' && action.type === 'update') {
        setLostChanges((lost) => [...lost, task])
      }
      return client.invalidateQueries({ queryKey: tasksQueryOptions.queryKey })
    },
    // Not awaited, so the failure shows without waiting for the refetch.
    onError: (_error, _action, _result, { client }) => {
      void client.invalidateQueries({ queryKey: tasksQueryOptions.queryKey })
    },
  })
}

export function useTaskActions(task: Task, setLostChanges: SetLostChanges) {
  const { mutate, reset, variables, isPending, isError, error } = useMutation(
    taskActionOptions(task, setLostChanges),
  )
  return {
    update: (changes: UpdateTask, onDone?: () => void) =>
      mutate({ type: 'update', changes }, { onSuccess: onDone }),
    remove: () => mutate({ type: 'delete' }),
    /** The action in progress, if any. */
    running: isPending ? variables.type : null,
    failure: error ? failureMessage(error) : null,
    clearFailure: () => {
      // Resetting a pending mutation would hide its outcome.
      if (isError) reset()
    },
  }
}
