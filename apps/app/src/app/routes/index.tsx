import { createFileRoute } from '@tanstack/react-router'

import { HomeError, HomePage, tasksQueryOptions } from '#/pages/home'

export const Route = createFileRoute('/')({
  loader: ({ context: { queryClient } }) =>
    queryClient.query({ ...tasksQueryOptions, staleTime: 'static' }),
  component: HomePage,
  errorComponent: HomeError,
})
