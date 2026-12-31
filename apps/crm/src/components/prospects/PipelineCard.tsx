'use client'

import { createContext, useContext, useState } from 'react'
import { ArrowLeftRight, Check, CircleCheck, Info, X } from 'lucide-react'
import type { CallStats } from '@/lib/crm/calls'
import { formatDate, formatShort } from '@/lib/crm/tz'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { OPEN_STAGES } from '@/lib/crm/stages'
import type { FollowUpTask, Interaction, Prospect, TeamMember } from '@/lib/crm/types'
import { FollowUpBlock } from './FollowUpBlock'
import { StageDialog } from './StageDialog'
import { OutcomeDialog, type Outcome } from './OutcomeDialog'
import { vi } from '@/i18n/vi'

/** ProspectHeader owns the "convert to client" dialog; cards below it ask it to open. */
export const ConvertOpenContext = createContext<() => void>(() => {})

/** Read-only stepper: stages change only through StageDialog, never by clicking a step. */
function Stepper({ current, closed }: { current: number; closed: 'signed' | 'lost' | null }) {
  const reached = closed === 'signed' ? OPEN_STAGES.length : current
  return (
    <ol className={`flex items-start ${closed === 'lost' ? 'opacity-50' : ''}`}>
      {OPEN_STAGES.map((s, i) => {
        const done = i < reached
        const now = i === current && !closed
        return (
          <li key={s} className="relative flex flex-1 flex-col items-center gap-1.5 text-center">
            {i > 0 && <span className={`absolute top-3.5 right-[calc(50%+16px)] h-px w-[calc(100%-32px)] ${i <= reached ? 'bg-brand-400' : 'bg-neutral-200'}`} aria-hidden />}
            <span
              aria-current={now ? 'step' : undefined}
              className={`relative grid size-7 place-items-center rounded-full text-[11px] font-medium ${
                now ? 'bg-brand-600 text-white ring-4 ring-brand-100' : done ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-300' : 'bg-white text-neutral-500 ring-1 ring-neutral-300'
              }`}
            >
              {now || done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : String(i + 1).padStart(2, '0')}
            </span>
            <span className={`text-[11px] leading-tight ${now ? 'font-semibold text-brand-700' : 'text-neutral-500'}`}>{vi.stage[s]}</span>
          </li>
        )
      })}
    </ol>
  )
}

export function PipelineCard({ prospect: p, task, team, openSchedule = false, nowIso }: { prospect: Prospect; task: FollowUpTask | null; team: TeamMember[]; openSchedule?: boolean; nowIso: string }) {
  const openConvert = useContext(ConvertOpenContext)
  const tz = useTimeZone()
  const [stageOpen, setStageOpen] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const closed = p.stage === 'signed' || p.stage === 'lost' ? p.stage : null
  const current = OPEN_STAGES.findIndex((s) => s === p.stage)
  const readOnly = p.converted_client_id !== null

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{vi.pipeline.title}</h2>
        <div className="flex items-center gap-2">
          <span className="text-xs text-neutral-500">{vi.stageControl.current}:</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${closed === 'signed' ? 'bg-charcoal text-white' : closed === 'lost' ? 'bg-red-50 text-red-700' : 'bg-brand-50 text-brand-700'}`}>{vi.stage[p.stage]}</span>
          {closed !== 'signed' && !readOnly && (
            <button type="button" onClick={() => setStageOpen(true)} className="flex h-8 items-center gap-1.5 rounded-lg border border-brand-200 px-2.5 text-xs font-medium text-brand-700 hover:bg-brand-50">
              <ArrowLeftRight className="size-3.5" aria-hidden /> {vi.stageControl.change}
            </button>
          )}
        </div>
      </div>

      <Stepper current={current} closed={closed} />

      {p.stage === 'appointment' && p.appointment_at && (
        <p className="mt-3 text-center text-xs"><span className="text-neutral-500">{vi.pipeline.appointment}: </span><span className="font-medium">{formatShort(p.appointment_at, tz)}</span></p>
      )}

      <div className="mt-5"><FollowUpBlock prospectId={p.id} task={task} team={team} closed={closed !== null} startEditing={openSchedule && !closed} nowIso={nowIso} /></div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4">
        <span className="flex items-center gap-1.5 text-sm font-medium text-neutral-800">
          {vi.result.label}
          <span title={vi.result.info} aria-label={vi.result.info} className="text-neutral-400"><Info className="size-3.5" aria-hidden /></span>
        </span>
        {closed === 'signed' ? (
          <span className="flex items-center gap-1.5 rounded-lg bg-charcoal px-3 py-1.5 text-sm font-medium text-white"><CircleCheck className="size-4" aria-hidden /> {vi.stage.signed}</span>
        ) : closed === 'lost' ? (
          <span className="flex max-w-full flex-col items-end text-right">
            <span className="flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-sm font-medium text-red-700"><X className="size-4" aria-hidden /> {vi.result.lostSince(p.lost_reason ? vi.lostReason[p.lost_reason] : '—')}</span>
            {p.lost_note && <span className="mt-1 line-clamp-2 text-xs text-neutral-500">{p.lost_note}</span>}
          </span>
        ) : !readOnly && (
          <div className="flex gap-2">
            <button type="button" onClick={() => setOutcome('signed')} className="flex h-9 items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 text-sm font-medium text-brand-700 hover:bg-brand-100">
              <CircleCheck className="size-4" aria-hidden /> {vi.stage.signed}
            </button>
            <button type="button" onClick={() => setOutcome('lost')} className="flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-sm font-medium text-red-700 hover:bg-red-100">
              <X className="size-4" aria-hidden /> {vi.stage.lost}
            </button>
          </div>
        )}
      </div>

      <StageDialog key={String(stageOpen)} prospectId={p.id} current={p.stage} open={stageOpen} onOpenChange={setStageOpen} />
      {outcome && <OutcomeDialog key={outcome} prospectId={p.id} initial={outcome} open onOpenChange={(o) => { if (!o) setOutcome(null) }} onPickSigned={openConvert} />}
    </section>
  )
}

export function QuickInfoCard({ total, calls, last, task, chatAt = null }: { total: number; calls: CallStats; last: Interaction | null; task: FollowUpTask | null; chatAt?: string | null }) {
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
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cell(vi.stats.talks, String(total))}
        {cell(vi.stats.calls, String(calls.total), calls.total ? vi.stats.callsReached(calls.reached) : undefined)}
        {/* A staff chat reply newer than the last logged talk wins (owner 2026-12-18: chat replies count as contact). */}
        {chatAt && (!last || Date.parse(chatAt) > Date.parse(last.occurred_at))
          ? cell(vi.stats.last, formatDate(chatAt, tz), vi.stats.chat)
          : cell(vi.stats.last, last ? formatDate(last.occurred_at, tz) : vi.stats.none, last ? vi.outcome[last.outcome] : undefined)}
        {cell(vi.stats.next, task ? formatShort(task.due_at, tz) : vi.stats.none, task?.next_action ?? undefined)}
      </dl>
    </section>
  )
}
