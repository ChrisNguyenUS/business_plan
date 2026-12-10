'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { getReminderDraft, sendReminder } from '@/actions/document-reminders'
import type { ReminderKind, ReminderLanguage } from '@/lib/documents/reminder'
import type { ReminderDraft, ReminderLog, ReminderPanel } from '@/lib/documents/reminder-db'
import { useLang, useT, useErr } from '@/i18n/client'
import { formatDate } from '@/i18n/format'
import type { Lang } from '@/i18n/lang'
import { todayInTexas } from '@/lib/tasks/dates'

// The buttons name each template in its own language; only the confirm text follows the UI language.
const LANGUAGES: { value: ReminderLanguage; label: string }[] = [
  { value: 'vi', label: 'Tiếng Việt' },
  { value: 'en', label: 'English' },
]
const day = (iso: string, lang: Lang) => formatDate(todayInTexas(new Date(iso)), lang)

/** "Email client about documents": a pre-filled, fully editable reminder, plus what was sent before. */
export function DocumentReminder({ kind, id, panel }: { kind: ReminderKind; id: string; panel: ReminderPanel }) {
  const t = useT().documents.reminder
  const tr = useErr()
  const lang = useLang()
  const by = (r: ReminderLog) => r.author_name ?? t.someone
  const [open, setOpen] = useState(false)
  const [language, setLanguage] = useState<ReminderLanguage>('vi')
  const [draft, setDraft] = useState<ReminderDraft | null>(null)
  const [edited, setEdited] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const last = panel.reminders[0]

  function load(next: ReminderLanguage) {
    setError(null)
    startTransition(async () => {
      const result = await getReminderDraft(kind, id, next)
      startTransition(() => {
        if (!result.ok) {
          setError(tr(result.error))
          return
        }
        setLanguage(next)
        setDraft(result.value)
        setEdited(false)
      })
    })
  }

  function start() {
    setNotice(null)
    setDraft(null)
    setOpen(true)
    load('vi')
  }

  function switchTo(next: ReminderLanguage) {
    if (next === language || pending) return
    const name = t.languageNames[next]
    if (edited && !window.confirm(t.confirmReplace(name))) return
    load(next)
  }

  function edit(field: 'subject' | 'body', value: string) {
    if (!draft) return
    setDraft({ ...draft, [field]: value })
    setEdited(true)
  }

  function send() {
    if (!draft) return
    setError(null)
    startTransition(async () => {
      const result = await sendReminder(kind, id, { language, subject: draft.subject, body: draft.body })
      startTransition(() => {
        if (!result.ok) {
          setError(tr(result.error))
          return
        }
        setOpen(false)
        setNotice(t.sent(result.value.to))
      })
    })
  }

  const blank = !draft || !draft.subject.trim() || !draft.body.trim()

  return (
    <div className="flex flex-col items-end gap-1 text-right">
      <Button variant="ghost" size="sm" onClick={start} disabled={panel.problem !== null}>
        {t.emailClient}
      </Button>
      {panel.problem && <p className="text-xs text-fg-tertiary">{panel.problem}</p>}
      {last && (
        <p className="text-xs text-fg-tertiary">
          {t.last(day(last.created_at, lang), by(last), last.status === 'failed')}
        </p>
      )}
      {notice && (
        <p role="status" className="text-xs text-fg-secondary">
          {notice}
        </p>
      )}
      {panel.reminders.length > 0 && (
        <details className="w-full max-w-md text-left text-xs text-fg-tertiary">
          <summary className="cursor-pointer text-right">{t.history(panel.reminders.length)}</summary>
          <ul className="mt-1 space-y-1">
            {panel.reminders.map((r) => (
              <li key={r.id}>
                <details>
                  <summary className="cursor-pointer">
                    {day(r.created_at, lang)} · {by(r)} · {t.statuses[r.status] ?? r.status} · {r.subject}
                  </summary>
                  <p className="mt-1 text-fg-secondary">{t.to} {r.to_email}</p>
                  <p className="mt-1 whitespace-pre-line text-fg-secondary">{r.body}</p>
                  {r.error && <p className="mt-1 text-red-600">{r.error}</p>}
                </details>
              </li>
            ))}
          </ul>
        </details>
      )}

      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent title={t.emailClient} className="max-w-xl text-left">
          {!draft ? (
            error ? (
              <p role="alert" className="text-sm text-red-600">{error}</p>
            ) : (
              <p className="text-sm text-fg-tertiary">{t.preparing}</p>
            )
          ) : (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault()
                send()
              }}
            >
              <p className="text-sm text-fg-secondary">
                {t.toLine} <span className="text-fg">{draft.to}</span>
              </p>
              <div role="group" aria-label={t.language} className="flex gap-1">
                {LANGUAGES.map((l) => (
                  <Button
                    key={l.value}
                    type="button"
                    size="sm"
                    variant={language === l.value ? 'secondary' : 'ghost'}
                    aria-pressed={language === l.value}
                    onClick={() => switchTo(l.value)}
                    disabled={pending}
                  >
                    {l.label}
                  </Button>
                ))}
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-fg-secondary">{t.subject}</span>
                <Input value={draft.subject} maxLength={200} onChange={(e) => edit('subject', e.target.value)} />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-fg-secondary">{t.message}</span>
                <textarea
                  value={draft.body}
                  maxLength={10000}
                  rows={14}
                  onChange={(e) => edit('body', e.target.value)}
                  className="w-full rounded-md border border-line bg-background px-3 py-2 text-sm"
                />
              </label>
              <p className="text-xs text-fg-tertiary">{t.portalButton}</p>
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
                  {t.cancel}
                </Button>
                <Button type="submit" disabled={pending || blank}>
                  {pending ? t.working : t.send}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
