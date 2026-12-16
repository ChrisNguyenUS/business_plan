'use client'

import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { ProspectCard } from './ProspectCard'
import { ProspectTable } from './ProspectTable'
import { followUpStatus } from '@/lib/followup/status'
import { searchProspects } from '@/lib/crm/list'
import type { Prospect } from '@/lib/crm/types'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { vi } from '@/i18n/vi'

/** Search runs here, in the browser. The text never reaches the URL or the server. */
export function ProspectList({ rows, names, nowIso }: { rows: Prospect[]; names: Record<string, string | null>; nowIso: string }) {
  const [q, setQ] = useState('')
  const tz = useTimeZone()
  const now = useMemo(() => new Date(nowIso), [nowIso])
  const shown = useMemo(() => searchProspects(rows, q), [rows, q])
  const nameMap = useMemo(() => new Map(Object.entries(names)), [names])

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={vi.list.search}
          aria-label={vi.list.search}
          autoComplete="off"
          className="min-h-11 w-full rounded-full border border-neutral-200 bg-white pl-9 pr-3 text-sm md:max-w-sm"
        />
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-neutral-200 bg-white p-6 text-center text-neutral-500">{vi.list.empty}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2 md:hidden">
            {shown.map((p) => (
              <ProspectCard key={p.id} prospect={p} follow={followUpStatus(p, now, tz)} lastQuestion={null} />
            ))}
          </ul>
          <ProspectTable rows={shown} names={nameMap} now={now} tz={tz} />
        </>
      )}
      <p className="text-sm text-neutral-500">{vi.list.shown(shown.length)}</p>
    </div>
  )
}
