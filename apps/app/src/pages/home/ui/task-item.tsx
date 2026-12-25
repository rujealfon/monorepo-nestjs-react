import { useState } from 'react'
import type { SubmitEvent } from 'react'

import type { Task } from '#/shared/api'
import { Button, Checkbox, Input, Label } from '#/shared/ui'

import { useTaskActions } from '../api/task-actions'
import type { SetLostChanges } from '../api/task-actions'

// Module-level, so its identity is stable and it runs once when the rename
// input mounts, not on every render.
function focusOnMount(input: HTMLInputElement | null) {
  input?.focus()
}

export function TaskItem({
  task,
  setLostChanges,
}: {
  task: Task
  setLostChanges: SetLostChanges
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const { update, remove, running, failure, clearFailure } = useTaskActions(
    task,
    setLostChanges,
  )
  const busy = running !== null

  function stopEditing() {
    setDraft(null)
    clearFailure()
  }

  function handleRename(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft?.trim() ?? ''
    if (name === '' || name === task.name) {
      stopEditing()
      return
    }
    update({ name }, () => setDraft(null))
  }

  return (
    <li className="rounded-lg border p-3">
      <div className="flex items-center gap-3">
        <Checkbox
          checked={task.done}
          disabled={busy}
          onCheckedChange={(checked) => update({ done: checked })}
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
            <Button variant="destructive" disabled={busy} onClick={remove}>
              {running === 'delete' ? 'Deleting…' : 'Delete'}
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
                if (event.key === 'Escape') stopEditing()
              }}
              maxLength={500}
              ref={focusOnMount}
              className="flex-1"
            />
            <Button type="submit" disabled={busy}>
              {running === 'update' ? 'Saving…' : 'Save'}
            </Button>
            <Button variant="outline" disabled={busy} onClick={stopEditing}>
              Cancel
            </Button>
          </form>
        )}
      </div>
      {failure ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {failure}
        </p>
      ) : null}
    </li>
  )
}
