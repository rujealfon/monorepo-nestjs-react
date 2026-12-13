import { ApiError, apiFetch } from '#/lib/api-client'

import { parseTask } from './get-tasks'
import type { Task } from './get-tasks'

export type TaskChanges = Partial<Pick<Task, 'name' | 'done'>>

const jsonHeaders = { 'Content-Type': 'application/json' }

export function createTask(name: string): Promise<Task> {
  return apiFetch('/api/tasks', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ name }),
    parse: parseTask,
  })
}

export function updateTask(id: number, changes: TaskChanges): Promise<Task> {
  return apiFetch(`/api/tasks/${id}`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify(changes),
    parse: parseTask,
  })
}

export function deleteTask(id: number): Promise<void> {
  return apiFetch(`/api/tasks/${id}`, {
    method: 'DELETE',
    parse: () => undefined,
  })
}

/**
 * A message to show for a failed mutation. A 400 from the API carries the
 * validation messages in `message` (a string or a list of strings).
 */
export function mutationErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return 'This task no longer exists.'
    }
    const body = error.body
    if (typeof body === 'object' && body !== null && 'message' in body) {
      const { message } = body
      if (typeof message === 'string') {
        return message
      }
      if (
        Array.isArray(message) &&
        message.every((m) => typeof m === 'string')
      ) {
        return message.join(', ')
      }
    }
  }
  return 'Something went wrong. Please try again.'
}
