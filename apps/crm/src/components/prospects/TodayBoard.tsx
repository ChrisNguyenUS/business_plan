'use client'

import { useMemo, useState } from 'react'
import { AlarmClock, CalendarCheck, Clock, UserPlus } from 'lucide-react'
import { RowActions } from './RowActions'
import { NextAction } from './NextAction'
import { ProspectCard } from './ProspectCard'
import { StagePill } from './StagePill'
import { OwnerCell } from './OwnerCell'
import { CustomerCell } from './CustomerCell'
import { FollowUpChip } from '@/components/followup/FollowUpChip'
import { DataTable, cell } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/empty-state'
import type { TodayRow, TodaySections } from '@/lib/crm/today'
import type { ListProspect } from '@/lib/crm/list'
import { followUpView, type FollowView } from '@/lib/followup/view'
import { nameOf } from '@/lib/crm/team'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { vi } from '@/i18n/vi'

type Key = keyof TodaySections
const TABS: { key: Key; label: string; Icon: typeof Clock; tone: string }[] = [
  { key: 'due', label: vi.today.due, Icon: Clock, tone: 'text-amber-600' },
  { key: 'overdue', label: vi.today.overdue, Icon: AlarmClock, tone: 'text-red-600' },
  { key: 'appointments', label: vi.today.appointments, Icon: CalendarCheck, tone: 'text-sky-600' },
  { key: 'unclaimed', label: vi.today.unclaimed, Icon: UserPlus, tone: 'text-brand-600' },
]
const EMPTY_ACTION: Partial<Record<Key, { href: string; label: string }>> = {
  unclaimed: { href: '/prospects/new', label: vi.list.add },
  due: { href: '/prospects', label: vi.today.seeAll },
}

type Row = TodayRow<ListProspect> & { view: FollowView; owner: string | null }

/** Underline tabs; the most urgent non-empty group opens first. Remount (key) when the scope changes. */
export function TodayBoard({ sections, names, nowIso }: { sections: TodaySections<ListProspect>; names: Record<string, string>; nowIso: string }) {
  const tz = useTimeZone()
  const first = TABS.find((t) => t.key === 'overdue' && sections.overdue.length > 0) ?? TABS.find((t) => sections[t.key].length > 0)
  const [active, setActive] = useState<Key>(first?.key ?? 'due')
  const rows: Row[] = useMemo(() => {
    const now = new Date(nowIso)
    // The follow-up's assignee is who acts on it; otherwise the owner.
    return sections[active].map((r) => ({ ...r, view: followUpView(r.prospect, now, tz), owner: nameOf(names, r.task?.assigned_to ?? r.prospect.owner_id) }))
  }, [sections, active, nowIso, tz, names])
  const tab = TABS.find((t) => t.key === active)!

  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label={vi.today.title} className="-mx-4 flex gap-6 overflow-x-auto [scrollbar-width:none] border-b border-neutral-200 px-4 md:mx-0 md:px-0">
        {TABS.map(({ key, label, Icon, tone }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active === key}
            onClick={() => setActive(key)}
            className={`-mb-px flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 text-sm font-medium transition-colors ${
              active === key ? 'border-brand-600 text-brand-700' : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            <Icon className={`size-4 ${active === key ? 'text-brand-600' : tone}`} aria-hidden />
            {label}
            <span className={`rounded-full px-1.5 text-xs tabular-nums ${active === key ? 'bg-brand-100 text-brand-700' : 'bg-neutral-100 text-neutral-600'}`}>{sections[key].length}</span>
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white">
          <EmptyState icon={tab.Icon} title={vi.today.tabEmpty[active]} action={EMPTY_ACTION[active]} />
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-2 md:grid md:grid-cols-2 md:gap-3 xl:hidden">
            {rows.map((r) => (
              <ProspectCard key={r.prospect.id} prospect={r.prospect} view={r.view} ownerName={r.owner} todo={<NextAction prospect={r.prospect} follow={r.follow} lastQuestion={r.lastQuestion} task={r.task} />} />
            ))}
          </ul>
          <DataTable
            from="xl"
            columns={[
              { label: vi.list.name, className: 'w-[20%]' },
              { label: vi.list.stageCol, className: 'w-[160px]' },
              { label: vi.today.todoCol },
              { label: vi.today.timeCol, className: 'w-[15%]' },
              { label: vi.list.owner, className: 'w-[13%]' },
              { label: vi.rowActions.actions, className: 'w-[192px] text-right' },
            ]}
          >
            {rows.map((r) => (
              <tr key={r.prospect.id}>
                <td className={cell}><CustomerCell id={r.prospect.id} name={r.prospect.full_name} phone={r.prospect.phone} /></td>
                <td className={cell}><StagePill stage={r.prospect.stage} /></td>
                <td className={cell}><NextAction prospect={r.prospect} follow={r.follow} lastQuestion={r.lastQuestion} task={r.task} /></td>
                <td className={cell}><FollowUpChip view={r.view} /></td>
                <td className={cell}><OwnerCell name={r.owner} /></td>
                <td className={cell}><RowActions id={r.prospect.id} name={r.prospect.full_name} phone={r.prospect.phone} open /></td>
              </tr>
            ))}
          </DataTable>
        </>
      )}
    </div>
  )
}
