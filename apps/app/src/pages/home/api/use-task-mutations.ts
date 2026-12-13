import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { Task, UpdateTask } from '#/shared/api'

import { tasksQueryOptions } from './get-tasks'
import { createTask, deleteTask, updateTask } from './task-mutations'

// Every mutation refetches the list when it settles, so the page shows what
// the database holds, including after a failure.

export function useCreateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createTask,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: tasksQueryOptions.queryKey }),
  })
}

export function useUpdateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, changes }: { id: Task['id']; changes: UpdateTask }) =>
      updateTask(id, changes),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: tasksQueryOptions.queryKey }),
  })
}

export function useDeleteTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteTask,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: tasksQueryOptions.queryKey }),
  })
}
