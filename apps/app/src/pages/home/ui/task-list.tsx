import { useSuspenseQuery } from '@tanstack/react-query'
import { useState } from 'react'

import type { Task } from '#/shared/api'

import { tasksQueryOptions } from '../api/get-tasks'
import { NewTaskForm } from './new-task-form'
import { TaskItem } from './task-item'

export function TaskList() {
  const { data: tasks } = useSuspenseQuery(tasksQueryOptions)
  const [lostChanges, setLostChanges] = useState<Task[]>([])

  return (
    <section>
      <NewTaskForm setLostChanges={setLostChanges} />
      {lostChanges.length === 0 ? null : (
        <div className="mt-6 space-y-2">
          {lostChanges.map((task) => (
            <p key={task.id} role="alert" className="text-sm text-destructive">
              “{task.name}” no longer exists, so your change wasn’t saved.
            </p>
          ))}
        </div>
      )}
      {tasks.length === 0 ? (
        <p className="mt-6 text-muted-foreground">No tasks yet.</p>
      ) : (
        <ul className="mt-6 space-y-2">
          {tasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              setLostChanges={setLostChanges}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
