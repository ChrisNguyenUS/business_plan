// apps/crm/src/components/followup/FollowUpChip.tsx
import { AlarmClock, CalendarCheck, CalendarX2, Clock } from 'lucide-react'
import type { FollowCategory, FollowView } from '@/lib/followup/view'

/** Status colours, the same on every screen: red overdue · amber today · green scheduled · gray none. */
export const FOLLOW_STYLE: Record<FollowCategory, string> = {
  overdue: 'bg-red-50 text-red-700 ring-red-100',
  today: 'bg-amber-50 text-amber-800 ring-amber-100',
  scheduled: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  none: 'bg-neutral-100 text-neutral-600 ring-neutral-200',
  closed: 'bg-neutral-100 text-neutral-500 ring-neutral-200',
}
export const FOLLOW_DOT: Record<FollowCategory, string> = {
  overdue: 'bg-red-500', today: 'bg-amber-400', scheduled: 'bg-emerald-500', none: 'bg-neutral-400', closed: 'bg-neutral-300',
}
const ICON = { overdue: AlarmClock, today: Clock, scheduled: CalendarCheck, none: CalendarX2, closed: CalendarX2 } as const

/** "Quá hạn 2 ngày", "Hôm nay 10:00", "Ngày mai 14:00", "Chưa có lịch". */
export function FollowUpChip({ view }: { view: FollowView }) {
  if (view.category === 'closed') return <span className="text-sm text-neutral-400">—</span>
  const Icon = ICON[view.category]
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${FOLLOW_STYLE[view.category]}`}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{view.text}</span>
    </span>
  )
}
