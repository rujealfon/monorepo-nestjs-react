import { queryOptions } from '@tanstack/react-query'
import { z } from 'zod/mini'

import { apiFetch, zTask } from '#/shared/api'

export const tasksQueryOptions = queryOptions({
  queryKey: ['tasks'],
  queryFn: ({ signal }) =>
    apiFetch('/api/tasks', {
      signal,
      parse: (body) => z.array(zTask).parse(body),
    }),
})
