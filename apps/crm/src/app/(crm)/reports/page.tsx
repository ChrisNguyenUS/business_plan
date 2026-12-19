import { createClient } from '@/lib/supabase/server'
import { DEFAULT_TIMEZONE, reportMessages, reportsData } from '@/lib/crm/db'
import { currentMe, currentTeam } from '@/lib/auth/session'
import { parseRange } from '@/lib/crm/overview/range'
import { byOwner, bySource, closeSummary, funnel, lostReasons, outcomeStats, topicStats } from '@/lib/crm/reports/metrics'
import { chatReport } from '@/lib/crm/reports/chat-metrics'
import { memberLabel, teamNames } from '@/lib/crm/team'
import { OverviewFilters } from '@/components/overview/OverviewFilters'
import { ChatReportCard, FunnelCard, LostCard, OutcomesCard, OwnerTable, ReportKpis, SourceTable, TopicsCard } from '@/components/reports/ReportCards'
import { vi } from '@/i18n/vi'

/**
 * Phase 6 reports. Same filters as Tổng quan. Admin: everyone or one staff member.
 * Sales: the CRM-wide numbers RLS already shows them, or only their own.
 */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const client = await createClient()
  const [me, team] = await Promise.all([currentMe(), currentTeam()])
  const tz = me?.timezone ?? DEFAULT_TIMEZONE
  const range = parseRange(sp, new Date(), tz)
  const isAdmin = me?.role === 'admin'
  const wanted = typeof sp.staff === 'string' ? sp.staff : ''
  const scope = isAdmin ? (team.some((m) => m.id === wanted) ? wanted : null) : wanted === me?.id ? wanted : null

  const [data, msgs] = await Promise.all([reportsData(client, range.start, range.end), reportMessages(client, range.start, range.end)])
  const cohort = scope === null ? data.prospects : data.prospects.filter((p) => p.owner_id === scope)
  const ids = new Set(cohort.map((p) => p.id))
  const events = data.events.filter((e) => ids.has(e.prospect_id))
  const talks = scope === null ? data.interactions : data.interactions.filter((i) => i.author_id === scope)
  const chat = chatReport(msgs.rows, range.start, range.end, scope)
  const newFromChat = cohort.filter((p) => p.source === 'chatbotx').length
  const staffOptions = [
    { value: '', label: vi.overview.allStaff },
    ...(isAdmin ? team.map((m) => ({ value: m.id, label: memberLabel(m) })) : me ? [{ value: me.id, label: vi.overview.meOnly }] : []),
  ]

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{vi.reports.title}</h1>
          <p className="mt-0.5 text-sm text-neutral-500">{vi.reports.subtitle}</p>
        </div>
        <OverviewFilters basePath="/reports" key={`${range.key}-${range.from}-${range.to}`} range={range.key} from={range.from} to={range.to} staff={scope ?? ''} staffOptions={staffOptions} />
      </div>
      <p className="text-xs text-neutral-500">{vi.reports.cohortNote}</p>
      {data.truncated && <p className="rounded-[10px] bg-amber-50 p-3 text-sm text-amber-900">{vi.overview.truncated}</p>}

      <ReportKpis s={closeSummary(cohort, events)} />

      <div className="grid gap-4 md:gap-5 lg:grid-cols-2">
        <FunnelCard rows={funnel(cohort, events)} />
        <LostCard data={lostReasons(cohort)} />
      </div>

      <SourceTable rows={bySource(cohort)} from={range.from} to={range.to} />
      {scope === null && <OwnerTable rows={byOwner(cohort, team)} names={teamNames(team)} />}

      <ChatReportCard data={chat} newFromChat={newFromChat} names={teamNames(team)} scoped={scope !== null} failed={msgs.failed} truncated={msgs.truncated} />

      <div className="grid gap-4 md:gap-5 lg:grid-cols-2">
        <TopicsCard data={topicStats(talks)} />
        <OutcomesCard data={outcomeStats(talks)} />
      </div>
    </div>
  )
}
