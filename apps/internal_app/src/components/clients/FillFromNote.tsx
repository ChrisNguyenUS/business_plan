'use client'

import { useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { proposeClientFieldsFromNote } from '@/actions/ai'
import { CLIENT_AI_FIELDS } from '@/lib/ai/fields'
import { MAX_NOTE_CHARS } from '@/lib/ai/propose'
import type { ValidatedProposals } from '@/lib/ai/validate'
import { useT, useErr } from '@/i18n/client'

type Control = HTMLInputElement | HTMLSelectElement

function control(form: HTMLFormElement, name: string): Control | null {
  const el = form.elements.namedItem(name)
  return el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el : null
}

interface Props {
  formRef: RefObject<HTMLFormElement | null>
  /** Shows the "Outside the U.S." address fields (the country input only exists then). */
  onAbroad: (abroad: boolean) => void
}

export function FillFromNote({ formRef, onAbroad }: Props) {
  const t = useT().ai
  const tr = useErr()
  const fill = t.fill
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ValidatedProposals | null>(null)
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const [message, setMessage] = useState('')

  async function read() {
    const form = formRef.current
    if (!form) return
    setReading(true)
    setError('')
    const current: Record<string, string> = {}
    for (const f of CLIENT_AI_FIELDS) current[f.key] = control(form, f.key)?.value ?? ''
    try {
      const res = await proposeClientFieldsFromNote(note, current)
      if (!res.ok) {
        setError(tr(res.error))
        return
      }
      setResult(res.value)
      setChecked(Object.fromEntries(res.value.proposals.map((p) => [p.field, p.status === 'new'])))
    } catch {
      setError(fill.readFailed)
    } finally {
      setReading(false)
    }
  }

  function apply() {
    const form = formRef.current
    if (!form || !result) return
    const picked = result.proposals.filter((p) => checked[p.field])
    if (picked.some((p) => p.field === 'address_country')) {
      // The country input only renders once the form is in "abroad" mode.
      flushSync(() => onAbroad(true))
    }
    let filled = 0
    for (const p of picked) {
      const el = control(form, p.field)
      if (!el) continue
      el.value = p.value
      filled++
    }
    setMessage(fill.filled(filled))
    setOpen(false)
    setResult(null)
    setNote('')
  }

  const anyChecked = Object.values(checked).some(Boolean)

  return (
    <div className="flex items-center gap-3">
      <Button type="button" variant="outline" size="sm" onClick={() => { setMessage(''); setOpen(true) }}>
        <Sparkles className="size-3.5" aria-hidden />
        {fill.button}
      </Button>
      {message && <span className="text-xs text-fg-secondary">{message}</span>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={fill.button} className="max-w-xl">
          {!result ? (
            <div className="space-y-3">
              <label htmlFor="ai-note" className="block text-xs font-medium text-fg-secondary">
                {fill.noteLabel}
              </label>
              <textarea
                id="ai-note"
                value={note}
                maxLength={MAX_NOTE_CHARS}
                onChange={(e) => setNote(e.target.value)}
                rows={8}
                placeholder={fill.placeholder}
                className="w-full resize-none rounded-md border border-line bg-background px-2.5 py-2 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
              />
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-fg-tertiary">
                  {fill.counter(note.length, MAX_NOTE_CHARS)}
                </span>
                <Button type="button" size="sm" disabled={reading || note.trim() === ''} onClick={read}>
                  {reading ? fill.reading : fill.read}
                </Button>
              </div>
              {error && <p className="text-sm text-red-600">{error}</p>}
            </div>
          ) : (
            <div className="space-y-3">
              {result.proposals.length === 0 ? (
                <p className="text-sm text-fg-secondary">{fill.nothing}</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-fg-tertiary">
                      <th className="w-6" />
                      <th className="py-1 font-medium">{fill.field}</th>
                      <th className="py-1 font-medium">{fill.now}</th>
                      <th className="py-1 font-medium">{fill.fromNote}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.proposals.map((p) => (
                      <tr key={p.field} className="border-t border-line">
                        <td className="py-1.5">
                          <input
                            type="checkbox"
                            aria-label={t.fields[p.field] ?? p.label}
                            checked={Boolean(checked[p.field])}
                            onChange={(e) => setChecked((c) => ({ ...c, [p.field]: e.target.checked }))}
                            className="size-4 accent-brand"
                          />
                        </td>
                        <td className="py-1.5 text-fg-secondary">{t.fields[p.field] ?? p.label}</td>
                        <td className="py-1.5 text-fg-tertiary">{p.current || '—'}</td>
                        <td className="py-1.5 text-fg">
                          {p.value}{' '}
                          {p.status === 'check' && <Chip tone="amber">{fill.check}</Chip>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {result.unreadable.length > 0 && (
                <div className="text-xs text-fg-secondary">
                  <p className="font-medium">{fill.couldNotRead}</p>
                  <ul className="list-disc pl-4">
                    {result.unreadable.map((u) => (
                      <li key={u.field}>
                        {t.fields[u.field] ?? u.label}: “{u.raw}”
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setResult(null)}>
                  {fill.back}
                </Button>
                <Button type="button" size="sm" disabled={!anyChecked} onClick={apply}>
                  {fill.apply}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
