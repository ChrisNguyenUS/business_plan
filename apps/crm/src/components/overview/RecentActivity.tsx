import Link from 'next/link'
import { ArrowRightLeft, CalendarCheck2, CalendarPlus, MessageSquareText, UserPlus, Zap } from 'lucide-react'
import type { ActivityItem, ActivityKind } from '@/lib/crm/overview/metrics'
import { formatShort } from '@/lib/crm/tz'
import { nameOf } from '@/lib/crm/team'
import { Card, CardEmpty } from './Card'
import { vi } from '@/i18n/vi'

const ICON: Record<ActivityKind, { Icon: typeof Zap; tone: string }> = {
  created: { Icon: UserPlus, tone: 'bg-brand-50 text-brand-600' },
  interaction: { Icon: MessageSquareText, tone: 'bg-sky-50 text-sky-600' },
  follow_up_scheduled: { Icon: CalendarPlus, tone: 'bg-indigo-50 text-indigo-600' },
  follow_up_done: { Icon: CalendarCheck2, tone: 'bg-emerald-50 text-emerald-600' },
  stage: { Icon: ArrowRightLeft, tone: 'bg-orange-50 text-orange-600' },
}

function text(a: ActivityItem, tz: string): string {
  const t = vi.overview.activity
  switch (a.kind) {
    case 'created': return t.created(a.prospectName)
    case 'interaction': return `${t.interaction(a.prospectName)}${a.outcome ? ` · ${vi.outcome[a.outcome]}` : ''}`
    case 'follow_up_scheduled': return t.follow_up_scheduled(a.prospectName, a.dueAt ? formatShort(a.dueAt, tz) : '')
    case 'follow_up_done': return t.follow_up_done(a.prospectName)
    case 'stage': return t.stage(a.prospectName, vi.stage[a.from!], vi.stage[a.to!])
  }
}

export function RecentActivity({ items, names, tz }: { items: ActivityItem[]; names: Record<string, string>; tz: string }) {
  const o = vi.overview
  return (
    <Card icon={Zap} title={o.activityTitle}>
      {items.length === 0 ? <CardEmpty text={o.activityEmpty} /> : (
        <ActivityList items={items.slice(0, SHOWN)} names={names} tz={tz} />
      )}
      {items.length > SHOWN && (
        <details className="group mt-1">
          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">{o.activityAll(items.length)}</span><span className="hidden group-open:inline">{o.activityLess}</span>
          </summary>
          <ActivityList items={items.slice(SHOWN)} names={names} tz={tz} />
        </details>
      )}
    </Card>
  )
}

const SHOWN = 6

function ActivityList({ items, names, tz }: { items: ActivityItem[]; names: Record<string, string>; tz: string }) {
  const o = vi.overview
  return (
        <ol className="-mx-2 grid gap-x-6 lg:grid-cols-2">
          {items.map((a) => {
            const { Icon, tone } = ICON[a.kind]
            return (
              <li key={a.key}>
                <Link href={`/prospects/${a.prospectId}`} className="flex items-start gap-3 rounded-lg px-2 py-1.5 hover:bg-neutral-50">
                  <span className={`flex size-7 shrink-0 items-center justify-center rounded-full ${tone}`}><Icon className="size-3.5" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-medium text-neutral-900">{text(a, tz)}</span>
                    <span className="text-xs text-neutral-500">{o.by(a.actorId ? nameOf(names, a.actorId) ?? vi.team.unknown : o.system)}</span>
                  </span>
                  <time dateTime={a.at} className="shrink-0 text-xs tabular-nums text-neutral-500">{formatShort(a.at, tz)}</time>
                </Link>
              </li>
            )
          })}
        </ol>
  )
}
