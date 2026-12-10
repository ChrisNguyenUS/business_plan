'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import type { Result } from '@/lib/jobs/types'
import { useT, useErr } from '@/i18n/client'
import { DOCUMENT_STATUSES, DOCUMENT_STATUS_LABELS, type DocumentRequest } from '@/lib/eb3/documents'

export const FIELD =
  'w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

export function Eb3DocumentReview({
  request,
  save,
  onDone,
}: {
  request: Pick<DocumentRequest, 'id' | 'status' | 'review_note' | 'internal_note'>
  save: (formData: FormData) => Promise<Result<null>>
  onDone: () => void
}) {
  const dict = useT()
  const tr = useErr()
  const t = dict.eb3.documentReview
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const key = request.id

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await save(data)
        if (result.ok) onDone()
        else setError(tr(result.error))
      } catch {
        setError(t.saveFailed)
      }
    })
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3">
      <div className="space-y-1">
        <label htmlFor={`status-${key}`} className="text-xs text-fg-secondary">{t.status}</label>
        <select id={`status-${key}`} name="status" defaultValue={request.status} className={FIELD}>
          {DOCUMENT_STATUSES.map((s) => (
            <option key={s} value={s}>{dict.statuses.documentStatus[s] ?? DOCUMENT_STATUS_LABELS[s]}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={`review-${key}`} className="text-xs text-fg-secondary">{t.noteClient}</label>
        <textarea id={`review-${key}`} name="review_note" rows={3} defaultValue={request.review_note ?? ''} className={FIELD} />
      </div>
      <div className="space-y-1">
        <label htmlFor={`internal-${key}`} className="text-xs text-fg-secondary">{t.noteInternal}</label>
        <textarea id={`internal-${key}`} name="internal_note" rows={2} defaultValue={request.internal_note ?? ''} className={FIELD} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={pending}>{t.cancel}</Button>
        <Button type="submit" size="sm" disabled={pending}>{pending ? t.saving : t.save}</Button>
      </div>
    </form>
  )
}
