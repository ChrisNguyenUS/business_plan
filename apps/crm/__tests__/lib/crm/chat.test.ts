// apps/crm/__tests__/lib/crm/chat.test.ts
import { chatActivity, chatLists, chatUrl, groupThread, isLostReturned, senderLabel, sendWindow, waitLabel } from '@/lib/crm/chat'
import type { ChatMessage } from '@/lib/crm/types'
import { ME, NOW, OTHER, daysAgo, prospect } from './fixtures'

const hoursAgo = (n: number) => new Date(NOW.getTime() - n * 3_600_000).toISOString()

describe('chatLists', () => {
  it('needsReply: customer wrote after the last human reply; bots do not count; oldest first', () => {
    const waiting2 = prospect({ last_inbound_at: hoursAgo(2), last_human_reply_at: hoursAgo(30) })
    const waiting50 = prospect({ last_inbound_at: hoursAgo(50), last_human_reply_at: null })
    const answered = prospect({ last_inbound_at: hoursAgo(5), last_human_reply_at: hoursAgo(1) })
    const never = prospect({ last_inbound_at: null })
    const r = chatLists([waiting2, answered, waiting50, never], NOW, null)
    expect(r.needsReply.map((x) => x.prospect.id)).toEqual([waiting50.id, waiting2.id])
    expect(r.needsReply[0].ms).toBe(50 * 3_600_000)
    expect(r.silent).toEqual([])
  })

  it('silent: human replied last and ≥ 24 h ago; fresh replies are not silent; oldest first', () => {
    const old = prospect({ last_inbound_at: hoursAgo(100), last_human_reply_at: hoursAgo(72) })
    const fresh = prospect({ last_inbound_at: hoursAgo(100), last_human_reply_at: hoursAgo(3) })
    const edge = prospect({ last_inbound_at: null, last_human_reply_at: hoursAgo(24) })
    const mid = prospect({ last_inbound_at: null, last_human_reply_at: hoursAgo(30) })
    const r = chatLists([fresh, mid, old, edge], NOW, null)
    expect(r.silent.map((x) => x.prospect.id)).toEqual([old.id, mid.id, edge.id])
    expect(r.silent[0].ms).toBe(72 * 3_600_000)
  })

  it('lost and signed prospects are in neither list; lost + new inbound goes to lostReturned', () => {
    const lostReturned = prospect({ stage: 'lost', stage_changed_at: daysAgo(10), last_inbound_at: daysAgo(1), last_human_reply_at: daysAgo(5) })
    const lostQuiet = prospect({ stage: 'lost', stage_changed_at: daysAgo(10), last_inbound_at: daysAgo(20), last_human_reply_at: daysAgo(15) })
    const lostAnswered = prospect({ stage: 'lost', stage_changed_at: daysAgo(10), last_inbound_at: daysAgo(2), last_human_reply_at: daysAgo(1) })
    const signed = prospect({ stage: 'signed', last_inbound_at: daysAgo(1) })
    const r = chatLists([lostReturned, lostQuiet, lostAnswered, signed], NOW, null)
    expect(r.needsReply).toEqual([])
    expect(r.silent).toEqual([])
    expect(r.lostReturned.map((x) => x.prospect.id)).toEqual([lostReturned.id])
  })

  it('mine = owned by me, unowned, or follow-up assigned to me', () => {
    const mine = prospect({ owner_id: ME, last_inbound_at: hoursAgo(1) })
    const free = prospect({ owner_id: null, last_inbound_at: hoursAgo(1) })
    const theirs = prospect({ owner_id: OTHER, last_inbound_at: hoursAgo(1) })
    const assigned = prospect({ owner_id: OTHER, last_inbound_at: hoursAgo(1) })
    const tasks = new Map([[assigned.id, { assigned_to: ME }]])
    const ids = (mineOnly: string | null) => chatLists([mine, free, theirs, assigned], NOW, mineOnly, tasks).needsReply.map((x) => x.prospect.id).sort()
    expect(ids(ME)).toEqual([mine.id, free.id, assigned.id].sort())
    expect(ids(null)).toHaveLength(4)
  })
})

describe('isLostReturned', () => {
  it('needs lost + inbound after stage change + no human reply since', () => {
    expect(isLostReturned(prospect({ stage: 'lost', stage_changed_at: daysAgo(3), last_inbound_at: daysAgo(1) }))).toBe(true)
    expect(isLostReturned(prospect({ stage: 'lost', stage_changed_at: daysAgo(1), last_inbound_at: daysAgo(3) }))).toBe(false)
    expect(isLostReturned(prospect({ stage: 'hot', stage_changed_at: daysAgo(3), last_inbound_at: daysAgo(1) }))).toBe(false)
  })
})

describe('waitLabel', () => {
  it('shows hours under two days, days after', () => {
    expect(waitLabel(10 * 60_000)).toBe('dưới 1 giờ')
    expect(waitLabel(5 * 3_600_000)).toBe('5 giờ')
    expect(waitLabel(47 * 3_600_000)).toBe('47 giờ')
    expect(waitLabel(72 * 3_600_000)).toBe('3 ngày')
  })
})

describe('chatUrl', () => {
  it('builds the inbox link and encodes the conversation id', () => {
    expect(chatUrl('ws1', 'c 1')).toBe('https://chat.mannaos.com/space/ws1/inbox?conversationId=c%201')
  })
  it('is null without a workspace or conversation (button hidden)', () => {
    expect(chatUrl(undefined, 'c1')).toBeNull()
    expect(chatUrl('', 'c1')).toBeNull()
    expect(chatUrl('ws1', null)).toBeNull()
  })
})

const msg = (id: string, conv: string, at: string, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id, external_conversation_id: conv, channel: 'messenger', direction: 'in', sender_type: 'contact', sent_by: null, body: id, attachments: null, sent_at: at, ...over,
})

describe('groupThread', () => {
  it('newest conversation first, messages oldest to newest, grouped by day in the zone', () => {
    const msgs = [
      msg('b2', 'B', '2026-12-10T20:00:00Z'),
      msg('a1', 'A', '2026-12-01T10:00:00Z'),
      msg('b1', 'B', '2026-12-10T05:00:00Z'), // 23:00 Dec 9 in Chicago
      msg('a2', 'A', '2026-12-01T10:05:00Z'),
    ]
    const g = groupThread(msgs, 'America/Chicago')
    expect(g.map((c) => c.conversationId)).toEqual(['B', 'A'])
    expect(g[0].days.map((d) => d.messages.map((m) => m.id))).toEqual([['b1'], ['b2']])
    expect(g[0].days[0].label).toBe('09/12/2026')
    expect(g[1].days.map((d) => d.messages.map((m) => m.id))).toEqual([['a1', 'a2']])
  })
  it('empty in, empty out', () => expect(groupThread([], 'America/Chicago')).toEqual([]))
})

describe('senderLabel', () => {
  const names = { [ME]: 'Linh' }
  const base = msg('x', 'A', daysAgo(1))
  it('names the sender by type', () => {
    expect(senderLabel(base, 'Khách A', names)).toBe('Khách A')
    expect(senderLabel({ ...base, sender_type: 'bot' }, 'Khách A', names)).toBe('Bot')
    expect(senderLabel({ ...base, sender_type: 'user', sent_by: ME }, 'Khách A', names)).toBe('Linh')
    expect(senderLabel({ ...base, sender_type: 'user', sent_by: null }, 'Khách A', names)).toBe('Nhân viên')
    expect(senderLabel({ ...base, sender_type: 'api' }, 'Khách A', names)).toBe('CRM')
  })
})

describe('sendWindow', () => {
  const msg = (channel: string, direction: 'in' | 'out', hours: number) => ({ channel, direction, sent_at: hoursAgo(hours) })
  it('Messenger: open within 24 h, tagged 24 h to 7 d, closed after 7 d or with no inbound', () => {
    expect(sendWindow([msg('messenger', 'in', 2)], NOW)).toEqual({ open: true, humanTagged: false })
    expect(sendWindow([msg('messenger', 'in', 30)], NOW)).toEqual({ open: true, humanTagged: true })
    expect(sendWindow([msg('messenger', 'in', 24 * 7 - 1)], NOW)).toEqual({ open: true, humanTagged: true })
    expect(sendWindow([msg('messenger', 'in', 24 * 7 + 1)], NOW)).toEqual({ open: false, humanTagged: false })
    expect(sendWindow([msg('messenger', 'out', 1)], NOW)).toEqual({ open: false, humanTagged: false })
  })
  it('uses the newest inbound; our own replies do not reopen it', () => {
    expect(sendWindow([msg('instagram', 'in', 300), msg('instagram', 'in', 3), msg('instagram', 'out', 1)], NOW)).toEqual({ open: true, humanTagged: false })
    expect(sendWindow([msg('instagram', 'in', 300), msg('instagram', 'out', 1)], NOW).open).toBe(false)
  })
  it('other channels are always open', () => {
    expect(sendWindow([msg('zalo', 'in', 999)], NOW)).toEqual({ open: true, humanTagged: false })
    expect(sendWindow([], NOW)).toEqual({ open: true, humanTagged: false })
  })
})

describe('chatActivity', () => {
  const names = { u1: 'Quỳnh Trang' }
  const msg = (id: string, sent_at: string, over: Partial<ChatMessage> = {}): ChatMessage => ({
    id, external_conversation_id: 'c1', channel: 'messenger', direction: 'in', sender_type: 'contact', sent_by: null,
    body: 'x', attachments: null, sent_at, ...over,
  })

  it('groups by local day of the user zone: the same instants fall on different days in Ho Chi Minh and Chicago', () => {
    // 2026-12-10 18:00Z = 01:00 on 11 Dec in HCM, 12:00 on 10 Dec in Chicago
    const ms = [msg('a', '2026-12-10T10:00:00Z'), msg('b', '2026-12-10T18:00:00Z')]
    expect(chatActivity(ms, 'Asia/Ho_Chi_Minh', names).map((i) => i.total)).toEqual([1, 1])
    const chi = chatActivity(ms, 'America/Chicago', names)
    expect(chi).toHaveLength(1)
    expect(chi[0].total).toBe(2)
    expect(chi[0].at).toBe('2026-12-10T18:00:00Z')
  })

  it('one item per conversation per day, newest first', () => {
    const ms = [
      msg('a', '2026-12-10T10:00:00Z'),
      msg('b', '2026-12-10T11:00:00Z', { external_conversation_id: 'c2', channel: 'zalo' }),
      msg('c', '2026-12-09T10:00:00Z'),
    ]
    const r = chatActivity(ms, 'UTC', names)
    expect(r.map((i) => [i.conversationId, i.channel])).toEqual([['c2', 'zalo'], ['c1', 'messenger'], ['c1', 'messenger']])
    expect(new Set(r.map((i) => i.id)).size).toBe(3)
  })

  it('counts customer, bot and staff separately; staff by sent_by name, unnamed human = Nhân viên', () => {
    const ms = [
      msg('a', '2026-12-10T10:00:00Z'),
      msg('b', '2026-12-10T10:01:00Z', { direction: 'out', sender_type: 'user', sent_by: 'u1' }),
      msg('c', '2026-12-10T10:02:00Z', { direction: 'out', sender_type: 'user', sent_by: 'u1' }),
      msg('d', '2026-12-10T10:03:00Z', { direction: 'out', sender_type: 'user' }),
      msg('e', '2026-12-10T10:04:00Z', { direction: 'out', sender_type: 'bot' }),
    ]
    const [i] = chatActivity(ms, 'UTC', names)
    expect(i.total).toBe(5)
    expect(i.customer).toBe(1)
    expect(i.bot).toBe(1)
    expect(i.staff).toEqual([{ name: 'Quỳnh Trang', count: 2 }, { name: 'Nhân viên', count: 1 }])
  })

  it('a failed send is counted as failed and not as a staff message', () => {
    const ms = [
      msg('a', '2026-12-10T10:00:00Z', { direction: 'out', sender_type: 'user', sent_by: 'u1' }),
      msg('b', '2026-12-10T10:05:00Z', { direction: 'out', sender_type: 'user', sent_by: 'u1', delivery_failed_at: '2026-12-10T10:30:00Z' }),
    ]
    const [i] = chatActivity(ms, 'UTC', names)
    expect(i.failed).toBe(1)
    expect(i.staff).toEqual([{ name: 'Quỳnh Trang', count: 1 }])
    expect(i.total).toBe(2)
  })

  it('no messages, no items', () => {
    expect(chatActivity([], 'UTC', names)).toEqual([])
  })
})
