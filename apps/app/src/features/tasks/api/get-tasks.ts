import { queryOptions } from '@tanstack/react-query'

import { apiFetch } from '#/lib/api-client'
import type { Exact, Task } from '#/lib/api-types'

export type { Task }

/**
 * Checks a task from the API and returns it as `Task`, keeping only its known
 * fields. If the API's Task type changes in any way (after `pnpm api-types`),
 * the `Exact` check below stops compiling until this is updated.
 */
export function parseTask(body: unknown): Task {
  if (typeof body !== 'object' || body === null) {
    throw new TypeError('Expected a task')
  }
  const { id, name, done, createdAt, updatedAt } = body as Record<
    string,
    unknown
  >
  if (
    typeof id !== 'number' ||
    typeof name !== 'string' ||
    typeof done !== 'boolean' ||
    typeof createdAt !== 'string' ||
    typeof updatedAt !== 'string'
  ) {
    throw new TypeError('Expected a task')
  }
  const task = { id, name, done, createdAt, updatedAt }
  // Fails to compile (task does not satisfy never) unless task's type is
  // exactly Task with every field required.
  return task satisfies Exact<typeof task, Required<Task>> extends true
    ? Task
    : never
}

export function parseTasks(body: unknown): Task[] {
  if (!Array.isArray(body)) {
    throw new TypeError('Expected a list of tasks')
  }
  return body.map(parseTask)
}

export const tasksQueryOptions = queryOptions({
  queryKey: ['tasks'],
  queryFn: ({ signal }) =>
    apiFetch('/api/tasks', { signal, parse: parseTasks }),
})
