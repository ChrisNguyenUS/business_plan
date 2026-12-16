'use client'

import { createContext, useContext } from 'react'
import { FollowUpBadge } from '@/components/followup/FollowUpBadge'
import { daysSinceContact } from '@/lib/crm/last-contact'
import { followUpStatus } from '@/lib/followup/status'
import { formatDate, formatShort } from '@/lib/crm/tz'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { OPEN_STAGES } from '@/lib/crm/stages'
import type { FollowUpTask, Interaction, Prospect, TeamMember } from '@/lib/crm/types'
import { FollowUpBlock } from './FollowUpBlock'
import { StageControl } from './StageControl'
import { vi } from '@/i18n/vi'

/** ProspectHeader owns the "convert to client" dialog; cards below it ask it to open. */
export const ConvertOpenContext = createContext<() => void>(() => {})

export function PipelineCard({ prospect: p, task, team, openSchedule = false, nowIso }: { prospect: Prospect; task: FollowUpTask | null; team: TeamMember[]; openSchedule?: boolean; nowIso: string }) {
  const openConvert = useContext(ConvertOpenContext)
  const tz = useTimeZone()
  const now = new Date(nowIso)
  const follow = followUpStatus(p, now, tz)
  const closed = p.stage === 'signed' || p.stage === 'lost'
  const current = OPEN_STAGES.findIndex((s) => s === p.stage)
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4">
      <h2 className="mb-4 font-semibold">{vi.pipeline.title}</h2>
      <ol className="mb-4 flex items-start">
        {OPEN_STAGES.map((s, i) => (
          <li key={s} className="relative flex flex-1 flex-col items-center gap-1 text-center">
            {i > 0 && <span className={`absolute top-2 right-1/2 h-px w-full ${i <= current ? 'bg-violet-300' : 'bg-neutral-200'}`} aria-hidden />}
            <span className={`relative size-4 rounded-full border-2 ${i === current ? 'border-violet-600 bg-violet-600' : i < current ? 'border-violet-300 bg-violet-300' : 'border-neutral-300 bg-white'}`} aria-current={i === current ? 'step' : undefined} />
            <span className={`text-[11px] leading-tight ${i === current ? 'font-semibold text-violet-700' : 'text-neutral-500'}`}>{vi.stage[s]}</span>
          </li>
        ))}
      </ol>
      {p.stage === 'appointment' && p.appointment_at && (
        <p className="mb-3 text-sm"><span className="text-neutral-500">{vi.pipeline.appointment}: </span><span className="font-medium">{formatShort(p.appointment_at, tz)}</span></p>
      )}
      <div className="mb-4"><FollowUpBlock prospectId={p.id} task={task} team={team} closed={closed} startEditing={openSchedule && !closed} nowIso={nowIso} /></div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <FollowUpBadge follow={follow} />
          <p className="text-xs text-neutral-500">{vi.detail.lastContact(daysSinceContact(p.last_contacted_at, now, tz))}</p>
        </div>
        <StageControl prospect={p} onPickSigned={openConvert} />
      </div>
    </section>
  )
}

export function QuickInfoCard({ total, last, task }: { total: number; last: Interaction | null; task: FollowUpTask | null }) {
  const tz = useTimeZone()
  const cell = (label: string, value: string, sub?: string) => (
    <div className="rounded-lg bg-neutral-50 p-3">
      <dt className="text-xs text-neutral-500">{label}</dt>
      <dd className="mt-1 text-sm font-semibold">{value}</dd>
      {sub && <dd className="mt-0.5 line-clamp-1 text-xs text-neutral-500">{sub}</dd>}
    </div>
  )
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4">
      <h2 className="mb-3 font-semibold">{vi.stats.title}</h2>
      <dl className="grid grid-cols-3 gap-2">
        {cell(vi.stats.talks, String(total))}
        {cell(vi.stats.last, last ? formatDate(last.occurred_at, tz) : vi.stats.none, last ? vi.outcome[last.outcome] : undefined)}
        {cell(vi.stats.next, task ? formatShort(task.due_at, tz) : vi.stats.none, task?.next_action ?? undefined)}
      </dl>
    </section>
  )
}
