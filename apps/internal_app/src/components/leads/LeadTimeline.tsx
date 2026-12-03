import {
  BellOff,
  Calendar,
  ChartLine,
  CheckCheck,
  Circle,
  CircleCheck,
  CircleCheckBig,
  CircleHelp,
  CircleMinus,
  CircleX,
  GraduationCap,
  History,
  ListChecks,
  MapPin,
  Megaphone,
  MousePointerClick,
  Share2,
  Star,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { describeEvent } from '@/lib/n400/timeline'
import { LEAD_TIME_ZONE, type ActivityDay, type ActivityItem } from '@/lib/n400/activity'
import type { PromptDefinitionRow } from '@/lib/n400/profiling-status'

type Questions = ReadonlyMap<string, PromptDefinitionRow>

function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString('en-US', {
    timeZone: LEAD_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatDayHeading(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

// lib/n400/timeline.ts names events with Material Symbols names; the UI maps them here.
const EVENT_ICONS: Record<string, LucideIcon> = {
  person_add: UserPlus,
  task_alt: CircleCheckBig,
  home_pin: MapPin,
  school: GraduationCap,
  quiz: ListChecks,
  help: CircleHelp,
  check_circle: CircleCheck,
  cancel: CircleX,
  campaign: Megaphone,
  ads_click: MousePointerClick,
  do_not_disturb_on: CircleMinus,
  event: Calendar,
  done_all: CheckCheck,
  insights: ChartLine,
  share: Share2,
  star: Star,
  group_add: Users,
  notifications_off: BellOff,
}

function Icon({ name }: { name: string }) {
  const Glyph = EVENT_ICONS[name] ?? Circle
  return (
    <div className="size-7 rounded-md bg-brand-soft flex items-center justify-center shrink-0">
      <Glyph className="size-3.5 text-primary" strokeWidth={1.6} aria-hidden />
    </div>
  )
}

function Item({ item, questions }: { item: ActivityItem; questions: Questions }) {
  if (item.kind === 'practice') {
    const pct = Math.round((item.correct / item.count) * 100)
    const time =
      item.startAt === item.endAt
        ? formatTime(item.endAt)
        : `${formatTime(item.startAt)} – ${formatTime(item.endAt)}`
    return (
      <li className="flex items-center gap-4 py-2.5">
        <Icon name="school" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-fg">
            Practiced {item.count} {item.count === 1 ? 'question' : 'questions'}
          </p>
          <div className="flex items-center gap-2 mt-1">
            <div className="h-1.5 w-32 rounded-full bg-hover overflow-hidden">
              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[12px] text-fg-secondary tabular-nums">
              {item.correct} correct · {pct}%
            </span>
          </div>
        </div>
        <span className="text-[11px] text-fg-tertiary shrink-0 tabular-nums">{time}</span>
      </li>
    )
  }

  const entry = describeEvent(item.event.event_type, item.event.payload ?? {}, questions)
  return (
    <li className="flex items-center gap-4 py-2.5">
      <Icon name={entry.icon} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-fg">{entry.title}</p>
        {entry.detail && <p className="text-[12px] text-fg-secondary mt-0.5">{entry.detail}</p>}
      </div>
      <span className="text-[11px] text-fg-tertiary shrink-0 tabular-nums">
        {formatTime(item.event.created_at)}
      </span>
    </li>
  )
}

export default function LeadTimeline({
  days,
  shown,
  total,
  questions,
}: {
  days: ActivityDay[]
  questions: Questions
  /** Raw events loaded — may be fewer than total for a very active lead. */
  shown: number
  total: number
}) {
  if (days.length === 0) {
    return (
      <div
        className="bg-background rounded-lg p-12 text-center border border-line"
      >
        <History className="mx-auto size-8 text-fg-light" strokeWidth={1.6} aria-hidden />
        <p className="mt-3 text-fg-secondary font-medium">No activity recorded yet</p>
      </div>
    )
  }

  return (
    <div
      className="bg-background rounded-lg p-6 border border-line"
    >
      <div className="flex items-baseline justify-between mb-3">
        <h3 className="text-sm font-medium text-fg">Activity</h3>
        <span className="text-[11px] text-fg-tertiary">
          {shown < total
            ? `${shown} most recent of ${total} events`
            : `${total} ${total === 1 ? 'event' : 'events'}`}
        </span>
      </div>

      <div className="space-y-4">
        {days.map((day) => (
          <section key={day.day}>
            <h4 className="text-xs text-fg-tertiary border-b border-line pb-1.5">
              {formatDayHeading(day.day)}
            </h4>
            <ol>
              {day.items.map((item) => (
                <Item
                  key={item.kind === 'practice' ? item.id : item.event.id}
                  item={item}
                  questions={questions}
                />
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  )
}
