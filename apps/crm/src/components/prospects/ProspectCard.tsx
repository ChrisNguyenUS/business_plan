'use client'

import Link from 'next/link'
import { Phone } from 'lucide-react'
import { RowActions } from './RowActions'
import { NextAction } from './NextAction'
import { StagePill } from './StagePill'
import type { FollowUp } from '@/lib/followup/status'
import type { FollowUpTask, Prospect } from '@/lib/crm/types'
import { formatShort } from '@/lib/crm/tz'
import { useTimeZone } from '@/components/time/TimeZoneContext'

/** Mobile row (used under 768px by Today and the list). */
export function ProspectCard({ prospect: p, follow, lastQuestion, task = null }: { prospect: Prospect; follow: FollowUp; lastQuestion: string | null; task?: FollowUpTask | null }) {
  const tz = useTimeZone()
  return (
    <li className="flex flex-col rounded-xl border border-neutral-200 bg-white">
      <Link href={`/prospects/${p.id}`} className="flex min-w-0 flex-col gap-1.5 p-3 pb-1">
        <span className="truncate font-medium text-neutral-900">{p.full_name}</span>
        {p.phone && (
          <span className="flex items-center gap-1 text-xs text-neutral-500">
            <Phone className="size-3" aria-hidden /> {p.phone}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-2">
          <StagePill stage={p.stage} />
          {p.stage === 'appointment' && p.appointment_at && <span className="text-xs text-neutral-500">{formatShort(p.appointment_at, tz)}</span>}
        </span>
        <NextAction prospect={p} follow={follow} lastQuestion={lastQuestion} task={task} />
      </Link>
      <div className="flex justify-end border-t border-neutral-100 px-2 py-1">
        <RowActions id={p.id} name={p.full_name} phone={p.phone} />
      </div>
    </li>
  )
}
