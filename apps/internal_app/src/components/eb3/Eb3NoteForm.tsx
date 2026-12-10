'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { addEb3Note } from '@/actions/eb3'
import { useT, useErr } from '@/i18n/client'

export function Eb3NoteForm({ caseId }: { caseId: string }) {
  const t = useT().eb3.note
  const tr = useErr()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setError(null)
    startTransition(async () => {
      try {
        const result = await addEb3Note(caseId, data)
        if (result.ok) form.reset()
        else setError(tr(result.error))
      } catch {
        setError(t.saveFailed)
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor={`eb3-note-${caseId}`} className="sr-only">{t.label}</label>
      <textarea
        id={`eb3-note-${caseId}`}
        name="body"
        rows={2}
        placeholder={t.placeholder}
        className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-fg-tertiary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-xs text-fg-secondary">
          <input type="checkbox" name="client_visible" className="size-3.5 accent-primary" />
          {t.visible}
        </label>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? t.saving : t.add}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </form>
  )
}
