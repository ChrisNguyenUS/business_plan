import Link from 'next/link'
import { MessagesSquare } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { chatInboxData } from '@/lib/crm/db'
import { currentMe, currentTeam } from '@/lib/auth/session'
import { agoParts, buildInbox, highlight, normalizeQuery, parseInboxParams, type InboxParams } from '@/lib/crm/chat-inbox'
import { chatUrl, senderLabel } from '@/lib/crm/chat'
import { memberLabel, nameOf, teamNames } from '@/lib/crm/team'
import { ChatInboxFilters, ChatInboxList, type InboxViewRow } from '@/components/chat/ChatInbox'
import { EmptyState } from '@/components/ui/empty-state'
import { vi } from '@/i18n/vi'

const c = vi.chatPage

function pageHref(p: InboxParams, page: number): string {
  const sp = new URLSearchParams()
  if (p.q) sp.set('q', p.q)
  if (p.status !== 'all') sp.set('status', p.status)
  if (p.staff) sp.set('staff', p.staff)
  if (p.channel) sp.set('channel', p.channel)
  if (page > 1) sp.set('page', String(page))
  return `/chat${sp.size ? `?${sp}` : ''}`
}

/** Step E1: every ChatbotX conversation, newest first, with status / owner / channel filters and keyword search. */
export default async function ChatPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const client = await createClient()
  // The conversations depend only on the search text, so they load alongside the user and the team.
  const q = normalizeQuery(typeof sp.q === 'string' ? sp.q : '')
  const [me, team, data] = await Promise.all([currentMe(), currentTeam(), chatInboxData(client, q)])
  const isAdmin = me?.role === 'admin'
  const params = parseInboxParams(sp, { isAdmin, meId: me?.id ?? null, teamIds: team.map((m) => m.id) })
  const now = new Date()
  const inbox = buildInbox(data.links, params, now, data.hits)
  const names = teamNames(team)
  const workspace = process.env.CHATBOTX_WORKSPACE_ID ?? process.env.NEXT_PUBLIC_CHATBOTX_WORKSPACE_ID
  const channels = [...new Set(data.links.map((l) => l.last?.channel).filter((x): x is string => !!x))].sort()
  const staffOptions = [
    { value: '', label: vi.overview.allStaff },
    ...(isAdmin ? team.map((m) => ({ value: m.id, label: memberLabel(m) })) : me ? [{ value: me.id, label: c.mineOnly }] : []),
  ]

  const rows: InboxViewRow[] = inbox.rows.map(({ link, status, hit }) => {
    const p = link.prospect
    const last = link.last
    const text = hit ? hit.body : last?.body ?? ''
    const snippet = hit || text ? highlight(text, hit ? params.q : null) : last?.hasAttachment ? [{ text: vi.chat.attachment, hit: false }] : null
    const shownAt = hit ? hit.sentAt : last?.sent_at
    const ago = shownAt ? agoParts(Math.max(0, now.getTime() - new Date(shownAt).getTime())) : null
    const agoText = ago ? c.ago(ago.unit === 'lessThanHour' ? vi.chat.lessThanHour : ago.unit === 'hours' ? vi.chat.hours(ago.n) : vi.chat.days(ago.n)) : null
    return {
      id: link.linkId, prospectId: p.id, name: p.full_name, phone: p.phone, stage: p.stage, owner: nameOf(names, p.owner_id), status,
      channel: last?.channel ?? null,
      who: last ? senderLabel(last, c.customer, names) : null,
      ago: agoText,
      snippet, fromHit: !!hit,
      url: chatUrl(workspace, last?.conversationId),
    }
  })

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{c.title}</h1>
        <p className="mt-0.5 text-sm text-neutral-500">{c.subtitle}</p>
      </div>
      <ChatInboxFilters params={params} staffOptions={staffOptions} channels={channels} />
      {data.failed && <p role="alert" className="rounded-[10px] bg-amber-50 p-3 text-sm text-amber-900">{c.loadFailed}</p>}
      {data.truncated && <p className="rounded-[10px] bg-amber-50 p-3 text-sm text-amber-900">{c.truncated}</p>}
      {data.hitsFailed && <p className="rounded-[10px] bg-amber-50 p-3 text-sm text-amber-900">{c.hitsFailed}</p>}
      {data.hitsTruncated && <p className="rounded-[10px] bg-amber-50 p-3 text-sm text-amber-900">{c.hitsTruncated}</p>}
      {rows.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white">
          <EmptyState icon={MessagesSquare} title={data.links.length === 0 && !data.failed ? c.emptyAll : c.empty} />
        </div>
      ) : (
        <>
          <p className="text-sm text-neutral-500">{c.count(inbox.total)}</p>
          <ChatInboxList rows={rows} />
          {inbox.pages > 1 && (
            <nav aria-label={c.pagination} className="flex items-center justify-between gap-3 text-sm">
              {inbox.page > 1 ? <Link href={pageHref(params, inbox.page - 1)} className="rounded-[10px] border border-neutral-200 bg-white px-4 py-2 font-medium hover:bg-neutral-50">{c.prev}</Link> : <span />}
              <span aria-current="page" className="text-neutral-500">{c.page(inbox.page, inbox.pages)}</span>
              {inbox.page < inbox.pages ? <Link href={pageHref(params, inbox.page + 1)} className="rounded-[10px] border border-neutral-200 bg-white px-4 py-2 font-medium hover:bg-neutral-50">{c.next}</Link> : <span />}
            </nav>
          )}
        </>
      )}
    </div>
  )
}
