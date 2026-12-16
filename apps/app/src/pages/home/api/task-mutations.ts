import {
  ApiError,
  VALIDATION_PROBLEM_TYPE,
  apiFetch,
  zTask,
} from '#/shared/api'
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

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.'

/**
 * A message to show for a failed mutation. A validation failure lists its
 * issues in `errors`; any other Problem Details may carry a top-level `detail`.
 */
export function mutationErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return FALLBACK_MESSAGE
  }
  if (error.status === 404) {
    return 'This task no longer exists.'
  }
  const { body } = error
  if (body === undefined) {
    return FALLBACK_MESSAGE
  }
  if (body.type === VALIDATION_PROBLEM_TYPE) {
    const details = body.errors?.map((issue) => issue.detail)
    if (details?.length) {
      return details.join(', ')
    }
    return body.detail ?? FALLBACK_MESSAGE
  }
  return body.detail ?? FALLBACK_MESSAGE
}
