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
        setError(res.error)
        return
      }
      setResult(res.value)
      setChecked(Object.fromEntries(res.value.proposals.map((p) => [p.field, p.status === 'new'])))
    } catch {
      setError('Could not read the note right now. Try again, or fill the form by hand.')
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
    setMessage(`Filled ${filled} field${filled === 1 ? '' : 's'} — review and Save.`)
    setOpen(false)
    setResult(null)
    setNote('')
  }

  const anyChecked = Object.values(checked).some(Boolean)

  return (
    <div className="flex items-center gap-3">
      <Button type="button" variant="outline" size="sm" onClick={() => { setMessage(''); setOpen(true) }}>
        <Sparkles className="size-3.5" aria-hidden />
        Fill from note
      </Button>
      {message && <span className="text-xs text-fg-secondary">{message}</span>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Fill from note" className="max-w-xl">
          {!result ? (
            <div className="space-y-3">
              <label htmlFor="ai-note" className="block text-xs font-medium text-fg-secondary">
                Note
              </label>
              <textarea
                id="ai-note"
                value={note}
                maxLength={MAX_NOTE_CHARS}
                onChange={(e) => setNote(e.target.value)}
                rows={8}
                placeholder="Paste what the client told you (Vietnamese or English)..."
                className="w-full resize-none rounded-md border border-line bg-background px-2.5 py-2 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
              />
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-fg-tertiary">
                  {note.length}/{MAX_NOTE_CHARS} · SSN and passport numbers are never read
                </span>
                <Button type="button" size="sm" disabled={reading || note.trim() === ''} onClick={read}>
                  {reading ? 'Reading...' : 'Read note'}
                </Button>
              </div>
              {error && <p className="text-sm text-red-600">{error}</p>}
            </div>
          ) : (
            <div className="space-y-3">
              {result.proposals.length === 0 ? (
                <p className="text-sm text-fg-secondary">Nothing new found in the note.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-fg-tertiary">
                      <th className="w-6" />
                      <th className="py-1 font-medium">Field</th>
                      <th className="py-1 font-medium">Now</th>
                      <th className="py-1 font-medium">From note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.proposals.map((p) => (
                      <tr key={p.field} className="border-t border-line">
                        <td className="py-1.5">
                          <input
                            type="checkbox"
                            aria-label={p.label}
                            checked={Boolean(checked[p.field])}
                            onChange={(e) => setChecked((c) => ({ ...c, [p.field]: e.target.checked }))}
                            className="size-4 accent-brand"
                          />
                        </td>
                        <td className="py-1.5 text-fg-secondary">{p.label}</td>
                        <td className="py-1.5 text-fg-tertiary">{p.current || '—'}</td>
                        <td className="py-1.5 text-fg">
                          {p.value}{' '}
                          {p.status === 'check' && <Chip tone="amber">check</Chip>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {result.unreadable.length > 0 && (
                <div className="text-xs text-fg-secondary">
                  <p className="font-medium">Could not read:</p>
                  <ul className="list-disc pl-4">
                    {result.unreadable.map((u) => (
                      <li key={u.field}>
                        {u.label}: “{u.raw}”
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setResult(null)}>
                  Back
                </Button>
                <Button type="button" size="sm" disabled={!anyChecked} onClick={apply}>
                  Apply
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
