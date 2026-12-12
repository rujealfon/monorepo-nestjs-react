import { queryOptions } from '@tanstack/react-query'

import { apiFetch } from '#/lib/api-client'

function parseGreeting(body: unknown): string {
  if (typeof body !== 'string') {
    throw new TypeError('Expected the greeting to be a string')
  }
  return body
}

export const greetingQueryOptions = queryOptions({
  queryKey: ['greeting'],
  queryFn: ({ signal }) => apiFetch('/api/', { signal, parse: parseGreeting }),
})
