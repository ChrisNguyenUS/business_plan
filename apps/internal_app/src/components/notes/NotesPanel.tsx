'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { addNote, deleteNote } from '@/actions/notes'
import { formatNoteTime, type NoteRecord, type NoteRow } from '@/lib/notes/types'
import { parseNoteBody } from '@/lib/notes/validation'

/** Dated notes on a Case or Client, newest first; the old single notes text sits at the end. */
export function NotesPanel({
  record,
  notes,
  legacy,
  isAdmin,
}: {
  record: NoteRecord
  notes: NoteRow[]
  legacy: string | null
  isAdmin: boolean
}) {
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function call(action: () => Promise<{ ok: boolean; error?: string }>, onDone?: () => void) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await action()
        if (!result.ok) return setError(result.error ?? 'Could not save. Try again.')
        onDone?.()
      } catch (err) {
        unstable_rethrow(err)
        setError('Could not save. Try again.')
      }
    })
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = parseNoteBody(body)
    if (!parsed.ok) return setError(parsed.error)
    call(() => addNote(record, parsed.value), () => setBody(''))
  }

  return (
    <section aria-label="Notes" className="rounded-lg border border-line bg-background">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-medium text-fg">Notes</h2>
      <form onSubmit={submit} className="space-y-2 border-b border-line p-3">
        <textarea
          aria-label="Note"
          rows={2}
          value={body}
          placeholder="Add a note…"
          onChange={(event) => setBody(event.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-fg-tertiary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <div className="flex items-center justify-between gap-2">
          {error ? (
            <p role="alert" className="text-xs text-red-600">
              {error}
            </p>
          ) : (
            <span />
          )}
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? 'Saving…' : 'Add note'}
          </Button>
        </div>
      </form>
      {notes.length === 0 && !legacy ? (
        <p className="px-4 py-6 text-center text-sm text-fg-tertiary">No notes yet.</p>
      ) : (
        <ol className="divide-y divide-line-light">
          {notes.map((note) => (
            <li key={note.id} className="flex items-start gap-2 px-4 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap text-fg">{note.body}</p>
                <p className="mt-0.5 text-xs text-fg-tertiary">
                  {note.author_name ?? 'Someone'} · <time dateTime={note.created_at}>{formatNoteTime(note.created_at)}</time>
                </p>
              </div>
              {isAdmin && (
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Delete note" onClick={() => setConfirm(note.id)}>
                  <X aria-hidden />
                </Button>
              )}
            </li>
          ))}
          {legacy && (
            <li className="px-4 py-2.5 text-sm">
              <p className="text-xs font-medium text-fg-tertiary">Earlier notes</p>
              <p className="whitespace-pre-wrap text-fg-secondary">{legacy}</p>
            </li>
          )}
        </ol>
      )}
      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent title="Delete this note?">
          <p className="mb-3 text-fg-secondary">This can&apos;t be undone.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                const id = confirm
                setConfirm(null)
                if (id) call(() => deleteNote(id))
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
