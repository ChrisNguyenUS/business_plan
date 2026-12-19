import { AlertCircle, Bot, Paperclip } from 'lucide-react'
import { ChatbotxLink } from './ChatbotxLink'
import { ChatComposer } from './ChatComposer'
import { chatUrl, groupThread, senderLabel, sendWindow } from '@/lib/crm/chat'
import { formatTime } from '@/lib/crm/tz'
import type { ChatMessage } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const safeUrl = (u: string | undefined) => (u && /^https?:\/\//i.test(u) ? u : null)

function attachmentLabel(type: string | undefined): string {
  if (type === 'image' || type === 'gif') return vi.chat.image
  if (type === 'video') return vi.chat.video
  if (type === 'audio') return vi.chat.audio
  return vi.chat.attachment
}

function Bubble({ m, who, tz }: { m: ChatMessage; who: string; tz: string }) {
  const mine = m.sender_type !== 'contact'
  const bot = m.sender_type === 'bot' || m.sender_type === 'system'
  const failed = !!m.delivery_failed_at
  const files = (m.attachments ?? []).filter((a) => safeUrl(a.url))
  return (
    <li className={`flex flex-col gap-0.5 ${mine ? 'items-end' : 'items-start'}`}>
      <span className="flex items-center gap-1 px-1 text-xs text-neutral-500">
        {bot && <Bot className="size-3" aria-hidden />} {who}
      </span>
      <div className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
        failed ? 'bg-neutral-100 text-neutral-500 ring-1 ring-red-200' : !mine ? 'bg-neutral-100 text-neutral-900' : bot ? 'bg-neutral-50 text-neutral-500 ring-1 ring-neutral-200' : 'bg-brand-600 text-white'
      }`}>
        {m.body}
        {files.map((a, i) => (
          <a key={i} href={safeUrl(a.url)!} target="_blank" rel="noopener noreferrer" className="mt-1 flex items-center gap-1 underline">
            <Paperclip className="size-3.5" aria-hidden /> {attachmentLabel(a.type)}
          </a>
        ))}
      </div>
      {failed && (
        <span className="flex items-center gap-1 px-1 text-xs font-medium text-red-600">
          <AlertCircle className="size-3.5" aria-hidden /> {vi.chat.sendFailed}
        </span>
      )}
      <span className="px-1 text-[11px] tabular-nums text-neutral-400">{formatTime(m.sent_at, tz)}</span>
    </li>
  )
}

/** Read-only chat history of a customer, one block per conversation (newest first); newest message at the bottom of each. */
export function MessagesCard({ prospectId, messages, customerName, names, tz, workspaceId, readOnly = false }: { prospectId: string; messages: ChatMessage[]; customerName: string; names: Record<string, string>; tz: string; workspaceId: string | undefined; readOnly?: boolean }) {
  const conversations = groupThread(messages, tz)
  const now = new Date()
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-neutral-900">{vi.chat.messagesTitle}</h2>
      {conversations.length === 0 && <p className="text-sm text-neutral-500">{vi.chat.empty}</p>}
      {conversations.map((c, i) => (
        <div key={c.conversationId} className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-neutral-600">{vi.chat.channel[c.channel] ?? c.channel}</span>
            <ChatbotxLink url={chatUrl(workspaceId, c.conversationId)} name={customerName} />
          </div>
          {/* flex-col-reverse: the box opens scrolled to the newest message */}
          <div tabIndex={0} role="log" aria-label={vi.chat.threadLabel} className="flex max-h-96 flex-col-reverse overflow-y-auto rounded-lg bg-white">
            <div className="flex flex-col gap-3 py-1">
              {c.days.map((d) => (
                <div key={d.label} className="flex flex-col gap-2">
                  <p className="text-center text-xs text-neutral-400">{d.label}</p>
                  <ul className="flex flex-col gap-2">
                    {d.messages.map((m) => <Bubble key={m.id} m={m} who={senderLabel(m, customerName, names)} tz={tz} />)}
                  </ul>
                </div>
              ))}
            </div>
          </div>
          {i === 0 && !readOnly && (() => {
            const w = sendWindow(messages.filter((m) => m.external_conversation_id === c.conversationId), now)
            return <ChatComposer prospectId={prospectId} conversationId={c.conversationId} open={w.open} humanTagged={w.humanTagged} />
          })()}
        </div>
      ))}
    </section>
  )
}
