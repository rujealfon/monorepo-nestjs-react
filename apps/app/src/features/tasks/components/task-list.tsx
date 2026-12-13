import { useSuspenseQuery } from '@tanstack/react-query'

import { tasksQueryOptions } from '../api/get-tasks'
import { NewTaskForm } from './new-task-form'
import { TaskItem } from './task-item'

export function TaskList() {
  const { data: tasks } = useSuspenseQuery(tasksQueryOptions)

  return (
    <section>
      <NewTaskForm />
      {tasks.length === 0 ? (
        <p className="mt-6 text-muted-foreground">No tasks yet.</p>
      ) : (
        <ul className="mt-6 space-y-2">
          {tasks.map((task) => (
            <TaskItem key={task.id} task={task} />
          ))}
        </ul>
      )}
    </section>
  )
}
