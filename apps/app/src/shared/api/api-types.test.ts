import { describe, expect, it } from 'vitest'

import { zProblemDetails } from './api-types'

describe('zProblemDetails', () => {
  it('keeps only the known fields of a problem details body', () => {
    expect(
      zProblemDetails.parse({
        type: 'about:blank',
        title: 'Not Found',
        status: 404,
        detail: 'Task not found',
        extra: 'dropped',
      }),
    ).toEqual({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'Task not found',
    })
  })
})
