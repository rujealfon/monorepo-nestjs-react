import { describe, expect, it } from 'vitest'

import { parseTasks } from './get-tasks'

const task = {
  id: 1,
  name: 'Write docs',
  done: false,
  createdAt: '2026-12-13T01:00:00.000Z',
  updatedAt: '2026-12-13T01:00:00.000Z',
}

describe('parseTasks', () => {
  it('returns a valid list of tasks', () => {
    expect(parseTasks([task])).toEqual([task])
    expect(parseTasks([])).toEqual([])
  })

  it('keeps only the known fields of each task', () => {
    expect(parseTasks([{ ...task, extra: 'dropped' }])).toEqual([task])
  })

  it('rejects a body that is not a list', () => {
    expect(() => parseTasks(task)).toThrow(TypeError)
    expect(() => parseTasks('Hello')).toThrow(TypeError)
  })

  it('rejects a list with a malformed task', () => {
    expect(() => parseTasks([{ ...task, done: 'no' }])).toThrow(TypeError)
    expect(() => parseTasks([null])).toThrow(TypeError)
  })
})
