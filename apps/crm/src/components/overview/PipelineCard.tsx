import Link from 'next/link'
import { Layers } from 'lucide-react'
import type { Pipeline } from '@/lib/crm/overview/metrics'
import type { OpenStage } from '@/lib/crm/stages'
import { Card } from './Card'
import { listHref, num } from './links'
import { vi } from '@/i18n/vi'

// Same hues as StagePill.
export const STAGE_BAR: Record<OpenStage, string> = {
  new: 'bg-violet-400', consulting: 'bg-violet-600', hot: 'bg-orange-400', appointment: 'bg-sky-400', deciding: 'bg-indigo-400',
}

export function PipelineCard({ data, scope }: { data: Pipeline; scope: string | null }) {
  const o = vi.overview
  return (
    <Card icon={Layers} title={o.pipelineTitle} right={<span className="text-xs text-neutral-500">{o.pipelineTotal(num(data.active))}</span>}>
      <ul className="flex flex-col gap-1">
        {data.stages.map(({ stage, count }) => {
          const pct = data.active ? Math.round((count / data.active) * 100) : 0
          return (
            <li key={stage}>
              <Link href={listHref({ owner: scope, stage })} className="grid min-h-10 grid-cols-[7.5rem_1fr_2.5rem_2.5rem] items-center gap-3 rounded-lg px-2 text-sm hover:bg-neutral-50">
                <span className="flex items-center gap-2 truncate text-neutral-800"><span className={`size-2.5 shrink-0 rounded-full ${STAGE_BAR[stage]}`} aria-hidden />{vi.stage[stage]}</span>
                <span className="h-2 overflow-hidden rounded-full bg-neutral-100" aria-hidden><span className={`block h-full rounded-full ${STAGE_BAR[stage]}`} style={{ width: `${pct}%` }} /></span>
                <span className="text-right font-medium tabular-nums text-neutral-900">{num(count)}</span>
                <span className="text-right text-xs tabular-nums text-neutral-500">{pct}%</span>
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 border-t border-neutral-100 pt-3 text-xs text-neutral-500">{o.pipelineClosed(num(data.signed), num(data.lost))}</p>
    </Card>
  )
}
