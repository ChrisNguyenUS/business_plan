'use client'

import { useState, useTransition } from 'react'
import { unsignProspect } from '@/actions/prospects'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

/** Two taps on purpose: the first explains, the second does it. Admin only (server re-checks). */
export function UnsignButton({ prospectId }: { prospectId: string }) {
  const [confirming, setConfirming] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')

  if (!confirming) {
    return <button type="button" onClick={() => setConfirming(true)} className="min-h-11 px-2 text-sm underline">{vi.detail.unsign}</button>
  }
  return (
    <div className="flex w-full flex-col gap-2">
      <p className="text-xs">{vi.detail.unsignHelp}</p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError('')
              try {
                const r = await unsignProspect(prospectId)
                if (!r.ok) setError(r.error)
                else setConfirming(false)
              } catch (e) {
                setError(actionErrorMessage(e))
              }
            })
          }
          className="min-h-11 rounded-md bg-red-600 px-3 text-sm font-medium text-white"
        >
          {vi.detail.unsignConfirm}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className="min-h-11 px-3 text-sm">{vi.form.cancel}</button>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  )
}
