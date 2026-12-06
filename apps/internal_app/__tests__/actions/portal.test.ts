import { disconnectPortal, getPortalAccess, inviteToPortal } from '@/actions/portal'
import { NOT_SET_UP } from '@/lib/portal/invite'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import { inviteClientToPortal } from '@/lib/portal/invite'
import { closeInvites, findPortalUser, findPortalUserById, latestInvite } from '@/lib/portal/invite-deps'
import { revalidatePath } from 'next/cache'
import { fakeSupabase } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: jest.fn() }))
jest.mock('@/lib/auth/is-admin', () => ({ getCurrentAdminId: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/portal/invite', () => ({ ...jest.requireActual<typeof import('@/lib/portal/invite')>('@/lib/portal/invite'), inviteClientToPortal: jest.fn() }))
jest.mock('@/lib/portal/invite-deps', () => ({
  buildInviteDeps: jest.fn(() => ({})), findPortalUser: jest.fn(), findPortalUserById: jest.fn(), latestInvite: jest.fn(), closeInvites: jest.fn(),
}))

const C = '11111111-1111-4111-8111-111111111111'
const clientRow = { id: C, first_name: 'John', last_name: 'Doe', email: 'j@d.co', user_id: null }

function useDb(rows: Record<string, unknown>) {
  const fake = fakeSupabase((op) => ({ data: rows[`${op.table}:${op.action}`] ?? null }))
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  ;(fake.client as unknown as { auth: unknown }).auth = { getUser: async () => ({ data: { user: { id: 'staff-1' } } }) }
  return fake
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(createAdminClient as jest.Mock).mockReturnValue({})
})

it('says invites are not set up when the service key is missing', async () => {
  ;(createAdminClient as jest.Mock).mockReturnValue(null)
  useDb({ 'clients:select': clientRow })
  expect(await inviteToPortal(C)).toEqual({ ok: false, error: NOT_SET_UP })
  expect(await getPortalAccess(C)).toEqual({ ok: false, error: NOT_SET_UP })
  expect(inviteClientToPortal).not.toHaveBeenCalled()
})

it('invites the client it can read and refreshes the page', async () => {
  useDb({ 'clients:select': clientRow })
  ;(inviteClientToPortal as jest.Mock).mockResolvedValue({ ok: true, value: 'claim_sent' })
  expect(await inviteToPortal(C)).toEqual({ ok: true, value: 'claim_sent' })
  expect((inviteClientToPortal as jest.Mock).mock.calls[0][0]).toEqual(clientRow)
  expect(revalidatePath).toHaveBeenCalledWith(`/clients/${C}`)
  expect(await inviteToPortal('nope')).toEqual({ ok: false, error: 'Unknown client.' })
})

it('builds the status from the linked account itself, whatever the client email is now', async () => {
  useDb({ 'clients:select': { ...clientRow, user_id: 'u1' } })
  ;(findPortalUser as jest.Mock).mockResolvedValue({ ok: true, value: null })
  ;(findPortalUserById as jest.Mock).mockResolvedValue({ ok: true, value: { user_id: 'u1', is_staff: false, signed_in: true, has_password: false, email: 'old@d.co' } })
  ;(latestInvite as jest.Mock).mockResolvedValue({ ok: true, value: null })
  expect(await getPortalAccess(C)).toEqual({ ok: true, value: { state: 'connected' } })
})

it('lets only an admin disconnect, and closes open invites', async () => {
  ;(getCurrentAdminId as jest.Mock).mockResolvedValue(null)
  expect(await disconnectPortal(C)).toEqual({ ok: false, error: 'Only an admin can disconnect the portal.' })

  ;(getCurrentAdminId as jest.Mock).mockResolvedValue('admin-1')
  ;(closeInvites as jest.Mock).mockResolvedValue({ ok: true, value: null })
  const fake = useDb({ 'clients:update': [{ id: C }] })
  expect(await disconnectPortal(C)).toEqual({ ok: true, value: null })
  expect(fake.ops[0]).toMatchObject({ table: 'clients', action: 'update', payload: { user_id: null, portal_disconnected_at: expect.any(String) } })
  expect(closeInvites).toHaveBeenCalledWith({}, C, expect.any(Date))
})
