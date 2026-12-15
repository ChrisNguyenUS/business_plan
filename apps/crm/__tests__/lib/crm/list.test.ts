// apps/crm/__tests__/lib/crm/list.test.ts
import { filterProspects, parseListFilters, searchProspects, sortByUrgency } from '@/lib/crm/list'
import { ME, NOW, OTHER, daysAgo, prospect } from './fixtures'

describe('parseListFilters', () => {
  it('keeps only known keys and uuids, and never reads search text from the URL', () => {
    expect(parseListFilters({ stage: 'hot', owner: 'me', color: 'red', source: 'tiktok', q: '7135550100' }))
      .toEqual({ stage: 'hot', owner: 'me', color: 'red', source: 'tiktok' })
    expect(parseListFilters({ stage: 'x', owner: 'not-a-uuid', color: 'blue', source: ['a', 'b'] }))
      .toEqual({ stage: null, owner: null, color: null, source: null })
  })
})

describe('filterProspects', () => {
  const an = prospect({ full_name: 'Nguyễn Văn An', phone: '(713) 555-0100', facebook_name: 'An Nguyen', stage: 'hot', last_contacted_at: daysAgo(5), source: 'tiktok' })
  const binh = prospect({ full_name: 'Trần Bình', owner_id: OTHER, stage: 'consulting', last_contacted_at: daysAgo(1) })
  const chi = prospect({ full_name: 'Lê Chi', owner_id: null, stage: 'new', created_at: daysAgo(0), last_contacted_at: null })
  const rows = [an, binh, chi]
  const none = { stage: null, owner: null, color: null, source: null }

  it('searches name without accents, phone digits and Facebook name', () => {
    expect(searchProspects(rows, 'nguyen van')).toEqual([an])
    expect(searchProspects(rows, '555 0100')).toEqual([an])
    expect(searchProspects(rows, 'binh')).toEqual([binh])
    expect(searchProspects(rows, 'An Nguyen')).toEqual([an])
  })
  it('an empty search keeps everyone', () => {
    expect(searchProspects(rows, '   ')).toEqual(rows)
  })
  it('filters by owner me / none / id', () => {
    expect(filterProspects(rows, { ...none, owner: 'me' }, NOW, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, owner: 'none' }, NOW, ME)).toEqual([chi])
    expect(filterProspects(rows, { ...none, owner: OTHER }, NOW, ME)).toEqual([binh])
  })
  it('filters by stage, colour and source', () => {
    expect(filterProspects(rows, { ...none, stage: 'hot' }, NOW, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, color: 'red' }, NOW, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, color: 'yellow' }, NOW, ME)).toEqual([chi])
    expect(filterProspects(rows, { ...none, source: 'tiktok' }, NOW, ME)).toEqual([an])
  })
})

describe('sortByUrgency', () => {
  it('puts red first (oldest first), then yellow, ok, and closed last', () => {
    const closed = prospect({ stage: 'signed', converted_client_id: 'c' })
    const ok = prospect({ stage: 'consulting', last_contacted_at: daysAgo(1) })
    const yellow = prospect({ stage: 'consulting', last_contacted_at: daysAgo(6) })
    const red4 = prospect({ stage: 'hot', last_contacted_at: daysAgo(4) })
    const red20 = prospect({ stage: 'consulting', last_contacted_at: daysAgo(20) })
    expect(sortByUrgency([closed, ok, yellow, red4, red20], NOW)).toEqual([red20, red4, yellow, ok, closed])
  })
})
