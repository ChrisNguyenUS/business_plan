'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ArrowUpDown, ListChecks, ChevronDown, ChevronLeft, ChevronRight, Flame, SearchX, UserRoundX, Users } from 'lucide-react'
import { BulkBar } from './BulkBar'
import { ProspectCard } from './ProspectCard'
import { ProspectFilters } from './ProspectFilters'
import { ProspectTable, type ListRow, type ListSort } from './ProspectTable'
import { TemperatureLegend } from './LastContactCell'
import { FOLLOW_DOT } from '@/components/followup/FollowUpChip'
import { EmptyState } from '@/components/ui/empty-state'
import { FOLLOW_CATEGORIES, followUpView } from '@/lib/followup/view'
import { countByFollow, matchesChip, matchesTemps, pageItems, parseTemps, searchProspects, sortByUrgency, type ListChip } from '@/lib/crm/list'
import type { Temperature } from '@/lib/crm/last-contact'
import { byNewestContact, byOldestContact, isColdLead, lastContactAt, lastContactView } from '@/lib/crm/last-contact'
import { nameOf } from '@/lib/crm/team'
import type { TeamMember } from '@/lib/crm/types'
import type { ListProspect } from '@/lib/crm/list'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { vi } from '@/i18n/vi'

const PAGE_SIZES = [10, 20, 50] as const

/** Keep browser-only filters (chip, temperature) in the address bar (shareable), without a server round trip. */
function writeToUrl(key: 'follow' | 'temp', value: string | null) {
  const url = new URL(window.location.href)
  if (key === 'follow') url.searchParams.delete('color')
  if (value) url.searchParams.set(key, value)
  else url.searchParams.delete(key)
  window.history.replaceState(null, '', url)
}

const SORTS: ListSort[] = ['urgency', 'oldest', 'newest', 'name', 'created']

/**
 * Rows arrive filtered by stage / source / owner (server). Here: search (never leaves the browser),
 * the follow-up chip with its counts, urgency order and pages.
 */
export function ProspectList({ rows, names, team, nowIso, initialFollow, defaultOwner, isAdmin }: { rows: ListProspect[]; names: Record<string, string>; team: TeamMember[]; nowIso: string; initialFollow: ListChip | null; defaultOwner: 'me' | null; isAdmin: boolean }) {
  const tz = useTimeZone()
  const sp = useSearchParams()
  const urlFiltered = ['stage', 'source', 'service', 'owner', 'phone', 'call', 'from'].some((k) => sp.get(k))
  const [q, setQ] = useState('')
  const [follow, setFollow] = useState<ListChip | null>(initialFollow)
  const [temps, setTemps] = useState<Temperature[]>(() => parseTemps(sp.get('temp')))
  const chipRow = useRef<HTMLDivElement>(null)
  const [sort, setSort] = useState<ListSort>('urgency')
  const [page, setPage] = useState(1)
  const [size, setSize] = useState<number>(20)
  /** null = not picking customers. */
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null)

  const items: (ListRow & { category: ListRow['view']['category']; days: number | null; cold: boolean; never: boolean })[] = useMemo(() => {
    const now = new Date(nowIso)
    const built = searchProspects(rows, q).map((p) => {
      const view = followUpView(p, now, tz)
      return {
        p, view, owner: nameOf(names, p.owner_id), category: view.category, days: view.follow.days,
        last: lastContactView(lastContactAt(p), now, tz), cold: isColdLead(p, now, tz),
        never: lastContactAt(p) === null && view.category !== 'closed',
      }
    })
    if (sort === 'oldest') return built.sort((a, b) => byOldestContact(a.p, b.p))
    if (sort === 'newest') return built.sort((a, b) => byNewestContact(a.p, b.p))
    if (sort === 'name') return built.sort((a, b) => a.p.full_name.localeCompare(b.p.full_name, 'vi'))
    if (sort === 'created') return built.sort((a, b) => b.p.created_at.localeCompare(a.p.created_at))
    return sortByUrgency(built)
  }, [rows, q, nowIso, tz, names, sort])
  const tempItems = useMemo(() => items.filter((i) => matchesTemps(i.last.temperature, temps)), [items, temps])
  const counts = useMemo(() => countByFollow(tempItems), [tempItems])
  const shown = tempItems.filter((i) => matchesChip(i, follow))
  const pages = Math.max(1, Math.ceil(shown.length / size))
  const current = Math.min(page, pages)
  const from = (current - 1) * size
  const pageRows = shown.slice(from, from + size)

  // Only customers the current filters show can be changed: one hidden by a filter is never touched.
  const selectedIds = picked ? shown.filter((i) => picked.has(i.p.id)).map((i) => i.p.id) : []
  const selection = picked && {
    ids: picked,
    toggle: (id: string) => {
      const next = new Set(picked)
      if (!next.delete(id)) next.add(id)
      setPicked(next)
    },
    togglePage: () => {
      const next = new Set(picked)
      const all = pageRows.every((r) => next.has(r.p.id))
      for (const r of pageRows) if (all) next.delete(r.p.id); else next.add(r.p.id)
      setPicked(next)
    },
  }

  function pickFollow(next: ListChip | null) {
    setFollow(next)
    setPage(1)
    writeToUrl('follow', next)
  }

  function pickTemps(next: Temperature[]) {
    setTemps(next)
    setPage(1)
    writeToUrl('temp', next.length ? next.join(',') : null)
  }

  // Keep the selected chip in view inside its scrolling row (never scrolls the page).
  useEffect(() => {
    const row = chipRow.current
    const on = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!row || !on || row.scrollWidth <= row.clientWidth) return
    const left = on.offsetLeft - row.offsetLeft
    if (left < row.scrollLeft || left + on.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollTo({ left: Math.max(0, left - 16), behavior: 'smooth' })
  }, [follow])

  const chip = (key: ListChip | null, label: string, count: number) => {
    const on = follow === key
    return (
      <button
        key={key ?? 'all'}
        type="button"
        aria-pressed={on}
        onClick={() => pickFollow(key)}
        className={`flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] border px-3.5 text-sm font-medium transition-colors ${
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

  const sortSelect = (
    <label className="relative inline-flex w-fit shrink-0 items-center">
      <span className="sr-only">{vi.lastContact.sortLabel}</span>
      <ArrowUpDown className="pointer-events-none absolute left-3 size-4 text-neutral-500" aria-hidden />
      <select
        value={sort}
        onChange={(e) => { setSort(e.target.value as ListSort); setPage(1) }}
        className="h-10 appearance-none rounded-[10px] border border-neutral-200 bg-white pl-9 pr-8 text-sm font-medium text-neutral-700 hover:border-neutral-300"
      >
        {SORTS.map((k) => <option key={k} value={k}>{vi.lastContact.sort[k]}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 size-4 text-neutral-400" aria-hidden />
    </label>
  )

  // Admin only, like the server action behind it.
  const selectButton = isAdmin && (
    <button
      type="button"
      aria-pressed={picked !== null}
      onClick={() => setPicked(picked ? null : new Set())}
      className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] border px-3.5 text-sm font-medium ${picked ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'}`}
    >
      <ListChecks className="size-4" aria-hidden /> {vi.bulk.start}
    </button>
  )

  return (
    <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
      <ProspectFilters
        team={team}
        q={q}
        onQ={(v) => { setQ(v); setPage(1) }}
        onFiltersChange={() => setPage(1)}
        onClear={() => { setQ(''); pickFollow(null) }}
        anyActive={q !== '' || follow !== null || urlFiltered}
        defaultOwner={defaultOwner}
        isAdmin={isAdmin}
        temps={temps}
        onTemps={pickTemps}
      />
      <div className="flex flex-wrap gap-2 lg:hidden">{sortSelect}{selectButton}</div>
      <div className="flex min-w-0 items-center gap-3">
        <div ref={chipRow} role="group" aria-label={vi.list.followFilter} className="-mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto overscroll-x-contain px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
          {chip(null, vi.list.all, counts.all)}
          {FOLLOW_CATEGORIES.map((k) => chip(k, vi.followCategory[k], counts[k]))}
          <span className="mx-0.5 w-px shrink-0 self-stretch bg-neutral-200" aria-hidden />
          {chip('cold', vi.lastContact.coldChip, counts.cold)}
          {chip('never', vi.lastContact.neverChip, counts.never)}
        </div>
        <div className="hidden gap-2 self-start lg:flex">{selectButton}{sortSelect}</div>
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
          <ul className="flex flex-col gap-2.5 md:grid md:grid-cols-2 md:gap-3 xl:hidden">
            {pageRows.map(({ p, view, owner, last }) => <ProspectCard key={p.id} prospect={p} view={view} ownerName={owner} last={last} selection={selection ? { checked: selection.ids.has(p.id), toggle: () => selection.toggle(p.id) } : undefined} />)}
          </ul>
          <div className="xl:hidden">{pager}</div>
          <ProspectTable rows={pageRows} footer={pager} sort={sort} onSort={(s) => { setSort(s); setPage(1) }} selection={selection ?? undefined} />
        </>
      )}
      {picked && (
        <BulkBar
          ids={selectedIds}
          total={shown.length}
          team={team}
          onSelectAll={() => setPicked(new Set(shown.map((i) => i.p.id)))}
          onClear={() => setPicked(new Set())}
          onExit={() => setPicked(null)}
        />
      )}
    </div>
  )
}
