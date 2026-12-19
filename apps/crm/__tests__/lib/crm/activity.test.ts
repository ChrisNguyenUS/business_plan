// apps/crm/__tests__/lib/crm/activity.test.ts
import { buildActivity, filterActivity, isClaim, talkStats } from '@/lib/crm/activity'
import type { FollowUpTask, Interaction, NoteRevision, StageEvent } from '@/lib/crm/types'

const P = 'p1'
const talk = (id: string, at: string, created = at): Interaction => ({
  id, prospect_id: P, outcome: 'reached', occurred_at: at, duration_minutes: null, channel: 'call', topics: [],
  customer_questions: null, summary: null, notes_to_remember: null, author_id: 'u1', created_at: created,
})
const fu = (over: Partial<FollowUpTask>): FollowUpTask => ({
  id: 'f', prospect_id: P, due_at: '2026-12-20T15:00:00Z', next_action: null, assigned_to: 'u1', status: 'open',
  source_interaction_id: null, created_by: 'u1', created_at: '2026-12-10T10:00:00Z', closed_by: null, closed_at: null, ...over,
})
const created: StageEvent = { id: 'e0', prospect_id: P, from_stage: null, to_stage: 'new', author_id: 'u1', created_at: '2026-12-01T10:00:00Z' }
const moved: StageEvent = { id: 'e1', prospect_id: P, from_stage: 'new', to_stage: 'consulting', author_id: 'u1', created_at: '2026-12-11T10:00:00.500Z' }
const note: NoteRevision = { id: 'n1', prospect_id: P, notes: 'cũ', edited_by: 'u2', edited_at: '2026-12-12T08:00:00Z' }

describe('buildActivity', () => {
  const t1 = talk('t1', '2026-12-10T09:55:00Z', '2026-12-10T10:00:00Z')
  const t2 = talk('t2', '2026-12-11T10:00:00Z', '2026-12-11T10:00:00.500Z')
  const fromT1 = fu({ id: 'f1', source_interaction_id: 't1', status: 'done', closed_at: '2026-12-11T10:00:00.500Z', closed_by: 'u1' })
  const manual = fu({ id: 'f2', created_at: '2026-12-13T10:00:00Z', status: 'canceled', closed_at: '2026-12-14T10:00:00Z', closed_by: 'u2' })
  const items = buildActivity({ interactions: [t1, t2], events: [created, moved], followUps: [fromT1, manual], noteRevisions: [note] })

  it('is newest first with every kind', () => {
    expect(items.map((i) => i.id)).toEqual(['f-f2-canceled', 'f-f2', 'n-n1', 's-e1', 't-t2', 't-t1', 'c-e0'])
  })
  it('puts a follow-up set while logging inside that conversation, and hides the done the next log implied', () => {
    const first = items.find((i) => i.id === 't-t1')
    expect(first?.kind === 'talk' && first.followUp?.id).toBe('f1')
    expect(items.some((i) => i.id === 'f-f1' || i.id === 'f-f1-done')).toBe(false)
  })
  it('filters by kind; "stage" includes creation', () => {
    expect(filterActivity(items, 'stage').map((i) => i.id)).toEqual(['s-e1', 'c-e0'])
    expect(filterActivity(items, 'follow_up')).toHaveLength(2)
    expect(filterActivity(items, 'all')).toBe(items)
  })
  it('shows a follow-up completed by hand', () => {
    const done = fu({ id: 'f3', status: 'done', closed_at: '2026-12-15T10:00:00Z', closed_by: 'u1' })
    expect(buildActivity({ interactions: [], events: [], followUps: [done], noteRevisions: [] }).map((i) => i.id)).toEqual(['f-f3-done', 'f-f3'])
  })
})

describe('talkStats', () => {
  it('counts and finds the latest by time talked', () => {
    expect(talkStats([])).toEqual({ total: 0, last: null })
    const s = talkStats([talk('a', '2026-12-10T00:00:00Z'), talk('b', '2026-12-12T00:00:00Z'), talk('c', '2026-12-11T00:00:00Z')])
    expect(s.total).toBe(3)
    expect(s.last?.id).toBe('b')
  })
})

describe('owner changes (042)', () => {
  const claim = { id: 'o1', prospect_id: P, from_owner: null, to_owner: 'u1', author_id: 'u1', created_at: '2026-12-02T10:00:00Z' }
  const moved = { id: 'o2', prospect_id: P, from_owner: 'u1', to_owner: 'u2', author_id: 'admin', created_at: '2026-12-03T10:00:00Z' }
  const items = buildActivity({ interactions: [], events: [created], followUps: [], noteRevisions: [], ownerEvents: [claim, moved] })

  it('sits in the feed by time and under the "stage" filter', () => {
    expect(items.map((i) => i.id)).toEqual(['o-o2', 'o-o1', 'c-e0'])
    expect(filterActivity(items, 'stage').map((i) => i.id)).toEqual(['o-o2', 'o-o1', 'c-e0'])
    expect(filterActivity(items, 'talk')).toHaveLength(0)
  })
  it('tells a claim from a reassignment', () => {
    expect(isClaim(claim)).toBe(true)
    expect(isClaim(moved)).toBe(false)
    expect(isClaim({ ...claim, author_id: 'admin' })).toBe(false)
  })
})

describe('customer info edits', () => {
  const edit = { id: 'x1', prospect_id: P, changes: [{ field: 'phone', from: '1', to: '2' }], author_id: 'u1', created_at: '2026-12-16T10:00:00Z' }
  const items = buildActivity({ interactions: [], events: [], followUps: [], noteRevisions: [note], edits: [edit] })
  it('is one item per saved change, shown with the notes', () => {
    expect(items.map((i) => i.id)).toEqual(['x-x1', 'n-n1'])
    expect(filterActivity(items, 'note').map((i) => i.id)).toEqual(['x-x1', 'n-n1'])
  })
})

describe('chat items in the feed', () => {
  const chat = { id: 'chat-c1-1', conversationId: 'c1', channel: 'messenger', at: '2026-12-11T12:00:00Z', total: 3, customer: 2, bot: 0, staff: [{ name: 'A', count: 1 }], failed: 0 }
  it('are merged newest first and found by the chat filter and "all"', () => {
    const items = buildActivity({ interactions: [talk('t1', '2026-12-10T09:55:00Z')], events: [], followUps: [], noteRevisions: [], chat: [chat] })
    expect(items.map((i) => i.kind)).toEqual(['chat', 'talk'])
    expect(filterActivity(items, 'chat').map((i) => i.id)).toEqual(['chat-c1-1'])
    expect(filterActivity(items, 'all')).toHaveLength(2)
    expect(filterActivity(items, 'talk').map((i) => i.kind)).toEqual(['talk'])
  })
})
