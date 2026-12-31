import Link from 'next/link'
import { Suspense } from 'react'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { listProspectsWithCalls } from '@/lib/crm/db'
import { currentMe, currentTeam } from '@/lib/auth/session'
import { filterProspects, parseListFilters, toListProspect } from '@/lib/crm/list'
import { teamNames } from '@/lib/crm/team'
import { ProspectList } from '@/components/prospects/ProspectList'
import { vi } from '@/i18n/vi'

export default async function ProspectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const client = await createClient()
  const [{ rows: all, truncated }, team, me] = await Promise.all([listProspectsWithCalls(client), currentTeam(), currentMe()])
  // Sales staff land on their own customers; "Tất cả" in the owner filter (owner=all) shows everyone.
  const defaultOwner = me?.role === 'sales' ? 'me' : null
  const isAdmin = me?.role === 'admin'
  const parsed = parseListFilters(await searchParams, defaultOwner)
  // Service (055): staff always see EB-3 customers; only admin sees the service filter and every service.
  const filters = { ...parsed, service: isAdmin ? parsed.service : 'eb3' as const }
  const rows = filterProspects(all, filters, me?.id ?? null, me?.timezone).map(toListProspect)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{vi.list.title}</h1>
          <p className="mt-0.5 hidden text-sm text-neutral-500 md:block">{vi.list.subtitle}</p>
        </div>
        <Link href="/prospects/new" className="hidden min-h-11 items-center gap-2 rounded-[10px] bg-brand-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-brand-700 md:flex">
          <Plus className="size-4" aria-hidden /> {vi.list.add}
        </Link>
      </div>
      {truncated && <p className="rounded-[10px] bg-amber-50 p-3 text-sm text-amber-900">{vi.list.truncated}</p>}
      <Suspense>
        <ProspectList rows={rows} names={teamNames(team)} team={team} nowIso={new Date().toISOString()} initialFollow={filters.follow} defaultOwner={defaultOwner} isAdmin={isAdmin} />
      </Suspense>
    </div>
  )
}
