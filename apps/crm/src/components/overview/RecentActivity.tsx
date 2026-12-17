import Link from 'next/link'
import { ArrowRightLeft, CalendarCheck2, CalendarPlus, MessageSquareText, UserPlus, Zap } from 'lucide-react'
import type { ActivityItem, ActivityKind } from '@/lib/crm/overview/metrics'
import { formatShort } from '@/lib/crm/tz'
import { nameOf } from '@/lib/crm/team'
import { Card, CardEmpty } from './Card'
import { vi } from '@/i18n/vi'

const ICON: Record<ActivityKind, { Icon: typeof Zap; tone: string }> = {
  created: { Icon: UserPlus, tone: 'bg-violet-50 text-violet-600' },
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
        <ol className="-mx-2 flex flex-col">
          {items.map((a) => {
            const { Icon, tone } = ICON[a.kind]
            return (
              <li key={a.key}>
                <Link href={`/prospects/${a.prospectId}`} className="flex items-start gap-3 rounded-lg p-2 hover:bg-neutral-50">
                  <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${tone}`}><Icon className="size-4" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-medium text-neutral-900">{text(a, tz)}</span>
                    <span className="text-xs text-neutral-500">{o.by(nameOf(names, a.actorId) ?? vi.team.unknown)}</span>
                  </span>
                  <time dateTime={a.at} className="shrink-0 text-xs tabular-nums text-neutral-500">{formatShort(a.at, tz)}</time>
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </Card>
  )
}
