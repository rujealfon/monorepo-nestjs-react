import { describe, expect, it } from 'vitest'

import { ApiError, VALIDATION_PROBLEM_TYPE } from '#/shared/api'

import { failureMessage } from './failure-message'

describe('failureMessage', () => {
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
    expect(failureMessage(error)).toBe(
      'Too small: expected string, Expected a positive integer id',
    )
  })

  it('falls back to the detail or generic message when a validation problem has no errors', () => {
    expect(
      failureMessage(
        new ApiError(400, {
          type: VALIDATION_PROBLEM_TYPE,
          title: 'Validation failed',
          status: 400,
          detail: 'Invalid request',
        }),
      ),
    ).toBe('Invalid request')
    expect(
      failureMessage(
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
    expect(failureMessage(error)).toBe('Task name is required')
  })

  it('takes the generic path for an unknown problem type', () => {
    const withDetail = new ApiError(400, {
      type: 'https://example.com/problems/other',
      title: 'Other',
      status: 400,
      detail: 'Something specific',
      errors: [{ detail: 'Ignored', pointer: '#/name' }],
    })
    expect(failureMessage(withDetail)).toBe('Something specific')
    const withoutDetail = new ApiError(400, {
      type: 'https://example.com/problems/other',
      title: 'Other',
      status: 400,
    })
    expect(failureMessage(withoutDetail)).toBe(
      'Something went wrong. Please try again.',
    )
  })

  it('hides the detail of a 404', () => {
    const error = new ApiError(404, {
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'Cannot POST /tasks',
    })
    expect(failureMessage(error)).toBe(
      'Something went wrong. Please try again.',
    )
  })

  it('falls back to a generic message for a non-Problem Details body', () => {
    expect(failureMessage(new ApiError(400, { message: 'nope' }))).toBe(
      'Something went wrong. Please try again.',
    )
    expect(failureMessage(new ApiError(502, '<html>Bad gateway</html>'))).toBe(
      'Something went wrong. Please try again.',
    )
  })

  it('falls back to a generic message', () => {
    expect(
      failureMessage(
        new ApiError(500, {
          type: 'about:blank',
          title: 'Internal Server Error',
          status: 500,
        }),
      ),
    ).toBe('Something went wrong. Please try again.')
    expect(failureMessage(new TypeError('Failed to fetch'))).toBe(
      'Something went wrong. Please try again.',
    )
  })
})
