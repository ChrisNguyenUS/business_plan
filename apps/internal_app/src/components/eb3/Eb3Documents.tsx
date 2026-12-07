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
import { formatDate } from '@/lib/utils'
import { ACCEPT, Eb3DocumentForm, type DocumentFormMode } from './Eb3DocumentForm'
import { Eb3DocumentReview } from './Eb3DocumentReview'

type Panel = { kind: 'add' | 'send' } | { kind: 'edit' | 'review'; id: string } | null

function FileLine({ caseId, file }: { caseId: string; file: DocumentFile }) {
  const [error, setError] = useState<string | null>(null)
  async function open() {
    setError(null)
    const result = await openEb3DocumentFile(caseId, file.storage_path, false)
    if (result.ok) window.open(result.value, '_blank', 'noopener')
    else setError(result.error)
  }
  return (
    <li className="flex flex-wrap items-center gap-2 text-xs text-fg-tertiary">
      <button type="button" onClick={open} aria-label={`Open ${file.file_name}`} className="text-primary hover:underline">
        Open
      </button>
      <span>
        {file.file_name} · {formatBytes(file.size_bytes)} · {formatDate(file.created_at)} · {file.uploaded_by_staff ? 'by Manna' : 'by the client'}
      </span>
      {file.comment && <span className="italic">“{file.comment}”</span>}
      {error && <span role="alert" className="text-red-600">{error}</span>}
    </li>
  )
}

function UploadInput({ caseId, request }: { caseId: string; request: DocumentRequest }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  function change(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    startTransition(async () => {
      const result = await uploadStaffFile({ storage: createClient(), record: recordEb3DocumentFile }, caseId, request.id, file)
      if (!result.ok) setError(result.error)
    })
  }
  return (
    <span className="inline-flex items-center gap-2">
      <label className="cursor-pointer text-xs text-primary hover:underline">
        {pending ? 'Uploading…' : 'Upload'}
        <input type="file" accept={ACCEPT} className="sr-only" aria-label={`Upload a file for ${request.title_en}`} onChange={change} disabled={pending} />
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
      if (!result.ok) setMessage(result.error)
      else setMessage(result.value.added === 0 ? 'The standard checklist is already complete.' : `Added ${result.value.added} documents.`)
    })
  }

  function remove(request: DocumentRequest) {
    if (!window.confirm(`Delete “${request.title_en}”${request.files.length ? ' and its files' : ''}?`)) return
    setMessage(null)
    startTransition(async () => {
      const result = await removeEb3Document(caseId, request.id)
      if (!result.ok) setMessage(result.error)
    })
  }

  const form = (mode: DocumentFormMode, request?: DocumentRequest) => (
    <Eb3DocumentForm caseId={caseId} mode={mode} request={request} people={people} categories={categories} onDone={() => setPanel(null)} />
  )

  return (
    <section aria-label="Documents" className="rounded-lg border border-line bg-background">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-2.5">
        <div>
          <h2 className="text-sm font-medium text-fg">Documents</h2>
          <p className="text-xs text-fg-tertiary">The client will be able to see this. Internal notes stay here.</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" onClick={generate} disabled={pending}>Generate standard checklist</Button>
            <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'add' })}>Add document</Button>
            <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'send' })}>Send document to client</Button>
          </div>
          {reminder && <DocumentReminder kind="eb3" id={caseId} panel={reminder} />}
        </div>
      </div>
      {message && <p className="px-4 pt-2 text-sm text-fg-secondary" role="status">{message}</p>}
      {panel && (panel.kind === 'add' || panel.kind === 'send') && <div className="px-4 pt-3">{form(panel.kind)}</div>}
      {requests.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-fg-tertiary">No documents yet.</p>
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
                    r.direction === 'from_manna' ? 'Sent by Manna' : DOCUMENT_STATUS_LABELS[r.status],
                    r.direction === 'to_client' ? (r.required ? 'Required' : 'Optional') : null,
                    r.source === 'client' ? 'Added by the client' : null,
                    r.due_on ? `Due ${formatDate(r.due_on)}` : null,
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
                            <Button variant="ghost" size="sm" aria-label={`Review ${r.title_en}`} onClick={() => setPanel({ kind: 'review', id: r.id })}>
                              Review
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" aria-label={`Edit ${r.title_en}`} onClick={() => setPanel({ kind: 'edit', id: r.id })}>
                            Edit
                          </Button>
                          <UploadInput caseId={caseId} request={r} />
                          {canDelete && (
                            <Button variant="ghost" size="sm" aria-label={`Delete ${r.title_en}`} onClick={() => remove(r)} disabled={pending}>
                              Delete
                            </Button>
                          )}
                        </div>
                      </div>
                      {r.instructions && <p className="mt-1 whitespace-pre-line text-xs text-fg-secondary">Instructions: {r.instructions}</p>}
                      {r.review_note && <p className="mt-1 whitespace-pre-line text-xs text-fg-secondary">Note for the client: {r.review_note}</p>}
                      {r.internal_note && <p className="mt-1 whitespace-pre-line text-xs text-amber-700">Internal: {r.internal_note}</p>}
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
