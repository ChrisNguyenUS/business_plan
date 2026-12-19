'use client'

import { useRef, useState, useTransition } from 'react'
import { sendChatMessage } from '@/actions/chat'
import { Button } from '@/components/ui/button'
import { actionErrorMessage } from '@/lib/crm/action-error'
import { MAX_SEND } from '@/lib/crm/send'
import { vi } from '@/i18n/vi'

/** Meta Business Suite inbox (Messenger + Instagram of the Page last opened there). */
const META_INBOX_URL = 'https://business.facebook.com/latest/inbox/all'

/** Text box under the newest conversation. Enter = new line; the button sends. Clears on success. */
export function ChatComposer({ prospectId, conversationId, open, humanTagged }: { prospectId: string; conversationId: string; open: boolean; humanTagged: boolean }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [pending, startTransition] = useTransition()
  // One key per message: a retry of the same text reuses it, so ChatbotX never sends it twice.
  const key = useRef<string | null>(null)

  if (!open) {
    // Meta blocks API sends after 7 days, but a person can still reply from Meta's own inbox.
    return (
      <div className="flex flex-col items-start gap-2 rounded-lg bg-neutral-50 px-3 py-2">
        <p className="text-sm text-neutral-500">{vi.chat.send.windowClosed}</p>
        <Button asChild size="sm" variant="outline">
          <a href={META_INBOX_URL} target="_blank" rel="noopener noreferrer">{vi.chat.send.openInMeta}</a>
        </Button>
      </div>
    )
  }

  const empty = text.trim() === ''
  function send() {
    if (empty || pending) return
    setError('')
    setNote('')
    key.current ??= crypto.randomUUID()
    startTransition(async () => {
      try {
        const r = await sendChatMessage(prospectId, conversationId, text, key.current!)
        if (!r.ok) return setError(r.error)
        key.current = null
        setText('')
        if (!r.value.recorded) setNote(vi.chat.send.recordedLater)
      } catch (e) {
        setError(actionErrorMessage(e, vi.chat.send.unavailable))
      }
    })
  }

  return (
    <form className="flex flex-col gap-1.5" onSubmit={(e) => { e.preventDefault(); send() }}>
      <textarea
        aria-label={vi.chat.send.label}
        placeholder={vi.chat.send.placeholder}
        value={text}
        maxLength={MAX_SEND}
        rows={3}
        disabled={pending}
        onChange={(e) => { setText(e.target.value); key.current = null; setNote('') }}
        className="w-full resize-y rounded-lg border border-neutral-200 px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
      />
      {humanTagged && <p className="text-xs text-neutral-500">{vi.chat.send.humanTag}</p>}
      {note && <p role="status" className="text-xs text-neutral-500">{note}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] tabular-nums text-neutral-400">{vi.chat.send.count(text.length, MAX_SEND)}</span>
        <Button type="submit" size="sm" disabled={empty || pending}>{pending ? vi.chat.send.sending : vi.chat.send.button}</Button>
      </div>
    </form>
  )
}
