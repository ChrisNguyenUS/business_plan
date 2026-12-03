import {
  clientName,
  daysInStage,
  filterCases,
  kanbanCases,
  listHref,
  parseListParams,
} from '@/lib/eb3/list'

const row = (over: object) => ({
  stage: 'screening' as const,
  path: 'vn_consular' as const,
  client: { id: 'c', first_name: 'Văn An', last_name: 'Nguyễn' },
  ...over,
})

describe('parseListParams', () => {
  it('defaults to the table, the VN board and hidden side stages', () => {
    expect(parseListParams({})).toEqual({ view: 'table', q: '', stage: null, branch: 'vn', showSide: false })
  })

  it('ignores junk', () => {
    expect(parseListParams({ view: 'grid', stage: 'bogus', branch: 'mx', side: 'yes' })).toEqual({
      view: 'table', q: '', stage: null, branch: 'vn', showSide: false,
    })
    expect(parseListParams({ view: 'kanban', q: ' an ', stage: 'nvc', branch: 'us', side: '1' })).toEqual({
      view: 'kanban', q: 'an', stage: 'nvc', branch: 'us', showSide: true,
    })
  })
})

describe('listHref', () => {
  it('leaves defaults out of the URL', () => {
    const base = parseListParams({})
    expect(listHref(base, {})).toBe('/eb3')
    expect(listHref(base, { view: 'kanban', branch: 'us' })).toBe('/eb3?view=kanban&branch=us')
    expect(listHref({ ...base, q: 'an' }, { stage: 'nvc' })).toBe('/eb3?q=an&stage=nvc')
  })
})

describe('clientName', () => {
  it('reads Last, First and survives a hidden client', () => {
    expect(clientName({ id: 'c', first_name: 'An', last_name: 'Nguyen' })).toBe('Nguyen, An')
    expect(clientName(null)).toBe('Unknown client')
  })
})

describe('filterCases', () => {
  const rows = [row({}), row({ stage: 'nvc', client: { id: 'd', first_name: 'Bình', last_name: 'Trần' } }), row({ client: null })]

  it('matches every word, without accents, in any order', () => {
    expect(filterCases(rows, { q: 'an nguyen', stage: null })).toHaveLength(1)
    expect(filterCases(rows, { q: 'TRAN binh', stage: null })).toHaveLength(1)
  })

  it('keeps a case without a visible client out of name searches but in the full list', () => {
    expect(filterCases(rows, { q: 'unknown', stage: null })).toHaveLength(1)
    expect(filterCases(rows, { q: '', stage: null })).toHaveLength(3)
  })

  it('filters by stage', () => {
    expect(filterCases(rows, { q: '', stage: 'nvc' })).toHaveLength(1)
  })
})

describe('kanbanCases', () => {
  it('shows one path, and side stages only when asked', () => {
    const rows = [row({}), row({ path: 'us_aos' }), row({ stage: 'on_hold' })]
    expect(kanbanCases(rows, 'vn', false)).toHaveLength(1)
    expect(kanbanCases(rows, 'vn', true)).toHaveLength(2)
    expect(kanbanCases(rows, 'us', true)).toHaveLength(1)
  })
})

describe('daysInStage', () => {
  it('counts whole days and never goes negative', () => {
    const now = Date.parse('2026-12-03T12:00:00Z')
    expect(daysInStage('2026-12-01T13:00:00Z', now)).toBe(1)
    expect(daysInStage('2026-12-03T11:00:00Z', now)).toBe(0)
    expect(daysInStage('2026-12-04T00:00:00Z', now)).toBe(0)
  })
})
