import { mutationOptions, useMutation } from '@tanstack/react-query'

import { apiFetch, zTask } from '#/shared/api'
import type { CreateTask, Task } from '#/shared/api'

import { failureMessage } from './failure-message'
import { tasksQueryOptions } from './get-tasks'
import type { SetLostChanges } from './task-actions'

function createTask(name: CreateTask['name']): Promise<Task> {
  const body: CreateTask = { name }
  return apiFetch('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    parse: (responseBody) => zTask.parse(responseBody),
  })
}

/** Exported for tests; the UI uses `useCreateTask`. */
export function createTaskOptions(setLostChanges: SetLostChanges) {
  return mutationOptions({
    mutationFn: createTask,
    onMutate: () => setLostChanges([]),
    onSuccess: (_task, _name, _result, { client }) =>
      client.invalidateQueries({ queryKey: tasksQueryOptions.queryKey }),
    // Not awaited, so the failure shows without waiting for the refetch.
    onError: (_error, _name, _result, { client }) => {
      void client.invalidateQueries({ queryKey: tasksQueryOptions.queryKey })
    },
  })
}

export function useCreateTask(setLostChanges: SetLostChanges) {
  const { mutate, isPending, error } = useMutation(
    createTaskOptions(setLostChanges),
  )
  return {
    create: mutate,
    isPending,
    failure: error ? failureMessage(error) : null,
  }
}
