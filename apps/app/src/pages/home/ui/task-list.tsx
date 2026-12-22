import { useSuspenseQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { tasksQueryOptions } from '../api/get-tasks'
import { NewTaskForm } from './new-task-form'
import { TaskItem } from './task-item'

export function TaskList() {
  const { data: tasks } = useSuspenseQuery(tasksQueryOptions)
  const [lostChange, setLostChange] = useState<string | null>(null)

  return (
    <section>
      <NewTaskForm setLostChange={setLostChange} />
      {lostChange === null ? null : (
        <p role="alert" className="mt-6 text-sm text-destructive">
          “{lostChange}” no longer exists, so your change wasn’t saved.
        </p>
      )}
      {tasks.length === 0 ? (
        <p className="mt-6 text-muted-foreground">No tasks yet.</p>
      ) : (
        <ul className="mt-6 space-y-2">
          {tasks.map((task) => (
            <TaskItem key={task.id} task={task} setLostChange={setLostChange} />
          ))}
        </ul>
      )}
    </section>
  )
}
