import Link from 'next/link'
import { ChevronRight, Phone } from 'lucide-react'
import { CallButton } from './CallButton'
import { NextAction } from './NextAction'
import { StagePill } from './StagePill'
import type { FollowUp } from '@/lib/followup/status'
import type { Prospect } from '@/lib/crm/types'
import { formatChicago } from '@/lib/crm/format'

/** Mobile row (used under 768px by Today and the list). */
export function ProspectCard({ prospect: p, follow, lastQuestion }: { prospect: Prospect; follow: FollowUp; lastQuestion: string | null }) {
  return (
    <li className="flex items-center gap-1 rounded-xl border border-neutral-200 bg-white pr-2">
      <Link href={`/prospects/${p.id}`} className="flex min-w-0 flex-1 flex-col gap-1.5 p-3">
        <span className="truncate font-medium text-neutral-900">{p.full_name}</span>
        {p.phone && (
          <span className="flex items-center gap-1 text-xs text-neutral-500">
            <Phone className="size-3" aria-hidden /> {p.phone}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-2">
          <StagePill stage={p.stage} />
          {p.stage === 'appointment' && p.appointment_at && <span className="text-xs text-neutral-500">{formatChicago(p.appointment_at)}</span>}
        </span>
        <NextAction prospect={p} follow={follow} lastQuestion={lastQuestion} />
      </Link>
      {p.phone && <CallButton phone={p.phone} name={p.full_name} />}
      <ChevronRight className="size-4 shrink-0 text-neutral-400" aria-hidden />
    </li>
  )
}
