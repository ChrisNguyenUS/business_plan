// apps/crm/__tests__/lib/crm/reports/chat-metrics.test.ts
import { chatReport, durationParts, type ReportMessage } from '@/lib/crm/reports/chat-metrics'

const START = new Date('2026-12-01T00:00:00Z')
const END = new Date('2026-12-08T00:00:00Z')
const at = (day: number, h = 0, min = 0) => new Date(Date.UTC(2026, 11, day, h, min)).toISOString()

function m(conversation: string, kind: 'c' | 'u' | 'b', sent_at: string, over: Partial<ReportMessage> = {}): ReportMessage {
  return {
    conversation, sent_at, failed: false, owner_id: 'o1', sent_by: kind === 'u' ? 's1' : null,
    direction: kind === 'c' ? 'in' : 'out', sender_type: kind === 'c' ? 'contact' : kind === 'u' ? 'user' : 'bot',
    ...over,
  }
}

describe('chatReport volume', () => {
  it('counts customer, staff, bot messages and conversations in range only', () => {
    const r = chatReport([
      m('a', 'c', at(2)), m('a', 'b', at(2, 0, 1)), m('a', 'u', at(2, 1)),
      m('b', 'c', at(3)),
      m('z', 'c', at(20)), // out of range
    ], START, END, null)
    expect(r).toMatchObject({ customer: 2, bot: 1, staff: 1, conversations: 2 })
  })
  it("'api' and 'system' count as bot; a 'user' message with direction in is not a staff reply", () => {
    const r = chatReport([m('a', 'b', at(2), { sender_type: 'api' }), m('a', 'b', at(2, 1), { sender_type: 'system' })], START, END, null)
    expect(r.bot).toBe(2)
    expect(r.staff).toBe(0)
  })
})

describe('response runs', () => {
  it('measures first customer message to the next staff reply; median of odd and even sets', () => {
    const odd = chatReport([
      m('a', 'c', at(2, 0)), m('a', 'u', at(2, 0, 10)), // 10 min
      m('b', 'c', at(2, 0)), m('b', 'u', at(2, 2)), // 120 min
      m('c', 'c', at(2, 0)), m('c', 'u', at(2, 0, 30)), // 30 min
    ], START, END, null)
    expect(odd.response.medianMs).toBe(30 * 60_000)
    const even = chatReport([
      m('a', 'c', at(2, 0)), m('a', 'u', at(2, 0, 10)),
      m('b', 'c', at(2, 0)), m('b', 'u', at(2, 0, 30)),
    ], START, END, null)
    expect(even.response.medianMs).toBe(20 * 60_000)
  })
  it('several customer messages before one reply are one run, timed from the first', () => {
    const r = chatReport([m('a', 'c', at(2, 0)), m('a', 'c', at(2, 0, 20)), m('a', 'u', at(2, 1))], START, END, null)
    expect(r.response).toMatchObject({ runs: 1, answered: 1, medianMs: 3_600_000, within1h: 100 })
  })
  it('a bot reply does not answer the customer', () => {
    const r = chatReport([m('a', 'c', at(2, 0)), m('a', 'b', at(2, 0, 1))], START, END, null)
    expect(r.response).toMatchObject({ runs: 1, answered: 0, unanswered: 1, within1h: 0, medianMs: null })
  })
  it('a failed CRM send does not answer the customer, and is not a reply', () => {
    const r = chatReport([m('a', 'c', at(2, 0)), m('a', 'u', at(2, 0, 5), { failed: true })], START, END, null)
    expect(r.response.unanswered).toBe(1)
    expect(r.staff).toBe(0)
  })
  it('reply after the range end still answers a run that started inside it', () => {
    const r = chatReport([m('a', 'c', at(7, 23)), m('a', 'u', at(8, 2))], START, END, null)
    expect(r.response).toMatchObject({ runs: 1, answered: 1 })
    expect(r.staff).toBe(0) // the reply itself was sent outside the range
  })
  it('runs that start outside the range are not measured', () => {
    const r = chatReport([m('a', 'c', at(30, 0)), m('a', 'u', at(30, 1))], START, END, null)
    expect(r.response.runs).toBe(0)
    expect(r.response.within1h).toBeNull()
  })
  it('within 1 h / 24 h are shares of all runs, unanswered included; new run after a reply', () => {
    const r = chatReport([
      m('a', 'c', at(2, 0)), m('a', 'u', at(2, 0, 30)), // within 1 h
      m('a', 'c', at(3, 0)), m('a', 'u', at(3, 5)), // within 24 h
      m('b', 'c', at(2, 0)), m('b', 'u', at(4, 0)), // 48 h
      m('c', 'c', at(2, 0)), // unanswered
    ], START, END, null, END)
    expect(r.response).toMatchObject({ runs: 4, answered: 3, unanswered: 1, within1h: 25, within24h: 50 })
  })
})

describe('run start and young runs', () => {
  it('a run that began before the range (look-back rows) is not counted, even if more customer messages come inside', () => {
    const r = chatReport([m('a', 'c', new Date(START.getTime() - 3 * 3_600_000).toISOString()), m('a', 'c', new Date(START.getTime() + 3_600_000).toISOString()), m('a', 'u', new Date(START.getTime() + 2 * 3_600_000).toISOString())], START, END, null, END)
    expect(r.response.runs).toBe(0)
  })
  it('a waiting run younger than 1 h / 24 h is left out of that percentage', () => {
    const now = new Date(at(5, 12))
    const msgs = [m('a', 'c', at(2, 0)), m('a', 'u', at(2, 0, 10)), m('b', 'c', at(5, 11, 30))]
    const r = chatReport(msgs, START, END, null, now)
    expect(r.response).toMatchObject({ runs: 2, unanswered: 1, within1h: 100, within24h: 100 })
    const later = chatReport(msgs, START, END, null, new Date(at(5, 13)))
    expect(later.response.within1h).toBe(50)
    expect(later.response.within24h).toBe(100)
  })
})

describe('per staff and staff filter', () => {
  const msgs = [
    m('a', 'c', at(2, 0), { owner_id: 'o1' }), m('a', 'u', at(2, 0, 10), { sent_by: 's1', owner_id: 'o1' }),
    m('b', 'c', at(2, 0), { owner_id: 'o2' }), m('b', 'u', at(2, 1), { sent_by: 's2', owner_id: 'o2' }),
    m('b', 'u', at(2, 2), { sent_by: null, owner_id: 'o2' }), // typed in ChatbotX
    m('b', 'u', at(2, 3), { sent_by: 's2', owner_id: 'o2', failed: true }),
  ]
  it('admin overview: replies and failed sends per staff, "other" row for sent_by null', () => {
    const r = chatReport(msgs, START, END, null)
    expect(r.perStaff).toEqual([
      { id: 's2', replies: 1, failed: 1 },
      { id: 's1', replies: 1, failed: 0 },
      { id: null, replies: 1, failed: 0 },
    ])
  })
  it('staff filter: replies they sent; customer, conversations and response of the customers they own', () => {
    const r = chatReport(msgs, START, END, 'o2')
    expect(r.perStaff).toEqual([])
    expect(r).toMatchObject({ customer: 1, conversations: 1 })
    expect(r.response).toMatchObject({ runs: 1, answered: 1, medianMs: 3_600_000 })
    const byS1 = chatReport(msgs, START, END, 's1')
    expect(byS1.staff).toBe(1)
    expect(byS1.customer).toBe(0) // s1 owns no customers here
  })
})

describe('durationParts', () => {
  it('buckets', () => {
    expect(durationParts(12 * 60_000)).toEqual({ unit: 'minutes', n: 12, rest: 0 })
    expect(durationParts(200 * 60_000)).toEqual({ unit: 'hours', n: 3, rest: 20 })
    expect(durationParts(72 * 3_600_000)).toEqual({ unit: 'days', n: 3, rest: 0 })
  })
})
