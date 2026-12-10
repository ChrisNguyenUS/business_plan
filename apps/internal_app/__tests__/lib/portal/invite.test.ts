import { INVITE_MESSAGES, inviteClientToPortal, normalizeEmail, type InviteDeps } from '@/lib/portal/invite'
import { hashInviteToken } from '@/lib/portal/tokens'

const NOW = new Date('2026-12-05T12:00:00Z')
const acct = (o: { user_id: string; is_staff?: boolean; signed_in: boolean; has_password?: boolean }) =>
  ({ is_staff: false, has_password: false, email: 'john@gmail.com', ...o })

const client = { id: 'c1', first_name: 'John', last_name: 'Doe', email: ' John@Gmail.com ', user_id: null as string | null }

function deps(over: Partial<InviteDeps> = {}) {
  const calls: string[] = []
  const d: InviteDeps = {
    findUser: jest.fn(async (email) => { calls.push(`find ${email}`); return { ok: true as const, value: null } }),
    findUserById: jest.fn(async (id) => ({ ok: true as const, value: acct({ user_id: id, signed_in: true }) })),
    unlinkClient: jest.fn(async (c) => { calls.push(`unlink ${c}`); return { ok: true as const, value: null } }),
    createUser: jest.fn(async (email) => { calls.push(`create ${email}`); return { ok: true as const, value: 'u-new' } }),
    recoveryHash: jest.fn(async () => ({ ok: true as const, value: 'hashed' })),
    linkClient: jest.fn(async (c, u) => { calls.push(`link ${c} ${u}`); return { ok: true as const, value: null } }),
    allowAutoLink: jest.fn(async () => ({ ok: true as const, value: null })),
    closeOpenInvites: jest.fn(async () => ({ ok: true as const, value: null })),
    recordInvite: jest.fn(async () => ({ ok: true as const, value: null })),
    send: jest.fn(async () => ({ ok: true as const, value: { id: 'm1' } })),
    newToken: () => 'T'.repeat(43),
    now: () => NOW,
    origin: 'https://mannaos.com',
    actorId: 'staff-1',
    ...over,
  }
  return { d, calls }
}

it('trims and lower-cases the email everywhere', async () => {
  expect(normalizeEmail(' John@Gmail.com ')).toBe('john@gmail.com')
  expect(normalizeEmail('not-an-email')).toBeNull()
  const { d, calls } = deps()
  await inviteClientToPortal(client, d)
  expect(calls).toEqual(['find john@gmail.com', 'create john@gmail.com', 'link c1 u-new'])
  expect((d.recordInvite as jest.Mock).mock.calls[0][0].email).toBe('john@gmail.com')
})

it('creates, links and emails a set-password link for a new email', async () => {
  const { d } = deps()
  expect(await inviteClientToPortal(client, d)).toEqual({ ok: true as const, value: 'set_password_sent' })
  expect(d.recordInvite).toHaveBeenCalledWith({
    client_id: 'c1', kind: 'set_password', email: 'john@gmail.com', token_hash: null,
    expires_at: '2026-12-06T12:00:00.000Z', created_by: 'staff-1',
  })
  const sent = (d.send as jest.Mock).mock.calls[0][0]
  expect(sent.to).toBe('john@gmail.com')
  expect(sent.text).toContain('token_hash=hashed&type=recovery')
})

it('never touches an existing signed-in account: sends a 7-day claim link instead', async () => {
  const { d } = deps({ findUser: jest.fn(async () => ({ ok: true as const, value: acct({ user_id: 'u1', is_staff: false, signed_in: true }) })) })
  expect(await inviteClientToPortal(client, d)).toEqual({ ok: true as const, value: 'claim_sent' })
  expect(d.createUser).not.toHaveBeenCalled()
  expect(d.linkClient).not.toHaveBeenCalled()
  expect(d.recoveryHash).not.toHaveBeenCalled()
  expect(d.closeOpenInvites).toHaveBeenCalledWith('c1')
  // Undoes an earlier Disconnect so a Google sign-in with this email links too.
  expect(d.allowAutoLink).toHaveBeenCalledWith('c1')
  expect(d.recordInvite).toHaveBeenCalledWith(expect.objectContaining({
    kind: 'claim', token_hash: hashInviteToken('T'.repeat(43)), expires_at: '2026-12-12T12:00:00.000Z',
  }))
  expect((d.send as jest.Mock).mock.calls[0][0].text).toContain(`/vi/portal/claim?token=${'T'.repeat(43)}`)
})

it('resends the set-password link while the linked account was never used', async () => {
  const { d } = deps({ findUser: jest.fn(async () => ({ ok: true as const, value: acct({ user_id: 'u1', is_staff: false, signed_in: false }) })) })
  expect(await inviteClientToPortal({ ...client, user_id: 'u1' }, d)).toEqual({ ok: true as const, value: 'set_password_sent' })
  expect(d.createUser).not.toHaveBeenCalled()
  expect(d.linkClient).not.toHaveBeenCalled()
})

it('refuses staff emails, missing emails, a connected client and another account', async () => {
  const staff = deps({ findUser: jest.fn(async () => ({ ok: true as const, value: acct({ user_id: 'u1', is_staff: true, signed_in: true }) })) })
  expect(await inviteClientToPortal(client, staff.d)).toEqual({ ok: false, error: INVITE_MESSAGES.staff })
  expect(await inviteClientToPortal({ ...client, email: null }, deps().d)).toEqual({ ok: false, error: INVITE_MESSAGES.noEmail })

  const used = deps({ findUser: jest.fn(async () => ({ ok: true as const, value: acct({ user_id: 'u1', is_staff: false, signed_in: true }) })) })
  expect(await inviteClientToPortal({ ...client, user_id: 'u1' }, used.d)).toEqual({ ok: false, error: INVITE_MESSAGES.connected })
  expect(await inviteClientToPortal({ ...client, user_id: 'u-other' }, used.d)).toEqual({ ok: false, error: INVITE_MESSAGES.otherAccount })
  expect(used.d.send).not.toHaveBeenCalled()
})

it('keeps the link when the email fails, and says so', async () => {
  const { d } = deps({ send: jest.fn(async () => ({ ok: false as const, error: 'smtp down' })) })
  expect(await inviteClientToPortal(client, d)).toEqual({ ok: false, error: INVITE_MESSAGES.emailFailed })
  expect(d.linkClient).toHaveBeenCalled()
  expect(d.recordInvite).toHaveBeenCalled()
})

it('stops at the first failing step with a plain message', async () => {
  const { d } = deps({ createUser: jest.fn(async () => ({ ok: false as const, error: 'boom' })) })
  expect(await inviteClientToPortal(client, d)).toEqual({ ok: false, error: INVITE_MESSAGES.failed })
  expect(d.linkClient).not.toHaveBeenCalled()
  expect(d.send).not.toHaveBeenCalled()
})

it('replaces an unused account linked under a mistyped email', async () => {
  const { d, calls } = deps({ findUserById: jest.fn(async () => ({ ok: true as const, value: acct({ user_id: 'u-old', signed_in: false }) })) })
  expect(await inviteClientToPortal({ ...client, user_id: 'u-old' }, d)).toEqual({ ok: true, value: 'set_password_sent' })
  expect(calls).toEqual(['find john@gmail.com', 'unlink c1', 'create john@gmail.com', 'link c1 u-new'])
})

it('keeps a linked account someone has used; only an admin can disconnect it', async () => {
  const { d } = deps()
  expect(await inviteClientToPortal({ ...client, user_id: 'u-old' }, d)).toEqual({ ok: false, error: INVITE_MESSAGES.otherAccount })
  expect(d.unlinkClient).not.toHaveBeenCalled()
})

it('never links first to an existing account that has a password: it gets a claim link', async () => {
  const { d } = deps({ findUser: jest.fn(async () => ({ ok: true as const, value: acct({ user_id: 'u1', signed_in: false, has_password: true }) })) })
  expect(await inviteClientToPortal(client, d)).toEqual({ ok: true, value: 'claim_sent' })
  expect(d.linkClient).not.toHaveBeenCalled()
  expect(d.recoveryHash).not.toHaveBeenCalled()
})
