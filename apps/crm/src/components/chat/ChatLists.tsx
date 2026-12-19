'use client'

import { useState } from 'react'
import { MessageCircleReply, MessageCircleOff, RotateCcw } from 'lucide-react'
import { CustomerCell } from '@/components/prospects/CustomerCell'
import { OwnerCell } from '@/components/prospects/OwnerCell'
import { ChatbotxLink } from './ChatbotxLink'
import { vi } from '@/i18n/vi'

/** One row, already worded on the server (times, snippet, link), so nothing else travels to the browser. */
export type ChatViewRow = { id: string; name: string; phone: string | null; owner: string | null; time: string; snippet: string | null; url: string | null }
export type ChatViewSections = { needsReply: ChatViewRow[]; silent: ChatViewRow[]; lostReturned: ChatViewRow[] }

const SHOWN = 10
const SECTIONS = [
  { key: 'needsReply', title: vi.chat.needsReply, empty: vi.chat.needsReplyEmpty, Icon: MessageCircleReply, tone: 'text-red-600', border: 'border-red-200' },
  { key: 'silent', title: vi.chat.silent, empty: vi.chat.silentEmpty, Icon: MessageCircleOff, tone: 'text-amber-600', border: 'border-neutral-200' },
  { key: 'lostReturned', title: vi.chat.lostReturned, empty: '', Icon: RotateCcw, tone: 'text-sky-600', border: 'border-neutral-200' },
] as const

function Section({ title, empty, Icon, tone, border, rows }: { title: string; empty: string; Icon: typeof RotateCcw; tone: string; border: string; rows: ChatViewRow[] }) {
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, SHOWN)
  return (
    <section className={`rounded-xl border bg-white ${border}`}>
      <h2 className="flex items-center gap-2 border-b border-neutral-100 px-4 py-3 text-sm font-semibold text-neutral-900">
        <Icon className={`size-4 ${tone}`} aria-hidden /> {title}
        <span className="rounded-full bg-neutral-100 px-1.5 text-xs font-medium tabular-nums text-neutral-600">{rows.length}</span>
      </h2>
      {rows.length === 0 ? (
        <p className="px-4 py-5 text-sm text-neutral-500">{empty}</p>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {shown.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="w-full min-w-0 md:w-64 md:shrink-0"><CustomerCell id={r.id} name={r.name} phone={r.phone} /></div>
              <span className={`whitespace-nowrap text-sm font-medium ${tone}`}>{r.time}</span>
              {r.snippet && <p className="min-w-0 flex-1 basis-48 truncate text-sm text-neutral-600">{r.snippet}</p>}
              <div className="hidden w-36 shrink-0 text-sm md:block"><OwnerCell name={r.owner} /></div>
              <div className="ml-auto"><ChatbotxLink url={r.url} name={r.name} /></div>
            </li>
          ))}
        </ul>
      )}
      {rows.length > SHOWN && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="min-h-11 w-full border-t border-neutral-100 text-sm font-medium text-brand-700 hover:bg-brand-50">
          {all ? vi.chat.less : vi.chat.more(rows.length - SHOWN)}
        </button>
      )}
    </section>
  )
}

/** Three chat lists on Today: customers waiting for a reply, customers gone quiet, lost customers who wrote again (only when any). */
export function ChatLists({ sections }: { sections: ChatViewSections }) {
  return (
    <div className="flex flex-col gap-3">
      {SECTIONS.filter((s) => s.key !== 'lostReturned' || sections.lostReturned.length > 0).map(({ key, ...s }) => (
        <Section key={key} {...s} rows={sections[key]} />
      ))}
    </div>
  )
}
