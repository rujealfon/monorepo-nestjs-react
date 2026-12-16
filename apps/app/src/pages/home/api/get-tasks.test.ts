import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { tasksQueryOptions } from './get-tasks'

const task = {
  id: 1,
  name: 'Write docs',
  done: false,
  createdAt: '2026-12-13T01:00:00.000Z',
  updatedAt: '2026-12-13T01:00:00.000Z',
}

async function fetchTasks(body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)))
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return queryClient.query(tasksQueryOptions)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('tasksQueryOptions', () => {
  it('returns a valid list of tasks', async () => {
    await expect(fetchTasks([task])).resolves.toEqual([task])
    await expect(fetchTasks([])).resolves.toEqual([])
  })

  it('keeps only the known fields of each task', async () => {
    await expect(fetchTasks([{ ...task, extra: 'dropped' }])).resolves.toEqual([
      task,
    ])
  })

  it('rejects a body that is not a list', async () => {
    await expect(fetchTasks(task)).rejects.toThrow()
    await expect(fetchTasks('Hello')).rejects.toThrow()
  })

  it('rejects a list with a malformed task', async () => {
    await expect(fetchTasks([{ ...task, done: 'no' }])).rejects.toThrow()
    await expect(fetchTasks([null])).rejects.toThrow()
    const { name: _name, ...missingName } = task
    await expect(fetchTasks([missingName])).rejects.toThrow()
    await expect(
      fetchTasks([{ ...task, createdAt: 'yesterday' }]),
    ).rejects.toThrow()
  })
})
