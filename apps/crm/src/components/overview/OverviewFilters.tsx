'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { CalendarDays, ChevronDown, LoaderCircle, RefreshCw, UserRound } from 'lucide-react'
import { RANGE_KEYS, type RangeKey } from '@/lib/crm/overview/range'
import { vi } from '@/i18n/vi'

const select = 'h-10 w-full appearance-none rounded-[10px] border border-neutral-200 bg-white pl-9 pr-8 text-sm text-neutral-800 outline-none hover:border-neutral-300 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15'
const dmy = (iso: string) => iso.split('-').reverse().join('/')

/** Range + staff in the URL (keys, dates and uuids only); the server page recomputes. */
export function OverviewFilters({ range, from, to, staff, staffOptions, basePath = '/overview' }: {
  range: RangeKey; from: string; to: string; staff: string; staffOptions: { value: string; label: string }[]
  /** Page the filters navigate on: Tổng quan or Báo cáo. */
  basePath?: '/overview' | '/reports'
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [custom, setCustom] = useState(range === 'custom')
  const [f, setF] = useState(from)
  const [t, setT] = useState(to)

  function go(next: { range?: string; from?: string; to?: string; staff?: string }) {
    const sp = new URLSearchParams()
    const r = next.range ?? range
    if (r !== 'month') sp.set('range', r)
    if (r === 'custom') { sp.set('from', next.from ?? f); sp.set('to', next.to ?? t) }
    const s = next.staff ?? staff
    if (s) sp.set('staff', s)
    start(() => router.push(`${basePath}${sp.size ? `?${sp}` : ''}`, { scroll: false }))
  }

  return (
    <div className="flex w-full flex-col gap-2 md:w-auto">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 md:w-64 md:flex-none">
          <CalendarDays className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
          <select aria-label={vi.overview.rangeLabel} className={select} value={custom ? 'custom' : range}
            onChange={(e) => { const v = e.target.value; if (v === 'custom') setCustom(true); else { setCustom(false); go({ range: v }) } }}>
            {RANGE_KEYS.map((k) => <option key={k} value={k}>{vi.overview.range[k]}{k === range && k !== 'custom' ? ` (${from === to ? dmy(from) : `${dmy(from)} – ${dmy(to)}`})` : ''}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
        </div>
        <div className="relative min-w-0 flex-1 md:w-56 md:flex-none">
          <UserRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
          <select aria-label={vi.overview.staffLabel} className={select} value={staff} onChange={(e) => go({ staff: e.target.value })}>
            {staffOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
        </div>
        <button type="button" onClick={() => start(() => router.refresh())} aria-label={vi.overview.refresh} title={vi.overview.refresh}
          className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-neutral-200 bg-white text-neutral-600 hover:bg-brand-50 hover:text-brand-700">
          {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
        </button>
      </div>
      {custom && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); go({ range: 'custom' }) }}>
          <label className="flex flex-col gap-1 text-xs text-neutral-600">{vi.overview.from}
            <input type="date" required value={f} max={t} onChange={(e) => setF(e.target.value)} className="h-10 rounded-[10px] border border-neutral-200 bg-white px-3 text-sm" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-neutral-600">{vi.overview.to}
            <input type="date" required value={t} min={f} onChange={(e) => setT(e.target.value)} className="h-10 rounded-[10px] border border-neutral-200 bg-white px-3 text-sm" />
          </label>
          <button type="submit" className="h-10 rounded-[10px] bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">{vi.overview.apply}</button>
        </form>
      )}
    </div>
  )
}
