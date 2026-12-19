'use client'

import { useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ArrowUpDown, ChevronLeft, ChevronRight, Flame, SearchX, UserRoundX, Users } from 'lucide-react'
import { ProspectCard } from './ProspectCard'
import { ProspectFilters } from './ProspectFilters'
import { ProspectTable, type ListRow, type ListSort } from './ProspectTable'
import { TemperatureLegend } from './LastContactCell'
import { FOLLOW_DOT } from '@/components/followup/FollowUpChip'
import { EmptyState } from '@/components/ui/empty-state'
import { FOLLOW_CATEGORIES, followUpView } from '@/lib/followup/view'
import { countByFollow, matchesChip, pageItems, searchProspects, sortByUrgency, type ListChip } from '@/lib/crm/list'
import { byNewestContact, byOldestContact, isColdLead, lastContactView } from '@/lib/crm/last-contact'
import { nameOf } from '@/lib/crm/team'
import type { TeamMember } from '@/lib/crm/types'
import type { ListProspect } from '@/lib/crm/list'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { vi } from '@/i18n/vi'

const PAGE_SIZES = [10, 20, 50] as const

/** Keep the chip in the address bar (shareable), without a server round trip. */
function writeFollowToUrl(follow: ListChip | null) {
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
export function ProspectList({ rows, names, team, nowIso, initialFollow }: { rows: ListProspect[]; names: Record<string, string>; team: TeamMember[]; nowIso: string; initialFollow: ListChip | null }) {
  const tz = useTimeZone()
  const sp = useSearchParams()
  const urlFiltered = ['stage', 'source', 'owner', 'from'].some((k) => sp.get(k))
  const [q, setQ] = useState('')
  const [follow, setFollow] = useState<ListChip | null>(initialFollow)
  const [sort, setSort] = useState<ListSort>('urgency')
  const [page, setPage] = useState(1)
  const [size, setSize] = useState<number>(20)

  const items: (ListRow & { category: ListRow['view']['category']; days: number | null; cold: boolean; never: boolean })[] = useMemo(() => {
    const now = new Date(nowIso)
    const built = searchProspects(rows, q).map((p) => {
      const view = followUpView(p, now, tz)
      return {
        p, view, owner: nameOf(names, p.owner_id), category: view.category, days: view.follow.days,
        last: lastContactView(p.last_contacted_at, now, tz), cold: isColdLead(p, now, tz),
        never: p.last_contacted_at === null && view.category !== 'closed',
      }
    })
    if (sort === 'oldest') return built.sort((a, b) => byOldestContact(a.p, b.p))
    if (sort === 'newest') return built.sort((a, b) => byNewestContact(a.p, b.p))
    return sortByUrgency(built)
  }, [rows, q, nowIso, tz, names, sort])
  const counts = useMemo(() => countByFollow(items), [items])
  const shown = items.filter((i) => matchesChip(i, follow))
  const pages = Math.max(1, Math.ceil(shown.length / size))
  const current = Math.min(page, pages)
  const from = (current - 1) * size
  const pageRows = shown.slice(from, from + size)

  function pickFollow(next: ListChip | null) {
    setFollow(next)
    setPage(1)
    writeFollowToUrl(next)
  }

  const chip = (key: ListChip | null, label: string, count: number) => {
    const on = follow === key
    return (
      <button
        key={key ?? 'all'}
        type="button"
        aria-pressed={on}
        onClick={() => pickFollow(key)}
        className={`flex min-h-10 shrink-0 items-center gap-2 rounded-[10px] border px-3.5 text-sm font-medium transition-colors ${
          key === 'cold'
            ? on ? 'border-red-300 bg-red-100 text-red-800' : 'border-red-200 bg-red-50 text-red-700 hover:border-red-300'
            : on ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
        }`}
      >
        {key === 'cold' ? <Flame className="size-4" aria-hidden /> : key === 'never' ? <UserRoundX className="size-4 text-neutral-500" aria-hidden /> : key && <span className={`size-2 rounded-full ${FOLLOW_DOT[key]}`} aria-hidden />}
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
        {chip('cold', vi.lastContact.coldChip, counts.cold)}
        {chip('never', vi.lastContact.neverChip, counts.never)}
        <label className="relative ml-auto flex shrink-0 items-center">
          <span className="sr-only">{vi.lastContact.sortLabel}</span>
          <ArrowUpDown className="pointer-events-none absolute left-3 size-4 text-neutral-500" aria-hidden />
          <select
            value={sort}
            onChange={(e) => { setSort(e.target.value as ListSort); setPage(1) }}
            className="h-10 appearance-none rounded-[10px] border border-neutral-200 bg-white pl-9 pr-3 text-sm font-medium text-neutral-700 hover:border-neutral-300"
          >
            <option value="urgency">{vi.lastContact.sort.urgency}</option>
            <option value="newest">{vi.lastContact.sort.newest}</option>
            <option value="oldest">{vi.lastContact.sort.oldest}</option>
          </select>
        </label>
      </div>
      <TemperatureLegend />
      {pageRows.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white">
          {rows.length === 0 && !q && !urlFiltered
            ? <EmptyState icon={Users} title={vi.list.emptyNone} action={{ href: '/prospects/new', label: vi.list.add }} />
            : <EmptyState icon={SearchX} title={vi.list.empty} />}
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-2 md:hidden">
            {pageRows.map(({ p, view, owner, last }) => <ProspectCard key={p.id} prospect={p} view={view} ownerName={owner} last={last} />)}
          </ul>
          <div className="md:hidden">{pager}</div>
          <ProspectTable rows={pageRows} footer={pager} sort={sort} onSort={(s) => { setSort(s); setPage(1) }} />
        </>
      )}
    </div>
  )
}
