'use client'

import { useState, useTransition } from 'react'
import { editInteraction } from '@/actions/activity'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { CHANNELS, OUTCOMES, TOPICS } from '@/lib/crm/stages'
import { fromZoneInput, zoneInputValue } from '@/lib/crm/tz'
import type { Interaction } from '@/lib/crm/types'
import { talked } from '@/lib/crm/log-stage'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

const field = 'min-h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-base'
const chip = 'has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:checked]:text-brand-700'

/** Edit a logged conversation. Follow-ups are not touched here; the old version is kept. */
export function EditInteractionDialog({ row, open, onOpenChange }: { row: Interaction; open: boolean; onOpenChange: (o: boolean) => void }) {
  const tz = useTimeZone()
  const [outcome, setOutcome] = useState(row.outcome)
  const [whenLocal, setWhenLocal] = useState(() => zoneInputValue(new Date(row.occurred_at), tz))
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [pending, startTransition] = useTransition()
  const label = 'flex flex-col gap-1 text-sm font-medium'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={vi.activity.editTitle} className="max-h-[90dvh] max-w-[560px] overflow-y-auto">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            const when = fromZoneInput(whenLocal, tz)
            if (!when) return setFieldErrors({ occurred_at: vi.errors.badTime })
            const data = new FormData(e.currentTarget)
            data.set('occurred_at', when)
            setError('')
            startTransition(async () => {
              try {
                const r = await editInteraction(row.prospect_id, row.id, data)
                if (!r.ok) {
                  setError(r.error)
                  setFieldErrors(r.fieldErrors ?? {})
                  return
                }
                onOpenChange(false)
                toast('success', vi.activity.saved)
              } catch (e) {
                setError(actionErrorMessage(e))
              }
            })
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">{vi.log.callResult}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {OUTCOMES.map((o) => (
                <label key={o} className={`flex min-h-10 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 px-2 text-center text-sm ${chip}`}>
                  <input type="radio" name="outcome" value={o} checked={outcome === o} onChange={() => setOutcome(o)} className="sr-only" />
                  {vi.outcome[o]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">{vi.log.contactChannel}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CHANNELS.map((c) => (
                <label key={c} className={`flex min-h-10 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 text-sm ${chip}`}>
                  <input type="radio" name="channel" value={c} defaultChecked={row.channel === c} className="sr-only" />
                  {vi.channel[c]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>
              {vi.log.when} <span className="font-normal text-neutral-500">({vi.timezone[tz]})</span>
              <input type="datetime-local" value={whenLocal} onChange={(e) => setWhenLocal(e.target.value)} className={field} />
              {fieldErrors.occurred_at && <span className="text-xs font-normal text-red-600">{fieldErrors.occurred_at}</span>}
            </label>
            <label className={label}>
              {vi.log.duration}
              <input name="duration_minutes" inputMode="numeric" maxLength={3} defaultValue={row.duration_minutes ?? ''} className={field} />
              {fieldErrors.duration_minutes && <span className="text-xs font-normal text-red-600">{fieldErrors.duration_minutes}</span>}
            </label>
          </div>
          {talked(outcome) ? (
            <>
          <div className="flex flex-wrap gap-2">
            {TOPICS.map((t) => (
              <label key={t} className={`flex min-h-9 cursor-pointer items-center rounded-full border border-neutral-200 px-3 text-sm ${chip}`}>
                <input type="checkbox" name="topics" value={t} defaultChecked={row.topics.includes(t)} className="sr-only" />
                {vi.topic[t]}
              </label>
            ))}
          </div>
          <label className={label}>
            {vi.log.questions}
            <textarea name="customer_questions" rows={2} maxLength={5000} defaultValue={row.customer_questions ?? ''} className="w-full rounded-lg border border-neutral-200 p-3 text-base" />
          </label>
          <label className={label}>
            {vi.log.summary}
            <textarea name="summary" rows={3} maxLength={5000} defaultValue={row.summary ?? ''} className="w-full rounded-lg border border-neutral-200 p-3 text-base" />
          </label>
            </>
          ) : (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{row.summary || row.customer_questions || row.topics.length > 0 ? vi.activity.contentDropped : vi.log.noContent}</p>
          )}
          <label className={label}>
            {vi.log.remember}
            <textarea name="notes_to_remember" rows={2} maxLength={5000} defaultValue={row.notes_to_remember ?? ''} className="w-full rounded-lg border border-neutral-200 p-3 text-base" />
          </label>
          {error && <p className="text-sm font-medium text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className="min-h-10 px-4" onClick={() => onOpenChange(false)}>{vi.form.cancel}</Button>
            <Button type="submit" disabled={pending} className="min-h-10 bg-brand-600 px-5 text-white hover:bg-brand-700">{pending ? vi.form.saving : vi.form.save}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
