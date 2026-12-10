'use client'

import { useState, useTransition } from 'react'
import { DocumentReminder } from '@/components/documents/DocumentReminder'
import type { ReminderPanel } from '@/lib/documents/reminder-db'
import { Button } from '@/components/ui/button'
import {
  generateEb3Checklist,
  openEb3DocumentFile,
  recordEb3DocumentFile,
  removeEb3Document,
  reviewEb3Document,
} from '@/actions/eb3-documents'
import { DOCUMENT_STATUS_LABELS, formatBytes, type DocumentCategory, type DocumentFile, type DocumentRequest } from '@/lib/eb3/documents'
import { uploadStaffFile } from '@/lib/eb3/document-upload'
import type { Eb3Dependent } from '@/lib/eb3/types'
import { createClient } from '@/lib/supabase/client'
import { useLang, useT, useErr } from '@/i18n/client'
import { formatDate, toAppDate } from '@/i18n/format'
import { ACCEPT, Eb3DocumentForm, type DocumentFormMode } from './Eb3DocumentForm'
import { Eb3DocumentReview } from './Eb3DocumentReview'

type Panel = { kind: 'add' | 'send' } | { kind: 'edit' | 'review'; id: string } | null

function FileLine({ caseId, file }: { caseId: string; file: DocumentFile }) {
  const t = useT().eb3.documents
  const tr = useErr()
  const lang = useLang()
  const [error, setError] = useState<string | null>(null)
  async function open() {
    setError(null)
    const result = await openEb3DocumentFile(caseId, file.storage_path, false)
    if (result.ok) window.open(result.value, '_blank', 'noopener')
    else setError(tr(result.error))
  }
  return (
    <li className="flex flex-wrap items-center gap-2 text-xs text-fg-tertiary">
      <button type="button" onClick={open} aria-label={t.openNamed(file.file_name)} className="text-primary hover:underline">
        {t.open}
      </button>
      <span>
        {file.file_name} · {formatBytes(file.size_bytes)} · {formatDate(toAppDate(file.created_at), lang)} · {file.uploaded_by_staff ? t.byManna : t.byClient}
      </span>
      {file.comment && <span className="italic">“{file.comment}”</span>}
      {error && <span role="alert" className="text-red-600">{error}</span>}
    </li>
  )
}

function UploadInput({ caseId, request }: { caseId: string; request: DocumentRequest }) {
  const t = useT().eb3.documents
  const tr = useErr()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  function change(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    startTransition(async () => {
      const result = await uploadStaffFile({ storage: createClient(), record: recordEb3DocumentFile }, caseId, request.id, file)
      if (!result.ok) setError(tr(result.error))
    })
  }
  return (
    <span className="inline-flex items-center gap-2">
      <label className="cursor-pointer text-xs text-primary hover:underline">
        {pending ? t.uploading : t.upload}
        <input type="file" accept={ACCEPT} className="sr-only" aria-label={t.uploadFor(request.title_en)} onChange={change} disabled={pending} />
      </label>
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </span>
  )
}

/** Requests and versions per person; the client sees status, dates, names, instructions and the client note. */
export function Eb3Documents({
  caseId,
  principalName,
  dependents,
  requests,
  categories,
  isAdmin,
  reminder,
}: {
  caseId: string
  principalName: string
  dependents: Eb3Dependent[]
  requests: DocumentRequest[]
  categories: DocumentCategory[]
  isAdmin: boolean
  reminder?: ReminderPanel | null
}) {
  const dict = useT()
  const tr = useErr()
  const t = dict.eb3.documents
  const lang = useLang()
  const [panel, setPanel] = useState<Panel>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const people = [{ id: null as string | null, name: principalName }, ...dependents.map((d) => ({ id: d.id as string | null, name: d.full_name }))]
  const known = new Set(dependents.map((d) => d.id))
  const ownerOf = (r: DocumentRequest) => (r.dependent_id && known.has(r.dependent_id) ? r.dependent_id : null)
  const categoryName = new Map(categories.map((c) => [c.id, c.name_en]))

  function generate() {
    setMessage(null)
    startTransition(async () => {
      const result = await generateEb3Checklist(caseId)
      if (!result.ok) setMessage(tr(result.error))
      else setMessage(result.value.added === 0 ? t.checklistComplete : t.added(result.value.added))
    })
  }

  function remove(request: DocumentRequest) {
    if (!window.confirm(t.confirmDelete(request.title_en, request.files.length > 0))) return
    setMessage(null)
    startTransition(async () => {
      const result = await removeEb3Document(caseId, request.id)
      if (!result.ok) setMessage(tr(result.error))
    })
  }

  const form = (mode: DocumentFormMode, request?: DocumentRequest) => (
    <Eb3DocumentForm caseId={caseId} mode={mode} request={request} people={people} categories={categories} onDone={() => setPanel(null)} />
  )

  return (
    <section aria-label={t.title} className="rounded-lg border border-line bg-background">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-2.5">
        <div>
          <h2 className="text-sm font-medium text-fg">{t.title}</h2>
          <p className="text-xs text-fg-tertiary">{t.hint}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" onClick={generate} disabled={pending}>{t.generate}</Button>
            <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'add' })}>{t.add}</Button>
            <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'send' })}>{t.send}</Button>
          </div>
          {reminder && <DocumentReminder kind="eb3" id={caseId} panel={reminder} />}
        </div>
      </div>
      {message && <p className="px-4 pt-2 text-sm text-fg-secondary" role="status">{message}</p>}
      {panel && (panel.kind === 'add' || panel.kind === 'send') && <div className="px-4 pt-3">{form(panel.kind)}</div>}
      {requests.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-fg-tertiary">{t.empty}</p>
      ) : (
        people.map((person) => {
          const mine = requests.filter((r) => ownerOf(r) === person.id)
          if (mine.length === 0) return null
          return (
            <div key={person.id ?? 'principal'} className="border-b border-line-light px-4 py-3 last:border-b-0">
              <h3 className="text-xs font-medium uppercase tracking-wide text-fg-secondary">{person.name}</h3>
              <ul className="mt-2 space-y-3">
                {mine.map((r) => {
                  const meta = [
                    categoryName.get(r.category_id),
                    r.direction === 'from_manna' ? t.sentByManna : (dict.statuses.documentStatus[r.status] ?? DOCUMENT_STATUS_LABELS[r.status]),
                    r.direction === 'to_client' ? (r.required ? t.required : t.optional) : null,
                    r.source === 'client' ? t.addedByClient : null,
                    r.due_on ? t.due(formatDate(r.due_on, lang)) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  const canDelete = r.files.length === 0 || isAdmin
                  return (
                    <li key={r.id} className="text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-fg">{r.title_en}</p>
                          <p className="text-xs text-fg-tertiary">{meta}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {r.direction === 'to_client' && (
                            <Button variant="ghost" size="sm" aria-label={t.reviewNamed(r.title_en)} onClick={() => setPanel({ kind: 'review', id: r.id })}>
                              {t.review}
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" aria-label={t.editNamed(r.title_en)} onClick={() => setPanel({ kind: 'edit', id: r.id })}>
                            {t.edit}
                          </Button>
                          <UploadInput caseId={caseId} request={r} />
                          {canDelete && (
                            <Button variant="ghost" size="sm" aria-label={t.deleteNamed(r.title_en)} onClick={() => remove(r)} disabled={pending}>
                              {t.delete}
                            </Button>
                          )}
                        </div>
                      </div>
                      {r.instructions && <p className="mt-1 whitespace-pre-line text-xs text-fg-secondary">{t.instructions(r.instructions)}</p>}
                      {r.review_note && <p className="mt-1 whitespace-pre-line text-xs text-fg-secondary">{t.clientNoteLine(r.review_note)}</p>}
                      {r.internal_note && <p className="mt-1 whitespace-pre-line text-xs text-amber-700">{t.internalLine(r.internal_note)}</p>}
                      {r.files.length > 0 && (
                        <ul className="mt-1 space-y-0.5">
                          {r.files.map((f) => (
                            <FileLine key={f.id} caseId={caseId} file={f} />
                          ))}
                        </ul>
                      )}
                      {panel?.kind === 'review' && panel.id === r.id && (
                        <Eb3DocumentReview request={r} save={(data) => reviewEb3Document(caseId, r.id, data)} onDone={() => setPanel(null)} />
                      )}
                      {panel?.kind === 'edit' && panel.id === r.id && <div className="mt-3">{form('edit', r)}</div>}
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })
      )}
    </section>
  )
}
