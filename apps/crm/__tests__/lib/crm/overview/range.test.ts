import { parseRange } from '@/lib/crm/overview/range'

// 2026-12-16 10:00 in Chicago.
const NOW = new Date('2026-12-16T16:00:00Z')
const TZ = 'America/Chicago'

describe('parseRange', () => {
  it('defaults to this month, up to the end of today, compared with the same number of days before', () => {
    const r = parseRange({}, NOW, TZ)
    expect(r.key).toBe('month')
    expect([r.from, r.to]).toEqual(['2026-12-01', '2026-12-16'])
    expect(r.start.toISOString()).toBe('2026-12-01T06:00:00.000Z') // midnight Chicago
    expect(r.end.toISOString()).toBe('2026-12-17T06:00:00.000Z')
    expect(r.prevStart.toISOString()).toBe('2026-11-15T06:00:00.000Z')
    expect(r.prevEnd).toEqual(r.start)
  })
  it('today, 7 and 30 days include today', () => {
    expect(parseRange({ range: 'today' }, NOW, TZ).from).toBe('2026-12-16')
    expect(parseRange({ range: '7d' }, NOW, TZ).from).toBe('2026-12-10')
    expect(parseRange({ range: '30d' }, NOW, TZ).from).toBe('2026-11-17')
  })
  it('this week starts on Monday', () => {
    // 2026-12-16 is a Wednesday
    expect(parseRange({ range: 'week' }, NOW, TZ)).toMatchObject({ from: '2026-12-14', to: '2026-12-16' })
    expect(parseRange({ range: 'week' }, new Date('2026-12-14T16:00:00Z'), TZ).from).toBe('2026-12-14')
  })
  it('last month is the whole previous calendar month', () => {
    const r = parseRange({ range: 'last_month' }, NOW, TZ)
    expect([r.from, r.to]).toEqual(['2026-11-01', '2026-11-30'])
  })
  it('custom needs two valid dates in order, else falls back to this month', () => {
    expect(parseRange({ range: 'custom', from: '2026-10-05', to: '2026-10-20' }, NOW, TZ)).toMatchObject({ key: 'custom', from: '2026-10-05', to: '2026-10-20' })
    expect(parseRange({ range: 'custom', from: '2026-10-20', to: '2026-10-05' }, NOW, TZ).key).toBe('month')
    expect(parseRange({ range: 'custom', from: '2026-02-30', to: '2026-03-01' }, NOW, TZ).key).toBe('month')
  })
  it('uses the viewer zone: late evening in Chicago is already tomorrow in Vietnam', () => {
    const late = new Date('2026-12-17T03:00:00Z') // 21:00 Dec 16 Chicago, 10:00 Dec 17 Vietnam
    expect(parseRange({ range: 'today' }, late, TZ).from).toBe('2026-12-16')
    expect(parseRange({ range: 'today' }, late, 'Asia/Ho_Chi_Minh').from).toBe('2026-12-17')
  })
})
