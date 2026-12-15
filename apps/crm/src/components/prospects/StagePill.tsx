import type { Stage } from '@/lib/crm/stages'
import { vi } from '@/i18n/vi'

const STYLE: Record<Stage, string> = {
  new: 'bg-amber-50 text-amber-700',
  consulting: 'bg-sky-50 text-sky-700',
  hot: 'bg-rose-50 text-rose-700',
  appointment: 'bg-emerald-50 text-emerald-700',
  deciding: 'bg-violet-50 text-violet-700',
  signed: 'bg-teal-50 text-teal-700',
  lost: 'bg-neutral-100 text-neutral-600',
}

export function StagePill({ stage }: { stage: Stage }) {
  return <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STYLE[stage]}`}>{vi.stage[stage]}</span>
}
