import { gateInternalApp } from '@/lib/auth/internal-app-gate'

describe('gateInternalApp', () => {
  it.each(['admin', 'staff'])('lets %s into app pages', (role) => {
    expect(gateInternalApp(role, false)).toEqual({ kind: 'pass' })
  })

  it.each(['admin', 'staff'])('sends a signed-in %s away from /login to the dashboard', (role) => {
    expect(gateInternalApp(role, true)).toEqual({ kind: 'redirect', to: '/dashboard' })
  })

  it('sends a client to the login banner for the website', () => {
    expect(gateInternalApp('client', false)).toEqual({ kind: 'redirect', to: '/login?error=client_redirect' })
  })

  it('sends a sales user to the login banner for the CRM', () => {
    expect(gateInternalApp('sales', false)).toEqual({ kind: 'redirect', to: '/login?error=sales_redirect' })
  })

  it.each(['client', 'sales', 'ultimate_admin', 'something_new'])(
    'shows /login to %s instead of redirecting again (no loop)',
    (role) => {
      expect(gateInternalApp(role, true)).toEqual({ kind: 'pass' })
    },
  )

  it('blocks any role it does not know, even if it sounds powerful', () => {
    expect(gateInternalApp('ultimate_admin', false)).toEqual({ kind: 'redirect', to: '/login' })
    expect(gateInternalApp('something_new', false)).toEqual({ kind: 'redirect', to: '/login' })
  })

  it('sends a user without a profile role to /login', () => {
    expect(gateInternalApp(undefined, false)).toEqual({ kind: 'redirect', to: '/login' })
    expect(gateInternalApp(null, false)).toEqual({ kind: 'redirect', to: '/login' })
    expect(gateInternalApp('', false)).toEqual({ kind: 'redirect', to: '/login' })
  })
})
