import { attention, buckets, coldRate, contactBand, contactHealth, followHealth, growth, overviewKpis, percentChange, performance, pipeline, recentActivity, sources, type StatFollowUp, type StatInteraction, type StatProspect, type StatStageEvent } from '@/lib/crm/overview/metrics'
import { parseRange } from '@/lib/crm/overview/range'

const NOW = new Date('2026-12-16T16:00:00Z')
const TZ = 'America/Chicago'
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const month = parseRange({}, NOW, TZ) // Dec 1–16, previous = Nov 15–30

let n = 0
const p = (over: Partial<StatProspect>): StatProspect => ({
  id: `p${++n}`, full_name: `Khách ${n}`, phone: null, stage: 'consulting', source: null, owner_id: A, created_at: '2026-12-05T15:00:00Z',
  created_by: A, converted_eb3_case_id: null, appointment_at: null, next_follow_up_on: null, next_follow_up_at: null, last_attempt_at: null, last_inbound_at: null, last_contacted_at: '2026-12-15T15:00:00Z',
  ...over,
})

describe('overviewKpis', () => {
  const rows = [
    p({ created_at: '2026-11-10T15:00:00Z' }), // before the previous period
    p({ created_at: '2026-11-20T15:00:00Z', stage: 'hot' }), // previous period
    p({ created_at: '2026-12-02T15:00:00Z', stage: 'new', owner_id: null, source: 'fb_ads' }),
    p({ created_at: '2026-12-03T15:00:00Z', owner_id: B, source: 'fb_ads' }),
    p({ created_at: '2026-12-04T15:00:00Z', stage: 'signed', converted_eb3_case_id: 'case1', source: 'referral' }),
    p({ created_at: '2026-12-04T16:00:00Z', stage: 'lost' }),
  ]
  const events: StatStageEvent[] = [
    { id: 'e1', prospect_id: rows[4].id, from_stage: 'deciding', to_stage: 'signed', author_id: A, created_at: '2026-12-10T15:00:00Z' },
    { id: 'e0', prospect_id: rows[1].id, from_stage: 'deciding', to_stage: 'signed', author_id: A, created_at: '2026-11-25T15:00:00Z' }, // previous period
    { id: 'e2', prospect_id: rows[4].id, from_stage: 'deciding', to_stage: 'signed', author_id: A, created_at: '2026-12-11T15:00:00Z' }, // same customer again
  ]

  it('counts each customer once and compares with the previous period', () => {
    const k = overviewKpis(rows, month, null, events, NOW, TZ)
    expect(k.total).toEqual({ value: 6, prev: 2 })
    expect(k.newCount).toEqual({ value: 4, prev: 1 })
    expect(k.consulting).toBe(2)
    expect(k.hot).toBe(1)
    expect(k.signed).toEqual({ value: 1, prev: 1 }) // a customer signed twice counts once
    expect(k.cold).toBe(0)
  })
  it('cold leads: open customers with a contact over 10 days ago, never-contacted not included', () => {
    const cold = [p({ last_contacted_at: '2026-12-01T15:00:00Z' }), p({ last_contacted_at: null }), p({ stage: 'lost', last_contacted_at: '2026-11-01T15:00:00Z' })]
    expect(overviewKpis(cold, month, null, [], NOW, TZ).cold).toBe(1)
  })
  it('has no comparison when the CRM has no data that far back', () => {
    const k = overviewKpis(rows.slice(2), month, null, events, NOW, TZ)
    expect(k.total.prev).toBeNull()
    expect(k.newCount.prev).toBeNull()
    expect(k.signed.prev).toBeNull()
    expect(percentChange(k.newCount)).toBeNull()
  })
  it('a staff filter limits every KPI; "Chưa phân công" stays CRM-wide in the pipeline', () => {
    const k = overviewKpis(rows, month, B, events, NOW, TZ)
    expect(k.total.value).toBe(1)
    expect(k.signed.value).toBe(0)
    expect(pipeline(rows, B).unassigned).toBe(1)
  })
  it('percent change', () => {
    expect(percentChange({ value: 6, prev: 2 })).toBe(200)
    expect(percentChange({ value: 3, prev: 0 })).toBeNull()
  })
  it('pipeline: active stages with closed ones apart', () => {
    const pl = pipeline(rows, null)
    expect(pl.active).toBe(4)
    expect(pl.stages.find((s) => s.stage === 'consulting')?.count).toBe(2)
    expect([pl.signed, pl.lost]).toEqual([1, 1])
    expect(pl.unassigned).toBe(1) // open and nobody owns it; closed ones never count
  })
  it('sources: customers created in the range, biggest first, unknown last when smaller', () => {
    expect(sources(rows, month, null)).toEqual({ total: 4, rows: [{ source: 'fb_ads', count: 2 }, { source: 'referral', count: 1 }, { source: 'unknown', count: 1 }] })
  })
  it('growth: new per bucket and running total', () => {
    const g = growth(rows, month, null, TZ)
    expect(g.day).toHaveLength(16)
    expect(g.day[1]).toEqual({ label: '02/12', newCount: 1, total: 3 })
    expect(g.month).toEqual([{ label: '12/2026', newCount: 4, total: 6 }])
    expect(g.week.map((w) => w.label)).toEqual(['01–06/12', '07–13/12', '14–16/12'])
  })
})

describe('buckets', () => {
  it('weeks start on Monday and are clipped to the range', () => {
    expect(buckets(month, 'week').map((b) => b.endDay - b.startDay)).toEqual([6, 7, 3])
  })
})

describe('followHealth', () => {
  it('matches the list chips and skips closed customers', () => {
    const rows = [
      p({ next_follow_up_at: '2026-12-14T15:00:00Z' }),
      p({ next_follow_up_at: '2026-12-16T22:00:00Z' }),
      p({ next_follow_up_at: '2026-12-20T15:00:00Z' }),
      p({}),
      p({ stage: 'lost' }),
    ]
    expect(followHealth(rows, null, NOW, TZ)).toMatchObject({ all: 4, overdue: 1, today: 1, scheduled: 1, none: 1 })
  })
})

describe('performance and activity', () => {
  const c1 = p({ owner_id: A, stage: 'hot' })
  const c2 = p({ owner_id: B, created_at: '2026-10-01T15:00:00Z' })
  const all = [c1, c2]
  const interactions: StatInteraction[] = [
    { id: 'i1', prospect_id: c1.id, author_id: A, occurred_at: '2026-12-10T15:00:00Z', outcome: 'reached' },
    { id: 'i2', prospect_id: c1.id, author_id: A, occurred_at: '2026-12-11T15:00:00Z', outcome: 'no_answer' },
    { id: 'i3', prospect_id: c2.id, author_id: B, occurred_at: '2026-11-01T15:00:00Z', outcome: 'reached' }, // outside
  ]
  const events: StatStageEvent[] = [
    { id: 's1', prospect_id: c1.id, from_stage: 'consulting', to_stage: 'hot', author_id: A, created_at: '2026-12-10T16:00:00Z' },
    { id: 's2', prospect_id: c1.id, from_stage: 'new', to_stage: 'consulting', author_id: A, created_at: '2026-12-09T16:00:00Z' },
    { id: 's3', prospect_id: c2.id, from_stage: 'hot', to_stage: 'consulting', author_id: B, created_at: '2026-12-09T16:00:00Z' }, // backward
    { id: 's4', prospect_id: c2.id, from_stage: 'consulting', to_stage: 'lost', author_id: B, created_at: '2026-12-09T17:00:00Z' },
  ]
  const followUps: StatFollowUp[] = [
    { id: 'f1', prospect_id: c1.id, status: 'done', due_at: '2026-12-12T15:00:00Z', created_by: A, created_at: '2026-12-10T15:05:00Z', closed_by: A, closed_at: '2026-12-12T15:30:00Z' },
    { id: 'f2', prospect_id: c2.id, status: 'canceled', due_at: '2026-12-12T15:00:00Z', created_by: B, created_at: '2026-12-01T15:00:00Z', closed_by: B, closed_at: '2026-12-02T15:00:00Z' },
  ]
  const team = [{ id: A, full_name: 'An', role: 'sales' as const }, { id: B, full_name: 'Bình', role: 'sales' as const }]

  it('counts real activity per person; customers moved forward once each', () => {
    const [a, b] = performance(team, all, interactions, events, followUps, month, NOW, TZ)
    // conversations = completed contacts only (reached / refused): no_answer does not count
    expect(a).toEqual({ id: A, assigned: 1, newCount: 1, conversations: 1, followUpsDone: 1, advanced: 1, hot: 1, cold: 0, open: 1 })
    expect(b).toEqual({ id: B, assigned: 1, newCount: 0, conversations: 0, followUpsDone: 0, advanced: 0, hot: 0, cold: 0, open: 1 })
    expect(coldRate({ cold: 1, open: 4 })).toBe(25)
    expect(coldRate({ cold: 0, open: 0 })).toBeNull()
  })
  it('activity: newest first, in range, by the chosen person', () => {
    const items = recentActivity(all, interactions, events, followUps, month, A, 20)
    expect(items[0]).toMatchObject({ kind: 'follow_up_done', prospectName: c1.full_name })
    expect(items.every((i) => i.actorId === A)).toBe(true)
    expect(items.map((i) => i.kind)).toContain('created')
    expect(recentActivity(all, interactions, events, followUps, month, null, 20).some((i) => i.key === 'i-i3')).toBe(false)
  })
})

describe('contact health and the attention list', () => {
  it('bands: 0–7 active, 8–10 at risk, over 10 cold, never apart', () => {
    expect([null, 0, 7, 8, 10, 11].map(contactBand)).toEqual(['never', 'active', 'active', 'atRisk', 'atRisk', 'cold'])
  })
  const rows = [
    p({ last_contacted_at: '2026-12-15T15:00:00Z' }), // 1 day
    p({ last_contacted_at: '2026-12-07T15:00:00Z' }), // 9 days
    p({ last_contacted_at: '2026-11-20T15:00:00Z', next_follow_up_at: '2026-12-20T15:00:00Z' }), // cold, call booked
    p({ last_contacted_at: '2026-12-01T15:00:00Z', owner_id: B }), // cold, other owner
    p({ last_contacted_at: null, created_at: '2026-12-10T15:00:00Z' }),
    p({ last_contacted_at: null, created_at: '2026-12-02T15:00:00Z' }),
    p({ stage: 'signed', last_contacted_at: '2026-10-01T15:00:00Z' }), // closed: never counted
  ]
  it('puts each open customer in one group; percentages add up', () => {
    expect(contactHealth(rows, null, NOW, TZ)).toEqual({ active: 1, atRisk: 1, cold: 2, never: 2, total: 6 })
    expect(contactHealth(rows, B, NOW, TZ)).toEqual({ active: 0, atRisk: 0, cold: 1, never: 0, total: 1 })
  })
  it('lists 8+ days oldest first, never-contacted as their own group; a booked call does not remove a cold lead', () => {
    const a = attention(rows, null, NOW, TZ)
    expect(a.stale.map((r) => r.id)).toEqual([rows[2].id, rows[3].id, rows[1].id])
    expect(a.stale.map((r) => r.days)).toEqual([26, 15, 9])
    expect(a.stale[0].follow.category).toBe('scheduled')
    expect(a.stale.map((r) => r.scheduled)).toEqual([true, false, false])
    expect(a.never.map((r) => r.id)).toEqual([rows[5].id, rows[4].id])
    expect(a.never.every((r) => r.days === null)).toBe(true)
  })
})
