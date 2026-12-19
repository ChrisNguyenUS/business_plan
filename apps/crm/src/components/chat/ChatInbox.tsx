import Link from 'next/link'
import { MessageCircleOff, MessageCircleReply, RotateCcw, Search } from 'lucide-react'
import { CustomerCell } from '@/components/prospects/CustomerCell'
import { OwnerCell } from '@/components/prospects/OwnerCell'
import { StagePill } from '@/components/prospects/StagePill'
import { ChatbotxLink } from './ChatbotxLink'
import { STATUS_FILTERS, type InboxParams, type InboxStatus, type Segment } from '@/lib/crm/chat-inbox'
import type { Stage } from '@/lib/crm/stages'
import { vi } from '@/i18n/vi'

const c = vi.chatPage
const field = 'h-10 w-full rounded-[10px] border border-neutral-200 bg-white px-3 text-sm text-neutral-800 outline-none hover:border-neutral-300 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15'

/** A GET form: the server page reads the same URL, so it works without JavaScript and the page is linkable. */
export function ChatInboxFilters({ params, staffOptions, channels }: { params: InboxParams; staffOptions: { value: string; label: string }[]; channels: string[] }) {
  return (
    <form method="get" action="/chat" className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-end">
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-neutral-600 md:min-w-64">
        {c.searchLabel}
        <span className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
          <input type="search" name="q" defaultValue={params.q ?? ''} maxLength={100} placeholder={c.searchPlaceholder} className={`${field} pl-9`} />
        </span>
      </label>
      <label className="flex flex-col gap-1 text-xs text-neutral-600 md:w-48">
        {c.statusLabel}
        <select name="status" defaultValue={params.status} className={field}>
          {STATUS_FILTERS.map((s) => <option key={s} value={s}>{c.status[s]}</option>)}
        </select>
      </label>
      {staffOptions.length > 1 && (
        <label className="flex flex-col gap-1 text-xs text-neutral-600 md:w-48">
          {c.staffLabel}
          <select name="staff" defaultValue={params.staff} className={field}>
            {staffOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      )}
      {channels.length > 1 && (
        <label className="flex flex-col gap-1 text-xs text-neutral-600 md:w-40">
          {c.channelLabel}
          <select name="channel" defaultValue={params.channel} className={field}>
            <option value="">{c.allChannels}</option>
            {channels.map((ch) => <option key={ch} value={ch}>{vi.chat.channel[ch] ?? ch}</option>)}
          </select>
        </label>
      )}
      <div className="flex gap-2">
        <button type="submit" className="h-10 rounded-[10px] bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">{c.apply}</button>
        <Link href="/chat" className="flex h-10 items-center rounded-[10px] border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50">{c.reset}</Link>
      </div>
    </form>
  )
}

const STATUS_STYLE: Record<Exclude<InboxStatus, 'none'>, { cls: string; Icon: typeof RotateCcw }> = {
  needs_reply: { cls: 'bg-red-50 text-red-700', Icon: MessageCircleReply },
  silent: { cls: 'bg-amber-50 text-amber-800', Icon: MessageCircleOff },
  lost_returned: { cls: 'bg-sky-50 text-sky-700', Icon: RotateCcw },
}

export type InboxViewRow = {
  id: string
  prospectId: string
  name: string
  phone: string | null
  stage: Stage
  owner: string | null
  status: InboxStatus
  channel: string | null
  /** "Khách" / staff name / "Bot" and the time, already worded. */
  who: string | null
  ago: string | null
  /** Plain-text pieces: the matching ones are wrapped in <mark>. Never HTML. */
  snippet: Segment[] | null
  fromHit: boolean
  url: string | null
}

export function ChatInboxList({ rows }: { rows: InboxViewRow[] }) {
  return (
    <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white">
      {rows.map((r) => {
        const st = r.status === 'none' ? null : STATUS_STYLE[r.status]
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="w-full min-w-0 md:w-64 md:shrink-0"><CustomerCell id={r.prospectId} name={r.name} phone={r.phone} /></div>
            <div className="min-w-0 flex-1 basis-56 text-sm">
              {r.snippet ? (
                <p className="truncate text-neutral-700">
                  {r.fromHit ? <span className="text-xs text-neutral-500">{c.matchedMessage} </span> : r.who && <span className="font-medium text-neutral-900">{r.who}: </span>}
                  {r.snippet.map((s, i) => (s.hit ? <mark key={i} className="rounded bg-yellow-200 px-0.5 text-neutral-900">{s.text}</mark> : <span key={i}>{s.text}</span>))}
                </p>
              ) : (
                <p className="text-neutral-400">{c.noMessages}</p>
              )}
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-neutral-500">
                {r.channel && <span>{vi.chat.channel[r.channel] ?? r.channel}</span>}
                {r.ago && <span>{r.ago}</span>}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {st && (
                <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ${st.cls}`}>
                  <st.Icon className="size-3.5" aria-hidden /> {c.status[r.status as Exclude<InboxStatus, 'none'>]}
                </span>
              )}
              <StagePill stage={r.stage} />
            </div>
            <div className="hidden w-36 shrink-0 text-sm md:block"><OwnerCell name={r.owner} /></div>
            <div className="ml-auto"><ChatbotxLink url={r.url} name={r.name} /></div>
          </li>
        )
      })}
    </ul>
  )
}
