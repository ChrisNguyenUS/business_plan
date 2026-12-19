import Link from 'next/link'
import { CalendarDays, PartyPopper } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { DEFAULT_TIMEZONE, latestChats, lastQuestions, listOpenFollowUps, listProspects } from '@/lib/crm/db'
import { currentMe, currentTeam } from '@/lib/auth/session'
import { buildToday, toListSections, todayKpis } from '@/lib/crm/today'
import { teamNames, nameOf } from '@/lib/crm/team'
import { chatLists, chatUrl, waitLabel, type ChatRow } from '@/lib/crm/chat'
import { ChatLists, type ChatViewRow } from '@/components/chat/ChatLists'
import { formatDayLong } from '@/lib/crm/tz'
import { TodayBoard } from '@/components/prospects/TodayBoard'
import { TodayKpis } from '@/components/prospects/TodayKpis'
import { EmptyState } from '@/components/ui/empty-state'
import { vi } from '@/i18n/vi'

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const { scope } = await searchParams
  const client = await createClient()
  const [{ rows: prospects, truncated }, questions, me, openTasks, team] = await Promise.all([
    listProspects(client), lastQuestions(client), currentMe(), listOpenFollowUps(client), currentTeam(),
  ])
  const tz = me?.timezone ?? DEFAULT_TIMEZONE
  const tasks = new Map(openTasks.map((t) => [t.prospect_id, t]))
  const mineOnly = scope === 'all' ? null : (me?.id ?? null)
  const now = new Date()
  const sections = buildToday(prospects, questions, now, mineOnly, { tz, tasks })
  const kpis = todayKpis(sections, prospects, mineOnly)
  const chat = chatLists(prospects, now, mineOnly, tasks)
  const latest = await latestChats(client, [...chat.needsReply, ...chat.silent, ...chat.lostReturned].map((r) => r.prospect.id))
  const names = teamNames(team)
  const chatCount = chat.needsReply.length + chat.silent.length + chat.lostReturned.length
  const workspace = process.env.CHATBOTX_WORKSPACE_ID ?? process.env.NEXT_PUBLIC_CHATBOTX_WORKSPACE_ID
  const view = (rows: ChatRow[], word: (t: string) => string, fromCustomer: boolean): ChatViewRow[] =>
    rows.map(({ prospect: p, ms }) => {
      const last = latest.get(p.id)
      // Waiting-for-reply rows show what the customer wrote, not a bot's auto-reply after it.
      const pick = fromCustomer ? last?.inbound : last?.last
      const text = pick?.body?.replace(/\s+/g, ' ').trim()
      return {
        id: p.id, name: p.full_name, phone: p.phone, owner: nameOf(names, tasks.get(p.id)?.assigned_to ?? p.owner_id), time: word(waitLabel(ms)),
        snippet: text ? (text.length > 80 ? `${text.slice(0, 80)}…` : text) : pick?.hasAttachment ? vi.chat.attachment : null,
        url: chatUrl(workspace, last?.conversationId),
      }
    })
  const chatView = { needsReply: view(chat.needsReply, vi.chat.waiting, true), silent: view(chat.silent, vi.chat.silentFor, false), lostReturned: view(chat.lostReturned, vi.chat.waiting, true) }

  const tab = (key: 'mine' | 'all', label: string) => {
    const on = (key === 'all') === (scope === 'all')
    return (
      <Link
        href={key === 'all' ? '/today?scope=all' : '/today'}
        aria-current={on ? 'page' : undefined}
        className={`flex min-h-9 items-center justify-center whitespace-nowrap rounded-lg px-3 md:px-4 text-sm font-medium transition-colors md:flex-none ${on ? 'bg-brand-600 text-white shadow-sm' : 'text-neutral-600 hover:text-neutral-900'}`}
      >
        {label}
      </Link>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{vi.today.title}</h1>
          <p className="mt-0.5 text-sm text-neutral-500">{vi.today.subtitle(vi.timezone[tz])}</p>
        </div>
        <div className="flex w-full items-center gap-2 md:w-auto">
          <span className="flex min-h-11 min-w-0 flex-1 items-center gap-2 whitespace-nowrap rounded-[10px] border border-neutral-200 bg-white px-3 text-sm text-neutral-700 md:flex-none">
            <CalendarDays className="size-4 text-neutral-400" aria-hidden /> {formatDayLong(now, tz)}
          </span>
          <nav aria-label={vi.today.title} className="flex min-h-11 shrink-0 items-center gap-1 rounded-[10px] border border-neutral-200 bg-white p-1">
            {tab('mine', vi.today.mine)}
            {tab('all', vi.today.all)}
          </nav>
        </div>
      </div>
      {truncated && <p className="rounded-[10px] bg-amber-50 p-3 text-sm text-amber-900">{vi.list.truncated}</p>}
      <ChatLists sections={chatView} />
      <Link href="/chat" className="-mt-2 self-start text-sm font-medium text-brand-700 hover:underline">{vi.chatPage.seeAll}</Link>
      <TodayKpis kpis={kpis} />
      {kpis.needsAction === 0 && chatCount > 0 ? null : kpis.needsAction === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white">
          <EmptyState icon={PartyPopper} title={vi.today.empty} action={{ href: '/prospects/new', label: vi.list.add }} />
        </div>
      ) : (
        <TodayBoard key={scope ?? 'mine'} sections={toListSections(sections)} names={names} nowIso={now.toISOString()} />
      )}
    </div>
  )
}
