import { useState } from 'react'
import type { SubmitEvent } from 'react'

import { Button, Input, Label } from '#/shared/ui'

import { useCreateTask } from '../api/create-task'
import type { SetLostChanges } from '../api/task-actions'

export function NewTaskForm({
  setLostChanges,
}: {
  setLostChanges: SetLostChanges
}) {
  const [name, setName] = useState('')
  const { create, isPending, failure } = useCreateTask(setLostChanges)

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if (trimmed === '') {
      return
    }
    create(trimmed, { onSuccess: () => setName('') })
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6">
      <div className="flex gap-2">
        <Label htmlFor="new-task" className="sr-only">
          New task
        </Label>
        <Input
          id="new-task"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="What needs doing?"
          maxLength={500}
          className="flex-1"
        />
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Adding…' : 'Add task'}
        </Button>
      </div>
      {failure ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {failure}
        </p>
      ) : null}
    </form>
  )
}
