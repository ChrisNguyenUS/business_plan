'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { X } from 'lucide-react'
import { cn } from 'cn'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { InlineText } from '@/components/inline/InlineText'
import { SaveWarning } from '@/components/inline/save-warning'
import { deleteTask, setTaskDone, updateTask } from '@/actions/tasks'
import { dueTone } from '@/lib/tasks/dates'
import { recordHref, type TaskRow } from '@/lib/tasks/types'
import { parseDueOn, parseTaskTitle } from '@/lib/tasks/validation'
import { useLang, useT, useErr } from '@/i18n/client'
import { formatDate } from '@/i18n/format'

const TONE_CLASS = { overdue: 'text-red-600', today: 'text-amber-600' } as const

/** Remount a row whenever the server sends a different version of it. */
export function taskKey(task: TaskRow): string {
  return `${task.id}|${task.title}|${task.due_on ?? ''}|${task.done_at ?? ''}`
}

/** One task: tick done (shown at once, put back if refused), edit title/date in place, delete after a confirm. */
export function TaskItem({ task, today, showRecord = false }: { task: TaskRow; today: string; showRecord?: boolean }) {
  const dict = useT()
  const tr = useErr()
  const t = dict.tasks
  const lang = useLang()
  const [done, setDone] = useState(task.done_at !== null)
  const [gone, setGone] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function run(apply: () => void, undo: () => void, call: () => Promise<{ ok: boolean; error?: string }>) {
    apply()
    setFailed(null)
    startTransition(async () => {
      try {
        const result = await call()
        if (!result.ok) throw new Error(tr(result.error ?? ''))
      } catch (err) {
        unstable_rethrow(err)
        undo()
        setFailed(err instanceof Error && err.message ? err.message : dict.common.saveFailed)
      }
    })
  }

  if (gone) return null

  const tone = done ? null : dueTone(task.due_on, today)
  return (
    <li className="flex items-start gap-2 py-1.5">
      <Checkbox
        className="mt-1"
        checked={done}
        disabled={pending}
        aria-label={t.done(task.title)}
        onCheckedChange={(value) => {
          const next = value === true
          run(() => setDone(next), () => setDone(!next), () => setTaskDone(task.id, next))
        }}
      />
      <div className="min-w-0 flex-1">
        <div className={cn('text-sm', done && 'text-fg-tertiary line-through')}>
          <InlineText
            label={t.titleLabel}
            value={task.title}
            validate={(raw) => parseTaskTitle(raw)}
            onSave={(next) => updateTask(task.id, 'title', next ?? '')}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-fg-tertiary">
          <span className="w-24">
            <InlineText
              label={t.dueDate}
              type="date"
              value={task.due_on}
              validate={(raw) => parseDueOn(raw)}
              onSave={(next) => updateTask(task.id, 'due_on', next ?? '')}
              render={(value) => (
                <span data-tone={tone ?? undefined} className={tone ? TONE_CLASS[tone] : undefined}>
                  {formatDate(value, lang)}
                </span>
              )}
            />
          </span>
          {showRecord && task.record && (
            <Link href={recordHref(task.record)} className="truncate text-primary hover:underline">
              {task.record.label}
            </Link>
          )}
        </div>
      </div>
      {failed && <SaveWarning reason={failed} />}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={t.deleteTask(task.title)}
        disabled={pending}
        onClick={() => setConfirming(true)}
      >
        <X aria-hidden />
      </Button>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent title={t.deleteTitle}>
          <p className="mb-3 text-fg-secondary">{t.deleteBody(task.title)}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
              {dict.common.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setConfirming(false)
                run(() => setGone(true), () => setGone(false), () => deleteTask(task.id))
              }}
            >
              {dict.common.delete}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </li>
  )
}
