'use client'

import { useImperativeHandle, useState, useSyncExternalStore, useTransition, type Ref } from 'react'
import { ChevronDown } from 'lucide-react'
import { logInteraction } from '@/actions/interactions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toaster'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { CHANNELS, OUTCOMES, TOPICS, type Outcome, type Stage } from '@/lib/crm/stages'
import { FOLLOW_UP_TIME, formatDayLong, formatTime, fromZoneInput, quickFollowUp, zoneInputValue } from '@/lib/crm/tz'
import { outcomeDefaults, resolveLogStage, talked, type FollowUpChoice } from '@/lib/crm/log-stage'
import { isTimeMissing } from '@/lib/crm/time-input'
import type { LogSheetHandle } from './log-open'
import { StageFields, hasBadAppointment } from './StageFields'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

const field = 'min-h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-base'
const chip = 'has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:checked]:text-brand-700 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-300'
const FOLLOW_UPS: FollowUpChoice[] = ['2h', 'tomorrow', '3d', '1w', 'custom', 'none']

const DESKTOP = '(min-width: 768px)'
function subscribeDesktop(cb: () => void) {
  const mq = window.matchMedia(DESKTOP)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

function Err({ text }: { text?: string }) {
  return text ? <span className="text-xs font-normal text-red-600">{text}</span> : null
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold text-neutral-900">{title}</legend>
      {children}
    </fieldset>
  )
}

/** Due time for a follow-up choice, or null for "Không hẹn" / an unreadable custom time. */
function dueAt(choice: FollowUpChoice, customLocal: string, time: string, now: Date, tz: string): string | null {
  if (choice === 'none') return null
  if (choice === 'custom') return fromZoneInput(customLocal, tz)
  return quickFollowUp(choice, now, tz, time)
}

/** `startOpen`: opened from a row's call or "Ghi lần nói chuyện" button (?do=log). `ref`: lets the page's call buttons open it. */
export function LogInteractionSheet({ prospectId, stage, onPickSigned, startOpen = false, ref }: { ref?: Ref<LogSheetHandle>; prospectId: string; stage: Stage; onPickSigned: () => void; startOpen?: boolean }) {
  const tz = useTimeZone()
  const [open, setOpenState] = useState(startOpen)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [openedAt, setOpenedAt] = useState<Date | null>(() => (startOpen ? new Date() : null))
  const [whenLocal, setWhenLocal] = useState(() => (startOpen ? zoneInputValue(new Date(), tz) : ''))
  const [outcome, setOutcome] = useState<Outcome>('reached')
  const [followUp, setFollowUp] = useState<FollowUpChoice>('3d')
  const [customLocal, setCustomLocal] = useState('')
  const [time, setTime] = useState(FOLLOW_UP_TIME)
  const [nextAction, setNextAction] = useState('')
  const [details, setDetails] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const isDesktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches, () => false)

  // Closing drops ?do=log so a reload does not reopen the form.
  function setOpen(o: boolean) {
    setOpenState(o)
    if (!o && window.location.search.includes('do=')) window.history.replaceState(null, '', window.location.pathname)
  }

  const defaults = outcomeDefaults(outcome)
  const showContent = talked(outcome)

  function reset() {
    setOutcome('reached')
    setFollowUp(outcomeDefaults('reached').followUp)
    setCustomLocal('')
    setTime(FOLLOW_UP_TIME)
    setNextAction('')
    setDetails(false)
  }

  function openSheet() {
    const now = new Date()
    setOpenedAt(now)
    setWhenLocal(zoneInputValue(now, tz))
    setError('')
    setFieldErrors({})
    setOpen(true)
  }

  useImperativeHandle(ref, () => ({ open: openSheet }))

  function pickOutcome(o: Outcome) {
    setOutcome(o)
    setFollowUp(outcomeDefaults(o).followUp)
  }

  const preview = openedAt && followUp !== 'none' && followUp !== 'custom' ? quickFollowUp(followUp, openedAt, tz, time) : null

  const form = (
    <form
      key={formKey}
      className="flex flex-col gap-5 p-4"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        // Empty or half-typed times read as '' in the browser; the server would record "now" or no date.
        const badWhen = isTimeMissing(e.currentTarget.elements.namedItem('occurred_local') as HTMLInputElement | null)
        const badAppt = hasBadAppointment(e.currentTarget)
        const when = badWhen ? null : fromZoneInput(whenLocal, tz)
        const now = new Date()
        const due = dueAt(followUp, customLocal, time, now, tz)
        const badDue = followUp === 'custom' && due === null
        if (when === null || badAppt || badDue) {
          setError('')
          if (when === null) setDetails(true)
          setFieldErrors({
            ...(when === null ? { occurred_at: vi.errors.badTime } : {}),
            ...(badAppt ? { appointment_at: vi.errors.badTime } : {}),
            ...(badDue ? { follow_up_at: outcome === 'callback' ? vi.errors.callbackTime : vi.errors.badTime } : {}),
          })
          return // keep what was typed
        }
        data.set('occurred_at', when)
        data.delete('next_follow_up_on')
        if (due) {
          data.set('follow_up_at', due)
          data.set('next_action', nextAction)
        }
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
            reset()
            toast('success', vi.log.saved)
            if (thenConvert) onPickSigned()
          } catch (e) {
            setError(actionErrorMessage(e)) // keep what was typed
          }
        })
      }}
    >
      <Group title={`${vi.log.callResult} *`}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {OUTCOMES.map((o) => (
            <label key={o} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 px-2 text-center text-sm has-[:checked]:font-medium ${chip}`}>
              <input type="radio" name="outcome" value={o} checked={outcome === o} onChange={() => pickOutcome(o)} className="sr-only" />
              {vi.outcome[o]}
            </label>
          ))}
        </div>
        <Err text={fieldErrors.outcome} />
      </Group>

      <Group title={`${vi.log.contactChannel} *`}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CHANNELS.map((c, i) => (
            <label key={c} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 text-sm has-[:checked]:font-medium ${chip}`}>
              <input type="radio" name="channel" value={c} defaultChecked={i === 0} className="sr-only" />
              {vi.channel[c]}
            </label>
          ))}
        </div>
        <Err text={fieldErrors.channel} />
      </Group>

      <div className="flex flex-col gap-2">
        <button type="button" onClick={() => setDetails((d) => !d)} aria-expanded={details} className="flex min-h-9 w-fit items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900">
          <ChevronDown className={`size-4 transition-transform ${details ? 'rotate-180' : ''}`} aria-hidden /> {vi.log.moreDetails}
        </button>
        {/* Kept mounted so the time still posts when folded. */}
        <div className={details ? 'grid grid-cols-2 gap-3' : 'hidden'}>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.log.when} <span className="font-normal text-neutral-500">({vi.timezone[tz]})</span>
            <input type="datetime-local" name="occurred_local" value={whenLocal} onChange={(e) => setWhenLocal(e.target.value)} className={field} />
            <Err text={fieldErrors.occurred_at} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.log.duration}
            <input name="duration_minutes" inputMode="numeric" maxLength={3} className={field} />
            <Err text={fieldErrors.duration_minutes} />
          </label>
        </div>
      </div>

      <Group title={vi.log.content}>
        {showContent ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{vi.log.topics}</span>
              <div className="flex flex-wrap gap-2">
                {TOPICS.map((t) => (
                  <label key={t} className={`flex min-h-10 cursor-pointer items-center rounded-full border border-neutral-200 px-3 text-sm ${chip}`}>
                    <input type="checkbox" name="topics" value={t} className="sr-only" />
                    {vi.topic[t]}
                  </label>
                ))}
              </div>
            </div>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.log.questions}
              <textarea name="customer_questions" rows={2} maxLength={5000} placeholder={vi.log.questionsHint} className="w-full rounded-lg border border-neutral-200 p-3 text-base" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.log.summary}
              <textarea name="summary" rows={3} maxLength={5000} placeholder={vi.log.summaryHint} className="w-full rounded-lg border border-neutral-200 p-3 text-base" />
              <Err text={fieldErrors.summary} />
            </label>
          </div>
        ) : (
          <p className="rounded-lg bg-neutral-50 px-3 py-2 text-sm text-neutral-500">{vi.log.noContent}</p>
        )}
        <label className="flex flex-col gap-1 text-sm font-medium">
          {vi.log.remember}
          <textarea name="notes_to_remember" rows={2} maxLength={5000} placeholder={vi.log.rememberHint} className="w-full rounded-lg border border-neutral-200 p-3 text-base" />
        </label>
      </Group>

      <Group title={outcome === 'callback' ? `${vi.log.followUp} *` : vi.log.followUp}>
        <div className="grid grid-cols-3 gap-2">
          {FOLLOW_UPS.map((f) => (
            <label key={f} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 px-1 text-center text-sm has-[:checked]:font-medium ${chip}`}>
              <input type="radio" name="follow_up_choice" value={f} checked={followUp === f} onChange={() => setFollowUp(f)} className="sr-only" />
              {vi.log.quick[f]}
            </label>
          ))}
        </div>
        {followUp !== 'none' && followUp !== 'custom' && followUp !== '2h' && (
          <label className="flex items-center gap-2 text-sm font-medium">
            {vi.log.atTime} <span className="font-normal text-neutral-500">({vi.timezone[tz]})</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`${field} w-auto`} />
          </label>
        )}
        {preview && <p className="text-xs text-neutral-500">{vi.log.willRemind(`${formatDayLong(new Date(preview), tz)} ${formatTime(preview, tz)}`)}</p>}
        {followUp === 'custom' && (
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.log.customAt} <span className="font-normal text-neutral-500">({vi.timezone[tz]})</span>
            <input type="datetime-local" value={customLocal} onChange={(e) => setCustomLocal(e.target.value)} className={field} />
          </label>
        )}
        <Err text={fieldErrors.follow_up_at ?? fieldErrors.next_follow_up_on} />
        {followUp !== 'none' && (
          <div className="flex flex-col gap-1.5">
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.log.nextAction}
              <input value={nextAction} onChange={(e) => setNextAction(e.target.value)} maxLength={200} placeholder={vi.log.nextActionHint} className={field} />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {vi.log.nextActionIdeas.map((idea) => (
                <button key={idea} type="button" onClick={() => setNextAction(idea)} className="min-h-8 rounded-full border border-dashed border-neutral-300 px-2.5 text-xs text-neutral-600 hover:border-brand-400 hover:text-brand-700">
                  {idea}
                </button>
              ))}
            </div>
            <Err text={fieldErrors.next_action} />
          </div>
        )}
      </Group>

      <Group title={vi.log.changeStage}>
        <StageFields key={defaults.suggest ? outcome : 'none'} current={stage} allowKeep onPickSigned={() => {}} deferSigned errors={fieldErrors} suggest={defaults.suggest} />
        {defaults.suggest && stage !== 'lost' && <p className="text-xs text-amber-700">{vi.log.stageSuggested}</p>}
      </Group>

      {error && <p className="text-sm font-medium text-red-600">{error}</p>}
      <div className="sticky bottom-0 -mx-4 -mb-4 flex justify-end gap-2 border-t bg-white p-4">
        <Button type="button" variant="outline" className="min-h-11 px-5" onClick={() => setOpen(false)}>{vi.form.cancel}</Button>
        <Button type="submit" disabled={pending} className="min-h-11 bg-brand-600 px-6 text-white hover:bg-brand-700">{pending ? vi.form.saving : vi.form.save}</Button>
      </div>
    </form>
  )

  return (
    <>
      {/* Desktop: button in the page header. Mobile: fixed bar just above the tab bar. */}
      <Button type="button" onClick={openSheet} className="hidden min-h-11 bg-brand-600 px-4 text-white hover:bg-brand-700 md:inline-flex">{vi.log.open}</Button>
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 border-t bg-white/95 p-3 backdrop-blur md:hidden">
        <Button type="button" onClick={openSheet} className="flex min-h-12 w-full bg-brand-600 text-base text-white hover:bg-brand-700">{vi.log.open}</Button>
      </div>
      {isDesktop ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent title={vi.log.title} className="max-h-[90dvh] max-w-[560px] overflow-y-auto p-0 [&>h2]:px-4 [&>h2]:pt-4 [&>h2]:text-base">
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
