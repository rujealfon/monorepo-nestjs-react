import { useState } from 'react'
import type { FormEvent } from 'react'

import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'

import { mutationErrorMessage } from '../api/task-mutations'
import { useCreateTask } from '../hooks/use-task-mutations'

export function NewTaskForm() {
  const [name, setName] = useState('')
  const createTask = useCreateTask()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if (trimmed === '') {
      return
    }
    createTask.mutate(trimmed, { onSuccess: () => setName('') })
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
        <Button type="submit" disabled={createTask.isPending}>
          {createTask.isPending ? 'Adding…' : 'Add task'}
        </Button>
      </div>
      {createTask.isError ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {mutationErrorMessage(createTask.error)}
        </p>
      ) : null}
    </form>
  )
}
