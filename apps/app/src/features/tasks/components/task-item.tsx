import { useState } from 'react'
import type { FormEvent } from 'react'

import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'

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
    <li className="rounded-lg border p-3">
      <div className="flex items-center gap-3">
        <Checkbox
          checked={task.done}
          disabled={busy}
          onCheckedChange={(checked) =>
            updateTask.mutate({ id: task.id, changes: { done: checked } })
          }
          aria-label={`Mark "${task.name}" as ${task.done ? 'not done' : 'done'}`}
        />
        {draft === null ? (
          <>
            <span
              className={`flex-1 ${task.done ? 'text-muted-foreground line-through' : ''}`}
            >
              {task.name}
            </span>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setDraft(task.name)}
            >
              Edit
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => deleteTask.mutate(task.id)}
            >
              {deleteTask.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </>
        ) : (
          <form onSubmit={handleRename} className="flex flex-1 gap-2">
            <Label htmlFor={`task-${task.id}-name`} className="sr-only">
              Task name
            </Label>
            <Input
              id={`task-${task.id}-name`}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setDraft(null)
              }}
              maxLength={500}
              ref={focusOnMount}
              className="flex-1"
            />
            <Button type="submit" disabled={busy}>
              {updateTask.isPending ? 'Saving…' : 'Save'}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setDraft(null)}
            >
              Cancel
            </Button>
          </form>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {mutationErrorMessage(error)}
        </p>
      ) : null}
    </li>
  )
}
