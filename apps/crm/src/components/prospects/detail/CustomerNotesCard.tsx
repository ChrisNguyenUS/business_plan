'use client'

import { useState, useTransition } from 'react'
import { History, Pencil } from 'lucide-react'
import { saveNotes } from '@/actions/activity'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { formatShort } from '@/lib/crm/tz'
import type { NoteRevision, Prospect, TeamMember } from '@/lib/crm/types'
import { memberName } from './FollowUpBlock'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

/** "Ghi chú khách hàng": edited in place; every earlier text is kept by the database (041). */
export function NotesCard({ prospect: p, revisions, team, readOnly }: { prospect: Prospect; revisions: NoteRevision[]; team: TeamMember[]; readOnly: boolean }) {
  const tz = useTimeZone()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(p.notes ?? '')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const dirty = draft.trim() !== (p.notes ?? '').trim()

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
    <section className="rounded-xl border border-neutral-200 bg-white p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{vi.notes.title}</h2>
        {!readOnly && !editing && (
          <button type="button" onClick={() => { setDraft(p.notes ?? ''); setEditing(true) }} className="flex min-h-9 items-center gap-1 px-1 text-sm text-brand-700 hover:text-brand-900">
            <Pencil className="size-3.5" aria-hidden /> {vi.notes.edit}
          </button>
        )}
      </div>

      {editing ? (
        <div className="flex flex-col gap-2">
          <textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={5}
            maxLength={10000}
            placeholder={vi.notes.placeholder}
            aria-label={vi.notes.title}
            className="w-full rounded-lg border border-neutral-200 p-3 text-base focus:border-brand-500 focus:outline-none"
          />
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className="min-h-9 px-3" onClick={() => { if (!dirty || window.confirm(vi.notes.unsaved)) setEditing(false) }}>{vi.notes.cancel}</Button>
            <Button type="button" disabled={pending || !dirty} onClick={save} className="min-h-9 bg-brand-600 px-4 text-white hover:bg-brand-700">{pending ? vi.form.saving : vi.notes.save}</Button>
          </div>
        </div>
      ) : p.notes ? (
        <p className="whitespace-pre-wrap text-sm">{p.notes}</p>
      ) : (
        <p className="text-sm text-neutral-500">{vi.notes.empty}</p>
      )}

      {(p.notes_updated_at || revisions.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs text-neutral-500">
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
    </section>
  )
}
