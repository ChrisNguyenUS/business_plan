import { CircleCheck, CircleMinus, Clock, Eye, Lock, SkipForward, type LucideIcon } from 'lucide-react'
import { LEAD_TIME_ZONE } from '@/lib/n400/activity'
import type { ProfilingRow, ProfilingStatus } from '@/lib/n400/profiling-status'

// Icon + words for every status, so state never rides on colour alone.
const STATUS_STYLE: Record<ProfilingStatus, { icon: LucideIcon; color: string }> = {
  answered: { icon: CircleCheck, color: 'text-primary' },
  ignored: { icon: Eye, color: 'text-amber-700' },
  skipped: { icon: SkipForward, color: 'text-fg-secondary' },
  not_asked: { icon: Clock, color: 'text-fg-tertiary' },
  locked: { icon: Lock, color: 'text-fg-light' },
  not_applicable: { icon: CircleMinus, color: 'text-fg-light' },
}

function formatDay(value: string | null): string | null {
  if (!value) return null
  return new Date(value).toLocaleDateString('en-US', {
    timeZone: LEAD_TIME_ZONE,
    month: 'short',
    day: 'numeric',
  })
}

function StatusText({ row }: { row: ProfilingRow }) {
  const day = formatDay(row.at)
  switch (row.status) {
    case 'answered':
      return (
        <>
          <span className="font-semibold text-fg">{row.answer}</span>
          {day && <span className="text-fg-tertiary"> · {day}</span>}
        </>
      )
    case 'ignored':
      return (
        <span className="text-amber-700">
          Shown {row.shownCount}×, no answer{day ? ` · last ${day}` : ''}
        </span>
      )
    case 'skipped':
      return <span className="text-fg-secondary">Skipped{day ? ` · ${day}` : ''}</span>
    case 'not_applicable':
      return <span className="text-fg-tertiary">Not applicable</span>
    default:
      return <span className="text-fg-tertiary">{row.note}</span>
  }
}

export default function LeadProfilingCard({ rows }: { rows: ProfilingRow[] }) {
  if (rows.length === 0) return null
  const applicable = rows.filter((r) => r.status !== 'not_applicable')
  const answered = applicable.filter((r) => r.status === 'answered').length

  return (
    <div
      className="bg-background rounded-lg p-6 border border-line"
    >
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="text-sm font-medium text-fg">
          Profiling questions
        </h3>
        <span className="text-[11px] text-fg-tertiary">
          {answered} of {applicable.length} answered
        </span>
      </div>

      <ul>
        {rows.map((row) => {
          const style = STATUS_STYLE[row.status]
          return (
            <li
              key={row.key}
              className="flex items-center gap-3 py-2.5 border-b border-line last:border-0"
            >
              <style.icon className={`size-4 shrink-0 ${style.color}`} strokeWidth={1.6} aria-hidden />
              <span
                className={`text-sm flex-1 min-w-0 ${
                  row.status === 'locked' || row.status === 'not_applicable'
                    ? 'text-fg-tertiary'
                    : 'text-fg'
                }`}
              >
                {row.question}
              </span>
              <span className="text-[13px] text-right shrink-0">
                <StatusText row={row} />
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
