'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Phone } from 'lucide-react'
import { RowActions } from './RowActions'
import { NextAction } from './NextAction'
import { ProspectCard } from './ProspectCard'
import { StagePill } from './StagePill'
import type { TodayRow, TodaySections } from '@/lib/crm/today'
import { formatShort } from '@/lib/crm/tz'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { vi } from '@/i18n/vi'

type Key = keyof TodaySections
const TABS: { key: Key; label: string }[] = [
  { key: 'appointments', label: vi.today.appointments },
  { key: 'unclaimed', label: vi.today.unclaimed },
  { key: 'overdue', label: vi.today.overdue },
  { key: 'due', label: vi.today.due },
]

function TodayTable({ rows }: { rows: TodayRow[] }) {
  const tz = useTimeZone()
  return (
    <table className="hidden w-full overflow-hidden rounded-xl border border-neutral-200 bg-white text-sm md:table">
      <thead className="bg-neutral-50 text-left text-xs font-medium text-neutral-500">
        <tr>
          <th className="p-3">{vi.list.name}</th>
          <th className="p-3">{vi.list.stageCol}</th>
          <th className="p-3">{vi.today.todoCol}</th>
          <th className="w-40 p-3"><span className="sr-only">{vi.rowActions.actions}</span></th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ prospect: p, follow, lastQuestion, task }) => (
          <tr key={p.id} className="border-t border-neutral-100 hover:bg-neutral-50">
            <td className="p-3">
              <Link href={`/prospects/${p.id}`} className="block font-medium text-neutral-900 hover:underline">{p.full_name}</Link>
              {p.phone && (
                <span className="mt-0.5 flex items-center gap-1 text-xs text-neutral-500">
                  <Phone className="size-3" aria-hidden /> {p.phone}
                </span>
              )}
            </td>
            <td className="p-3">
              <StagePill stage={p.stage} />
              {p.stage === 'appointment' && p.appointment_at && <p className="mt-0.5 text-xs text-neutral-500">{formatShort(p.appointment_at, tz)}</p>}
            </td>
            <td className="p-3"><NextAction prospect={p} follow={follow} lastQuestion={lastQuestion} task={task} /></td>
            <td className="p-3"><RowActions id={p.id} name={p.full_name} phone={p.phone} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Violet underline tabs; the first non-empty group is open by default. Remount (key) when the scope changes. */
export function TodayBoard({ sections }: { sections: TodaySections }) {
  const [active, setActive] = useState<Key>(() => TABS.find((t) => sections[t.key].length > 0)?.key ?? 'appointments')
  const rows = sections[active]
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" className="flex gap-5 overflow-x-auto border-b border-neutral-200">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active === key}
            onClick={() => setActive(key)}
            className={`-mb-px min-h-11 whitespace-nowrap border-b-2 text-sm font-medium ${
              active === key ? 'border-violet-600 text-violet-700' : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            {label} ({sections[key].length})
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-neutral-200 bg-white p-6 text-center text-neutral-500">{vi.list.empty}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2 md:hidden">
            {rows.map((r) => <ProspectCard key={r.prospect.id} prospect={r.prospect} follow={r.follow} lastQuestion={r.lastQuestion} task={r.task} />)}
          </ul>
          <TodayTable rows={rows} />
        </>
      )}
    </div>
  )
}
