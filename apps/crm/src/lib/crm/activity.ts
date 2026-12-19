// apps/crm/src/lib/crm/activity.ts
// One newest-first activity feed for the prospect page, built from the rows
// getProspectDetail returns. Pure: no clock, no zone.
import { compareTimeline } from './timeline'
import type { ChatDayItem } from './chat'
import type { FollowUpTask, Interaction, NoteRevision, OwnerEvent, ProspectEdit, StageEvent } from './types'

export type ActivityItem =
  | { kind: 'talk'; id: string; at: string; created_at: string; by: string | null; row: Interaction; followUp: FollowUpTask | null }
  | { kind: 'stage'; id: string; at: string; created_at: string; by: string | null; row: StageEvent }
  | { kind: 'owner'; id: string; at: string; created_at: string; by: string | null; row: OwnerEvent }
  | { kind: 'created'; id: string; at: string; created_at: string; by: string | null }
  | { kind: 'follow_up'; id: string; at: string; created_at: string; by: string | null; row: FollowUpTask; event: 'scheduled' | 'done' | 'canceled' }
  | { kind: 'note'; id: string; at: string; created_at: string; by: string | null; row: NoteRevision }
  | { kind: 'edit'; id: string; at: string; created_at: string; by: string | null; row: ProspectEdit }
  | { kind: 'chat'; id: string; at: string; created_at: string; by: null; row: ChatDayItem }

export const ACTIVITY_FILTERS = ['all', 'talk', 'follow_up', 'stage', 'note', 'chat'] as const
export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number]

/** A sale taking an unowned prospect for themself, as opposed to a reassignment. */
export function isClaim(e: OwnerEvent): boolean {
  return e.from_owner === null && e.to_owner !== null && e.to_owner === e.author_id
}

/**
 * - A follow-up set while logging shows inside that conversation, not twice.
 * - A follow-up closed by the next log ('done' in the same transaction) is implied by that log: hidden.
 * - 'rescheduled' rows are hidden: the new 'scheduled' row says it.
 */
export function buildActivity(rows: { interactions: Interaction[]; events: StageEvent[]; followUps: FollowUpTask[]; noteRevisions: NoteRevision[]; ownerEvents?: OwnerEvent[]; edits?: ProspectEdit[]; chat?: ChatDayItem[] }): ActivityItem[] {
  const logTimes = new Set(rows.interactions.map((i) => new Date(i.created_at).getTime()))
  const fromLog = new Map(rows.followUps.filter((f) => f.source_interaction_id).map((f) => [f.source_interaction_id!, f]))
  const items: ActivityItem[] = []

  for (const row of rows.interactions)
    items.push({ kind: 'talk', id: `t-${row.id}`, at: row.occurred_at, created_at: row.created_at, by: row.author_id, row, followUp: fromLog.get(row.id) ?? null })

  for (const row of rows.events)
    items.push(row.from_stage === null
      ? { kind: 'created', id: `c-${row.id}`, at: row.created_at, created_at: row.created_at, by: row.author_id }
      : { kind: 'stage', id: `s-${row.id}`, at: row.created_at, created_at: row.created_at, by: row.author_id, row })

  for (const row of rows.ownerEvents ?? [])
    items.push({ kind: 'owner', id: `o-${row.id}`, at: row.created_at, created_at: row.created_at, by: row.author_id, row })

  for (const row of rows.followUps) {
    if (!row.source_interaction_id)
      items.push({ kind: 'follow_up', id: `f-${row.id}`, at: row.created_at, created_at: row.created_at, by: row.created_by, row, event: 'scheduled' })
    if (row.closed_at && (row.status === 'done' || row.status === 'canceled') && !(row.status === 'done' && logTimes.has(new Date(row.closed_at).getTime())))
      items.push({ kind: 'follow_up', id: `f-${row.id}-${row.status}`, at: row.closed_at, created_at: row.closed_at, by: row.closed_by, row, event: row.status })
  }

  for (const row of rows.noteRevisions)
    items.push({ kind: 'note', id: `n-${row.id}`, at: row.edited_at, created_at: row.edited_at, by: row.edited_by, row })

  for (const row of rows.edits ?? [])
    items.push({ kind: 'edit', id: `x-${row.id}`, at: row.created_at, created_at: row.created_at, by: row.author_id, row })

  for (const row of rows.chat ?? [])
    items.push({ kind: 'chat', id: row.id, at: row.at, created_at: row.at, by: null, row })

  return items.sort((a, b) => compareTimeline(
    { kind: a.kind === 'stage' ? 'stage' : 'talk', at: a.at, created_at: a.created_at },
    { kind: b.kind === 'stage' ? 'stage' : 'talk', at: b.at, created_at: b.created_at },
  ))
}

export function filterActivity(items: ActivityItem[], f: ActivityFilter): ActivityItem[] {
  if (f === 'all') return items
  if (f === 'stage') return items.filter((i) => i.kind === 'stage' || i.kind === 'created' || i.kind === 'owner')
  if (f === 'note') return items.filter((i) => i.kind === 'note' || i.kind === 'edit')
  return items.filter((i) => i.kind === f)
}

/** Total conversations, the latest one, and how many actually reached the customer. */
export function talkStats(interactions: Interaction[]): { total: number; last: Interaction | null } {
  const last = interactions.reduce<Interaction | null>((m, i) => (m === null || i.occurred_at > m.occurred_at ? i : m), null)
  return { total: interactions.length, last }
}
