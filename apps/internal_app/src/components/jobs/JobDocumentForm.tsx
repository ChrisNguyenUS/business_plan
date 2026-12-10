'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { addJobDocument, editJobDocument, recordJobDocumentFile } from '@/actions/job-documents'
import { uploadStaffFile } from '@/lib/eb3/document-upload'
import { jobStoragePath, type JobDocumentRequest } from '@/lib/jobs/documents'
import { createClient } from '@/lib/supabase/client'
import { ACCEPT } from '@/components/eb3/Eb3DocumentForm'
import { FIELD } from '@/components/eb3/Eb3DocumentReview'
import { useT, useErr } from '@/i18n/client'

export type JobDocumentFormMode = 'add' | 'send' | 'edit'

/** The browser uploads a staff file under jobs/<job>/<request>/ and the server records it. */
export function uploadJobFile(jobId: string, requestId: string, file: File) {
  return uploadStaffFile({ storage: createClient(), record: recordJobDocumentFile, pathFor: jobStoragePath }, jobId, requestId, file)
}

/** Ask the client for a document, send one to the client (with its file), or edit one. */
export function JobDocumentForm({
  jobId,
  mode,
  request,
  onDone,
}: {
  jobId: string
  mode: JobDocumentFormMode
  request?: JobDocumentRequest
  onDone: () => void
}) {
  const t = useT().eb3.documentForm
  const tr = useErr()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const toClient = mode === 'send' ? false : (request?.direction ?? 'to_client') === 'to_client'
  const key = request?.id ?? mode

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const file = data.get('file')
    setError(null)
    startTransition(async () => {
      try {
        if (mode === 'edit' && request) {
          const result = await editJobDocument(jobId, request.id, data)
          if (result.ok) onDone()
          else setError(tr(result.error))
          return
        }
        if (mode === 'send' && !(file instanceof File && file.size > 0)) {
          setError(t.chooseFile)
          return
        }
        const created = await addJobDocument(jobId, mode === 'send' ? 'from_manna' : 'to_client', data)
        if (!created.ok) {
          setError(tr(created.error))
          return
        }
        if (mode === 'send' && file instanceof File) {
          const uploaded = await uploadJobFile(jobId, created.value.id, file)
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
          <label htmlFor={`job-title-en-${key}`} className="text-xs text-fg-secondary">{t.nameEn}</label>
          <input id={`job-title-en-${key}`} name="title_en" defaultValue={request?.title_en ?? ''} className={FIELD} />
        </div>
        <div className="space-y-1">
          <label htmlFor={`job-title-vi-${key}`} className="text-xs text-fg-secondary">{t.nameVi}</label>
          <input id={`job-title-vi-${key}`} name="title_vi" defaultValue={request?.title_vi ?? ''} className={FIELD} />
        </div>
        {toClient && (
          <div className="space-y-1">
            <label htmlFor={`job-due-${key}`} className="text-xs text-fg-secondary">{t.dueDate}</label>
            <input id={`job-due-${key}`} name="due_on" type="date" defaultValue={request?.due_on ?? ''} className={FIELD} />
          </div>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor={`job-instructions-${key}`} className="text-xs text-fg-secondary">
          {toClient ? t.instructionsClient : t.messageClient}
        </label>
        <textarea id={`job-instructions-${key}`} name="instructions" rows={2} defaultValue={request?.instructions ?? ''} className={FIELD} />
      </div>
      {mode === 'send' && (
        <div className="space-y-1">
          <label htmlFor={`job-file-${key}`} className="text-xs text-fg-secondary">{t.file}</label>
          <input id={`job-file-${key}`} name="file" type="file" accept={ACCEPT} className="text-sm" />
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
