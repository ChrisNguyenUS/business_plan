import { Rows3, Users } from 'lucide-react'
import { buildNav, isNavItemActive, withFavorites } from '@/components/layout/nav-config'

const hrefs = (groups: ReturnType<typeof buildNav>) => groups.flatMap((g) => g.items.map((i) => i.href))

describe('buildNav', () => {
  it('puts my due task count on Dashboard', () => {
    const nav = buildNav({ isAdmin: false, pendingDeletions: 0, dueTasks: 3 })
    const dashboard = nav.flatMap((g) => g.items).find((i) => i.href === '/dashboard')
    expect(dashboard?.badge).toBe(3)
    const none = buildNav({ isAdmin: false, pendingDeletions: 0, dueTasks: 0 })
    expect(none.flatMap((g) => g.items).find((i) => i.href === '/dashboard')?.badge).toBeUndefined()
  })

  it('puts the unread client message count on Client messages, right after EB-3', () => {
    const items = buildNav({ isAdmin: false, pendingDeletions: 0, unreadMessages: 4 }).flatMap((g) => g.items)
    const at = items.findIndex((i) => i.href === '/eb3/messages')
    expect(items[at - 1].href).toBe('/eb3')
    expect(items[at].label).toBe('Client messages')
    expect(items[at].badge).toBe(4)
    expect(buildNav({ isAdmin: false, pendingDeletions: 0 }).flatMap((g) => g.items).find((i) => i.href === '/eb3/messages')?.badge).toBeUndefined()
  })

  it('hides Jobs and the Admin group from staff', () => {
    const nav = buildNav({ isAdmin: false, pendingDeletions: 5 })
    expect(hrefs(nav)).not.toContain('/jobs')
    expect(hrefs(nav)).not.toContain('/deletion-requests')
    expect(nav.map((g) => g.label)).not.toContain('Admin')
  })

  it('shows every entry to admins, in menu order', () => {
    expect(hrefs(buildNav({ isAdmin: true, pendingDeletions: 0 }))).toEqual([
      '/dashboard',
      '/notifications',
      '/cases',
      '/clients',
      '/eb3',
      '/eb3/messages',
      '/jobs',
      '/leads',
      '/consultations',
      '/pdf-generator',
      '/tracker',
      '/deletion-requests',
      '/document-categories',
      '/team',
    ])
  })

  it('shows EB-3 to staff too', () => {
    expect(hrefs(buildNav({ isAdmin: false, pendingDeletions: 0 }))).toContain('/eb3')
  })

  it('puts the pending count on Deletion requests only when there is one', () => {
    const find = (n: number) =>
      buildNav({ isAdmin: true, pendingDeletions: n })
        .flatMap((g) => g.items)
        .find((i) => i.href === '/deletion-requests')
    expect(find(3)?.badge).toBe(3)
    expect(find(0)?.badge).toBeUndefined()
  })
})

describe('isNavItemActive', () => {
  it.each([
    ['/cases', '/cases', true],
    ['/cases/123', '/cases', true],
    ['/cases/new', '/cases', true],
    ['/casesX', '/cases', false],
    ['/clients', '/cases', false],
    ['/', '/dashboard', false],
    ['/eb3/messages', '/eb3', false],
    ['/eb3/messages', '/eb3/messages', true],
    ['/eb3/abc', '/eb3', true],
  ])('%s against %s → %s', (pathname, href, expected) => {
    expect(isNavItemActive(pathname, href)).toBe(expected)
  })
})

describe('withFavorites', () => {
  const base = buildNav({ isAdmin: false, pendingDeletions: 0 })

  it('adds nothing when there are no favorites', () => {
    expect(withFavorites(base, [])).toBe(base)
  })

  it('puts Favorites right under the top items, with an icon per kind', () => {
    const groups = withFavorites(base, [
      { id: 'f1', kind: 'client', label: 'Nguyen, An', href: '/clients/c1' },
      { id: 'f2', kind: 'view', label: 'Hot leads', href: '/leads?status=hot' },
    ])
    expect(groups.map((g) => g.label)).toEqual([null, 'Favorites', ...base.slice(1).map((g) => g.label)])
    expect(groups[1].items).toEqual([
      { href: '/clients/c1', label: 'Nguyen, An', icon: Users },
      { href: '/leads?status=hot', label: 'Hot leads', icon: Rows3 },
    ])
  })
})

it('shows Document categories to admins only', () => {
  const admin = buildNav({ isAdmin: true, pendingDeletions: 0 }).flatMap((g) => g.items.map((i) => i.href))
  const staff = buildNav({ isAdmin: false, pendingDeletions: 0 }).flatMap((g) => g.items.map((i) => i.href))
  expect(admin).toContain('/document-categories')
  expect(staff).not.toContain('/document-categories')
})
