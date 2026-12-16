import { ApiError, apiFetch, zTask } from '#/shared/api'
import type { CreateTask, Task, UpdateTask } from '#/shared/api'

const jsonHeaders = { 'Content-Type': 'application/json' }

export function createTask(name: CreateTask['name']): Promise<Task> {
  const body: CreateTask = { name }
  return apiFetch('/api/tasks', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify(body),
    parse: (responseBody) => zTask.parse(responseBody),
  })
}

export function updateTask(id: Task['id'], changes: UpdateTask): Promise<Task> {
  return apiFetch(`/api/tasks/${id}`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify(changes),
    parse: (responseBody) => zTask.parse(responseBody),
  })
}

export function deleteTask(id: Task['id']): Promise<void> {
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
