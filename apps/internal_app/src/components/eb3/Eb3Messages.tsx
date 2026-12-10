// apps/internal_app/src/components/eb3/Eb3Messages.tsx
'use client'

import { useRef, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { sendJobStaffMessage, sendStaffMessage } from '@/actions/eb3-messages'
import { useLang, useT, useErr } from '@/i18n/client'
import { dictionaryFor } from '@/i18n/dictionaries'
import type { Dictionary } from '@/i18n/dictionaries'
import type { Lang } from '@/i18n/lang'
import { MESSAGE_MAX, SKIP_NO_EMAIL, SKIP_UNREAD, type Eb3Message, type ThreadKind } from '@/lib/eb3/messages-db'

const AREA =
  'min-h-20 w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

const texasTime = (iso: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

/** What happened to the "new message" email for a staff message; null for client messages. */
export function emailLabel(
  m: Pick<Eb3Message, 'sender' | 'email_status' | 'email_error'>,
  t: Dictionary['eb3']['messages'] = dictionaryFor('en').eb3.messages
): string | null {
  if (m.sender !== 'staff') return null
  if (m.email_status === 'sent') return t.emailSent
  if (m.email_status === 'failed') return t.emailFailed(m.email_error ?? t.unknownError)
  if (m.email_status === 'skipped') {
    if (m.email_error === SKIP_NO_EMAIL) return t.noEmailOnFile
    if (m.email_error === SKIP_UNREAD) return t.noEmailUnread
    return t.noEmail(m.email_error ?? t.skipped)
  }
  return t.emailPending
}

export function Eb3Messages({ threadId, kind = 'eb3', clientName, messages }: { threadId: string; kind?: ThreadKind; clientName: string; messages: Eb3Message[] }) {
  const t = useT().eb3.messages
  const tr = useErr()
  const lang = useLang()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)
  const unread = messages.filter((m) => m.sender === 'client' && m.staff_read_at === null).length

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await (kind === 'job' ? sendJobStaffMessage(threadId, data) : sendStaffMessage(threadId, data))
        if (result.ok) formRef.current?.reset()
        else setError(tr(result.error))
      } catch {
        setError(t.sendFailed)
      }
    })
  }

  return (
    <section aria-label={t.title} className="rounded-lg border border-line bg-background">
      <div className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">{t.title}{unread > 0 ? t.newCount(unread) : ''}</h2>
      </div>
      {messages.length === 0 ? (
        <p className="px-4 py-4 text-sm text-fg-tertiary">{t.empty}</p>
      ) : (
        <ol aria-label={t.conversation} className="max-h-[28rem] space-y-3 overflow-y-auto px-4 py-3">
          {messages.map((m) => {
            const staff = m.sender === 'staff'
            return (
              <li key={m.id} className={`flex flex-col ${staff ? 'items-end' : 'items-start'}`}>
                <p className="mb-1 text-xs text-fg-tertiary">
                  {staff ? `${m.author_name ?? 'Manna'} · Manna` : `${clientName}${m.staff_read_at === null ? ` · ${t.new}` : ''}`}
                </p>
                <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${staff ? 'bg-primary text-primary-foreground' : 'border border-line bg-canvas text-fg'}`}>
                  {m.body}
                </p>
                <p className="mt-1 text-xs text-fg-tertiary">
                  {texasTime(m.created_at, lang)}
                  {staff ? ` · ${emailLabel(m, t)}${m.client_read_at ? ` · ${t.seenByClient}` : ''}` : ''}
                </p>
              </li>
            )
          })}
        </ol>
      )}
      {error && <p role="alert" className="px-4 text-sm text-red-600">{error}</p>}
      <form ref={formRef} onSubmit={submit} className="space-y-2 border-t border-line px-4 py-3">
        <label htmlFor={`message-${threadId}`} className="sr-only">{t.reply}</label>
        <textarea id={`message-${threadId}`} name="body" required maxLength={MESSAGE_MAX} placeholder={t.placeholder} className={AREA} />
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={pending}>{pending ? t.sending : t.send}</Button>
        </div>
      </form>
    </section>
  )
}
