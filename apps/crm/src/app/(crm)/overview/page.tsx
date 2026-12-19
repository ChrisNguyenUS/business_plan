import { createClient } from '@/lib/supabase/server'
import { DEFAULT_TIMEZONE, overviewData } from '@/lib/crm/db'
import { currentMe, currentTeam } from '@/lib/auth/session'
import { parseRange } from '@/lib/crm/overview/range'
import { attention, contactHealth, followHealth, growth, overviewKpis, performance, pipeline, recentActivity, sources } from '@/lib/crm/overview/metrics'
import { memberLabel, teamNames } from '@/lib/crm/team'
import { OverviewFilters } from '@/components/overview/OverviewFilters'
import { KpiCards } from '@/components/overview/KpiCards'
import { ContactHealthCard } from '@/components/overview/ContactHealthCard'
import { AttentionCard } from '@/components/overview/AttentionCard'
import { PipelineCard } from '@/components/overview/PipelineCard'
import { SourcesCard } from '@/components/overview/SourcesCard'
import { GrowthCard } from '@/components/overview/GrowthCard'
import { FollowHealth } from '@/components/overview/FollowHealth'
import { PerformanceTable } from '@/components/overview/PerformanceTable'
import { RecentActivity } from '@/components/overview/RecentActivity'
import { vi } from '@/i18n/vi'

/**
 * Admin: everyone, or one staff member. Sales: the same CRM-wide numbers RLS already shows them,
 * or only their own; the performance table shows only their own row.
 * Order: KPIs → cold-lead monitoring → pipeline / sources / trend → follow-ups → staff → activity.
 */
export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const client = await createClient()
  const [me, team] = await Promise.all([currentMe(), currentTeam()])
  const tz = me?.timezone ?? DEFAULT_TIMEZONE
  const now = new Date()
  const range = parseRange(sp, now, tz)
  const isAdmin = me?.role === 'admin'
  const wanted = typeof sp.staff === 'string' ? sp.staff : ''
  const scope = isAdmin ? (team.some((m) => m.id === wanted) ? wanted : null) : wanted === me?.id ? wanted : null

  const data = await overviewData(client, range.start, range.end, range.prevStart)
  const names = teamNames(team)
  const perfTeam = isAdmin ? team.filter((m) => scope === null || m.id === scope) : team.filter((m) => m.id === me?.id)
  const staffOptions = [
    { value: '', label: vi.overview.allStaff },
    ...(isAdmin ? team.map((m) => ({ value: m.id, label: memberLabel(m) })) : me ? [{ value: me.id, label: vi.overview.meOnly }] : []),
  ]
  const kpis = overviewKpis(data.prospects, range, scope, data.events, now, tz)
  const needs = attention(data.prospects, scope, now, tz)

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{vi.overview.title}</h1>
          <p className="mt-0.5 text-sm text-neutral-500">{vi.overview.subtitle}</p>
        </div>
        <OverviewFilters key={`${range.key}-${range.from}-${range.to}`} range={range.key} from={range.from} to={range.to} staff={scope ?? ''} staffOptions={staffOptions} />
      </div>
      {data.truncated && <p className="rounded-[10px] bg-amber-50 p-3 text-sm text-amber-900">{vi.overview.truncated}</p>}

      <KpiCards kpis={kpis} range={range} scope={scope} />

      <div className="grid gap-4 md:gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ContactHealthCard data={contactHealth(data.prospects, scope, now, tz)} scope={scope} />
        <AttentionCard stale={needs.stale} never={needs.never} names={names} scope={scope} />
      </div>

      <div className="grid gap-4 md:gap-5 lg:grid-cols-2 2xl:grid-cols-3">
        <PipelineCard data={pipeline(data.prospects, scope)} scope={scope} />
        <SourcesCard data={sources(data.prospects, range, scope)} range={range} scope={scope} />
        <div className="lg:col-span-2 2xl:col-span-1"><GrowthCard data={growth(data.prospects, range, scope, tz)} newCount={kpis.newCount} /></div>
      </div>

      <FollowHealth counts={followHealth(data.prospects, scope, now, tz)} scope={scope} />

      <div className="grid gap-4 md:gap-5">
        <PerformanceTable rows={performance(perfTeam, data.prospects, data.interactions, data.events, data.followUps, range, now, tz)} names={names} range={range} />
        <RecentActivity items={recentActivity(data.prospects, data.interactions, data.events, data.followUps, range, scope)} names={names} tz={tz} />
      </div>
    </div>
  )
}
