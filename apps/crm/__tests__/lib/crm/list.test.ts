// apps/crm/__tests__/lib/crm/list.test.ts
import { countByFollow, filterProspects, pageItems, parseListFilters, searchProspects, sortByUrgency } from '@/lib/crm/list'
import { followUpView } from '@/lib/followup/view'
import { ME, NOW, OTHER, daysAgo, prospect } from './fixtures'

const TZ = 'America/Chicago'

describe('parseListFilters', () => {
  it('keeps only known keys and uuids, and never reads search text from the URL', () => {
    expect(parseListFilters({ stage: 'hot', owner: 'me', follow: 'overdue', source: 'tiktok', q: '7135550100' }))
      .toEqual({ stage: 'hot', owner: 'me', follow: 'overdue', source: 'tiktok', created: null })
    expect(parseListFilters({ stage: 'x', owner: 'not-a-uuid', follow: 'blue', source: ['a', 'b'] }))
      .toEqual({ stage: null, owner: null, follow: null, source: null, created: null })
  })
  it('maps old ?color= links onto the status chips', () => {
    expect(parseListFilters({ color: 'red' }).follow).toBe('overdue')
    expect(parseListFilters({ color: 'yellow' }).follow).toBe('today')
    expect(parseListFilters({ color: 'ok' }).follow).toBeNull()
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
})

describe('countByFollow', () => {
  it('counts each chip; closed rows only in "all"', () => {
    expect(countByFollow(['overdue', 'overdue', 'today', 'scheduled', 'none', 'closed']))
      .toEqual({ all: 6, overdue: 2, today: 1, scheduled: 1, none: 1 })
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
