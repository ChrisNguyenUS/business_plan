'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { deleteProspect } from '@/actions/prospects'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

/** Two taps on purpose: the first explains, the second deletes. Admin only (server re-checks). */
export function DeleteProspectButton({ prospectId }: { prospectId: string }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')

  if (!confirming) {
    return <button type="button" onClick={() => setConfirming(true)} className="min-h-11 w-fit px-2 text-sm text-red-700 underline">{vi.detail.delete}</button>
  }
  return (
    <div className="flex w-full flex-col gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
      <p className="text-xs text-red-900">{vi.detail.deleteHelp}</p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError('')
              try {
                const r = await deleteProspect(prospectId)
                if (!r.ok) setError(r.error)
                else router.replace('/prospects')
              } catch (e) {
                setError(actionErrorMessage(e))
              }
            })
          }
          className="min-h-11 rounded-md bg-red-600 px-3 text-sm font-medium text-white disabled:opacity-60"
        >
          {vi.detail.deleteConfirm}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className="min-h-11 px-3 text-sm">{vi.form.cancel}</button>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  )
}
