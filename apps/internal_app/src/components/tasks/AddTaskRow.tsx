'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { addTask } from '@/actions/tasks'
import { useT, useErr } from '@/i18n/client'
import type { TaskLink } from '@/lib/tasks/types'
import { FOCUS_NEW_TASK_EVENT } from '@/lib/tasks/focus'
import { parseDueOn, parseTaskTitle } from '@/lib/tasks/validation'

/** Title + optional date; Enter or Add saves. The new task appears when the page refreshes. */
export function AddTaskRow({ link, autoFocus = false }: { link: TaskLink | null; autoFocus?: boolean }) {
  const t = useT().tasks
  const tr = useErr()
  const titleRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!autoFocus) return
    const focus = () => titleRef.current?.focus()
    focus()
    window.addEventListener(FOCUS_NEW_TASK_EVENT, focus)
    return () => window.removeEventListener(FOCUS_NEW_TASK_EVENT, focus)
  }, [autoFocus])
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsedTitle = parseTaskTitle(title)
    if (!parsedTitle.ok) return setError(tr(parsedTitle.error))
    const parsedDue = parseDueOn(due)
    if (!parsedDue.ok) return setError(tr(parsedDue.error))
    setError(null)
    startTransition(async () => {
      try {
        const result = await addTask({ title: parsedTitle.value, due_on: parsedDue.value ?? '', link })
        if (!result.ok) return setError(tr(result.error))
        setTitle('')
        setDue('')
      } catch (err) {
        unstable_rethrow(err)
        setError(t.addFailed)
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-1">
      <div className="flex items-center gap-1.5">
        <Input
          ref={titleRef}
          aria-label={t.newTask}
          placeholder={t.addPlaceholder}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="h-7 flex-1 text-sm"
        />
        <Input
          aria-label={t.dueDate}
          type="date"
          value={due}
          onChange={(event) => setDue(event.target.value)}
          className="h-7 w-32 text-xs"
        />
        <Button type="submit" size="xs" disabled={pending}>
          {t.add}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </form>
  )
}
