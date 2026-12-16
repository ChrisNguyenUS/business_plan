import type { Interaction, StageEvent, TeamMember } from '@/lib/crm/types'
import { formatChicago } from '@/lib/crm/format'
import { compareTimeline } from '@/lib/crm/timeline'
import { vi } from '@/i18n/vi'

type Item = { kind: 'talk'; at: string; created_at: string; row: Interaction } | { kind: 'stage'; at: string; created_at: string; row: StageEvent }

export function Timeline({ interactions, events, team }: { interactions: Interaction[]; events: StageEvent[]; team: TeamMember[] }) {
  const names = new Map(team.map((m) => [m.id, m.full_name ?? '']))
  const items: Item[] = [
    ...interactions.map((row) => ({ kind: 'talk' as const, at: row.occurred_at, created_at: row.created_at, row })),
    ...events.map((row) => ({ kind: 'stage' as const, at: row.created_at, created_at: row.created_at, row })),
  ].sort(compareTimeline)

  return (
    <ol className="flex flex-col gap-3">
      {items.map((it) =>
        it.kind === 'stage' ? (
          <li key={`s-${it.row.id}`} className="text-xs text-neutral-500">
            {formatChicago(it.at)} · {it.row.from_stage ? vi.detail.stageChanged(vi.stage[it.row.from_stage], vi.stage[it.row.to_stage]) : vi.detail.created}
            {it.row.author_id && names.get(it.row.author_id) ? ` · ${vi.detail.by(names.get(it.row.author_id)!)}` : ''}
          </li>
        ) : (
          <li key={`t-${it.row.id}`} className="rounded-xl border border-neutral-200 bg-white p-3">
            <div className="text-xs text-neutral-500">
              {formatChicago(it.at)} · {vi.channel[it.row.channel]}
              {it.row.outcome !== 'reached' ? ` · ${vi.outcome[it.row.outcome]}` : ''}
              {it.row.duration_minutes !== null ? ` · ${vi.detail.minutes(it.row.duration_minutes)}` : ''}
              {it.row.author_id && names.get(it.row.author_id) ? ` · ${vi.detail.by(names.get(it.row.author_id)!)}` : ''}
            </div>
            {it.row.topics.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {it.row.topics.map((t) => <span key={t} className="rounded-full bg-violet-50 px-2 py-0.5 text-xs text-violet-700">{vi.topic[t]}</span>)}
              </div>
            )}
            {it.row.customer_questions && (
              <p className="mt-2 text-sm"><span className="font-medium">{vi.detail.questions}: </span>{it.row.customer_questions}</p>
            )}
            {it.row.notes_to_remember && (
              <p className="mt-1 text-sm"><span className="font-medium">{vi.detail.remember}: </span>{it.row.notes_to_remember}</p>
            )}
          </li>
        ),
      )}
    </ol>
  )
}
