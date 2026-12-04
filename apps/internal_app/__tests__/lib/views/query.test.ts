import {
  isFavoriteKind,
  isViewPage,
  matchView,
  normalizeQuery,
  savedViewState,
  viewHref,
  type SavedViewRow,
} from '@/lib/views/query'

describe('normalizeQuery', () => {
  it('keeps only the page filter keys, sorted, and drops paging', () => {
    expect(normalizeQuery('leads', '?status=hot&page=3&utm=x&q=an')).toBe('q=an&status=hot')
  })

  it('takes the first value of a repeated key and trims it', () => {
    expect(normalizeQuery('jobs', { status: ['  open ', 'done'], service: 'tax' })).toBe('service=tax&status=open')
  })

  it('drops empty values and returns an empty string when nothing is left', () => {
    expect(normalizeQuery('clients', { q: '   ' })).toBe('')
    expect(normalizeQuery('cases', '')).toBe('')
  })

  it('treats an accented search the same whether typed or URL-encoded', () => {
    expect(normalizeQuery('clients', '?q=Nguy%E1%BB%85n+V%C4%83n')).toBe(normalizeQuery('clients', { q: 'Nguyễn Văn' }))
  })
})

it('builds the link of a view', () => {
  expect(viewHref('eb3', '')).toBe('/eb3')
  expect(viewHref('eb3', 'stage=nvc&view=table')).toBe('/eb3?stage=nvc&view=table')
})

it('matches a view whatever the key order of the address', () => {
  const views = [{ id: 'a', query: 'q=an&status=hot' }, { id: 'b', query: '' }]
  expect(matchView('leads', 'status=hot&q=an', views)?.id).toBe('a')
  expect(matchView('leads', '', views)?.id).toBe('b')
  expect(matchView('leads', 'status=cold', views)).toBeNull()
})

it('guards page and kind names', () => {
  expect(isViewPage('eb3')).toBe(true)
  expect(isViewPage('toString')).toBe(false)
  expect(isFavoriteKind('view')).toBe(true)
  expect(isFavoriteKind('profile')).toBe(false)
})

describe('savedViewState', () => {
  const rows: SavedViewRow[] = [
    { id: 'v1', page: 'leads', name: 'Hot leads', query: 'status=hot', created_by: 'u1' },
    { id: 'v2', page: 'leads', name: 'An', query: 'q=an', created_by: 'u2' },
  ]

  it('lists the views and marks the one the address matches', () => {
    const s = savedViewState('leads', { status: 'hot', page: '2' }, rows, { id: 'u1', isAdmin: false }, ['v1'])
    expect(s.search).toBe('status=hot')
    expect(s.views).toEqual([
      { id: 'v1', name: 'Hot leads', href: '/leads?status=hot' },
      { id: 'v2', name: 'An', href: '/leads?q=an' },
    ])
    expect(s.current).toEqual({ id: 'v1', name: 'Hot leads' })
    expect(s.canEdit).toBe(true)
    expect(s.isFavorite).toBe(true)
  })

  it('lets staff edit only their own views, and admins edit any', () => {
    expect(savedViewState('leads', 'q=an', rows, { id: 'u1', isAdmin: false }, []).canEdit).toBe(false)
    expect(savedViewState('leads', 'q=an', rows, { id: 'u1', isAdmin: true }, []).canEdit).toBe(true)
  })

  it('has no current view when nothing matches', () => {
    const s = savedViewState('leads', 'status=cold', rows, { id: 'u1', isAdmin: true }, ['v1'])
    expect(s.current).toBeNull()
    expect(s.canEdit).toBe(false)
    expect(s.isFavorite).toBe(false)
  })
})
