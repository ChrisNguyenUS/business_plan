'use client'

import { useState, useTransition } from 'react'
import { AlarmClock, CalendarClock, Check, X } from 'lucide-react'
import { completeFollowUp, scheduleFollowUp } from '@/actions/activity'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { FOLLOW_UP_TIME, QUICK_FOLLOW_UPS, formatDayLong, formatTime, fromZoneInput, quickFollowUp, zoneDay, type QuickFollowUp } from '@/lib/crm/tz'
import type { FollowUpTask, TeamMember } from '@/lib/crm/types'
import { memberLabel } from '@/lib/crm/team'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

const field = 'min-h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm'
const TONE = {
  overdue: 'border-red-200 bg-red-50/60 text-red-700',
  today: 'border-amber-200 bg-amber-50/60 text-amber-800',
  later: 'border-brand-200 bg-brand-50/60 text-brand-700',
} as const

export function memberName(team: TeamMember[], id: string | null): string {
  if (!id) return '—'
  return memberLabel(team.find((m) => m.id === id))
}

/** The open follow-up: when, how late, who, next step; done / move / cancel. Completing never touches the stage. */
/** `startEditing`: opened from a row's "Hẹn lần liên hệ" button (?do=followup). */
export function FollowUpBlock({ prospectId, task, team, closed, startEditing = false, nowIso }: { prospectId: string; task: FollowUpTask | null; team: TeamMember[]; closed: boolean; startEditing?: boolean; nowIso: string }) {
  const tz = useTimeZone()
  const [editing, setEditing] = useState(startEditing)
  const [choice, setChoice] = useState<QuickFollowUp | 'custom'>('tomorrow')
  const [customLocal, setCustomLocal] = useState('')
  const [time, setTime] = useState(FOLLOW_UP_TIME)
  const [nextAction, setNextAction] = useState(startEditing ? (task?.next_action ?? '') : '')
  const [error, setError] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [pending, startTransition] = useTransition()

  // Drops ?do=followup so a reload or Back does not reopen the editor.
  function close() {
    setEditing(false)
    if (window.location.search.includes('do=')) window.history.replaceState(null, '', window.location.pathname)
  }

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setError('')
    startTransition(async () => {
      try {
        const r = await fn()
        if (!r.ok) return setError(r.error ?? vi.errors.generic)
        close()
        setConfirmCancel(false)
        toast('success', success)
      } catch (e) {
        setError(actionErrorMessage(e))
      }
    })
  }

  function openEditor() {
    setChoice('tomorrow')
    setCustomLocal('')
    setTime(FOLLOW_UP_TIME)
    setNextAction(task?.next_action ?? '')
    setError('')
    setEditing(true)
  }

  function save() {
    const due = choice === 'custom' ? fromZoneInput(customLocal, tz) : quickFollowUp(choice, new Date(), tz, time)
    if (!due) return setError(vi.errors.badTime)
    run(() => scheduleFollowUp(prospectId, due, nextAction), vi.followUp.savedSchedule)
  }

  if (closed && !task) return null

  const now = new Date(nowIso)
  let status: keyof typeof TONE = 'later'
  let label = ''
  if (task) {
    const days = zoneDay(new Date(task.due_at), tz) - zoneDay(now, tz)
    if (new Date(task.due_at).getTime() <= now.getTime()) {
      status = 'overdue'
      label = vi.followUp.overdue(Math.max(0, -days))
    } else if (days === 0) {
      status = 'today'
      label = vi.followUp.today
    } else label = vi.followUp.inDays(days)
  }

  return (
    <div className="flex flex-col gap-2">
      {task ? (
        <div className={`flex flex-col gap-1 rounded-xl border p-3.5 ${TONE[status]}`}>
          <div className="flex items-center justify-between gap-2 text-xs font-medium">
            <span className="flex items-center gap-1.5">
              {status === 'overdue' ? <AlarmClock className="size-3.5" aria-hidden /> : <CalendarClock className="size-3.5" aria-hidden />}
              {vi.followUp.title}
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 shadow-xs">{label}</span>
          </div>
          <p className="mt-0.5 text-base font-semibold text-neutral-900">
            {formatDayLong(new Date(task.due_at), tz)} · {formatTime(task.due_at, tz)}
          </p>
          {task.next_action && <p className="text-sm text-neutral-800">{task.next_action}</p>}
          <p className="text-xs text-neutral-600">{vi.followUp.assignee(memberName(team, task.assigned_to))}</p>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-neutral-300 p-3 text-sm text-neutral-500">{vi.followUp.none}</p>
      )}

      <div className="flex flex-wrap gap-2">
        {task && (
          <Button type="button" disabled={pending} onClick={() => run(() => completeFollowUp(prospectId, task.id), vi.followUp.savedDone)} className="h-9 bg-brand-600 px-3.5 text-white hover:bg-brand-700">
            <Check className="size-4" aria-hidden /> {vi.followUp.done}
          </Button>
        )}
        {!closed && (
          <Button type="button" variant="outline" disabled={pending} onClick={openEditor} className="h-9 px-3.5">
            <CalendarClock className="size-4" aria-hidden /> {task ? vi.followUp.reschedule : vi.followUp.schedule}
          </Button>
        )}
        {task && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => { setError(''); setConfirmCancel(true) }} className="h-9 px-3.5 text-neutral-600">
            <X className="size-4" aria-hidden /> {vi.followUp.cancel}
          </Button>
        )}
      </div>

      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent title={vi.followUp.cancelConfirm} className="rounded-2xl p-5 [&>h2]:text-lg [&>h2]:font-semibold">
          <p className="text-sm text-neutral-600">{vi.followUp.cancelHint}</p>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" className="min-h-10 px-4" onClick={() => setConfirmCancel(false)}>{vi.followUp.cancelKeep}</Button>
            <Button type="button" disabled={pending} onClick={() => run(() => scheduleFollowUp(prospectId, null, ''), vi.followUp.savedCancel)} className="min-h-10 bg-red-600 px-4 text-white hover:bg-red-700">
              {pending ? vi.form.saving : vi.followUp.cancelYes}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={editing} onOpenChange={(o) => { if (!o) close() }}>
        <DialogContent title={task ? vi.followUp.rescheduleTitle : vi.followUp.scheduleTitle} className="max-w-md rounded-2xl p-5 [&>h2]:text-lg [&>h2]:font-semibold">
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {[...QUICK_FOLLOW_UPS, 'custom' as const].map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={choice === c}
                  onClick={() => setChoice(c)}
                  className={`min-h-9 rounded-lg border px-1 text-xs ${choice === c ? 'border-brand-600 bg-brand-50 font-medium text-brand-700' : 'border-neutral-200 text-neutral-700'}`}
                >
                  {vi.log.quick[c]}
                </button>
              ))}
            </div>
            {choice !== 'custom' && choice !== '2h' && (
              <label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm whitespace-nowrap text-neutral-700">
                {vi.log.atTime} <span className="text-xs text-neutral-500">({vi.timezone[tz]})</span>
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`${field} w-auto`} />
              </label>
            )}
            {choice === 'custom' && (
              <label className="flex flex-col gap-1 text-sm text-neutral-700">
                <span>{vi.log.customAt} <span className="text-xs text-neutral-500">({vi.timezone[tz]})</span></span>
                <input type="datetime-local" value={customLocal} onChange={(e) => setCustomLocal(e.target.value)} className={field} />
              </label>
            )}
            <input value={nextAction} onChange={(e) => setNextAction(e.target.value)} maxLength={200} placeholder={`${vi.log.nextAction} — ${vi.log.nextActionHint}`} aria-label={vi.log.nextAction} className={field} />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="mt-2 flex justify-end gap-2">
              <Button type="button" variant="outline" className="min-h-10 px-4" onClick={close}>{vi.form.cancel}</Button>
              <Button type="button" disabled={pending} onClick={save} className="min-h-10 bg-brand-600 px-4 text-white hover:bg-brand-700">{pending ? vi.form.saving : vi.followUp.save}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {error && !editing && !confirmCancel && <p className="text-xs text-red-600">{error}</p>}
    </div>
  )
}
