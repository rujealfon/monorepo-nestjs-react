import { describe, expect, it } from 'vitest'

import { ApiError } from '#/lib/api-client'

import { mutationErrorMessage } from './task-mutations'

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
    expect(mutationErrorMessage(new TypeError('Failed to fetch'))).toBe(
      'Something went wrong. Please try again.',
    )
  })
})
