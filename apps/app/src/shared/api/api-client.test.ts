import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, apiFetch } from './api-client'

const identity = (body: unknown) => body

function stubFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('apiFetch', () => {
  it('parses an application/json body', async () => {
    stubFetch(Response.json({ id: 1 }))

    await expect(apiFetch('/api/x', { parse: identity })).resolves.toEqual({
      id: 1,
    })
  })

  it('parses a +json body', async () => {
    stubFetch(
      new Response('{"title":"x"}', {
        headers: { 'content-type': 'application/problem+json' },
      }),
    )

    await expect(apiFetch('/api/x', { parse: identity })).resolves.toEqual({
      title: 'x',
    })
  })

  it('returns text for a non-JSON body', async () => {
    stubFetch(
      new Response('Hello', { headers: { 'content-type': 'text/html' } }),
    )

    await expect(apiFetch('/api/x', { parse: identity })).resolves.toBe('Hello')
  })

  it('returns text when the body has no content type', async () => {
    const response = new Response('Hello')
    response.headers.delete('content-type')
    stubFetch(response)

    await expect(apiFetch('/api/x', { parse: identity })).resolves.toBe('Hello')
  })

  it('returns undefined for an empty body', async () => {
    stubFetch(new Response(null, { status: 204 }))

    await expect(
      apiFetch('/api/x', { parse: identity }),
    ).resolves.toBeUndefined()
  })

  it('falls back to text for malformed JSON', async () => {
    stubFetch(
      new Response('{oops', {
        headers: { 'content-type': 'application/json' },
      }),
    )

    await expect(apiFetch('/api/x', { parse: identity })).resolves.toBe('{oops')
  })

  it('throws ApiError with the status and decoded body on a failed response', async () => {
    stubFetch(Response.json({ message: 'nope' }, { status: 404 }))

    const error = await apiFetch('/api/x', { parse: identity }).catch(
      (caught: unknown) => caught,
    )

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 404, body: { message: 'nope' } })
  })

  it('keeps the status when an error body is malformed JSON', async () => {
    stubFetch(
      new Response('<html>', {
        status: 502,
        headers: { 'content-type': 'application/json' },
      }),
    )

    await expect(apiFetch('/api/x', { parse: identity })).rejects.toMatchObject(
      { status: 502, body: '<html>' },
    )
  })

  it('passes the decoded body through parse and propagates its errors', async () => {
    stubFetch(Response.json(42))
    const parse = vi.fn(() => {
      throw new TypeError('bad shape')
    })

    await expect(apiFetch('/api/x', { parse })).rejects.toThrow('bad shape')
    expect(parse).toHaveBeenCalledWith(42)
  })

  it('sends Accept: application/json by default', async () => {
    const fetchMock = stubFetch(new Response(''))

    await apiFetch('/api/x', { parse: identity })

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.get('Accept')).toBe('application/json')
  })

  it('keeps a caller-supplied Accept header', async () => {
    const fetchMock = stubFetch(new Response(''))

    await apiFetch('/api/x', {
      parse: identity,
      headers: { Accept: 'text/plain' },
    })

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.get('Accept')).toBe('text/plain')
  })

  it('forwards the abort signal', async () => {
    const fetchMock = stubFetch(new Response(''))
    const controller = new AbortController()

    await apiFetch('/api/x', { parse: identity, signal: controller.signal })

    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(controller.signal)
  })

  it('rejects protocol-relative paths without calling fetch', async () => {
    const fetchMock = stubFetch(new Response(''))

    await expect(
      apiFetch('//evil.example/x', { parse: identity }),
    ).rejects.toThrow(TypeError)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
