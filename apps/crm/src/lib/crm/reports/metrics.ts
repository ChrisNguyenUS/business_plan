// apps/crm/src/lib/crm/reports/metrics.ts
// "Báo cáo" (phase 6): close rate, funnel, results by source and by staff,
// why customers stopped, and what they ask about. Pure functions over rows the
// server already read under RLS; only these aggregates reach the browser.
//
// Cohort rule: a customer belongs to the report when they were CREATED in the
// chosen period, and is counted by where they are now (signed / lost / open).
// So "tỉ lệ chốt" for March = of the customers who came in March, how many
// have signed so far. Conversations (labels, results) are counted by the time
// they happened.
import { LOST_REASONS, OUTCOMES, SOURCES, TOPICS, type LostReason, type Outcome, type Source, type Stage, type Topic } from '@/lib/crm/stages'
import type { TeamMember } from '@/lib/crm/types'

export type ReportProspect = { id: string; stage: Stage; source: Source | null; owner_id: string | null; lost_reason: LostReason | null; created_at: string }
export type ReportEvent = { prospect_id: string; to_stage: Stage; created_at: string }
export type ReportInteraction = { prospect_id: string; author_id: string | null; occurred_at: string; outcome: Outcome; topics: Topic[] }

/** The forward path; "lost" can happen from any step and is not on it. */
export const FUNNEL = ['new', 'consulting', 'hot', 'appointment', 'deciding', 'signed'] as const
export type FunnelStage = (typeof FUNNEL)[number]

const DAY = 86_400_000

/** Whole percent, or null when there is nothing to divide by. */
export function rate(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.round((part / whole) * 100)
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function eventsByProspect(events: ReportEvent[]): Map<string, ReportEvent[]> {
  const m = new Map<string, ReportEvent[]>()
  for (const e of events) m.set(e.prospect_id, [...(m.get(e.prospect_id) ?? []), e])
  return m
}

/** Furthest step on FUNNEL the customer ever reached (a lost customer keeps how far they got). */
export function furthestStep(p: ReportProspect, events: ReportEvent[]): number {
  let best = 0
  for (const s of [p.stage, ...events.map((e) => e.to_stage)]) {
    const i = (FUNNEL as readonly string[]).indexOf(s)
    if (i > best) best = i
  }
  return best
}

export type CloseSummary = {
  total: number; signed: number; lost: number; open: number
  /** signed / everyone in the cohort */
  closeRate: number | null
  /** signed / (signed + lost): of those already decided, how many signed */
  winRate: number | null
  /** median days from created to the first move into "Đã ký" */
  medianDaysToSign: number | null
}

export function closeSummary(cohort: ReportProspect[], events: ReportEvent[]): CloseSummary {
  const byP = eventsByProspect(events)
  const signed = cohort.filter((p) => p.stage === 'signed')
  const lost = cohort.filter((p) => p.stage === 'lost').length
  const days: number[] = []
  for (const p of signed) {
    const first = (byP.get(p.id) ?? []).filter((e) => e.to_stage === 'signed').map((e) => new Date(e.created_at).getTime()).sort((a, b) => a - b)[0]
    if (first !== undefined) days.push(Math.max(0, Math.round((first - new Date(p.created_at).getTime()) / DAY)))
  }
  return {
    total: cohort.length,
    signed: signed.length,
    lost,
    open: cohort.length - signed.length - lost,
    closeRate: rate(signed.length, cohort.length),
    winRate: rate(signed.length, signed.length + lost),
    medianDaysToSign: median(days),
  }
}

export type FunnelRow = { stage: FunnelStage; reached: number; ofTotal: number | null; ofPrev: number | null }

/** How many customers of the cohort got at least this far. */
export function funnel(cohort: ReportProspect[], events: ReportEvent[]): FunnelRow[] {
  const byP = eventsByProspect(events)
  const far = cohort.map((p) => furthestStep(p, byP.get(p.id) ?? []))
  return FUNNEL.map((stage, i) => {
    const reached = far.filter((f) => f >= i).length
    const prev = i === 0 ? cohort.length : far.filter((f) => f >= i - 1).length
    return { stage, reached, ofTotal: rate(reached, cohort.length), ofPrev: i === 0 ? null : rate(reached, prev) }
  })
}

export type GroupRow<K extends string> = { key: K; total: number; signed: number; lost: number; open: number; closeRate: number | null }

function group<K extends string>(cohort: ReportProspect[], keys: readonly K[], keyOf: (p: ReportProspect) => K): GroupRow<K>[] {
  return keys
    .map((key) => {
      const rows = cohort.filter((p) => keyOf(p) === key)
      const signed = rows.filter((p) => p.stage === 'signed').length
      const lost = rows.filter((p) => p.stage === 'lost').length
      return { key, total: rows.length, signed, lost, open: rows.length - signed - lost, closeRate: rate(signed, rows.length) }
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)
}

export type SourceKey = Source | 'unknown'
export function bySource(cohort: ReportProspect[]): GroupRow<SourceKey>[] {
  return group<SourceKey>(cohort, [...SOURCES, 'unknown'], (p) => p.source ?? 'unknown')
}

/** One row per staff member who owns someone in the cohort, plus "unassigned". */
export function byOwner(cohort: ReportProspect[], team: TeamMember[]): GroupRow<string>[] {
  const ids = [...team.map((m) => m.id), 'unassigned']
  return group(cohort, ids, (p) => (p.owner_id !== null && team.some((m) => m.id === p.owner_id) ? p.owner_id : 'unassigned'))
}

export type ReasonKey = LostReason | 'unknown'
export function lostReasons(cohort: ReportProspect[]): { rows: { reason: ReasonKey; count: number }[]; total: number } {
  const lost = cohort.filter((p) => p.stage === 'lost')
  const rows = ([...LOST_REASONS, 'unknown'] as ReasonKey[])
    .map((reason) => ({ reason, count: lost.filter((p) => (p.lost_reason ?? 'unknown') === reason).length }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count)
  return { rows, total: lost.length }
}

/** Labels ("Khách hỏi gì") across conversations: share of conversations that carried each label. */
export function topicStats(interactions: ReportInteraction[]): { rows: { topic: Topic; count: number; share: number | null }[]; conversations: number; labelled: number } {
  const labelled = interactions.filter((i) => i.topics.length > 0)
  const rows = TOPICS
    .map((topic) => {
      const count = labelled.filter((i) => i.topics.includes(topic)).length
      return { topic, count, share: rate(count, labelled.length) }
    })
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count)
  return { rows, conversations: interactions.length, labelled: labelled.length }
}

/** How contact attempts ended; reachRate = conversations where the customer was reached. */
export function outcomeStats(interactions: ReportInteraction[]): { rows: { outcome: Outcome; count: number }[]; total: number; reachRate: number | null } {
  const rows = OUTCOMES.map((outcome) => ({ outcome, count: interactions.filter((i) => i.outcome === outcome).length })).filter((r) => r.count > 0)
  return { rows, total: interactions.length, reachRate: rate(interactions.filter((i) => i.outcome === 'reached').length, interactions.length) }
}
