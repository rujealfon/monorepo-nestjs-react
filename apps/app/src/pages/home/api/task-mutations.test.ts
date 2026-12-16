import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '#/shared/api'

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
  it('joins the validation messages of a 400', () => {
    const error = new ApiError(400, {
      message: ['name: Too small', 'done: Invalid input'],
    })
    expect(mutationErrorMessage(error)).toBe(
      'name: Too small, done: Invalid input',
    )
  })

  it('uses a single message string as is', () => {
    expect(mutationErrorMessage(new ApiError(400, { message: 'Bad' }))).toBe(
      'Bad',
    )
  })

  it('explains a 404', () => {
    expect(mutationErrorMessage(new ApiError(404, {}))).toBe(
      'This task no longer exists.',
    )
  })

  it('falls back to a generic message', () => {
    expect(mutationErrorMessage(new ApiError(500, 'oops'))).toBe(
      'Something went wrong. Please try again.',
    )
    expect(mutationErrorMessage(new ApiError(400, { message: 42 }))).toBe(
      'Something went wrong. Please try again.',
    )
    expect(mutationErrorMessage(new TypeError('Failed to fetch'))).toBe(
      'Something went wrong. Please try again.',
    )
  })
})
