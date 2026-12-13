import { queryOptions } from '@tanstack/react-query'

import { apiFetch } from '#/lib/api-client'

export interface Task {
  id: number
  name: string
  done: boolean
  createdAt: string
  updatedAt: string
}

function isTask(value: unknown): value is Task {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const task = value as Record<string, unknown>
  return (
    typeof task.id === 'number' &&
    typeof task.name === 'string' &&
    typeof task.done === 'boolean' &&
    typeof task.createdAt === 'string' &&
    typeof task.updatedAt === 'string'
  )
}

export function parseTask(body: unknown): Task {
  if (!isTask(body)) {
    throw new TypeError('Expected a task')
  }
  return body
}

export function parseTasks(body: unknown): Task[] {
  if (!Array.isArray(body) || !body.every(isTask)) {
    throw new TypeError('Expected a list of tasks')
  }
  return body
}

export const tasksQueryOptions = queryOptions({
  queryKey: ['tasks'],
  queryFn: ({ signal }) =>
    apiFetch('/api/tasks', { signal, parse: parseTasks }),
})
