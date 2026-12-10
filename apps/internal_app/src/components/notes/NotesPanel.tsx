'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { addNote, deleteNote } from '@/actions/notes'
import { useLang, useT, useErr } from '@/i18n/client'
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
  const dict = useT()
  const tr = useErr()
  const t = dict.notes
  const lang = useLang()
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function call(action: () => Promise<{ ok: boolean; error?: string }>, onDone?: () => void) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await action()
        if (!result.ok) return setError(result.error ? tr(result.error) : dict.common.saveFailed)
        onDone?.()
      } catch (err) {
        unstable_rethrow(err)
        setError(dict.common.saveFailed)
      }
    })
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = parseNoteBody(body)
    if (!parsed.ok) return setError(tr(parsed.error))
    call(() => addNote(record, parsed.value), () => setBody(''))
  }

  return (
    <section aria-label={t.title} className="rounded-lg border border-line bg-background">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-medium text-fg">{t.title}</h2>
      <form onSubmit={submit} className="space-y-2 border-b border-line p-3">
        <textarea
          aria-label={t.note}
          rows={2}
          value={body}
          placeholder={t.placeholder}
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
            {pending ? dict.common.saving : t.add}
          </Button>
        </div>
      </form>
      {notes.length === 0 && !legacy ? (
        <p className="px-4 py-6 text-center text-sm text-fg-tertiary">{t.empty}</p>
      ) : (
        <ol className="divide-y divide-line-light">
          {notes.map((note) => (
            <li key={note.id} className="flex items-start gap-2 px-4 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap text-fg">{note.body}</p>
                <p className="mt-0.5 text-xs text-fg-tertiary">
                  {note.author_name ?? t.someone} · <time dateTime={note.created_at}>{formatNoteTime(note.created_at, lang)}</time>
                </p>
              </div>
              {isAdmin && (
                <Button type="button" variant="ghost" size="icon-xs" aria-label={t.deleteNote} onClick={() => setConfirm(note.id)}>
                  <X aria-hidden />
                </Button>
              )}
            </li>
          ))}
          {legacy && (
            <li className="px-4 py-2.5 text-sm">
              <p className="text-xs font-medium text-fg-tertiary">{t.earlier}</p>
              <p className="whitespace-pre-wrap text-fg-secondary">{legacy}</p>
            </li>
          )}
        </ol>
      )}
      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent title={t.deleteTitle}>
          <p className="mb-3 text-fg-secondary">{t.cannotUndo}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(null)}>
              {dict.common.cancel}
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
              {dict.common.delete}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
