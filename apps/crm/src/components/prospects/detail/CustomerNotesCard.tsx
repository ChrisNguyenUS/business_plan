// apps/crm/src/components/prospects/detail/CustomerNotesCard.tsx
'use client'

import { useState, useTransition } from 'react'
import { History, NotebookPen } from 'lucide-react'
import { saveNotes } from '@/actions/activity'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { formatShort } from '@/lib/crm/tz'
import type { NoteRevision, Prospect, TeamMember } from '@/lib/crm/types'
import { memberName } from '../FollowUpBlock'
import { FormError, InlineEditActions, SectionCard, useUnsavedGuard } from './InlineEdit'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

/**
 * Section D — quick edit: the textarea opens inside the card. The only place
 * notes are shown on the page. Every earlier text is kept by the database (041).
 */
export function CustomerNotesCard({ prospect: p, revisions, team, readOnly }: { prospect: Prospect; revisions: NoteRevision[]; team: TeamMember[]; readOnly: boolean }) {
  const tz = useTimeZone()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(p.notes ?? '')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const dirty = editing && draft.trim() !== (p.notes ?? '').trim()
  useUnsavedGuard(dirty)

  function open() {
    setDraft(p.notes ?? '')
    setError('')
    setEditing(true)
  }

  function cancel() {
    if (dirty && !window.confirm(vi.notes.unsaved)) return
    setEditing(false)
  }

  function save() {
    setError('')
    startTransition(async () => {
      try {
        const r = await saveNotes(p.id, draft)
        if (!r.ok) return setError(r.error)
        setEditing(false)
        toast('success', vi.notes.saved)
      } catch (e) {
        setError(actionErrorMessage(e))
      }
    })
  }

  return (
    <SectionCard icon={NotebookPen} title={vi.notes.title} canEdit={!readOnly} editing={editing} onEdit={open} onClose={cancel}>
      {editing ? (
        <div onKeyDown={(e) => { if (e.key === 'Escape') cancel() }}>
          <textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={6}
            maxLength={10000}
            placeholder={vi.notes.placeholder}
            aria-label={vi.notes.title}
            className="w-full resize-y rounded-[10px] border border-neutral-200 p-3 text-sm leading-relaxed outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15"
          />
          <FormError message={error} />
          <InlineEditActions pending={pending} dirty={dirty} onCancel={cancel} onSave={save} saveLabel={vi.notes.save} />
        </div>
      ) : p.notes ? (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-neutral-800">{p.notes}</p>
      ) : (
        <p className="text-sm text-neutral-500">{vi.notes.empty}</p>
      )}

      {!editing && (p.notes_updated_at || revisions.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2.5 text-xs text-neutral-500">
          {p.notes_updated_at && <span>{vi.notes.updated(formatShort(p.notes_updated_at, tz), memberName(team, p.notes_updated_by ?? null))}</span>}
          {revisions.length > 0 && (
            <button type="button" onClick={() => setHistoryOpen(true)} className="flex min-h-8 items-center gap-1 hover:text-neutral-900">
              <History className="size-3.5" aria-hidden /> {vi.notes.history(revisions.length)}
            </button>
          )}
        </div>
      )}

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent title={vi.notes.historyTitle} className="max-h-[80dvh] max-w-lg overflow-y-auto">
          <ol className="flex flex-col gap-3">
            {revisions.map((r) => (
              <li key={r.id} className="rounded-lg border border-neutral-200 p-3">
                <p className="mb-1 text-xs text-neutral-500">{vi.notes.before(formatShort(r.edited_at, tz), memberName(team, r.edited_by))}</p>
                <p className="whitespace-pre-wrap text-sm">{r.notes ?? vi.notes.emptyText}</p>
              </li>
            ))}
          </ol>
        </DialogContent>
      </Dialog>
    </SectionCard>
  )
}
