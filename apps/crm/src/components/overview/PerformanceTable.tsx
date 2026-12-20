'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowDown, ArrowUp, UserRoundCheck } from 'lucide-react'
import { coldRate, type PerfRow } from '@/lib/crm/overview/metrics'
import type { DateRange } from '@/lib/crm/overview/range'
import { Avatar } from '@/components/prospects/Avatar'
import { Card, CardEmpty } from './Card'
import { listHref, num } from './links'
import { vi } from '@/i18n/vi'

type Col = Exclude<keyof PerfRow, 'id' | 'open'> | 'coldRate'
const COLS: Col[] = ['assigned', 'newCount', 'conversations', 'followUpsDone', 'advanced', 'hot', 'cold', 'coldRate']
const value = (r: PerfRow, c: Col) => (c === 'coldRate' ? coldRate(r) ?? -1 : r[c])

/** Columns that open the customer list behind the number (activity counts have no list to open). */
function hrefOf(c: Col, id: string, range: Pick<DateRange, 'from' | 'to'>): string | null {
  switch (c) {
    case 'assigned': return listHref({ owner: id })
    case 'newCount': return listHref({ owner: id, from: range.from, to: range.to })
    case 'hot': return listHref({ owner: id, stage: 'hot' })
    case 'cold': return listHref({ owner: id, follow: 'cold' })
    default: return null
  }
}

function RateBadge({ rate }: { rate: number | null }) {
  if (rate === null) return <span className="text-neutral-400">—</span>
  const cls = rate >= 20 ? 'bg-red-50 text-red-700 ring-red-100' : rate >= 10 ? 'bg-amber-50 text-amber-800 ring-amber-100' : 'bg-emerald-50 text-emerald-700 ring-emerald-100'
  return <span className={`inline-flex min-w-12 justify-center rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset ${cls}`}>{rate}%</span>
}

/** Sortable by any column; the default is alphabetical, so nobody is ranked unless the viewer asks. */
export function PerformanceTable({ rows, names, range }: { rows: PerfRow[]; names: Record<string, string>; range: Pick<DateRange, 'from' | 'to'> }) {
  const [sort, setSort] = useState<{ col: Col | 'name'; desc: boolean }>({ col: 'name', desc: false })
  const o = vi.overview
  const sorted = [...rows].sort((a, b) => {
    const d = sort.col === 'name' ? (names[a.id] ?? '').localeCompare(names[b.id] ?? '', 'vi') : value(a, sort.col) - value(b, sort.col)
    return sort.desc ? -d : d
  })
  const head = (col: Col | 'name', label: string, right = true) => {
    const on = sort.col === col
    const Icon = sort.desc ? ArrowDown : ArrowUp
    return (
      <th key={col} scope="col" aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : 'none'} className={`px-3 py-3 font-medium ${right ? 'text-right' : 'text-left'}`}>
        <button type="button" aria-label={o.sortBy(label)} onClick={() => setSort({ col, desc: on ? !sort.desc : col !== 'name' })}
          className={`inline-flex items-center gap-1 hover:text-neutral-900 ${on ? 'text-brand-700' : ''}`}>
          {label}{on && <Icon className="size-3" aria-hidden />}
        </button>
      </th>
    )
  }
  return (
    <Card icon={UserRoundCheck} title={o.perfTitle} hint={o.perfHint}>
      {rows.length === 0 ? <CardEmpty text={o.perfEmpty} /> : (
        <div className="-mx-4 overflow-x-auto md:-mx-5">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="border-y border-neutral-200 bg-neutral-50/80 text-xs text-neutral-500">
              <tr>
                <th scope="col" className="py-3 pl-4 pr-3 text-left font-medium md:pl-5">
                  <button type="button" aria-label={o.sortBy(o.perfCols.name)} onClick={() => setSort({ col: 'name', desc: sort.col === 'name' ? !sort.desc : false })} className="hover:text-neutral-900">{o.perfCols.name}</button>
                </th>
                {COLS.map((c) => head(c, o.perfCols[c]))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.id} className="h-14 border-b border-neutral-100 last:border-0">
                  <td className="py-2 pl-4 pr-3 md:pl-5">
                    <Link href={listHref({ owner: r.id })} className="flex min-w-0 items-center gap-2.5 font-medium text-neutral-900 hover:text-brand-700 hover:underline"><Avatar name={names[r.id] ?? '?'} size="md" /><span>{names[r.id]}</span></Link>
                  </td>
                  {COLS.map((c) => {
                    if (c === 'coldRate') return <td key={c} className="px-3 py-2 text-right"><RateBadge rate={coldRate(r)} /></td>
                    const href = hrefOf(c, r.id, range)
                    const n = num(r[c])
                    const tone = c === 'cold' && r.cold > 0 ? 'font-semibold text-red-700' : 'text-neutral-800'
                    return (
                      <td key={c} className={`px-3 py-2 text-right tabular-nums ${tone}`}>
                        {href ? <Link href={href} className="rounded px-1 hover:bg-brand-50 hover:text-brand-700 hover:underline">{n}</Link> : n}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
