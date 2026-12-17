'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, UserRoundCheck } from 'lucide-react'
import type { PerfRow } from '@/lib/crm/overview/metrics'
import { Avatar } from '@/components/prospects/Avatar'
import { Card, CardEmpty } from './Card'
import { num } from './links'
import { vi } from '@/i18n/vi'

type Col = Exclude<keyof PerfRow, 'id'>
const COLS: Col[] = ['assigned', 'newCount', 'conversations', 'followUpsDone', 'advanced', 'hot']

/** Sortable by any column; the default is alphabetical, so nobody is ranked unless the viewer asks. */
export function PerformanceTable({ rows, names }: { rows: PerfRow[]; names: Record<string, string> }) {
  const [sort, setSort] = useState<{ col: Col | 'name'; desc: boolean }>({ col: 'name', desc: false })
  const o = vi.overview
  const sorted = [...rows].sort((a, b) => {
    const d = sort.col === 'name' ? (names[a.id] ?? '').localeCompare(names[b.id] ?? '', 'vi') : a[sort.col] - b[sort.col]
    return sort.desc ? -d : d
  })
  const head = (col: Col | 'name', label: string, right = true) => {
    const on = sort.col === col
    const Icon = sort.desc ? ArrowDown : ArrowUp
    return (
      <th key={col} scope="col" aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : 'none'} className={`px-3 py-3 font-medium ${right ? 'text-right' : 'text-left'}`}>
        <button type="button" aria-label={o.sortBy(label)} onClick={() => setSort({ col, desc: on ? !sort.desc : col !== 'name' })}
          className={`inline-flex items-center gap-1 hover:text-neutral-900 ${on ? 'text-violet-700' : ''}`}>
          {label}{on && <Icon className="size-3" aria-hidden />}
        </button>
      </th>
    )
  }
  return (
    <Card icon={UserRoundCheck} title={o.perfTitle} hint={o.perfHint}>
      {rows.length === 0 ? <CardEmpty text={o.perfEmpty} /> : (
        <div className="-mx-4 overflow-x-auto md:-mx-5">
          <table className="w-full min-w-[720px] text-sm">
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
                    <span className="flex items-center gap-2.5"><Avatar name={names[r.id] ?? '?'} size="md" /><span className="font-medium text-neutral-900">{names[r.id]}</span></span>
                  </td>
                  {COLS.map((c) => <td key={c} className="px-3 py-2 text-right tabular-nums text-neutral-800">{num(r[c])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
