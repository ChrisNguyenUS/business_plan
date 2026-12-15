import { gateCrm } from '@/lib/auth/crm-gate'

describe('gateCrm', () => {
  it.each(['admin', 'sales'])('lets %s in', (role) => {
    expect(gateCrm(role, false)).toEqual({ kind: 'pass' })
  })
  it.each(['admin', 'sales'])('sends a signed-in %s from /login to /today', (role) => {
    expect(gateCrm(role, true)).toEqual({ kind: 'redirect', to: '/today' })
  })
  it.each(['staff', 'client', 'ultimate_admin'])('sends %s to the login banner', (role) => {
    expect(gateCrm(role, false)).toEqual({ kind: 'redirect', to: '/login?error=not_crm' })
  })
  it.each(['staff', 'client'])('shows /login to %s without redirecting again', (role) => {
    expect(gateCrm(role, true)).toEqual({ kind: 'pass' })
  })
  it('sends a user without a role to /login', () => {
    expect(gateCrm(undefined, false)).toEqual({ kind: 'redirect', to: '/login' })
    expect(gateCrm(null, true)).toEqual({ kind: 'redirect', to: '/login' })
  })
})
