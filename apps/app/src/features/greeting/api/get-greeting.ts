import { queryOptions } from '@tanstack/react-query'

import { apiFetch } from '#/lib/api-client'

export const greetingQueryOptions = queryOptions({
  queryKey: ['greeting'],
  queryFn: ({ signal }) => apiFetch<string>('/api/', { signal }),
})
