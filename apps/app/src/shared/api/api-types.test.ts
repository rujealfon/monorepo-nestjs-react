import { describe, expect, it } from 'vitest'

import { zError } from './api-types'

describe('zError', () => {
  it('keeps only the known fields of an error body', () => {
    expect(
      zError.parse({
        statusCode: 400,
        message: ['name: Too small'],
        extra: 'dropped',
      }),
    ).toEqual({
      statusCode: 400,
      message: ['name: Too small'],
    })
  })
})
