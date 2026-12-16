'use client'

import { createContext, useContext } from 'react'
import { FollowUpBadge } from '@/components/followup/FollowUpBadge'
import { daysSinceContact } from '@/lib/crm/last-contact'
import { followUpStatus } from '@/lib/followup/status'
import { formatChicago, formatChicagoDate } from '@/lib/crm/format'
import { OPEN_STAGES } from '@/lib/crm/stages'
import type { Prospect } from '@/lib/crm/types'
import { StageControl } from './StageControl'
import { vi } from '@/i18n/vi'

/** ProspectHeader owns the "convert to client" dialog; cards below it ask it to open. */
export const ConvertOpenContext = createContext<() => void>(() => {})

export function PipelineCard({ prospect: p }: { prospect: Prospect }) {
  const openConvert = useContext(ConvertOpenContext)
  const follow = followUpStatus(p, new Date())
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <FollowUpBadge follow={follow} />
          <p className="text-xs text-neutral-500">{vi.detail.lastContact(daysSinceContact(p.last_contacted_at, new Date()))}</p>
        </div>
        <StageControl prospect={p} onPickSigned={openConvert} />
      </div>
    </section>
  )
}

export function QuickInfoCard({ prospect: p, talkCount }: { prospect: Prospect; talkCount: number }) {
  const cell = (label: string, value: string) => (
    <div className="rounded-lg bg-neutral-50 p-3">
      <dt className="text-xs text-neutral-500">{label}</dt>
      <dd className="mt-1 text-sm font-semibold">{value}</dd>
    </div>
  )
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4">
      <h2 className="mb-3 font-semibold">{vi.pipeline.quick}</h2>
      <dl className="grid grid-cols-3 gap-2">
        {cell(vi.pipeline.totalTalks, String(talkCount))}
        {cell(vi.pipeline.lastContact, p.last_contacted_at ? formatChicagoDate(p.last_contacted_at) : '—')}
        {cell(vi.pipeline.appointment, p.appointment_at ? formatChicago(p.appointment_at) : vi.pipeline.none)}
      </dl>
    </section>
  )
}
