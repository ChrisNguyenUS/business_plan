'use client'

import { useState, useTransition } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { CalendarCheck, Clock, Flame, MessagesSquare, UserRound, X, type LucideIcon } from 'lucide-react'
import { changeStage } from '@/actions/prospects'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { OPEN_STAGES, isOpenStage, type OpenStage, type Stage } from '@/lib/crm/stages'
import { fromZoneInput } from '@/lib/crm/tz'
import { actionErrorMessage } from '@/lib/crm/action-error'
import { vi } from '@/i18n/vi'

export const STAGE_ICON: Record<OpenStage, LucideIcon> = {
  new: UserRound, consulting: MessagesSquare, hot: Flame, appointment: CalendarCheck, deciding: Clock,
}

const field = 'min-h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm'

/**
 * Picks one of the five open stages. Saving goes through changeStage, so the DB trigger
 * still writes crm_stage_events (from, to, who, when). Terminal outcomes live in OutcomeDialog.
 * The parent remounts it (key) on every open, so a reopened dialog starts from the current stage.
 */
export function StageDialog({ prospectId, current, open, onOpenChange }: { prospectId: string; current: Stage; open: boolean; onOpenChange: (open: boolean) => void }) {
  const tz = useTimeZone()
  const [picked, setPicked] = useState<OpenStage | null>(null)
  const [apptLocal, setApptLocal] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  const selected: OpenStage | null = picked ?? (isOpenStage(current) ? current : null)
  const unchanged = selected === current && selected !== 'appointment'

  function submit() {
    if (!selected || unchanged) return
    const form = new FormData()
    form.set('stage', selected)
    if (selected === 'appointment') {
      if (apptLocal) {
        const at = fromZoneInput(apptLocal, tz)
        if (!at) return setError(vi.errors.badTime)
        form.set('appointment_at', at)
      }
    }
    setError('')
    startTransition(async () => {
      try {
        const r = await changeStage(prospectId, form)
        if (!r.ok) return setError(r.fieldErrors?.appointment_at ?? r.error)
        onOpenChange(false)
        toast('success', vi.stageControl.saved)
      } catch (e) {
        setError(actionErrorMessage(e))
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={vi.stageControl.dialogTitle} className="max-w-md rounded-2xl p-5 [&>h2]:text-lg [&>h2]:font-semibold">
        <p className="-mt-2 mb-4 text-sm text-neutral-500">{vi.stageControl.dialogHint}</p>
        <DialogPrimitive.Close className="absolute top-4 right-4 grid size-8 place-items-center rounded-lg text-neutral-500 hover:bg-neutral-100" aria-label={vi.form.cancel}>
          <X className="size-4" aria-hidden />
        </DialogPrimitive.Close>
        {current === 'lost' && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{vi.stageControl.closedNote}</p>}
        <div role="radiogroup" aria-label={vi.stageControl.dialogTitle} className="flex flex-col gap-2">
          {OPEN_STAGES.map((s) => {
            const Icon = STAGE_ICON[s]
            const on = selected === s
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => { setPicked(s); setError('') }}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${on ? 'border-brand-300 bg-brand-50' : 'border-neutral-200 hover:bg-neutral-50'}`}
              >
                <span className={`grid size-4 shrink-0 place-items-center rounded-full border ${on ? 'border-brand-600' : 'border-neutral-300'}`} aria-hidden>
                  {on && <span className="size-2 rounded-full bg-brand-600" />}
                </span>
                <Icon className={`size-[18px] shrink-0 ${on ? 'text-brand-700' : 'text-neutral-500'}`} aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
                    {vi.stage[s]}
                    {s === current && <span className="rounded-full bg-neutral-100 px-1.5 py-px text-[10px] font-medium text-neutral-500">{vi.stageControl.currentTag}</span>}
                  </span>
                  <span className="truncate text-xs text-neutral-500">{vi.stageControl.desc[s]}</span>
                </span>
              </button>
            )
          })}
        </div>
        {selected === 'appointment' && (
          <label className="mt-3 flex flex-col gap-1 text-sm font-medium">
            {vi.log.appointmentAt} <span className="text-xs font-normal text-neutral-500">({vi.timezone[tz]})</span>
            <input type="datetime-local" value={apptLocal} onChange={(e) => setApptLocal(e.target.value)} className={field} />
          </label>
        )}
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" className="min-h-10 px-4" onClick={() => onOpenChange(false)}>{vi.form.cancel}</Button>
          <Button type="button" disabled={pending || !selected || unchanged} onClick={submit} className="min-h-10 bg-brand-600 px-4 text-white hover:bg-brand-700">
            {pending ? vi.form.saving : vi.stageControl.save}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
