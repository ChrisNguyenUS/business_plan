import { BadgeCheck, CalendarCheck, CircleSlash, Flame, Hourglass, MessagesSquare, Sparkles } from 'lucide-react'
import type { Stage } from '@/lib/crm/stages'
import { vi } from '@/i18n/vi'

// Stage colours stay off red / amber / green: those mean follow-up status.
const STYLE: Record<Stage, { cls: string; Icon: typeof Flame }> = {
  new: { cls: 'bg-violet-50 text-violet-700', Icon: Sparkles },
  consulting: { cls: 'bg-violet-50 text-violet-700', Icon: MessagesSquare },
  hot: { cls: 'bg-orange-50 text-orange-700', Icon: Flame },
  appointment: { cls: 'bg-sky-50 text-sky-700', Icon: CalendarCheck },
  deciding: { cls: 'bg-indigo-50 text-indigo-700', Icon: Hourglass },
  signed: { cls: 'bg-teal-50 text-teal-700', Icon: BadgeCheck },
  lost: { cls: 'bg-neutral-100 text-neutral-600', Icon: CircleSlash },
}

export function StagePill({ stage }: { stage: Stage }) {
  const { cls, Icon } = STYLE[stage]
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap ${cls}`}>
      <Icon className="size-3.5" aria-hidden /> {vi.stage[stage]}
    </span>
  )
}
