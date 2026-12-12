export class ApiError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(status: number, body: unknown) {
    super(`Request failed with status ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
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
  path: `/${string}`,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers)
  headers.set('Accept', 'application/json')

  const response = await fetch(path, { ...init, headers })

  if (!response.ok) {
    throw new ApiError(response.status, await readBody(response))
  }

  return (await readBody(response)) as T
}
