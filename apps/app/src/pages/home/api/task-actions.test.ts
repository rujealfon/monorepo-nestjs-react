import {
  MutationObserver,
  QueryClient,
  QueryObserver,
} from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createTaskOptions } from './create-task'
import { failureMessage } from './failure-message'
import { tasksQueryOptions } from './get-tasks'
import { taskActionOptions } from './task-actions'
import type { SetLostChanges } from './task-actions'

const task = {
  id: 1,
  name: 'Write docs',
  done: false,
  createdAt: '2026-12-13T01:00:00.000Z',
  updatedAt: '2026-12-13T01:00:00.000Z',
}

const problem = (status: number, detail?: string) =>
  Response.json(
    { type: 'about:blank', title: 'Problem', status, detail },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )

const fetchMock = vi.fn<typeof fetch>()

/** Stands in for the page's `useState`. */
let lostChanges: (typeof task)[]
const setLostChanges: SetLostChanges = (next) => {
  lostChanges = typeof next === 'function' ? next(lostChanges) : next
}

/** What each request answers; `list` can be held open to test ordering. */
let respond: { list: () => Promise<Response>; write: () => Response }
let queryClient: QueryClient

const cachedTasks = () => queryClient.getQueryData(tasksQueryOptions.queryKey)

const writes = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method !== undefined)
    .map(([path, init]) => [init?.method, path, init?.body])

function observeTask(observed = task) {
  return new MutationObserver(
    queryClient,
    taskActionOptions(observed, setLostChanges),
  )
}

/** Holds the next list refetches open until the returned function is called. */
function holdList(tasks: unknown[]) {
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  respond.list = async () => {
    await held
    return Response.json(tasks)
  }
  return release
}

beforeEach(async () => {
  lostChanges = []
  respond = {
    list: () => Promise.resolve(Response.json([task])),
    write: () => Response.json(task),
  }
  fetchMock.mockImplementation((_path, init) =>
    init?.method === undefined
      ? respond.list()
      : Promise.resolve(respond.write()),
  )
  vi.stubGlobal('fetch', fetchMock)

  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  // Mounted, as on the page, so invalidating the list refetches it.
  new QueryObserver(queryClient, tasksQueryOptions).subscribe(() => {})
  await vi.waitFor(() => expect(cachedTasks()).toEqual([task]))
})

afterEach(() => {
  queryClient.clear()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('task actions', () => {
  it('updates a task and stays pending until the list is fresh', async () => {
    const renamed = { ...task, name: 'Ship docs' }
    const releaseList = holdList([renamed])
    respond.write = () => Response.json(renamed)
    const actions = observeTask()

    const running = actions.mutate({
      type: 'update',
      changes: { name: 'Ship docs' },
    })
    await vi.waitFor(() => expect(queryClient.isFetching()).toBe(1))
    expect(actions.getCurrentResult().status).toBe('pending')

    releaseList()
    await running
    expect(cachedTasks()).toEqual([renamed])
    expect(writes()).toEqual([
      ['PATCH', '/api/tasks/1', JSON.stringify({ name: 'Ship docs' })],
    ])
  })

  it('deletes a task', async () => {
    respond.write = () => new Response(null, { status: 204 })
    respond.list = () => Promise.resolve(Response.json([]))

    await observeTask().mutate({ type: 'delete' })

    expect(cachedTasks()).toEqual([])
    expect(writes()).toEqual([['DELETE', '/api/tasks/1', undefined]])
  })

  it('reports the lost change when the updated task is gone', async () => {
    respond.write = () => problem(404, 'Task not found')
    respond.list = () => Promise.resolve(Response.json([]))
    const actions = observeTask()

    await actions.mutate({ type: 'update', changes: { done: true } })

    expect(lostChanges).toEqual([task])
    expect(actions.getCurrentResult().error).toBeNull()
    expect(cachedTasks()).toEqual([])
  })

  it('reports every lost change when overlapping updates find their tasks gone', async () => {
    const other = { ...task, id: 2, name: 'Ship it' }
    respond.write = () => problem(404, 'Task not found')
    respond.list = () => Promise.resolve(Response.json([]))
    const update = { type: 'update', changes: { done: true } } as const

    await Promise.all([
      observeTask().mutate(update),
      observeTask(other).mutate(update),
    ])

    expect(lostChanges).toEqual([task, other])
  })

  it('clears the lost changes when the next action starts', async () => {
    lostChanges = [{ ...task, id: 2, name: 'Ship it' }]

    await observeTask().mutate({ type: 'update', changes: { done: true } })

    expect(lostChanges).toEqual([])
  })

  it('treats deleting a task that is already gone as done', async () => {
    respond.write = () => problem(404, 'Task not found')
    respond.list = () => Promise.resolve(Response.json([]))
    const actions = observeTask()

    await actions.mutate({ type: 'delete' })

    expect(lostChanges).toEqual([])
    expect(actions.getCurrentResult().error).toBeNull()
    expect(cachedTasks()).toEqual([])
  })

  it('shows a failure without waiting for the list refetch', async () => {
    const releaseList = holdList([])
    respond.write = () => problem(400, 'Not allowed')
    const actions = observeTask()

    await expect(actions.mutate({ type: 'delete' })).rejects.toThrow('400')

    expect(actions.getCurrentResult().status).toBe('error')
    expect(queryClient.isFetching()).toBe(1)
    releaseList()
    await vi.waitFor(() => expect(cachedTasks()).toEqual([]))
  })

  it('keeps only the failure of the latest action', async () => {
    const actions = observeTask()
    respond.write = () => problem(400, 'Rename failed')
    await expect(
      actions.mutate({ type: 'update', changes: { name: 'x' } }),
    ).rejects.toThrow('400')

    respond.write = () => problem(400, 'Delete failed')
    await expect(actions.mutate({ type: 'delete' })).rejects.toThrow('400')
    expect(failureMessage(actions.getCurrentResult().error)).toBe(
      'Delete failed',
    )

    respond.write = () => Response.json(task)
    await actions.mutate({ type: 'update', changes: { done: true } })
    expect(actions.getCurrentResult().error).toBeNull()
  })
})

describe('creating a task', () => {
  it('sends the name, refetches the list and clears a lost change', async () => {
    const created = { ...task, id: 2, name: 'New' }
    respond.write = () => Response.json(created, { status: 201 })
    respond.list = () => Promise.resolve(Response.json([task, created]))
    lostChanges = [{ ...task, id: 3, name: 'Gone' }]

    await new MutationObserver(
      queryClient,
      createTaskOptions(setLostChanges),
    ).mutate('New')

    expect(cachedTasks()).toEqual([task, created])
    expect(lostChanges).toEqual([])
    expect(writes()).toEqual([
      ['POST', '/api/tasks', JSON.stringify({ name: 'New' })],
    ])
  })

  it('shows a failure without waiting for the list refetch', async () => {
    const releaseList = holdList([task])
    respond.write = () => problem(400, 'Not allowed')
    const create = new MutationObserver(
      queryClient,
      createTaskOptions(setLostChanges),
    )

    await expect(create.mutate('New')).rejects.toThrow('400')

    expect(create.getCurrentResult().status).toBe('error')
    expect(queryClient.isFetching()).toBe(1)
    releaseList()
  })
})
