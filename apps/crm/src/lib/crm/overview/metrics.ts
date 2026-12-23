// apps/crm/src/lib/crm/overview/metrics.ts
// Every number on "Tổng quan", as pure functions over rows the server already read
// (RLS applies to those reads). Only these aggregates are sent to the browser.
//
// Counting rules: customers are counted once (by id), never per activity;
// "active" = open stages, "closed" = signed (Đã ký) and lost (Không tiếp tục);
// pending follow-ups come from the open task only (done / canceled never count).
import { followUpView } from '@/lib/followup/view'
import { countByFollow, type FollowCounts } from '@/lib/crm/list'
import { daysSinceContact, lastContactAt, isColdLead } from '@/lib/crm/last-contact'
import type { FollowView } from '@/lib/followup/view'
import { OPEN_STAGES, SOURCES, type OpenStage, type Source, type Stage } from '@/lib/crm/stages'
import { zoneDay } from '@/lib/crm/tz'
import type { Outcome } from '@/lib/crm/stages'
import type { Prospect, TeamMember } from '@/lib/crm/types'
import type { DateRange } from './range'

export type StatProspect = Pick<
  Prospect,
  'id' | 'full_name' | 'phone' | 'stage' | 'source' | 'owner_id' | 'created_at' | 'converted_eb3_case_id'
  | 'appointment_at' | 'next_follow_up_on' | 'next_follow_up_at' | 'last_contacted_at' | 'last_attempt_at' | 'last_inbound_at'
> & { created_by: string | null }
export type StatInteraction = { id: string; prospect_id: string; author_id: string | null; occurred_at: string; outcome: Outcome }
export type StatStageEvent = { id: string; prospect_id: string; from_stage: Stage | null; to_stage: Stage; author_id: string | null; created_at: string }
export type StatFollowUp = {
  id: string; prospect_id: string; status: 'open' | 'done' | 'rescheduled' | 'canceled'; due_at: string
  created_by: string | null; created_at: string; closed_by: string | null; closed_at: string | null
}

/** null = everyone; otherwise one staff member's id. */
export type Scope = string | null

const t = (iso: string) => new Date(iso).getTime()
const inRange = (iso: string | null, start: Date, end: Date) => iso !== null && t(iso) >= start.getTime() && t(iso) < end.getTime()
const isOpen = (s: Stage): s is OpenStage => (OPEN_STAGES as readonly string[]).includes(s)
const mine = (p: { owner_id: string | null }, scope: Scope) => scope === null || p.owner_id === scope

/** prev = null means "no comparison": the previous period starts before the CRM has any data. */
export type Compared = { value: number; prev: number | null }

export type Kpis = {
  total: Compared
  newCount: Compared
  consulting: number
  hot: number
  /** Customers moved to Đã ký during the period (each customer once). */
  signed: Compared
  /** Open customers whose last contact is more than 10 days old (snapshot, see last-contact.ts). */
  cold: number
}

/** Percent change, or null when there is nothing to compare with. */
export function percentChange(c: Compared): number | null {
  if (c.prev === null || c.prev === 0) return null
  return Math.round(((c.value - c.prev) / c.prev) * 100)
}

/**
 * Snapshot numbers (consulting, hot, cold) are "now"; total, new and signed belong to the period and are
 * compared with the period of the same length right before it. `events` must reach back to range.prevStart.
 */
export function overviewKpis(all: StatProspect[], range: DateRange, scope: Scope, events: StatStageEvent[], now: Date, tz: string): Kpis {
  const rows = all.filter((p) => mine(p, scope))
  const firstData = all.reduce((min, p) => Math.min(min, t(p.created_at)), Infinity)
  const createdBefore = (d: Date) => rows.filter((p) => t(p.created_at) < d.getTime()).length
  const ids = new Set(rows.map((p) => p.id))
  const signedIn = (start: Date, end: Date) =>
    new Set(events.filter((e) => e.to_stage === 'signed' && ids.has(e.prospect_id) && inRange(e.created_at, start, end)).map((e) => e.prospect_id)).size
  const hasPrev = firstData <= range.prevStart.getTime()
  return {
    total: { value: createdBefore(range.end), prev: firstData < range.start.getTime() ? createdBefore(range.start) : null },
    newCount: {
      value: rows.filter((p) => inRange(p.created_at, range.start, range.end)).length,
      prev: hasPrev ? rows.filter((p) => inRange(p.created_at, range.prevStart, range.prevEnd)).length : null,
    },
    consulting: rows.filter((p) => p.stage === 'consulting').length,
    hot: rows.filter((p) => p.stage === 'hot').length,
    signed: { value: signedIn(range.start, range.end), prev: hasPrev ? signedIn(range.prevStart, range.prevEnd) : null },
    cold: rows.filter((p) => isColdLead(p, now, tz)).length,
  }
}

/** Open customers by how long since the last contact. Each customer is in exactly one group. */
export type ContactHealth = { active: number; atRisk: number; cold: number; never: number; total: number }

/** 0–7 days active · 8–10 at risk · over 10 cold · no contact ever = never (no made-up day count). */
export function contactBand(days: number | null): keyof Omit<ContactHealth, 'total'> {
  if (days === null) return 'never'
  if (days <= 7) return 'active'
  if (days <= 10) return 'atRisk'
  return 'cold'
}

export function contactHealth(all: StatProspect[], scope: Scope, now: Date, tz: string): ContactHealth {
  const h: ContactHealth = { active: 0, atRisk: 0, cold: 0, never: 0, total: 0 }
  for (const p of all) {
    if (!mine(p, scope) || !isOpen(p.stage)) continue
    h[contactBand(daysSinceContact(lastContactAt(p), now, tz))]++
    h.total++
  }
  return h
}

export type AttentionRow = {
  id: string; full_name: string; phone: string | null; stage: OpenStage; owner_id: string | null
  last_contact_at: string | null; days: number | null; follow: FollowView
  /** A call-back or meeting is booked (the follow chip shows it); false = nothing scheduled. */
  scheduled: boolean
}

/**
 * Open customers who need a call: 8+ days since the last contact (oldest first), and,
 * as their own group, customers never contacted (oldest record first). The next follow-up is shown
 * beside them and never changes which group they are in.
 */
export function attention(all: StatProspect[], scope: Scope, now: Date, tz: string, cap = 200): { stale: AttentionRow[]; never: AttentionRow[] } {
  type Keyed = { row: AttentionRow; key: number }
  const stale: Keyed[] = []
  const never: Keyed[] = []
  for (const p of all) {
    if (!mine(p, scope) || !isOpen(p.stage)) continue
    const contactAt = lastContactAt(p)
    const days = daysSinceContact(contactAt, now, tz)
    if (days !== null && days < 8) continue
    const row = {
      id: p.id, full_name: p.full_name, phone: p.phone, stage: p.stage, owner_id: p.owner_id,
      last_contact_at: contactAt, days, follow: followUpView(p, now, tz),
      scheduled: Boolean(p.next_follow_up_at || p.next_follow_up_on || (p.stage === 'appointment' && p.appointment_at)),
    }
    if (contactAt === null) never.push({ row, key: t(p.created_at) })
    else stale.push({ row, key: t(contactAt) })
  }
  const done = (rows: Keyed[]) => rows.sort((a, b) => a.key - b.key).slice(0, cap).map((k) => k.row)
  return { stale: done(stale), never: done(never) }
}

export type Pipeline = { stages: { stage: OpenStage; count: number }[]; active: number; signed: number; lost: number; unassigned: number }

/** Current state (not date-bound): where every customer stands now. */
export function pipeline(all: StatProspect[], scope: Scope): Pipeline {
  const rows = all.filter((p) => mine(p, scope))
  const stages = OPEN_STAGES.map((stage) => ({ stage, count: rows.filter((p) => p.stage === stage).length }))
  return {
    stages,
    active: stages.reduce((n, s) => n + s.count, 0),
    signed: rows.filter((p) => p.stage === 'signed').length,
    lost: rows.filter((p) => p.stage === 'lost').length,
    /** Open customers nobody owns, whole CRM (a staff filter cannot apply to "nobody"). */
    unassigned: all.filter((p) => p.owner_id === null && isOpen(p.stage)).length,
  }
}

export type SourceKey = Source | 'unknown'
export type Sources = { rows: { source: SourceKey; count: number }[]; total: number }

/** Customers created in the range, by where they came from; biggest first, empty sources dropped. */
export function sources(all: StatProspect[], range: DateRange, scope: Scope): Sources {
  const rows = all.filter((p) => mine(p, scope) && inRange(p.created_at, range.start, range.end))
  const keys: SourceKey[] = [...SOURCES, 'unknown']
  const counted = keys
    .map((source) => ({ source, count: rows.filter((p) => (p.source ?? 'unknown') === source).length }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count)
  return { rows: counted, total: rows.length }
}

export type GrowthUnit = 'day' | 'week' | 'month'
export type GrowthPoint = { label: string; newCount: number; total: number }

const pad = (n: number) => String(n).padStart(2, '0')
const dm = (day: number) => {
  const d = new Date(day * 86_400_000)
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`
}

/** Buckets over the range: [startDay, endDay) day numbers, Monday weeks and calendar months clipped to the range. */
export function buckets(range: Pick<DateRange, 'startDay' | 'endDay'>, unit: GrowthUnit): { startDay: number; endDay: number; label: string }[] {
  const out: { startDay: number; endDay: number; label: string }[] = []
  let s = range.startDay
  while (s < range.endDay) {
    let e: number
    if (unit === 'day') e = s + 1
    else if (unit === 'week') e = s + (7 - ((new Date(s * 86_400_000).getUTCDay() + 6) % 7)) // next Monday
    else {
      const d = new Date(s * 86_400_000)
      e = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 86_400_000
    }
    e = Math.min(e, range.endDay)
    const d = new Date(s * 86_400_000)
    const label = unit === 'day' ? dm(s) : unit === 'week' ? (e - s === 1 ? dm(s) : `${dm(s).slice(0, 2)}–${dm(e - 1)}`) : `${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`
    out.push({ startDay: s, endDay: e, label })
    s = e
  }
  return out
}

/** New customers per bucket, and the running total at each bucket's end. */
export function growth(all: StatProspect[], range: DateRange, scope: Scope, tz: string): Record<GrowthUnit, GrowthPoint[]> {
  const days = all.filter((p) => mine(p, scope)).map((p) => zoneDay(new Date(p.created_at), tz))
  const make = (unit: GrowthUnit) =>
    buckets(range, unit).map((b) => ({
      label: b.label,
      newCount: days.filter((d) => d >= b.startDay && d < b.endDay).length,
      total: days.filter((d) => d < b.endDay).length,
    }))
  return { day: make('day'), week: make('week'), month: make('month') }
}

/** Follow-up health right now, open customers only; same categories and counts as the list chips. */
export function followHealth(all: StatProspect[], scope: Scope, now: Date, tz: string): FollowCounts {
  return countByFollow(all.filter((p) => mine(p, scope) && isOpen(p.stage)).map((p) => ({ category: followUpView(p, now, tz).category, cold: isColdLead(p, now, tz), never: lastContactAt(p) === null })))
}

const RANK: Record<Stage, number> = { new: 0, consulting: 1, hot: 2, appointment: 3, deciding: 4, signed: 5, lost: -1 }

export type PerfRow = {
  id: string
  /** Owned now, any stage. */
  assigned: number
  /** Owned now and created in the range. */
  newCount: number
  /** Completed contacts they logged in the range: outcome reached or refused (the last-contact rule). */
  conversations: number
  /** Follow-ups they marked done in the range. */
  followUpsDone: number
  /** Customers they moved forward (toward Đã ký) at least once in the range. */
  advanced: number
  /** Owned now and at "Quan tâm cao". */
  hot: number
  /** Owned now, open, last contact over 10 days ago. */
  cold: number
  /** Owned now and open: the base of the cold-lead rate. */
  open: number
}

/** Cold leads / open customers, as a whole percent; null when they own no open customer. */
export const coldRate = (r: Pick<PerfRow, 'cold' | 'open'>): number | null => (r.open === 0 ? null : Math.round((r.cold / r.open) * 100))

export function performance(team: TeamMember[], all: StatProspect[], interactions: StatInteraction[], events: StatStageEvent[], followUps: StatFollowUp[], range: DateRange, now: Date, tz: string): PerfRow[] {
  return team.map(({ id }) => {
    const owned = all.filter((p) => p.owner_id === id)
    return {
      id,
      assigned: owned.length,
      newCount: owned.filter((p) => inRange(p.created_at, range.start, range.end)).length,
      conversations: interactions.filter((i) => i.author_id === id && (i.outcome === 'reached' || i.outcome === 'refused') && inRange(i.occurred_at, range.start, range.end)).length,
      followUpsDone: followUps.filter((f) => f.status === 'done' && f.closed_by === id && inRange(f.closed_at, range.start, range.end)).length,
      advanced: new Set(
        events
          .filter((e) => e.author_id === id && e.from_stage !== null && RANK[e.to_stage] > RANK[e.from_stage] && RANK[e.from_stage] >= 0 && inRange(e.created_at, range.start, range.end))
          .map((e) => e.prospect_id),
      ).size,
      hot: owned.filter((p) => p.stage === 'hot').length,
      cold: owned.filter((p) => isColdLead(p, now, tz)).length,
      open: owned.filter((p) => isOpen(p.stage)).length,
    }
  })
}

export type ActivityKind = 'created' | 'interaction' | 'follow_up_scheduled' | 'follow_up_done' | 'stage'
export type ActivityItem = {
  key: string
  kind: ActivityKind
  at: string
  prospectId: string
  prospectName: string
  actorId: string | null
  outcome?: Outcome
  dueAt?: string
  from?: Stage
  to?: Stage
}

/** Newest first, in the range; with a staff filter, only what that person did. */
export function recentActivity(all: StatProspect[], interactions: StatInteraction[], events: StatStageEvent[], followUps: StatFollowUp[], range: DateRange, scope: Scope, limit = 30): ActivityItem[] {
  const names = new Map(all.map((p) => [p.id, p.full_name]))
  const items: ActivityItem[] = []
  const push = (i: Omit<ActivityItem, 'prospectName'>) => {
    const name = names.get(i.prospectId)
    if (name !== undefined && inRange(i.at, range.start, range.end) && (scope === null || i.actorId === scope)) items.push({ ...i, prospectName: name })
  }
  for (const p of all) push({ key: `c-${p.id}`, kind: 'created', at: p.created_at, prospectId: p.id, actorId: p.created_by })
  for (const i of interactions) push({ key: `i-${i.id}`, kind: 'interaction', at: i.occurred_at, prospectId: i.prospect_id, actorId: i.author_id, outcome: i.outcome })
  for (const e of events) {
    if (e.from_stage !== null) push({ key: `s-${e.id}`, kind: 'stage', at: e.created_at, prospectId: e.prospect_id, actorId: e.author_id, from: e.from_stage, to: e.to_stage })
  }
  for (const f of followUps) {
    push({ key: `f-${f.id}`, kind: 'follow_up_scheduled', at: f.created_at, prospectId: f.prospect_id, actorId: f.created_by, dueAt: f.due_at })
    if (f.status === 'done' && f.closed_at) push({ key: `d-${f.id}`, kind: 'follow_up_done', at: f.closed_at, prospectId: f.prospect_id, actorId: f.closed_by })
  }
  return items.sort((a, b) => t(b.at) - t(a.at)).slice(0, limit)
}

