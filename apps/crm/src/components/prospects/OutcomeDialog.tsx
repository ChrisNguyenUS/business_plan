'use client'

import { useState, useTransition } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { CircleCheck, CircleX, X } from 'lucide-react'
import { changeStage } from '@/actions/prospects'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import { LOST_REASONS } from '@/lib/crm/stages'
import { actionErrorMessage } from '@/lib/crm/action-error'
import { vi } from '@/i18n/vi'

export type Outcome = 'signed' | 'lost'

const field = 'w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm'

/**
 * Terminal outcomes, kept out of the stepper. "Không tiếp tục" saves stage=lost with a reason
 * and note (changeStage also cancels the open follow-up). "Đã ký" hands over to the existing
 * convert dialog, the only path that may set stage=signed. Nothing here deletes history.
 */
export function OutcomeDialog({ prospectId, initial, open, onOpenChange, onPickSigned }: { prospectId: string; initial: Outcome; open: boolean; onOpenChange: (open: boolean) => void; onPickSigned: () => void }) {
  const [choice, setChoice] = useState<Outcome>(initial)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  function submit() {
    if (choice === 'signed') {
      onOpenChange(false)
      onPickSigned()
      return
    }
    if (!reason) return setError(vi.errors.required)
    const form = new FormData()
    form.set('stage', 'lost')
    form.set('lost_reason', reason)
    form.set('lost_note', note)
    setError('')
    startTransition(async () => {
      try {
        const r = await changeStage(prospectId, form)
        if (!r.ok) return setError(r.fieldErrors?.lost_reason ?? r.fieldErrors?.lost_note ?? r.error)
        onOpenChange(false)
        toast('success', vi.result.saved)
      } catch (e) {
        setError(actionErrorMessage(e))
      }
    })
  }

  const card = (value: Outcome, Icon: typeof CircleCheck, title: string, desc: string, tone: string, iconTone: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={choice === value}
      onClick={() => { setChoice(value); setError('') }}
      className={`flex flex-col items-center gap-1.5 rounded-xl border px-3 py-4 text-center transition-colors ${choice === value ? tone : 'border-neutral-200 hover:bg-neutral-50'}`}
    >
      <Icon className={`size-6 ${iconTone}`} aria-hidden />
      <span className="text-sm font-semibold text-neutral-900">{title}</span>
      <span className="text-xs text-neutral-500">{desc}</span>
    </button>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={vi.result.title} className="max-w-md rounded-2xl p-5 [&>h2]:text-lg [&>h2]:font-semibold">
        <p className="-mt-2 mb-4 text-sm text-neutral-500">{vi.result.hint}</p>
        <DialogPrimitive.Close className="absolute top-4 right-4 grid size-8 place-items-center rounded-lg text-neutral-500 hover:bg-neutral-100" aria-label={vi.form.cancel}>
          <X className="size-4" aria-hidden />
        </DialogPrimitive.Close>
        <div role="radiogroup" aria-label={vi.result.title} className="grid grid-cols-2 gap-2">
          {card('signed', CircleCheck, vi.stage.signed, vi.result.signedDesc, 'border-brand-400 bg-brand-50 ring-1 ring-brand-400', 'text-brand-600')}
          {card('lost', CircleX, vi.stage.lost, vi.result.lostDesc, 'border-red-300 bg-red-50 ring-1 ring-red-300', 'text-red-500')}
        </div>
        {choice === 'signed' ? (
          <p className="mt-4 rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-600">{vi.result.signedNext}</p>
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.log.lostReason} *
              <select value={reason} onChange={(e) => { setReason(e.target.value); setError('') }} className={`${field} min-h-10`}>
                <option value="" disabled>—</option>
                {LOST_REASONS.map((r) => <option key={r} value={r}>{vi.lostReason[r]}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.result.note}
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} placeholder={vi.result.notePlaceholder} className={`${field} resize-y py-2`} />
            </label>
          </div>
        )}
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" className="min-h-10 px-4" onClick={() => onOpenChange(false)}>{vi.form.cancel}</Button>
          <Button type="button" disabled={pending} onClick={submit} className="min-h-10 bg-brand-600 px-4 text-white hover:bg-brand-700">
            {pending ? vi.form.saving : choice === 'signed' ? vi.result.next : vi.result.save}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
