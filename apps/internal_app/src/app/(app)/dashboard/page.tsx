import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { LayoutDashboard, BadgeCheck, CircleAlert, CircleCheckBig, FolderOpen, FolderPlus, Plus, TrendingUp, TriangleAlert, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { getCrossSellOpportunities } from '@/actions/crossSell'
import CrossSellCard from '@/components/dashboard/CrossSellCard'
import UscisStatusAlertsPanel from '@/components/dashboard/UscisStatusAlertsPanel'
import RecentCasesTable from '@/components/dashboard/RecentCasesTable'
import { MyTasks } from '@/components/tasks/MyTasks'
import { listMyOpenTasks } from '@/lib/tasks/tasks-db'
import { todayInTexas } from '@/lib/tasks/dates'
import { getT } from '@/i18n/server'

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const { add } = await searchParams
  const t = await getT()
  const d = t.dashboard
  const supabase = await createClient()

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()

  const todayStart = new Date(new Date().setHours(0, 0, 0, 0)).toISOString()
  const yesterdayStart = new Date(new Date().setHours(0, 0, 0, 0) - 86400000).toISOString()

  const [
    { count: clientCount },
    { count: activeCases },
    { data: recentCases },
    { data: rfeCases },
    { count: completedMTD },
    { count: alertsToday },
    { count: alertsYesterday },
  ] = await Promise.all([
    supabase.from('clients').select('*', { count: 'exact', head: true }),
    supabase.from('cases').select('*', { count: 'exact', head: true })
      .not('status', 'in', '(approved,denied)'),
    supabase.from('cases')
      .select(`
        id, status, created_at,
        primary_client:clients!cases_primary_client_id_fkey(first_name, last_name, id),
        case_forms(form_type)
      `)
      .not('status', 'in', '(approved,denied)')
      .order('created_at', { ascending: false })
      .limit(5),
    supabase.from('cases')
      .select(`
        id, created_at, status,
        primary_client:clients!cases_primary_client_id_fkey(first_name, last_name, id)
      `)
      .in('status', ['rfe_issued', 'denied', 'interview_scheduled'])
      .order('created_at', { ascending: false })
      .limit(5),
    supabase.from('cases').select('*', { count: 'exact', head: true })
      .eq('status', 'approved')
      .gte('created_at', monthStart),
    supabase.from('cases').select('*', { count: 'exact', head: true })
      .in('status', ['rfe_issued', 'denied', 'interview_scheduled'])
      .gte('updated_at', todayStart),
    supabase.from('cases').select('*', { count: 'exact', head: true })
      .in('status', ['rfe_issued', 'denied', 'interview_scheduled'])
      .gte('updated_at', yesterdayStart)
      .lt('updated_at', todayStart),
  ])

  const crossSellOpportunities = await getCrossSellOpportunities()
  const myTasks = await listMyOpenTasks(supabase).catch((error: unknown) => {
    console.error('[dashboard] tasks failed', error)
    return []
  })
  const today = todayInTexas(new Date())

  return (
    <>
      <PageHeader
        icon={LayoutDashboard}
        title={t.nav.dashboard}
        navLabel={t.shell.breadcrumb}
        actions={
          <>
            <Button asChild variant="ghost" size="sm">
              <Link href="/tracker">{d.viewTracker}</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/cases/new">
                <FolderPlus aria-hidden />
                {d.newCase}
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/clients/new">
                <Plus aria-hidden />
                {d.newClient}
              </Link>
            </Button>
          </>
        }
      />
    <div className="space-y-6">
      {/* Summary Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Active Cases */}
        <Link href="/cases?status=active" className="bg-background p-4 rounded-lg border border-line group hover:border-line-strong transition-colors flex justify-between items-start no-underline cursor-pointer">
          <div>
            <p className="text-xs text-fg-tertiary mb-1">{d.activeCases}</p>
            <h3 className="text-2xl font-semibold tabular-nums text-brand">{activeCases ?? 0}</h3>
            <p className="text-xs text-fg-tertiary mt-1.5 flex items-center gap-1">
              <TrendingUp className="size-3.5 text-green-500" aria-hidden /> {d.tracked}
            </p>
          </div>
          <div className="bg-brand-soft p-2 rounded-lg">
            <FolderOpen className="size-4 text-brand" aria-hidden />
          </div>
        </Link>

        {/* Total Clients */}
        <Link href="/clients" className="bg-background p-4 rounded-lg border border-line group hover:border-line-strong transition-colors flex justify-between items-start no-underline cursor-pointer">
          <div>
            <p className="text-xs text-fg-tertiary mb-1">{d.totalClients}</p>
            <h3 className="text-2xl font-semibold tabular-nums text-amber-600">{clientCount ?? 0}</h3>
            <p className="text-xs text-fg-tertiary mt-1.5 flex items-center gap-1">
              <Users className="size-3.5 text-amber-500" aria-hidden /> {d.databaseSize}
            </p>
          </div>
          <div className="bg-amber-50 p-2 rounded-lg">
            <Users className="size-4 text-amber-600" aria-hidden />
          </div>
        </Link>

        {/* USCIS Alerts */}
        <Link href="/tracker" className="bg-background p-4 rounded-lg border border-line group hover:border-line-strong transition-colors flex justify-between items-start no-underline cursor-pointer">
          <div>
            <p className="text-xs text-fg-tertiary mb-1">{d.uscisAlerts}</p>
            <h3 className="text-2xl font-semibold tabular-nums text-destructive">{rfeCases?.length ?? 0}</h3>
            <p className="text-xs text-fg-tertiary mt-1.5 flex items-center gap-1">
              <CircleAlert className="size-3.5 text-destructive" aria-hidden />
              {(alertsToday ?? 0) > 0
                ? d.newToday(alertsToday ?? 0, alertsYesterday ?? 0)
                : d.noNewToday}
            </p>
          </div>
          <div className="bg-danger-soft p-2 rounded-lg">
            <TriangleAlert className="size-4 text-destructive" aria-hidden />
          </div>
        </Link>

        {/* Completed MTD */}
        <Link href="/cases?status=approved" className="bg-background p-4 rounded-lg border border-line group hover:border-line-strong transition-colors flex justify-between items-start no-underline cursor-pointer">
          <div>
            <p className="text-xs text-fg-tertiary mb-1">{d.completedMtd}</p>
            <h3 className="text-2xl font-semibold tabular-nums text-green-600">{completedMTD ?? 0}</h3>
            <p className="text-xs text-fg-tertiary mt-1.5 flex items-center gap-1">
              <CircleCheckBig className="size-3.5 text-green-500" aria-hidden /> {d.onTrack}
            </p>
          </div>
          <div className="bg-green-50 p-2 rounded-lg">
            <BadgeCheck className="size-4 text-green-600" aria-hidden />
          </div>
        </Link>
      </div>

      <MyTasks tasks={myTasks} today={today} focusAdd={add === 'task'} />

      <div className="grid grid-cols-12 gap-8 items-start">
        {/* Recent Cases Column */}
        <div className="col-span-12 lg:col-span-7 space-y-6">
          <div className="bg-background rounded-lg p-0 border border-line overflow-hidden">
            <div className="px-4 py-3 flex justify-between items-center border-b border-line">
              <h3 className="text-sm font-medium text-fg">{d.recentCases}</h3>
              <Link href="/cases" className="text-xs text-primary hover:underline">{d.viewAll}</Link>
            </div>
            <div className="overflow-x-auto">
              <RecentCasesTable cases={recentCases as any[] ?? []} />
            </div>
          </div>
        </div>

        {/* Alerts & Opportunities Column */}
        <div className="col-span-12 lg:col-span-5 space-y-8">
          
          {/* USCIS Alerts Card */}
          <UscisStatusAlertsPanel
            rfeCases={(rfeCases ?? []).map((c: any) => ({
              id: c.id,
              status: c.status,
              created_at: c.created_at,
              primary_client: c.primary_client as { first_name: string; last_name: string; id: string } | null,
            }))}
            dailyAlerts={[]}
          />

          {/* Cross-Sell Opportunities Card */}
          <CrossSellCard opportunities={crossSellOpportunities} />
          
        </div>
      </div>
    </div>
    </>
  )
}
