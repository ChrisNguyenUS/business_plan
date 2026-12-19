// apps/crm/__tests__/lib/crm/chat-inbox.test.ts
import { agoParts, buildInbox, highlight, ilikePattern, matchesPerson, normalizeQuery, parseInboxParams, statusOf, type InboxLink, type InboxParams } from '@/lib/crm/chat-inbox'
import { ME, NOW, OTHER, prospect } from './fixtures'

const hoursAgo = (n: number) => new Date(NOW.getTime() - n * 3_600_000).toISOString()
let n = 0
function link(over: Partial<ReturnType<typeof prospect>> = {}, sentHoursAgo: number | null = 1, channel = 'messenger'): InboxLink {
  n += 1
  const p = prospect(over)
  return {
    linkId: `link-${String(n).padStart(3, '0')}`,
    prospect: { ...p, facebook_name: over.facebook_name ?? null },
    last: sentHoursAgo === null ? null : { channel, conversationId: `c${n}`, direction: 'in', sender_type: 'contact', sent_by: null, body: 'xin chào', sent_at: hoursAgo(sentHoursAgo), hasAttachment: false },
  }
}
const base: InboxParams = { status: 'all', staff: '', channel: '', q: null, page: 1 }

describe('normalizeQuery / ilikePattern', () => {
  it('trims, caps at 100, needs 2+ chars', () => {
    expect(normalizeQuery('  a ')).toBeNull()
    expect(normalizeQuery(' ab  cd ')).toBe('ab cd')
    expect(normalizeQuery('x'.repeat(300))).toHaveLength(100)
  })
  it('escapes LIKE wildcards and neutralises the PostgREST * alias', () => {
    expect(ilikePattern('50%_off\\')).toBe('%50\\%\\_off\\\\%')
    expect(ilikePattern('a*b')).toBe('%a_b%')
    expect(ilikePattern('a,b)or(id.eq.1')).toBe('%a,b)or(id.eq.1%') // a value, never spliced into an or() string
  })
})

describe('parseInboxParams', () => {
  const opts = { isAdmin: false, meId: ME, teamIds: [ME, OTHER] }
  it('defaults and bad values', () => {
    expect(parseInboxParams({ status: 'zzz', page: '-3', channel: 'A;B' }, opts)).toEqual({ status: 'all', staff: '', channel: '', q: null, page: 1 })
  })
  it('sales can only pick themselves, admin anyone in the team', () => {
    expect(parseInboxParams({ staff: OTHER }, opts).staff).toBe('')
    expect(parseInboxParams({ staff: ME }, opts).staff).toBe(ME)
    expect(parseInboxParams({ staff: OTHER }, { ...opts, isAdmin: true }).staff).toBe(OTHER)
    expect(parseInboxParams({ staff: 'nobody' }, { ...opts, isAdmin: true }).staff).toBe('')
  })
  it('reads status, channel, page and q', () => {
    expect(parseInboxParams({ status: 'silent', channel: 'zalo', page: '3', q: ' hi there ' }, opts)).toEqual({ status: 'silent', staff: '', channel: 'zalo', q: 'hi there', page: 3 })
  })
})

describe('statusOf', () => {
  it('maps to the Today meanings', () => {
    expect(statusOf(prospect({ last_inbound_at: hoursAgo(2), last_human_reply_at: null }), NOW)).toBe('needs_reply')
    expect(statusOf(prospect({ last_inbound_at: hoursAgo(100), last_human_reply_at: hoursAgo(30) }), NOW)).toBe('silent')
    expect(statusOf(prospect({ last_inbound_at: hoursAgo(5), last_human_reply_at: hoursAgo(1) }), NOW)).toBe('none')
    expect(statusOf(prospect({ stage: 'lost', stage_changed_at: hoursAgo(50), last_inbound_at: hoursAgo(2) }), NOW)).toBe('lost_returned')
  })
  it('lost and signed customers are never needs_reply / silent', () => {
    expect(statusOf(prospect({ stage: 'lost', stage_changed_at: hoursAgo(1), last_inbound_at: hoursAgo(5), last_human_reply_at: null }), NOW)).toBe('none')
    expect(statusOf(prospect({ stage: 'signed', last_inbound_at: hoursAgo(5) }), NOW)).toBe('none')
  })
})

describe('matchesPerson', () => {
  const p = { full_name: 'Nguyễn Đức An', phone: '+1 (214) 555-0100', facebook_name: 'An Duc' }
  it('ignores case and accents; also facebook name', () => {
    expect(matchesPerson(p, 'nguyen duc')).toBe(true)
    expect(matchesPerson(p, 'an duc')).toBe(true)
    expect(matchesPerson(p, 'xyz')).toBe(false)
  })
  it('phone by digits', () => {
    expect(matchesPerson(p, '214555')).toBe(true)
    expect(matchesPerson(p, '(214) 555')).toBe(true)
    expect(matchesPerson(p, '999')).toBe(false)
    expect(matchesPerson({ ...p, full_name: 'Bình', phone: '0912345678', facebook_name: null }, 'Lan 0912')).toBe(false)
  })
})

describe('buildInbox', () => {
  it('newest message first; links without messages last', () => {
    const a = link({}, 5), b = link({}, 1), c = link({}, null)
    const r = buildInbox([a, c, b], base, NOW)
    expect(r.rows.map((x) => x.link.linkId)).toEqual([b.linkId, a.linkId, c.linkId])
  })
  it('status, staff and channel filters', () => {
    const wait = link({ last_inbound_at: hoursAgo(2), owner_id: ME })
    const done = link({ last_inbound_at: hoursAgo(5), last_human_reply_at: hoursAgo(1), owner_id: OTHER }, 1, 'zalo')
    expect(buildInbox([wait, done], { ...base, status: 'needs_reply' }, NOW).rows.map((x) => x.link.linkId)).toEqual([wait.linkId])
    expect(buildInbox([wait, done], { ...base, staff: OTHER }, NOW).rows.map((x) => x.link.linkId)).toEqual([done.linkId])
    expect(buildInbox([wait, done], { ...base, channel: 'zalo' }, NOW).rows.map((x) => x.link.linkId)).toEqual([done.linkId])
  })
  it('search: by person or by message hit; hit carried on the row', () => {
    const named = link({ full_name: 'Lan Anh' })
    const other = link({ full_name: 'Bình' })
    const third = link({ full_name: 'Cường' })
    const hits = new Map([[other.linkId, { body: 'tôi muốn hỏi giá', sentAt: hoursAgo(3) }]])
    const r = buildInbox([named, other, third], { ...base, q: 'lan anh' }, NOW)
    expect(r.rows.map((x) => x.link.linkId)).toEqual([named.linkId])
    const r2 = buildInbox([named, other, third], { ...base, q: 'hỏi giá' }, NOW, hits)
    expect(r2.rows.map((x) => x.link.linkId)).toEqual([other.linkId])
    expect(r2.rows[0].hit?.body).toBe('tôi muốn hỏi giá')
  })
  it('paginates 50 per page and clamps the page', () => {
    const many = Array.from({ length: 120 }, (_, i) => link({}, i + 1))
    const r = buildInbox(many, { ...base, page: 3 }, NOW)
    expect(r).toMatchObject({ total: 120, pages: 3, page: 3 })
    expect(r.rows).toHaveLength(20)
    expect(buildInbox(many, { ...base, page: 99 }, NOW).page).toBe(3)
    expect(buildInbox([], base, NOW)).toMatchObject({ total: 0, pages: 1, page: 1, rows: [] })
  })
})

describe('highlight', () => {
  it('splits around the first match, keeping original casing; markup stays plain text', () => {
    const s = highlight('Cho em hỏi <b>GIÁ</b> dịch vụ', 'giá')
    expect(s.map((x) => x.text).join('')).toBe('Cho em hỏi <b>GIÁ</b> dịch vụ')
    expect(s.filter((x) => x.hit).map((x) => x.text)).toEqual(['GIÁ'])
  })
  it('no query or no match: one plain segment, clipped', () => {
    expect(highlight('abc', null)).toEqual([{ text: 'abc', hit: false }])
    expect(highlight('abc', 'zz')).toEqual([{ text: 'abc', hit: false }])
    const long = highlight('x'.repeat(500), null, 50)
    expect(long[0].text).toHaveLength(51)
  })
  it('long body: window around the match with ellipses', () => {
    const body = `${'a '.repeat(200)}needle${' b'.repeat(200)}`
    const s = highlight(body, 'needle')
    const joined = s.map((x) => x.text).join('')
    expect(joined.length).toBeLessThan(200)
    expect(joined.startsWith('…')).toBe(true)
    expect(joined.endsWith('…')).toBe(true)
    expect(s.find((x) => x.hit)?.text).toBe('needle')
  })
})

describe('agoParts', () => {
  it('buckets', () => {
    expect(agoParts(10 * 60_000)).toEqual({ unit: 'lessThanHour', n: 0 })
    expect(agoParts(5 * 3_600_000)).toEqual({ unit: 'hours', n: 5 })
    expect(agoParts(72 * 3_600_000)).toEqual({ unit: 'days', n: 3 })
  })
})
