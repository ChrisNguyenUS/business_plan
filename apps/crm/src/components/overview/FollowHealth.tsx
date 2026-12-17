import Link from 'next/link'
import { AlarmClock, CalendarCheck, CalendarClock, CalendarX2, ChevronRight, Clock } from 'lucide-react'
import type { FollowCounts } from '@/lib/crm/list'
import { FOLLOW_CATEGORIES, type FollowFilter } from '@/lib/followup/view'
import { listHref, num } from './links'
import { vi } from '@/i18n/vi'

const TILE: Record<FollowFilter, { Icon: typeof Clock; tone: string }> = {
  overdue: { Icon: AlarmClock, tone: 'bg-red-50 text-red-600' },
  today: { Icon: Clock, tone: 'bg-amber-50 text-amber-600' },
  scheduled: { Icon: CalendarCheck, tone: 'bg-emerald-50 text-emerald-600' },
  none: { Icon: CalendarX2, tone: 'bg-neutral-100 text-neutral-500' },
}

/** Same categories and colours as the list chips; a tile opens the list on that chip. */
export function FollowHealth({ counts, scope }: { counts: FollowCounts; scope: string | null }) {
  return (
    <section className="grid gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-[0_1px_2px_rgb(0_0_0/0.03)] md:p-5 lg:grid-cols-[minmax(0,14rem)_repeat(4,minmax(0,1fr))] lg:items-center">
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-violet-50 text-violet-600"><CalendarClock className="size-4" aria-hidden /></span>
        <div>
          <h2 className="text-[15px] font-semibold text-neutral-900">{vi.overview.followTitle}</h2>
          <p className="text-xs text-neutral-500">{vi.overview.followHint}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:contents">
        {FOLLOW_CATEGORIES.map((k) => {
          const { Icon, tone } = TILE[k]
          return (
            <Link key={k} href={listHref({ owner: scope, follow: k })} className="flex min-w-0 items-center gap-3 rounded-[10px] border border-neutral-200 p-3 transition-colors hover:border-violet-200 hover:bg-violet-50/30">
              <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${tone}`}><Icon className="size-4" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs leading-tight text-neutral-600">{vi.followCategory[k]}</span>
                <span className="text-lg font-semibold tabular-nums text-neutral-900">{num(counts[k])}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-neutral-400" aria-hidden />
            </Link>
          )
        })}
      </div>
    </section>
  )
}
