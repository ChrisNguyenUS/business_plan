import { buildNav, isNavItemActive } from '@/components/layout/nav-config'

const hrefs = (groups: ReturnType<typeof buildNav>) => groups.flatMap((g) => g.items.map((i) => i.href))

describe('buildNav', () => {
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
      '/jobs',
      '/leads',
      '/consultations',
      '/pdf-generator',
      '/tracker',
      '/deletion-requests',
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
  ])('%s against %s → %s', (pathname, href, expected) => {
    expect(isNavItemActive(pathname, href)).toBe(expected)
  })
})
