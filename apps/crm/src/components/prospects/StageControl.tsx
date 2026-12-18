'use client'

import { useState, useTransition } from 'react'
import { changeStage } from '@/actions/prospects'
import { Button } from '@/components/ui/button'
import { StageFields, hasBadAppointment } from './StageFields'
import type { Prospect } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

export function StageControl({ prospect, onPickSigned }: { prospect: Prospect; onPickSigned: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  if (prospect.stage === 'signed') return <span className="rounded-full bg-charcoal px-3 py-1 text-sm font-medium text-white">{vi.stage.signed}</span>
  if (!open) {
    return (
      <Button type="button" variant="outline" onClick={() => { setError(''); setFieldErrors({}); setOpen(true) }} className="min-h-11 rounded-lg border-brand-200 px-4 text-brand-700 hover:bg-brand-50">
        {vi.stageControl.change}
      </Button>
    )
  }
  return (
    <form
      className="flex w-full flex-col gap-2 rounded-xl border border-neutral-200 bg-white p-3"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        if (hasBadAppointment(e.currentTarget)) {
          setFieldErrors({ appointment_at: vi.errors.badTime })
          return
        }
        startTransition(async () => {
          try {
            const r = await changeStage(prospect.id, form)
            if (!r.ok) {
              setError(r.error)
              setFieldErrors(r.fieldErrors ?? {})
              return
            }
            setOpen(false)
          } catch (e) {
            setError(actionErrorMessage(e))
          }
        })
      }}
    >
      <StageFields current={prospect.stage} allowKeep={false} onPickSigned={() => { setOpen(false); onPickSigned() }} errors={fieldErrors} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="min-h-11 flex-1 bg-brand-600 text-white hover:bg-brand-700">{vi.stageControl.save}</Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(false)}>{vi.form.cancel}</Button>
      </div>
    </form>
  )
}
