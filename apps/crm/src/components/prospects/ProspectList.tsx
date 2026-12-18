'use client'

import { useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ChevronLeft, ChevronRight, SearchX, Users } from 'lucide-react'
import { ProspectCard } from './ProspectCard'
import { ProspectFilters } from './ProspectFilters'
import { ProspectTable, type ListRow } from './ProspectTable'
import { FOLLOW_DOT } from '@/components/followup/FollowUpChip'
import { EmptyState } from '@/components/ui/empty-state'
import { FOLLOW_CATEGORIES, followUpView, type FollowFilter } from '@/lib/followup/view'
import { countByFollow, pageItems, searchProspects, sortByUrgency } from '@/lib/crm/list'
import { nameOf } from '@/lib/crm/team'
import type { TeamMember } from '@/lib/crm/types'
import type { ListProspect } from '@/lib/crm/list'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { vi } from '@/i18n/vi'

const PAGE_SIZES = [10, 20, 50] as const

/** Keep the chip in the address bar (shareable), without a server round trip. */
function writeFollowToUrl(follow: FollowFilter | null) {
  const url = new URL(window.location.href)
  url.searchParams.delete('color')
  if (follow) url.searchParams.set('follow', follow)
  else url.searchParams.delete('follow')
  window.history.replaceState(null, '', url)
}

/**
 * Rows arrive filtered by stage / source / owner (server). Here: search (never leaves the browser),
 * the follow-up chip with its counts, urgency order and pages.
 */
export function ProspectList({ rows, names, team, nowIso, initialFollow }: { rows: ListProspect[]; names: Record<string, string>; team: TeamMember[]; nowIso: string; initialFollow: FollowFilter | null }) {
  const tz = useTimeZone()
  const sp = useSearchParams()
  const urlFiltered = ['stage', 'source', 'owner', 'from'].some((k) => sp.get(k))
  const [q, setQ] = useState('')
  const [follow, setFollow] = useState<FollowFilter | null>(initialFollow)
  const [page, setPage] = useState(1)
  const [size, setSize] = useState<number>(20)

  const items: (ListRow & { category: ListRow['view']['category']; days: number | null })[] = useMemo(() => {
    const now = new Date(nowIso)
    return sortByUrgency(
      searchProspects(rows, q).map((p) => {
        const view = followUpView(p, now, tz)
        return { p, view, owner: nameOf(names, p.owner_id), category: view.category, days: view.follow.days }
      }),
    )
  }, [rows, q, nowIso, tz, names])
  const counts = useMemo(() => countByFollow(items.map((i) => i.category)), [items])
  const shown = follow ? items.filter((i) => i.category === follow) : items
  const pages = Math.max(1, Math.ceil(shown.length / size))
  const current = Math.min(page, pages)
  const from = (current - 1) * size
  const pageRows = shown.slice(from, from + size)

  function pickFollow(next: FollowFilter | null) {
    setFollow(next)
    setPage(1)
    writeFollowToUrl(next)
  }

  const chip = (key: FollowFilter | null, label: string, count: number) => {
    const on = follow === key
    return (
      <button
        key={key ?? 'all'}
        type="button"
        aria-pressed={on}
        onClick={() => pickFollow(key)}
        className={`flex min-h-10 shrink-0 items-center gap-2 rounded-[10px] border px-3.5 text-sm font-medium transition-colors ${
          on ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
        }`}
      >
        {key && <span className={`size-2 rounded-full ${FOLLOW_DOT[key]}`} aria-hidden />}
        {label}
        <span className="tabular-nums text-neutral-500">({count})</span>
      </button>
    )
  }

  const pager = (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-neutral-600">
      <p aria-live="polite">{vi.list.shown(shown.length ? from + 1 : 0, from + pageRows.length, shown.length)}</p>
      <div className="flex items-center gap-2">
        <select
          aria-label={vi.list.perPage(size)}
          value={size}
          onChange={(e) => { setSize(Number(e.target.value)); setPage(1) }}
          className="h-9 rounded-lg border border-neutral-200 bg-white px-2 text-sm"
        >
          {PAGE_SIZES.map((n) => <option key={n} value={n}>{vi.list.perPage(n)}</option>)}
        </select>
        {pages > 1 && (
          <nav aria-label={vi.list.title} className="flex items-center gap-1">
            <button type="button" aria-label={vi.list.prev} disabled={current === 1} onClick={() => setPage(current - 1)} className="flex size-9 items-center justify-center rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 disabled:opacity-40">
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            {pageItems(current, pages).map((n, i) =>
              n === '…' ? (
                <span key={`gap-${i}`} className="px-1 text-neutral-400">…</span>
              ) : (
                <button
                  key={n}
                  type="button"
                  aria-label={vi.list.page(n)}
                  aria-current={n === current ? 'page' : undefined}
                  onClick={() => setPage(n)}
                  className={`hidden size-9 items-center justify-center rounded-lg text-sm tabular-nums sm:flex ${n === current ? 'flex bg-brand-600 font-medium text-white' : 'border border-neutral-200 bg-white hover:bg-neutral-50'}`}
                >
                  {n}
                </button>
              ),
            )}
            <button type="button" aria-label={vi.list.next} disabled={current === pages} onClick={() => setPage(current + 1)} className="flex size-9 items-center justify-center rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 disabled:opacity-40">
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </nav>
        )}
      </div>
    </div>
  )

  return (
    <div className="flex flex-col gap-4">
      <ProspectFilters
        team={team}
        q={q}
        onQ={(v) => { setQ(v); setPage(1) }}
        onFiltersChange={() => setPage(1)}
        onClear={() => { setQ(''); pickFollow(null) }}
        anyActive={q !== '' || follow !== null || urlFiltered}
      />
      <div role="group" aria-label={vi.list.followFilter} className="-mx-4 flex gap-2 overflow-x-auto [scrollbar-width:none] px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        {chip(null, vi.list.all, counts.all)}
        {FOLLOW_CATEGORIES.map((k) => chip(k, vi.followCategory[k], counts[k]))}
      </div>
      {pageRows.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white">
          {rows.length === 0 && !q && !urlFiltered
            ? <EmptyState icon={Users} title={vi.list.emptyNone} action={{ href: '/prospects/new', label: vi.list.add }} />
            : <EmptyState icon={SearchX} title={vi.list.empty} />}
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-2 md:hidden">
            {pageRows.map(({ p, view, owner }) => <ProspectCard key={p.id} prospect={p} view={view} ownerName={owner} />)}
          </ul>
          <div className="md:hidden">{pager}</div>
          <ProspectTable rows={pageRows} footer={pager} />
        </>
      )}
    </div>
  )
}
