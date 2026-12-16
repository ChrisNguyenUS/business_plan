import Link from 'next/link'
import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getMe, getTeam, listProspects } from '@/lib/crm/db'
import { filterProspects, parseListFilters, sortByUrgency } from '@/lib/crm/list'
import { ProspectFilters } from '@/components/prospects/ProspectFilters'
import { ProspectList } from '@/components/prospects/ProspectList'
import { vi } from '@/i18n/vi'

export default async function ProspectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseListFilters(await searchParams)
  const client = await createClient()
  const [{ rows: all, truncated }, team, me] = await Promise.all([listProspects(client), getTeam(client), getMe(client)])
  const now = new Date()
  const rows = sortByUrgency(filterProspects(all, filters, now, me?.id ?? null, me?.timezone), now, me?.timezone)
  const names = Object.fromEntries(team.map((m) => [m.id, m.full_name]))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-neutral-900">{vi.list.title}</h1>
          <p className="text-sm text-neutral-500">{vi.list.subtitle}</p>
        </div>
        <Link href="/prospects/new" className="hidden min-h-11 items-center rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 md:flex">{vi.list.add}</Link>
      </div>
      {truncated && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{vi.list.truncated}</p>}
      <Suspense>
        <ProspectFilters team={team} />
      </Suspense>
      <ProspectList rows={rows} names={names} nowIso={now.toISOString()} />
    </div>
  )
}
