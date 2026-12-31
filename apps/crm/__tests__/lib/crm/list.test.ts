// apps/crm/__tests__/lib/crm/list.test.ts
import { countByFollow, filterProspects, matchesChip, matchesTemps, pageItems, parseListFilters, parseTemps, searchProspects, sortByUrgency, toListProspect } from '@/lib/crm/list'
import { followUpView, type FollowCategory } from '@/lib/followup/view'
import { ME, NOW, OTHER, daysAgo, prospect } from './fixtures'

const TZ = 'America/Chicago'

describe('parseListFilters', () => {
  it('keeps only known keys and uuids, and never reads search text from the URL', () => {
    expect(parseListFilters({ stage: 'hot', owner: 'me', follow: 'overdue', source: 'tiktok', q: '7135550100' }))
      .toEqual({ stage: 'hot', owner: 'me', follow: 'overdue', source: 'tiktok', service: null, created: null, phone: null, call: null })
    expect(parseListFilters({ stage: 'x', owner: 'not-a-uuid', follow: 'blue', source: ['a', 'b'], service: 'nope' }))
      .toEqual({ stage: null, owner: null, follow: null, source: null, service: null, created: null, phone: null, call: null })
  })
  it('reads the service filter (055) only when it is a known service', () => {
    expect(parseListFilters({ service: 'bao_lanh' }).service).toBe('bao_lanh')
    expect(parseListFilters({ service: 'eb4' }).service).toBeNull()
  })
  it('maps old ?color= links onto the status chips', () => {
    expect(parseListFilters({ color: 'red' }).follow).toBe('overdue')
    expect(parseListFilters({ color: 'yellow' }).follow).toBe('today')
    expect(parseListFilters({ color: 'ok' }).follow).toBeNull()
  })
  it('accepts the "Lead nguội" and "Chưa từng liên hệ" chips', () => {
    expect(parseListFilters({ follow: 'cold' }).follow).toBe('cold')
    expect(parseListFilters({ follow: 'never' }).follow).toBe('never')
  })
})

describe('filterProspects', () => {
  const an = prospect({ full_name: 'Nguyễn Văn An', phone: '(713) 555-0100', facebook_name: 'An Nguyen', email: 'an@example.com', stage: 'hot', last_contacted_at: daysAgo(5), source: 'tiktok' })
  const binh = prospect({ full_name: 'Trần Bình', owner_id: OTHER, stage: 'consulting', last_contacted_at: daysAgo(1) })
  const chi = prospect({ full_name: 'Lê Chi', owner_id: null, stage: 'new', created_at: daysAgo(0), last_contacted_at: null })
  const rows = [an, binh, chi]
  const none = { stage: null, owner: null, follow: null, source: null, created: null }

  it('searches name without accents, phone digits, Facebook name and email', () => {
    expect(searchProspects(rows, 'nguyen van')).toEqual([an])
    expect(searchProspects(rows, '555 0100')).toEqual([an])
    expect(searchProspects(rows, 'binh')).toEqual([binh])
    expect(searchProspects(rows, 'An Nguyen')).toEqual([an])
    expect(searchProspects(rows, 'an@example')).toEqual([an])
  })
  it('an empty search keeps everyone', () => {
    expect(searchProspects(rows, '   ')).toEqual(rows)
  })
  it('filters by owner me / none / id', () => {
    expect(filterProspects(rows, { ...none, owner: 'me' }, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, owner: 'none' }, ME)).toEqual([chi])
    expect(filterProspects(rows, { ...none, owner: OTHER }, ME)).toEqual([binh])
  })
  it('filters by stage and source; the follow-up chip is left to the browser', () => {
    expect(filterProspects(rows, { ...none, stage: 'hot' }, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, source: 'tiktok' }, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, follow: 'overdue' }, ME)).toEqual(rows)
  })
  it('filters by created day in the viewer zone (links from Tổng quan)', () => {
    // NOW = 2026-12-15 10:00 Chicago; chi was created at NOW, an and binh 30 days earlier.
    expect(parseListFilters({ from: '2026-12-15', to: '2026-12-15' }).created).toEqual({ from: '2026-12-15', to: '2026-12-15' })
    expect(parseListFilters({ from: '2026-12-15', to: '2026-12-01' }).created).toBeNull()
    expect(filterProspects(rows, { ...none, created: { from: '2026-12-15', to: '2026-12-15' } }, ME)).toEqual([chi])
  })
  it('hides signed and lost customers unless that stage is picked', () => {
    const won = prospect({ full_name: 'Đã Ký', stage: 'signed' })
    const gone = prospect({ full_name: 'Không Tiếp', stage: 'lost' })
    const mixed = [an, won, binh, gone, chi]
    expect(filterProspects(mixed, none, ME)).toEqual(rows)
    expect(filterProspects(mixed, { ...none, stage: 'signed' }, ME)).toEqual([won])
    expect(filterProspects(mixed, { ...none, stage: 'lost' }, ME)).toEqual([gone])
  })
})

describe('phone and call filters', () => {
  const none = { stage: null, owner: null, follow: null, source: null, created: null }
  const reached = prospect({ phone: '+84 901 234 567', calls: { total: 3, reached: 1 } })
  const missed = prospect({ phone: '713-555-0100', calls: { total: 2, reached: 0 } })
  const never = prospect({ phone: 'chưa có', calls: { total: 0, reached: 0 } })
  const noPhone = prospect({ phone: null })
  const rows = [reached, missed, never, noPhone]

  it('reads only known values from the URL', () => {
    expect(parseListFilters({ phone: 'yes', call: 'missed' })).toMatchObject({ phone: 'yes', call: 'missed' })
    expect(parseListFilters({ phone: '7135550100', call: ['reached'] })).toMatchObject({ phone: null, call: null })
  })
  it('a phone without any digit is not a phone number', () => {
    expect(filterProspects(rows, { ...none, phone: 'yes' }, ME)).toEqual([reached, missed])
    expect(filterProspects(rows, { ...none, phone: 'no' }, ME)).toEqual([never, noPhone])
  })
  it('filters by call result and combines with the phone filter', () => {
    expect(filterProspects(rows, { ...none, call: 'reached' }, ME)).toEqual([reached])
    expect(filterProspects(rows, { ...none, call: 'missed' }, ME)).toEqual([missed])
    expect(filterProspects(rows, { ...none, call: 'never' }, ME)).toEqual([never, noPhone])
    expect(filterProspects(rows, { ...none, call: 'never', phone: 'yes' }, ME)).toEqual([])
  })
  it('call counts travel to the browser with the row', () => {
    expect(toListProspect(reached).calls).toEqual({ total: 3, reached: 1 })
  })
})

describe('countByFollow', () => {
  it('counts each chip; closed rows only in "all"', () => {
    const r = (category: FollowCategory, cold = false, never = false) => ({ category, cold, never })
    expect(countByFollow([r('overdue', true), r('overdue'), r('today'), r('scheduled', true), r('none', false, true), r('closed')]))
      .toEqual({ all: 6, overdue: 2, today: 1, scheduled: 1, none: 1, cold: 2, never: 1 })
  })
  it('keeps a cold lead under its follow-up chip too: a booked call does not warm it up', () => {
    const row = { category: 'scheduled' as const, cold: true, never: false }
    expect(matchesChip({ category: 'none', cold: false, never: true }, 'never')).toBe(true)
    expect(matchesChip(row, 'never')).toBe(false)
    expect(matchesChip(row, 'cold')).toBe(true)
    expect(matchesChip(row, 'scheduled')).toBe(true)
    expect(matchesChip(row, 'overdue')).toBe(false)
    expect(matchesChip(row, null)).toBe(true)
  })
})

describe('sortByUrgency', () => {
  it('puts overdue first (oldest first), then today, scheduled, none, and closed last', () => {
    const rows = [
      prospect({ stage: 'signed', converted_client_id: 'c' }),
      prospect({ stage: 'consulting', last_contacted_at: daysAgo(1) }),
      prospect({ stage: 'consulting', last_contacted_at: daysAgo(6) }),
      prospect({ stage: 'hot', last_contacted_at: daysAgo(4) }),
      prospect({ stage: 'consulting', last_contacted_at: daysAgo(20) }),
      prospect({ stage: 'consulting', last_contacted_at: daysAgo(1), next_follow_up_at: '2026-12-20T15:00:00Z' }),
    ].map((p) => {
      const v = followUpView(p, NOW, TZ)
      return { p, category: v.category, days: v.follow.days }
    })
    const [closed, none, today, red4, red20, scheduled] = rows
    expect(sortByUrgency(rows)).toEqual([red20, red4, today, scheduled, none, closed])
  })
})

describe('pageItems', () => {
  it('lists every page when there are few', () => {
    expect(pageItems(1, 3)).toEqual([1, 2, 3])
  })
  it('keeps first, last and neighbours, with gaps', () => {
    expect(pageItems(1, 13)).toEqual([1, 2, '…', 13])
    expect(pageItems(6, 13)).toEqual([1, '…', 5, 6, 7, '…', 13])
    expect(pageItems(13, 13)).toEqual([1, '…', 12, 13])
  })
})

describe('toListProspect', () => {
  it('keeps what the list shows and drops notes, family, lost note and conversion ids', () => {
    const full = prospect({ notes: 'secret note', lost_note: 'why', children_ages: [3], has_spouse: true, birth_year: 1980, city: 'Houston', converted_client_id: ME, phone: '713 555 0100' })
    const row = toListProspect(full) as Record<string, unknown>
    for (const k of ['notes', 'lost_note', 'children_ages', 'has_spouse', 'birth_year', 'city', 'state_region', 'residence', 'source_detail', 'converted_client_id', 'converted_eb3_case_id']) {
      expect(row).not.toHaveProperty(k)
    }
    expect(row).toMatchObject({ id: full.id, full_name: full.full_name, phone: '713 555 0100', stage: full.stage, owner_id: full.owner_id })
  })
  it('still works with search', () => {
    const rows = [prospect({ full_name: 'Nguyễn Văn An' }), prospect({ full_name: 'Trần Bình' })].map(toListProspect)
    expect(searchProspects(rows, 'nguyen').map((r) => r.full_name)).toEqual(['Nguyễn Văn An'])
  })
})

describe('owner default for sales', () => {
  it('uses the default owner only when the URL has no owner, and "all" opts out', () => {
    expect(parseListFilters({}, 'me').owner).toBe('me')
    expect(parseListFilters({ owner: 'all' }, 'me').owner).toBeNull()
    expect(parseListFilters({ owner: 'none' }, 'me').owner).toBe('none')
    expect(parseListFilters({}).owner).toBeNull()
    expect(parseListFilters({ owner: 'all' }).owner).toBeNull()
  })
})

describe('lead temperature filter', () => {
  it('parses a comma list of known levels, in a fixed order, without repeats', () => {
    expect(parseTemps('cold,never,cold,hot')).toEqual(['cold', 'never'])
    expect(parseTemps('never,active')).toEqual(['active', 'never'])
    expect(parseTemps(null)).toEqual([])
    expect(parseTemps('')).toEqual([])
  })
  it('keeps every row when nothing is picked, otherwise only the picked levels', () => {
    expect(matchesTemps('cold', [])).toBe(true)
    expect(matchesTemps('cold', ['cold', 'never'])).toBe(true)
    expect(matchesTemps('active', ['cold'])).toBe(false)
  })
})
