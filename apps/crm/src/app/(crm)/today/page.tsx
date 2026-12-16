import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { DEFAULT_TIMEZONE, getMe, lastQuestions, listOpenFollowUps, listProspects } from '@/lib/crm/db'
import { buildToday, todayKpis } from '@/lib/crm/today'
import { formatDayLong } from '@/lib/crm/tz'
import { TodayBoard } from '@/components/prospects/TodayBoard'
import { TodayKpis } from '@/components/prospects/TodayKpis'
import { vi } from '@/i18n/vi'

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const { scope } = await searchParams
  const client = await createClient()
  const [{ rows: prospects, truncated }, questions, me, openTasks] = await Promise.all([listProspects(client), lastQuestions(client), getMe(client), listOpenFollowUps(client)])
  const tz = me?.timezone ?? DEFAULT_TIMEZONE
  const tasks = new Map(openTasks.map((t) => [t.prospect_id, t]))
  const mineOnly = scope === 'all' ? null : (me?.id ?? null)
  const now = new Date()
  const sections = buildToday(prospects, questions, now, mineOnly, { tz, tasks })
  const kpis = todayKpis(sections, prospects, mineOnly)
  const empty = sections.appointments.length + sections.unclaimed.length + sections.overdue.length + sections.due.length === 0

  const tab = (key: 'mine' | 'all', label: string) => (
    <Link
      href={key === 'all' ? '/today?scope=all' : '/today'}
      className={`flex min-h-11 items-center rounded-full px-4 text-sm ${(key === 'all') === (scope === 'all') ? 'bg-violet-600 text-white' : 'bg-white ring-1 ring-neutral-200'}`}
    >
      {label}
    </Link>
  )

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-neutral-900">{vi.today.title}</h1>
          <p className="text-sm text-neutral-500">{vi.today.subtitle(vi.timezone[tz])}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:flex-nowrap">
          <span className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-600 md:w-auto">{formatDayLong(now, tz)}</span>
          {tab('mine', vi.today.mine)}
          {tab('all', vi.today.all)}
        </div>
      </div>
      {truncated && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{vi.list.truncated}</p>}
      <TodayKpis kpis={kpis} />
      {empty ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-neutral-200 bg-white p-8 text-center">
          <p>{vi.today.empty}</p>
          <Link href="/prospects/new" className="flex min-h-11 items-center rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700">{vi.nav.add}</Link>
        </div>
      ) : (
        <TodayBoard key={scope ?? 'mine'} sections={sections} />
      )}
    </div>
  )
}
