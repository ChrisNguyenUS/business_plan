// apps/internal_app/src/components/eb3/Eb3Messages.tsx
'use client'

import { useRef, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { sendJobStaffMessage, sendStaffMessage } from '@/actions/eb3-messages'
import { MESSAGE_MAX, SKIP_NO_EMAIL, SKIP_UNREAD, type Eb3Message, type ThreadKind } from '@/lib/eb3/messages-db'

const AREA =
  'min-h-20 w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

const texasTime = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

/** What happened to the "new message" email for a staff message; null for client messages. */
export function emailLabel(m: Pick<Eb3Message, 'sender' | 'email_status' | 'email_error'>): string | null {
  if (m.sender !== 'staff') return null
  if (m.email_status === 'sent') return 'Email sent'
  if (m.email_status === 'failed') return `Email failed: ${m.email_error ?? 'unknown error'}`
  if (m.email_status === 'skipped') {
    if (m.email_error === SKIP_NO_EMAIL) return 'No email on file'
    if (m.email_error === SKIP_UNREAD) return 'No email (client had unread messages)'
    return `No email: ${m.email_error ?? 'skipped'}`
  }
  return 'Email pending'
}

export function Eb3Messages({ threadId, kind = 'eb3', clientName, messages }: { threadId: string; kind?: ThreadKind; clientName: string; messages: Eb3Message[] }) {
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
        else setError(result.error)
      } catch {
        setError('Could not send. Try again.')
      }
    })
  }

  return (
    <section aria-label="Messages" className="rounded-lg border border-line bg-background">
      <div className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">Messages{unread > 0 ? ` (${unread} new)` : ''}</h2>
      </div>
      {messages.length === 0 ? (
        <p className="px-4 py-4 text-sm text-fg-tertiary">No messages yet. Write to the client below; they get an email that a message is waiting.</p>
      ) : (
        <ol aria-label="Conversation" className="max-h-[28rem] space-y-3 overflow-y-auto px-4 py-3">
          {messages.map((m) => {
            const staff = m.sender === 'staff'
            return (
              <li key={m.id} className={`flex flex-col ${staff ? 'items-end' : 'items-start'}`}>
                <p className="mb-1 text-xs text-fg-tertiary">
                  {staff ? `${m.author_name ?? 'Manna'} · Manna` : `${clientName}${m.staff_read_at === null ? ' · New' : ''}`}
                </p>
                <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${staff ? 'bg-primary text-primary-foreground' : 'border border-line bg-canvas text-fg'}`}>
                  {m.body}
                </p>
                <p className="mt-1 text-xs text-fg-tertiary">
                  {texasTime(m.created_at)}
                  {staff ? ` · ${emailLabel(m)}${m.client_read_at ? ' · Seen by client' : ''}` : ''}
                </p>
              </li>
            )
          })}
        </ol>
      )}
      {error && <p role="alert" className="px-4 text-sm text-red-600">{error}</p>}
      <form ref={formRef} onSubmit={submit} className="space-y-2 border-t border-line px-4 py-3">
        <label htmlFor={`message-${threadId}`} className="sr-only">Reply to the client</label>
        <textarea id={`message-${threadId}`} name="body" required maxLength={MESSAGE_MAX} placeholder="Write to the client (they will see this)" className={AREA} />
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={pending}>{pending ? 'Sending…' : 'Send'}</Button>
        </div>
      </form>
    </section>
  )
}
