import { createTeamAccount, setTeamAccountLocked, setTeamAccountPassword } from '@/actions/team'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isLocked, parseNewAccount, TEAM_MESSAGES } from '@/lib/team/accounts'
import { revalidatePath } from 'next/cache'
import { fakeSupabase, has, type Reply, type Op } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))

const ME = '11111111-1111-4111-8111-111111111111'
const NEW = '22222222-2222-4222-8222-222222222222'

function form(fields: Record<string, string>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

const GOOD = { fullName: '  Lan   Nguyen ', email: ' Lan@Example.com ', password: 'secret-pass', role: 'sales' }

/** Signed-in session whose profile role is `role`. */
function signedIn(role: string | null) {
  const fake = fakeSupabase(() => ({ data: role ? { role } : null }))
  const client = Object.assign(fake.client, {
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: ME } }, error: null }) },
  })
  ;(createClient as jest.Mock).mockResolvedValue(client)
  return fake
}

function adminClient(reply: (op: Op) => Reply, createResult: unknown) {
  const fake = fakeSupabase(reply)
  const auth = {
    admin: {
      createUser: jest.fn().mockResolvedValue(createResult),
      deleteUser: jest.fn().mockResolvedValue({ error: null }),
      updateUserById: jest.fn().mockResolvedValue({ data: { user: {} }, error: null }),
    },
  }
  ;(createAdminClient as jest.Mock).mockReturnValue(Object.assign(fake.client, { auth }))
  return { ...fake, auth }
}

const created = { data: { user: { id: NEW } }, error: null }

beforeEach(() => jest.clearAllMocks())

describe('parseNewAccount', () => {
  it('normalizes name and email and keeps the password as typed', () => {
    expect(parseNewAccount(form({ ...GOOD, password: ' secret-pass ' }))).toEqual({
      ok: true,
      value: { fullName: 'Lan Nguyen', email: 'lan@example.com', password: ' secret-pass ', role: 'sales' },
    })
  })

  it('refuses a bad field with its own message', () => {
    expect(parseNewAccount(form({ ...GOOD, fullName: ' ' }))).toEqual({ ok: false, error: TEAM_MESSAGES.name })
    expect(parseNewAccount(form({ ...GOOD, email: 'nope' }))).toEqual({ ok: false, error: TEAM_MESSAGES.email })
    expect(parseNewAccount(form({ ...GOOD, password: 'short' }))).toEqual({ ok: false, error: TEAM_MESSAGES.password })
    expect(parseNewAccount(form({ ...GOOD, password: 'x'.repeat(73) }))).toEqual({ ok: false, error: TEAM_MESSAGES.password })
  })

  it('never hands out admin or client', () => {
    for (const role of ['admin', 'client', '']) {
      expect(parseNewAccount(form({ ...GOOD, role }))).toEqual({ ok: false, error: TEAM_MESSAGES.role })
    }
  })
})

describe('createTeamAccount', () => {
  it('refuses staff and signed-out users before touching the service role', async () => {
    signedIn('staff')
    expect(await createTeamAccount(form(GOOD))).toEqual({ ok: false, error: 'Only an admin can do this.' })
    signedIn(null)
    expect(await createTeamAccount(form(GOOD))).toEqual({ ok: false, error: 'Only an admin can do this.' })
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('says so when the service role key is missing', async () => {
    signedIn('admin')
    ;(createAdminClient as jest.Mock).mockReturnValue(null)
    expect(await createTeamAccount(form(GOOD))).toEqual({ ok: false, error: TEAM_MESSAGES.notSetUp })
  })

  it('creates a confirmed user, then sets the role and name on its profile', async () => {
    signedIn('admin')
    const admin = adminClient(() => ({ data: [{ id: NEW }] }), created)
    expect(await createTeamAccount(form(GOOD))).toEqual({ ok: true, value: { id: NEW } })
    expect(admin.auth.admin.createUser).toHaveBeenCalledWith({
      email: 'lan@example.com',
      password: 'secret-pass',
      email_confirm: true,
      user_metadata: { full_name: 'Lan Nguyen' },
    })
    expect(admin.ops[0].table).toBe('profiles')
    expect(admin.ops[0].action).toBe('update')
    expect(admin.ops[0].payload).toEqual({ role: 'sales', full_name: 'Lan Nguyen' })
    expect(has(admin.ops[0], 'eq', 'id', NEW)).toBe(true)
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled()
    expect(revalidatePath).toHaveBeenCalledWith('/team')
  })

  it('refuses an email that already has an account and changes nothing', async () => {
    signedIn('admin')
    const admin = adminClient(() => ({}), { data: { user: null }, error: { code: 'email_exists', message: 'exists' } })
    expect(await createTeamAccount(form(GOOD))).toEqual({ ok: false, error: TEAM_MESSAGES.exists })
    expect(admin.ops).toHaveLength(0)
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled()
  })

  it("explains Supabase's own password and email refusals", async () => {
    signedIn('admin')
    adminClient(() => ({}), { data: { user: null }, error: { code: 'weak_password', message: 'weak' } })
    expect(await createTeamAccount(form(GOOD))).toEqual({ ok: false, error: TEAM_MESSAGES.weakPassword })
    adminClient(() => ({}), { data: { user: null }, error: { code: 'email_address_invalid', message: 'bad' } })
    expect(await createTeamAccount(form(GOOD))).toEqual({ ok: false, error: TEAM_MESSAGES.email })
  })

  it('deletes the new user again when the role cannot be set', async () => {
    signedIn('admin')
    for (const reply of [{ error: { message: 'denied' } }, { data: [] }]) {
      const admin = adminClient(() => reply, created)
      expect(await createTeamAccount(form(GOOD))).toEqual({ ok: false, error: TEAM_MESSAGES.failed })
      expect(admin.auth.admin.deleteUser).toHaveBeenCalledWith(NEW)
    }
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})

describe('isLocked', () => {
  const now = new Date('2026-12-17T00:00:00Z')
  it('is true only while banned_until is in the future', () => {
    expect(isLocked('2126-01-01T00:00:00Z', now)).toBe(true)
    expect(isLocked('2026-01-01T00:00:00Z', now)).toBe(false)
    expect(isLocked(null, now)).toBe(false)
    expect(isLocked('garbage', now)).toBe(false)
  })
})

describe('setTeamAccountLocked / setTeamAccountPassword', () => {
  const pw = (password: string) => form({ password })

  it('refuses non-admins before touching the service role', async () => {
    signedIn('staff')
    expect(await setTeamAccountLocked(NEW, true)).toEqual({ ok: false, error: 'Only an admin can do this.' })
    expect(await setTeamAccountPassword(NEW, pw('new-secret'))).toEqual({ ok: false, error: 'Only an admin can do this.' })
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('refuses a bad id, the admin themself, admins and clients', async () => {
    signedIn('admin')
    expect(await setTeamAccountLocked('nope', true)).toEqual({ ok: false, error: TEAM_MESSAGES.unknown })
    expect(await setTeamAccountLocked(ME, true)).toEqual({ ok: false, error: TEAM_MESSAGES.protectedAccount })
    for (const role of ['admin', 'client']) {
      const admin = adminClient(() => ({ data: { role } }), created)
      expect(await setTeamAccountLocked(NEW, true)).toEqual({ ok: false, error: TEAM_MESSAGES.protectedAccount })
      expect(await setTeamAccountPassword(NEW, pw('new-secret'))).toEqual({ ok: false, error: TEAM_MESSAGES.protectedAccount })
      expect(admin.auth.admin.updateUserById).not.toHaveBeenCalled()
    }
    const missing = adminClient(() => ({ data: null }), created)
    expect(await setTeamAccountLocked(NEW, true)).toEqual({ ok: false, error: TEAM_MESSAGES.unknown })
    expect(missing.auth.admin.updateUserById).not.toHaveBeenCalled()
  })

  it('bans to lock and lifts the ban to unlock', async () => {
    signedIn('admin')
    const admin = adminClient(() => ({ data: { role: 'sales' } }), created)
    expect(await setTeamAccountLocked(NEW, true)).toEqual({ ok: true, value: null })
    expect(admin.auth.admin.updateUserById).toHaveBeenLastCalledWith(NEW, { ban_duration: '876000h' })
    expect(await setTeamAccountLocked(NEW, false)).toEqual({ ok: true, value: null })
    expect(admin.auth.admin.updateUserById).toHaveBeenLastCalledWith(NEW, { ban_duration: 'none' })
    expect(revalidatePath).toHaveBeenCalledWith('/team')
  })

  it('sets a new password after checking its length', async () => {
    signedIn('admin')
    const admin = adminClient(() => ({ data: { role: 'staff' } }), created)
    expect(await setTeamAccountPassword(NEW, pw('short'))).toEqual({ ok: false, error: TEAM_MESSAGES.password })
    expect(admin.auth.admin.updateUserById).not.toHaveBeenCalled()
    expect(await setTeamAccountPassword(NEW, pw('new-secret'))).toEqual({ ok: true, value: null })
    expect(admin.auth.admin.updateUserById).toHaveBeenCalledWith(NEW, { password: 'new-secret' })
    admin.auth.admin.updateUserById.mockResolvedValueOnce({ data: { user: null }, error: { code: 'weak_password', message: 'weak' } })
    expect(await setTeamAccountPassword(NEW, pw('new-secret'))).toEqual({ ok: false, error: TEAM_MESSAGES.weakPassword })
  })
})
