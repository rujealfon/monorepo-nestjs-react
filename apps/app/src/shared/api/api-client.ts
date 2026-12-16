import { zProblemDetails } from './api-types'
import type { ApiErrorBody } from './api-types'

export class ApiError extends Error {
  readonly status: number
  /** The Problem Details body, or `undefined` when `raw` is not one. */
  readonly body: ApiErrorBody | undefined
  /** The decoded response body as received, for debugging. */
  readonly raw: unknown

  constructor(status: number, raw: unknown) {
    super(`Request failed with status ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.raw = raw
    const parsed = zProblemDetails.safeParse(raw)
    this.body = parsed.success ? parsed.data : undefined
  }
}

/** A same-origin path such as `/api/users`; `//host` URLs are rejected. */
type ApiPath = `/${string}`

export interface ApiFetchOptions<T> extends RequestInit {
  /** Validates the decoded body and narrows it to `T`; throw if it does not match. */
  parse: (body: unknown) => T
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text()

  if (text === '') {
    return undefined
  }

  const contentType = response.headers.get('content-type') ?? ''
  const isJson =
    contentType.includes('application/json') || contentType.includes('+json')

  if (!isJson) {
    return text
  }

  try {
    return JSON.parse(text)
  } catch {
    // A malformed JSON body should still surface as text, not hide the status.
    return text
  }
}

export async function apiFetch<T>(
  path: ApiPath,
  { parse, ...init }: ApiFetchOptions<T>,
): Promise<T> {
  if (path.startsWith('//')) {
    throw new TypeError(`apiFetch only accepts same-origin paths: ${path}`)
  }

  const headers = new Headers(init.headers)
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json, application/problem+json')
  }

  const response = await fetch(path, { ...init, headers })

  if (!response.ok) {
    throw new ApiError(response.status, await readBody(response))
  }

  return parse(await readBody(response))
}
