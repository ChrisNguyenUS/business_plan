'use client'

import { useState, useSyncExternalStore, useTransition } from 'react'
import { logInteraction } from '@/actions/interactions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { CHANNELS, OUTCOMES, TOPICS, type Stage } from '@/lib/crm/stages'
import { chicagoInputValue, fromChicagoInput } from '@/lib/crm/format'
import { resolveLogStage } from '@/lib/crm/log-stage'
import { isTimeMissing } from '@/lib/crm/time-input'
import { StageFields, hasBadAppointment } from './StageFields'
import { vi } from '@/i18n/vi'

const field = 'min-h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-base'
const chip = 'has-[:checked]:border-violet-600 has-[:checked]:bg-violet-50 has-[:checked]:text-violet-700'

const DESKTOP = '(min-width: 768px)'
function subscribeDesktop(cb: () => void) {
  const mq = window.matchMedia(DESKTOP)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

export function LogInteractionSheet({ prospectId, stage, onPickSigned }: { prospectId: string; stage: Stage; onPickSigned: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [whenLocal, setWhenLocal] = useState('')
  const [todayChicago, setTodayChicago] = useState('')
  const [formKey, setFormKey] = useState(0)
  const isDesktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches, () => false)

  function openSheet() {
    const nowLocal = chicagoInputValue(new Date())
    setWhenLocal(nowLocal)
    setTodayChicago(nowLocal.slice(0, 10))
    setError('')
    setFieldErrors({})
    setOpen(true)
  }

  const form = (
    <form
      key={formKey}
      className="flex flex-col gap-4 p-4"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        // Empty or half-typed times read as '' in the browser; the server would record "now" or no date.
        const badWhen = isTimeMissing(e.currentTarget.elements.namedItem('occurred_local') as HTMLInputElement | null)
        const badAppt = hasBadAppointment(e.currentTarget)
        const when = badWhen ? null : fromChicagoInput(whenLocal)
        if (when === null || badAppt) {
          setError('')
          setFieldErrors({ ...(when === null ? { occurred_at: vi.errors.badTime } : {}), ...(badAppt ? { appointment_at: vi.errors.badTime } : {}) })
          return // keep what was typed
        }
        data.set('occurred_at', when)
        // "Đã ký": log the conversation with no stage change, then open convert.
        const { thenConvert } = resolveLogStage(String(data.get('stage') ?? ''))
        if (thenConvert) data.delete('stage')
        startTransition(async () => {
          try {
            const r = await logInteraction(prospectId, data)
            if (!r.ok) {
              setError(r.error)
              setFieldErrors(r.fieldErrors ?? {})
              return // keep what was typed
            }
            setOpen(false)
            setFormKey((k) => k + 1)
            if (thenConvert) onPickSigned()
          } catch {
            setError(vi.errors.network) // keep what was typed
          }
        })
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{vi.log.outcome} *</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {OUTCOMES.map((o, i) => (
            <label key={o} className={`flex min-h-11 items-center justify-center rounded-lg border border-neutral-200 px-2 text-center text-sm has-[:checked]:font-medium ${chip}`}>
              <input type="radio" name="outcome" value={o} defaultChecked={i === 0} className="sr-only" />
              {vi.outcome[o]}
            </label>
          ))}
        </div>
        {fieldErrors.outcome && <span className="text-xs text-red-600">{fieldErrors.outcome}</span>}
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">
          {vi.log.when} {vi.log.chicagoTime}
          <input type="datetime-local" name="occurred_local" value={whenLocal} onChange={(e) => setWhenLocal(e.target.value)} className={field} />
          {fieldErrors.occurred_at && <span className="text-xs font-normal text-red-600">{fieldErrors.occurred_at}</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          {vi.log.duration}
          <input name="duration_minutes" inputMode="numeric" maxLength={3} className={field} />
          {fieldErrors.duration_minutes && <span className="text-xs font-normal text-red-600">{fieldErrors.duration_minutes}</span>}
        </label>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{vi.log.channel} *</legend>
        <div className="grid grid-cols-2 gap-2">
          {CHANNELS.map((c, i) => (
            <label key={c} className={`flex min-h-11 items-center justify-center rounded-lg border border-neutral-200 text-sm has-[:checked]:font-medium ${chip}`}>
              <input type="radio" name="channel" value={c} defaultChecked={i === 0} className="sr-only" />
              {vi.channel[c]}
            </label>
          ))}
        </div>
        {fieldErrors.channel && <span className="text-xs text-red-600">{fieldErrors.channel}</span>}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{vi.log.topics}</legend>
        <div className="flex flex-wrap gap-2">
          {TOPICS.map((t) => (
            <label key={t} className={`flex min-h-10 items-center rounded-full border border-neutral-200 px-3 text-sm ${chip}`}>
              <input type="checkbox" name="topics" value={t} className="sr-only" />
              {vi.topic[t]}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1 text-sm font-medium">
        {vi.log.questions}
        <textarea name="customer_questions" rows={3} maxLength={5000} placeholder={vi.log.questionsHint} className="w-full rounded-lg border border-neutral-200 p-3 text-base" />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {vi.log.remember}
        <textarea name="notes_to_remember" rows={3} maxLength={5000} placeholder={vi.log.rememberHint} className="w-full rounded-lg border border-neutral-200 p-3 text-base" />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {vi.log.nextFollowUp}
        <input type="date" name="next_follow_up_on" min={todayChicago} className={field} />
        <span className="text-xs font-normal text-neutral-500">{vi.log.nextFollowUpHint}</span>
        {fieldErrors.next_follow_up_on && <span className="text-xs font-normal text-red-600">{fieldErrors.next_follow_up_on}</span>}
      </label>

      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{vi.log.changeStage}</span>
        <StageFields current={stage} allowKeep onPickSigned={() => {}} deferSigned errors={fieldErrors} />
      </div>

      {error && <p className="text-sm font-medium text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="min-h-11 px-5" onClick={() => setOpen(false)}>{vi.form.cancel}</Button>
        <Button type="submit" disabled={pending} className="min-h-11 bg-violet-600 px-6 text-white hover:bg-violet-700">{pending ? vi.form.saving : vi.form.save}</Button>
      </div>
    </form>
  )

  return (
    <>
      {/* Desktop: button in the page header. Mobile: fixed bar just above the tab bar. */}
      <Button type="button" onClick={openSheet} className="hidden min-h-11 bg-violet-600 px-4 text-white hover:bg-violet-700 md:inline-flex">{vi.log.open}</Button>
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 border-t bg-white/95 p-3 backdrop-blur md:hidden">
        <Button type="button" onClick={openSheet} className="flex min-h-12 w-full bg-violet-600 text-base text-white hover:bg-violet-700">{vi.log.open}</Button>
      </div>
      {isDesktop ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent title={vi.log.title} className="max-h-[90dvh] max-w-[480px] overflow-y-auto p-0 [&>h2]:px-4 [&>h2]:pt-4 [&>h2]:text-base">
            {form}
          </DialogContent>
        </Dialog>
      ) : (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto">
            <SheetHeader>
              <SheetTitle>{vi.log.title}</SheetTitle>
            </SheetHeader>
            {form}
          </SheetContent>
        </Sheet>
      )}
    </>
  )
}
