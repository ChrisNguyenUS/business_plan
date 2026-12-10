'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { addEb3Document, editEb3Document, recordEb3DocumentFile, reviewEb3Document } from '@/actions/eb3-documents'
import { DOCUMENT_STATUS_LABELS, type DocumentCategory, type DocumentRequest, type DocumentStatus } from '@/lib/eb3/documents'
import { uploadStaffFile } from '@/lib/eb3/document-upload'
import { createClient } from '@/lib/supabase/client'
import { useT, useErr } from '@/i18n/client'
import { FIELD } from './Eb3DocumentReview'

export type DocumentFormMode = 'add' | 'send' | 'edit'

/** The form's simple status: Pending = required, Done = approved. Any other status is kept as it is. */
const SIMPLE_STATUS: Record<string, DocumentStatus> = { pending: 'required', done: 'approved' }
const simpleOf = (status: DocumentStatus) => (status === 'approved' ? 'done' : status === 'required' ? 'pending' : 'keep')
export const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png'

/** Add a requested document, send one to the client (with its file), or edit one. */
export function Eb3DocumentForm({
  caseId,
  mode,
  request,
  people,
  categories,
  onDone,
}: {
  caseId: string
  mode: DocumentFormMode
  request?: DocumentRequest
  people: { id: string | null; name: string }[]
  categories: DocumentCategory[]
  onDone: () => void
}) {
  const dict = useT()
  const tr = useErr()
  const t = dict.eb3.documentForm
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const toClient = mode === 'send' ? false : (request?.direction ?? 'to_client') === 'to_client'
  const offered = categories.filter((c) => !c.archived || c.id === request?.category_id)
  const key = request?.id ?? mode

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const file = data.get('file')
    setError(null)
    startTransition(async () => {
      try {
        if (mode === 'edit' && request) {
          const result = await editEb3Document(caseId, request.id, data)
          if (!result.ok) {
            setError(tr(result.error))
            return
          }
          // A changed status goes through the review action, keeping the existing notes.
          const next = SIMPLE_STATUS[String(data.get('status'))]
          if (next && next !== request.status) {
            const review = new FormData()
            review.set('status', next)
            review.set('review_note', request.review_note ?? '')
            review.set('internal_note', request.internal_note ?? '')
            const reviewed = await reviewEb3Document(caseId, request.id, review)
            if (!reviewed.ok) {
              setError(t.statusNotChanged(tr(reviewed.error)))
              return
            }
          }
          onDone()
          return
        }
        if (mode === 'send' && !(file instanceof File && file.size > 0)) {
          setError(t.chooseFile)
          return
        }
        const created = await addEb3Document(caseId, mode === 'send' ? 'from_manna' : 'to_client', data)
        if (!created.ok) {
          setError(tr(created.error))
          return
        }
        if (mode === 'send' && file instanceof File) {
          const uploaded = await uploadStaffFile({ storage: createClient(), record: recordEb3DocumentFile }, caseId, created.value.id, file)
          if (!uploaded.ok) {
            setError(t.fileNotSent(tr(uploaded.error)))
            return
          }
        }
        onDone()
      } catch {
        setError(t.saveFailed)
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-muted/40 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={`person-${key}`} className="text-xs text-fg-secondary">{t.person}</label>
          <select id={`person-${key}`} name="dependent_id" defaultValue={request?.dependent_id ?? ''} className={FIELD}>
            {people.map((p) => (
              <option key={p.id ?? 'principal'} value={p.id ?? ''}>{p.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`category-${key}`} className="text-xs text-fg-secondary">{t.category}</label>
          <select id={`category-${key}`} name="category_id" defaultValue={request?.category_id ?? offered[0]?.id} className={FIELD}>
            {offered.map((c) => (
              <option key={c.id} value={c.id}>{c.name_en}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`title-en-${key}`} className="text-xs text-fg-secondary">{t.nameEn}</label>
          <input id={`title-en-${key}`} name="title_en" defaultValue={request?.title_en ?? ''} className={FIELD} />
        </div>
        <div className="space-y-1">
          <label htmlFor={`title-vi-${key}`} className="text-xs text-fg-secondary">{t.nameVi}</label>
          <input id={`title-vi-${key}`} name="title_vi" defaultValue={request?.title_vi ?? ''} className={FIELD} />
        </div>
        {toClient && (
          <>
            <div className="space-y-1">
              <label htmlFor={`due-${key}`} className="text-xs text-fg-secondary">{t.dueDate}</label>
              <input id={`due-${key}`} name="due_on" type="date" defaultValue={request?.due_on ?? ''} className={FIELD} />
            </div>
            <label className="flex items-center gap-2 self-end text-sm text-fg">
              <input type="checkbox" name="required" defaultChecked={request?.required ?? true} /> {t.required}
            </label>
            <div className="space-y-1">
              <label htmlFor={`status-${key}`} className="text-xs text-fg-secondary">{t.status}</label>
              <select
                id={`status-${key}`}
                name="status"
                defaultValue={request ? simpleOf(request.status) : 'pending'}
                className={FIELD}
              >
                {request && simpleOf(request.status) === 'keep' && (
                  <option value="keep">{dict.statuses.documentStatus[request.status] ?? DOCUMENT_STATUS_LABELS[request.status]}</option>
                )}
                <option value="pending">{t.pending}</option>
                <option value="done">{t.done}</option>
              </select>
            </div>
          </>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor={`instructions-${key}`} className="text-xs text-fg-secondary">
          {toClient ? t.instructionsClient : t.messageClient}
        </label>
        <textarea id={`instructions-${key}`} name="instructions" rows={2} defaultValue={request?.instructions ?? ''} className={FIELD} />
      </div>
      {mode === 'send' && (
        <div className="space-y-1">
          <label htmlFor={`file-${key}`} className="text-xs text-fg-secondary">{t.file}</label>
          <input id={`file-${key}`} name="file" type="file" accept={ACCEPT} className="text-sm" />
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={pending}>{t.cancel}</Button>
        <Button type="submit" size="sm" disabled={pending}>{pending ? t.saving : mode === 'send' ? t.send : t.save}</Button>
      </div>
    </form>
  )
}
