// apps/crm/__tests__/lib/crm/reports/metrics.test.ts
import { byOwner, bySource, closeSummary, funnel, furthestStep, lostReasons, outcomeStats, rate, topicStats, type ReportEvent, type ReportInteraction, type ReportProspect } from '@/lib/crm/reports/metrics'
import type { TeamMember } from '@/lib/crm/types'

const p = (id: string, over: Partial<ReportProspect> = {}): ReportProspect => ({
  id, stage: 'new', source: 'fb_ads', owner_id: 'u1', lost_reason: null, created_at: '2026-12-01T10:00:00Z', ...over,
})
const ev = (prospect_id: string, to_stage: ReportEvent['to_stage'], created_at = '2026-12-05T10:00:00Z'): ReportEvent => ({ prospect_id, to_stage, created_at })

// a: signed after 10 days · b: reached "hot", then lost · c: still consulting · d: new, lost without reason
const cohort = [
  p('a', { stage: 'signed' }),
  p('b', { stage: 'lost', lost_reason: 'price', source: 'tiktok', owner_id: 'u2' }),
  p('c', { stage: 'consulting', source: null }),
  p('d', { stage: 'lost', owner_id: null }),
]
const events = [
  ev('a', 'consulting'), ev('a', 'deciding'), ev('a', 'signed', '2026-12-11T10:00:00Z'),
  ev('b', 'consulting'), ev('b', 'hot'), ev('b', 'lost'),
  ev('c', 'consulting'), ev('d', 'lost'),
]

describe('rate', () => {
  it('is a whole percent, null when nothing to divide by', () => {
    expect(rate(1, 3)).toBe(33)
    expect(rate(0, 0)).toBeNull()
  })
})

describe('closeSummary', () => {
  it('counts the cohort by where it is now', () => {
    expect(closeSummary(cohort, events)).toEqual({ total: 4, signed: 1, lost: 2, open: 1, closeRate: 25, winRate: 33, medianDaysToSign: 10 })
  })
  it('has no rates for an empty period', () => {
    expect(closeSummary([], [])).toMatchObject({ total: 0, closeRate: null, winRate: null, medianDaysToSign: null })
  })
})

describe('funnel', () => {
  it('keeps how far a lost customer got', () => {
    expect(furthestStep(cohort[1], events.filter((e) => e.prospect_id === 'b'))).toBe(2) // hot
    expect(furthestStep(cohort[3], [])).toBe(0)
  })
  it('counts everyone who got at least this far, with step-to-step rates', () => {
    const f = funnel(cohort, events)
    expect(f.map((r) => [r.stage, r.reached])).toEqual([['new', 4], ['consulting', 3], ['hot', 2], ['appointment', 1], ['deciding', 1], ['signed', 1]])
    expect(f[1]).toMatchObject({ ofTotal: 75, ofPrev: 75 })
    expect(f[2]).toMatchObject({ ofPrev: 67 })
    expect(f[0].ofPrev).toBeNull()
  })
})

describe('groups', () => {
  const team: TeamMember[] = [{ id: 'u1', full_name: 'An', role: 'sales' }, { id: 'u2', full_name: 'Bình', role: 'sales' }] as TeamMember[]
  it('by source, biggest first, unknown source kept', () => {
    expect(bySource(cohort).map((r) => [r.key, r.total, r.signed, r.closeRate])).toEqual([['fb_ads', 2, 1, 50], ['tiktok', 1, 0, 0], ['unknown', 1, 0, 0]])
  })
  it('by owner, with unassigned', () => {
    expect(byOwner(cohort, team).map((r) => [r.key, r.total, r.lost])).toEqual([['u1', 2, 0], ['u2', 1, 1], ['unassigned', 1, 1]])
  })
  it('lost reasons, missing reason as unknown', () => {
    expect(lostReasons(cohort)).toEqual({ rows: [{ reason: 'price', count: 1 }, { reason: 'unknown', count: 1 }], total: 2 })
  })
})

describe('conversations', () => {
  const i = (outcome: ReportInteraction['outcome'], topics: ReportInteraction['topics']): ReportInteraction => ({ prospect_id: 'a', author_id: 'u1', occurred_at: '2026-12-02T10:00:00Z', outcome, topics })
  const rows = [i('reached', ['cost', 'wait_time']), i('reached', ['cost']), i('no_answer', [])]
  it('labels as a share of labelled conversations', () => {
    expect(topicStats(rows)).toEqual({ conversations: 3, labelled: 2, rows: [{ topic: 'cost', count: 2, share: 100 }, { topic: 'wait_time', count: 1, share: 50 }] })
  })
  it('results and reach rate', () => {
    expect(outcomeStats(rows)).toEqual({ total: 3, reachRate: 67, rows: [{ outcome: 'reached', count: 2 }, { outcome: 'no_answer', count: 1 }] })
  })
})
