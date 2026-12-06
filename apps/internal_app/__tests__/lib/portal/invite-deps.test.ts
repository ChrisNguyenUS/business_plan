import type { SupabaseClient } from '@supabase/supabase-js'
import { buildInviteDeps, findPortalUser, findPortalUserById, latestInvite } from '@/lib/portal/invite-deps'
import { fakeSupabase, has } from '../deletion/fake-supabase'

jest.mock('@/lib/jobs/mailer', () => ({ sendWithResend: jest.fn() }))

function adminWith(extra: Record<string, unknown>, reply = () => ({})) {
  const fake = fakeSupabase(reply)
  return { client: Object.assign(fake.client, extra) as unknown as SupabaseClient, ops: fake.ops }
}

it('reads the email lookup row, or null when there is none', async () => {
  const rpc = jest.fn().mockResolvedValueOnce({ data: [{ user_id: 'u1', is_staff: false, signed_in: true }], error: null })
    .mockResolvedValueOnce({ data: [], error: null })
    .mockResolvedValueOnce({ data: null, error: { message: 'x' } })
  const { client } = adminWith({ rpc })
  expect(await findPortalUser(client, 'a@b.co')).toEqual({ ok: true, value: { user_id: 'u1', is_staff: false, signed_in: true } })
  expect(rpc).toHaveBeenCalledWith('portal_auth_user_for_email', { p_email: 'a@b.co' })
  expect(await findPortalUser(client, 'a@b.co')).toEqual({ ok: true, value: null })
  expect((await findPortalUser(client, 'a@b.co')).ok).toBe(false)
})

it('creates a confirmed account without a password and reads the recovery hash', async () => {
  const createUser = jest.fn().mockResolvedValue({ data: { user: { id: 'u-new' } }, error: null })
  const generateLink = jest.fn().mockResolvedValue({ data: { properties: { hashed_token: 'h1' } }, error: null })
  const { client } = adminWith({ auth: { admin: { createUser, generateLink } } })
  const deps = buildInviteDeps(fakeSupabase().client, client, 'staff-1')
  expect(await deps.createUser('a@b.co')).toEqual({ ok: true, value: 'u-new' })
  expect(createUser).toHaveBeenCalledWith({ email: 'a@b.co', email_confirm: true })
  expect(await deps.recoveryHash('a@b.co')).toEqual({ ok: true, value: 'h1' })
  expect(generateLink).toHaveBeenCalledWith({ type: 'recovery', email: 'a@b.co' })
})

it('links through the staff session and fails when no row changed', async () => {
  const db = fakeSupabase((op) => ({ data: op.table === 'clients' ? [] : null }))
  const deps = buildInviteDeps(db.client, adminWith({}).client, null)
  expect((await deps.linkClient('c1', 'u1')).ok).toBe(false)
  expect(db.ops[0]).toMatchObject({ table: 'clients', action: 'update', payload: { user_id: 'u1' } })
  expect(has(db.ops[0], 'eq', 'id', 'c1')).toBe(true)
})

it('reads the newest invite of a client', async () => {
  const row = { kind: 'claim', created_at: 'c', used_at: null, expires_at: 'e' }
  const { client, ops } = adminWith({}, () => ({ data: row }))
  expect(await latestInvite(client, 'c1')).toEqual({ ok: true, value: row })
  expect(has(ops[0], 'order', 'created_at', { ascending: false })).toBe(true)
  expect(has(ops[0], 'limit', 1)).toBe(true)
})

it('looks up the linked account by id', async () => {
  const row = { user_id: 'u1', is_staff: false, signed_in: false, has_password: false, email: 'a@b.co' }
  const rpc = jest.fn().mockResolvedValue({ data: [row], error: null })
  const { client } = adminWith({ rpc })
  expect(await findPortalUserById(client, 'u1')).toEqual({ ok: true, value: row })
  expect(rpc).toHaveBeenCalledWith('portal_auth_user_by_id', { p_user_id: 'u1' })
})

it('clears an earlier disconnect when linking, and unlinks without marking one', async () => {
  const db = fakeSupabase(() => ({ data: [{ id: 'c1' }] }))
  const deps = buildInviteDeps(db.client, adminWith({}).client, null)
  expect(await deps.linkClient('c1', 'u1')).toEqual({ ok: true, value: null })
  expect(db.ops[0].payload).toEqual({ user_id: 'u1', portal_disconnected_at: null })
  expect(await deps.unlinkClient('c1')).toEqual({ ok: true, value: null })
  expect(db.ops[1].payload).toEqual({ user_id: null })
})
