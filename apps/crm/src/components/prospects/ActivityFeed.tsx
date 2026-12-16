'use client'

import { useMemo, useState } from 'react'
import { ArrowRightLeft, CalendarCheck, CalendarClock, CalendarX, History, MessageSquare, NotebookPen, Pencil, UserPlus } from 'lucide-react'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { ACTIVITY_FILTERS, buildActivity, filterActivity, type ActivityFilter, type ActivityItem } from '@/lib/crm/activity'
import { formatShort } from '@/lib/crm/tz'
import type { FollowUpTask, Interaction, InteractionRevision, NoteRevision, StageEvent, TeamMember } from '@/lib/crm/types'
import { EditInteractionDialog } from './EditInteractionDialog'
import { memberName } from './FollowUpBlock'
import { vi } from '@/i18n/vi'

const OUTCOME_TONE: Record<Interaction['outcome'], string> = {
  reached: 'bg-emerald-50 text-emerald-700',
  no_answer: 'bg-neutral-100 text-neutral-600',
  callback: 'bg-sky-50 text-sky-700',
  refused: 'bg-red-50 text-red-700',
  invalid_number: 'bg-red-50 text-red-700',
}

function Meta({ at, by, icon: Icon, text }: { at: string; by: string | null; icon: typeof MessageSquare; text: string }) {
  return (
    <div className="flex items-start gap-2 text-xs text-neutral-500">
      <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{at} · {text}{by ? ` · ${vi.detail.by(by)}` : ''}</span>
    </div>
  )
}

type Props = {
  interactions: Interaction[]
  events: StageEvent[]
  followUps: FollowUpTask[]
  noteRevisions: NoteRevision[]
  interactionRevisions: InteractionRevision[]
  team: TeamMember[]
  meId: string | null
  isAdmin: boolean
}

export function ActivityFeed(props: Props) {
  const { team, meId, isAdmin } = props
  const tz = useTimeZone()
  const [filter, setFilter] = useState<ActivityFilter>('all')
  const [editing, setEditing] = useState<Interaction | null>(null)
  const [revisionsOf, setRevisionsOf] = useState<Interaction | null>(null)
  const items = useMemo(() => buildActivity(props), [props])
  const shown = filterActivity(items, filter)
  const revisions = useMemo(() => {
    const m = new Map<string, InteractionRevision[]>()
    for (const r of props.interactionRevisions) m.set(r.interaction_id, [...(m.get(r.interaction_id) ?? []), r])
    return m
  }, [props.interactionRevisions])
  const who = (id: string | null) => memberName(team, id)
  const when = (iso: string) => formatShort(iso, tz)

  function render(item: ActivityItem) {
    switch (item.kind) {
      case 'created':
        return <Meta at={when(item.at)} by={item.by ? who(item.by) : null} icon={UserPlus} text={vi.activity.created} />
      case 'stage':
        return <Meta at={when(item.at)} by={item.by ? who(item.by) : null} icon={ArrowRightLeft} text={vi.detail.stageChanged(vi.stage[item.row.from_stage!], vi.stage[item.row.to_stage])} />
      case 'note':
        return (
          <div className="flex flex-col gap-1">
            <Meta at={when(item.at)} by={item.by ? who(item.by) : null} icon={NotebookPen} text={vi.activity.noteUpdated} />
            {item.row.notes && <p className="ml-5.5 line-clamp-2 text-xs text-neutral-400"><span className="font-medium">{vi.activity.oldNotes}: </span>{item.row.notes}</p>}
          </div>
        )
      case 'follow_up': {
        const icon = item.event === 'scheduled' ? CalendarClock : item.event === 'done' ? CalendarCheck : CalendarX
        const text = item.event === 'scheduled' ? `${vi.activity.scheduled} · ${vi.activity.due(when(item.row.due_at))}` : item.event === 'done' ? vi.activity.fuDone : vi.activity.fuCanceled
        return (
          <div className="flex flex-col gap-1">
            <Meta at={when(item.at)} by={item.by ? who(item.by) : null} icon={icon} text={text} />
            {item.event === 'scheduled' && item.row.next_action && <p className="ml-5.5 text-xs text-neutral-600">{vi.activity.nextStep(item.row.next_action)}</p>}
          </div>
        )
      }
      case 'talk': {
        const r = item.row
        const canEdit = isAdmin || (meId !== null && r.author_id === meId)
        const old = revisions.get(r.id) ?? []
        return (
          <div className="rounded-xl border border-neutral-200 bg-white p-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500">
              <MessageSquare className="size-3.5" aria-hidden />
              <span>{when(r.occurred_at)} · {vi.channel[r.channel]}</span>
              <span className={`rounded-full px-2 py-0.5 font-medium ${OUTCOME_TONE[r.outcome]}`}>{vi.outcome[r.outcome]}</span>
              {r.duration_minutes !== null && <span>{vi.detail.minutes(r.duration_minutes)}</span>}
              {r.author_id && <span>· {vi.detail.by(who(r.author_id))}</span>}
              {r.edited_by && <span className="italic">({vi.activity.edited})</span>}
              <span className="ml-auto flex items-center gap-1">
                {old.length > 0 && (
                  <button type="button" onClick={() => setRevisionsOf(r)} className="flex min-h-8 items-center gap-1 px-1 hover:text-neutral-900">
                    <History className="size-3.5" aria-hidden /> {vi.activity.revisions(old.length)}
                  </button>
                )}
                {canEdit && (
                  <button type="button" onClick={() => setEditing(r)} className="flex min-h-8 items-center gap-1 px-1 text-violet-700 hover:text-violet-900">
                    <Pencil className="size-3.5" aria-hidden /> {vi.activity.edit}
                  </button>
                )}
              </span>
            </div>
            {r.topics.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {r.topics.map((t) => <span key={t} className="rounded-full bg-violet-50 px-2 py-0.5 text-xs text-violet-700">{vi.topic[t]}</span>)}
              </div>
            )}
            {r.summary && <p className="mt-2 whitespace-pre-wrap text-sm">{r.summary}</p>}
            {r.customer_questions && <p className="mt-2 text-sm"><span className="font-medium">{vi.detail.questions}: </span>{r.customer_questions}</p>}
            {r.notes_to_remember && <p className="mt-1 text-sm"><span className="font-medium">{vi.detail.remember}: </span>{r.notes_to_remember}</p>}
            {item.followUp && (
              <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-neutral-50 px-2 py-1.5 text-xs text-neutral-600">
                <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                {vi.activity.due(when(item.followUp.due_at))}
                {item.followUp.next_action ? ` · ${item.followUp.next_action}` : ''}
              </p>
            )}
          </div>
        )
      }
    }
  }

  const count = (f: ActivityFilter) => filterActivity(items, f).length

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-semibold">{vi.activity.title}</h2>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={vi.activity.title}>
        {ACTIVITY_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`min-h-8 rounded-full border px-3 text-xs ${filter === f ? 'border-violet-600 bg-violet-50 font-medium text-violet-700' : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300'}`}
          >
            {vi.activity.filter[f]} <span className="text-neutral-400">{count(f)}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-neutral-500">{vi.activity.empty}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {shown.map((item) => <li key={item.id}>{render(item)}</li>)}
        </ol>
      )}

      {editing && <EditInteractionDialog key={editing.id} row={editing} open onOpenChange={(o) => { if (!o) setEditing(null) }} />}

      <Dialog open={revisionsOf !== null} onOpenChange={(o) => { if (!o) setRevisionsOf(null) }}>
        <DialogContent title={vi.activity.revisionsTitle} className="max-h-[80dvh] max-w-lg overflow-y-auto">
          <ol className="flex flex-col gap-3">
            {(revisionsOf ? revisions.get(revisionsOf.id) ?? [] : []).map((rev) => {
              const s = rev.snapshot
              return (
                <li key={rev.id} className="flex flex-col gap-1 rounded-lg border border-neutral-200 p-3 text-sm">
                  <p className="text-xs text-neutral-500">{vi.activity.revisionAt(when(rev.edited_at), who(rev.edited_by))}</p>
                  <p className="text-xs">
                    {s.occurred_at ? when(s.occurred_at) : ''}{s.channel ? ` · ${vi.channel[s.channel]}` : ''}{s.outcome ? ` · ${vi.outcome[s.outcome]}` : ''}
                  </p>
                  {s.topics && s.topics.length > 0 && <p className="text-xs text-violet-700">{s.topics.map((t) => vi.topic[t]).join(', ')}</p>}
                  {s.summary && <p className="whitespace-pre-wrap">{s.summary}</p>}
                  {s.customer_questions && <p><span className="font-medium">{vi.detail.questions}: </span>{s.customer_questions}</p>}
                  {s.notes_to_remember && <p><span className="font-medium">{vi.detail.remember}: </span>{s.notes_to_remember}</p>}
                </li>
              )
            })}
          </ol>
        </DialogContent>
      </Dialog>
    </section>
  )
}
