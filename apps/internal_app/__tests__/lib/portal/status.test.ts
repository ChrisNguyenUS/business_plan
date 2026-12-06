import { portalStatus } from '@/lib/portal/status'

const NOW = new Date('2026-12-05T12:00:00Z')
const invite = (o = {}) => ({ kind: 'claim' as const, created_at: '2026-12-04T00:00:00Z', used_at: null, expires_at: '2026-12-11T00:00:00Z', ...o })

it('is connected only when the linked account has signed in', () => {
  expect(portalStatus('u1', { user_id: 'u1', is_staff: false, signed_in: true, has_password: false, email: 'a@b.co' }, null, NOW)).toEqual({ state: 'connected' })
  expect(portalStatus('u1', { user_id: 'u1', is_staff: false, signed_in: false, has_password: false, email: 'a@b.co' }, invite({ kind: 'set_password' }), NOW))
    .toEqual({ state: 'invited', since: '2026-12-04T00:00:00Z' })
})

it('is invited while a claim link is open, otherwise none', () => {
  expect(portalStatus(null, null, invite(), NOW)).toEqual({ state: 'invited', since: '2026-12-04T00:00:00Z' })
  expect(portalStatus(null, null, invite({ used_at: '2026-12-04T01:00:00Z' }), NOW)).toEqual({ state: 'none' })
  expect(portalStatus(null, null, invite({ expires_at: '2026-12-05T11:00:00Z' }), NOW)).toEqual({ state: 'none' })
  expect(portalStatus(null, null, null, NOW)).toEqual({ state: 'none' })
})
