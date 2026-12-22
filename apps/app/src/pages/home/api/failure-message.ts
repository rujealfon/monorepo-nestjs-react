import { ApiError, VALIDATION_PROBLEM_TYPE } from '#/shared/api'

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.'

/**
 * The text to show for a failed request. A validation failure lists its issues
 * in `errors`; any other Problem Details may carry a top-level `detail`.
 */
export function failureMessage(error: unknown): string {
  // A 404's detail is about routes or ids ("Cannot POST /tasks"), so it means
  // nothing to a user. Task actions handle a missing task before this point.
  if (!(error instanceof ApiError) || error.status === 404) {
    return FALLBACK_MESSAGE
  }
  const { body } = error
  if (body?.type === VALIDATION_PROBLEM_TYPE && body.errors?.length) {
    return body.errors.map((issue) => issue.detail).join(', ')
  }
  return body?.detail ?? FALLBACK_MESSAGE
}
