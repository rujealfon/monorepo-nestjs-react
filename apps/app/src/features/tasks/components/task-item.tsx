import { useState } from 'react'
import type { FormEvent } from 'react'

import { Button } from '#/components/ui/button'

import type { Task } from '../api/get-tasks'
import { mutationErrorMessage } from '../api/task-mutations'
import { useDeleteTask, useUpdateTask } from '../hooks/use-task-mutations'

// Module-level, so its identity is stable and it runs once when the rename
// input mounts, not on every render.
function focusOnMount(input: HTMLInputElement | null) {
  input?.focus()
}

export function TaskItem({ task }: { task: Task }) {
  const [draft, setDraft] = useState<string | null>(null)
  const updateTask = useUpdateTask()
  const deleteTask = useDeleteTask()
  const busy = updateTask.isPending || deleteTask.isPending
  const error = updateTask.error ?? deleteTask.error

  function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft?.trim() ?? ''
    if (name === '' || name === task.name) {
      setDraft(null)
      return
    }
    updateTask.mutate(
      { id: task.id, changes: { name } },
      { onSuccess: () => setDraft(null) },
    )
  }

  return (
    <li className="rounded-md border border-slate-200 p-3">
      <div className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={task.done}
          disabled={busy}
          onChange={(event) =>
            updateTask.mutate({
              id: task.id,
              changes: { done: event.target.checked },
            })
          }
          aria-label={`Mark "${task.name}" as ${task.done ? 'not done' : 'done'}`}
          className="size-4"
        />
        {draft === null ? (
          <>
            <span
              className={`flex-1 ${task.done ? 'text-slate-500 line-through' : ''}`}
            >
              {task.name}
            </span>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setDraft(task.name)}
            >
              Edit
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => deleteTask.mutate(task.id)}
            >
              {deleteTask.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </>
        ) : (
          <form onSubmit={handleRename} className="flex flex-1 gap-2">
            <label htmlFor={`task-${task.id}-name`} className="sr-only">
              Task name
            </label>
            <input
              id={`task-${task.id}-name`}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setDraft(null)
              }}
              maxLength={500}
              ref={focusOnMount}
              className="flex-1 rounded-md border border-slate-300 px-3 py-1"
            />
            <Button type="submit" disabled={busy}>
              {updateTask.isPending ? 'Saving…' : 'Save'}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setDraft(null)}
            >
              Cancel
            </Button>
          </form>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {mutationErrorMessage(error)}
        </p>
      ) : null}
    </li>
  )
}
