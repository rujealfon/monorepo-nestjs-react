import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, VALIDATION_PROBLEM_TYPE } from '#/shared/api'

import {
  createTask,
  deleteTask,
  mutationErrorMessage,
  updateTask,
} from './task-mutations'

const task = {
  id: 1,
  name: 'Write docs',
  done: false,
  createdAt: '2026-12-13T01:00:00.000Z',
  updatedAt: '2026-12-13T01:00:00.000Z',
}

function stubFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('task mutations', () => {
  it('creates a task and drops unknown response fields', async () => {
    const fetchMock = stubFetch(
      Response.json({ ...task, extra: 'dropped' }, { status: 201 }),
    )

    await expect(createTask('Write docs')).resolves.toEqual(task)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/tasks')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ name: 'Write docs' }),
    })
  })

  it('updates a task', async () => {
    const fetchMock = stubFetch(Response.json(task))

    await expect(updateTask(1, { done: true })).resolves.toEqual(task)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/tasks/1')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'PATCH',
      body: JSON.stringify({ done: true }),
    })
  })

  it('deletes a task', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 204 }))

    await expect(deleteTask(1)).resolves.toBeUndefined()
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/tasks/1')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'DELETE' })
  })
})

describe('mutationErrorMessage', () => {
  it('joins the validation errors details for the validation problem type', () => {
    const error = new ApiError(400, {
      type: VALIDATION_PROBLEM_TYPE,
      title: 'Validation failed',
      status: 400,
      errors: [
        { detail: 'Too small: expected string', pointer: '#/name' },
        { detail: 'Expected a positive integer id', parameter: 'id' },
      ],
    })
    expect(mutationErrorMessage(error)).toBe(
      'Too small: expected string, Expected a positive integer id',
    )
  })

  it('falls back to the detail or generic message when a validation problem has no errors', () => {
    expect(
      mutationErrorMessage(
        new ApiError(400, {
          type: VALIDATION_PROBLEM_TYPE,
          title: 'Validation failed',
          status: 400,
          detail: 'Invalid request',
        }),
      ),
    ).toBe('Invalid request')
    expect(
      mutationErrorMessage(
        new ApiError(400, {
          type: VALIDATION_PROBLEM_TYPE,
          title: 'Validation failed',
          status: 400,
          errors: [],
        }),
      ),
    ).toBe('Something went wrong. Please try again.')
  })

  it('uses the top-level detail of a non-validation problem', () => {
    const error = new ApiError(400, {
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'Task name is required',
    })
    expect(mutationErrorMessage(error)).toBe('Task name is required')
  })

  it('takes the generic path for an unknown problem type', () => {
    const withDetail = new ApiError(400, {
      type: 'https://example.com/problems/other',
      title: 'Other',
      status: 400,
      detail: 'Something specific',
      errors: [{ detail: 'Ignored', pointer: '#/name' }],
    })
    expect(mutationErrorMessage(withDetail)).toBe('Something specific')
    const withoutDetail = new ApiError(400, {
      type: 'https://example.com/problems/other',
      title: 'Other',
      status: 400,
    })
    expect(mutationErrorMessage(withoutDetail)).toBe(
      'Something went wrong. Please try again.',
    )
  })

  it('explains a 404', () => {
    const error = new ApiError(404, {
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'Task not found',
    })
    expect(mutationErrorMessage(error)).toBe('This task no longer exists.')
  })

  it('falls back to a generic message for a non-Problem Details body', () => {
    expect(mutationErrorMessage(new ApiError(400, { message: 'nope' }))).toBe(
      'Something went wrong. Please try again.',
    )
    expect(
      mutationErrorMessage(new ApiError(502, '<html>Bad gateway</html>')),
    ).toBe('Something went wrong. Please try again.')
  })

  it('falls back to a generic message', () => {
    expect(
      mutationErrorMessage(
        new ApiError(500, {
          type: 'about:blank',
          title: 'Internal Server Error',
          status: 500,
        }),
      ),
    ).toBe('Something went wrong. Please try again.')
    expect(mutationErrorMessage(new TypeError('Failed to fetch'))).toBe(
      'Something went wrong. Please try again.',
    )
  })
})
