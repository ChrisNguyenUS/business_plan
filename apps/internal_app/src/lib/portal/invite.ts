import type { Result } from '@/lib/jobs/types'
import type { SendEmail } from '@/lib/jobs/mailer'
import { renderInviteEmail, type InviteKind } from './invite-email'
import { claimLink, setPasswordLink } from './links'
import { hashInviteToken } from './tokens'

/** has_password: someone set a password on it (only accounts we create have none). */
export interface PortalAuthUser { user_id: string; is_staff: boolean; signed_in: boolean; has_password: boolean; email: string }
export interface InviteClient { id: string; first_name: string; last_name: string; email: string | null; user_id: string | null }
export interface InviteRecord {
  client_id: string
  kind: InviteKind
  email: string
  token_hash: string | null
  expires_at: string
  created_by: string | null
}

export interface InviteDeps {
  findUser(email: string): Promise<Result<PortalAuthUser | null>>
  findUserById(userId: string): Promise<Result<PortalAuthUser | null>>
  createUser(email: string): Promise<Result<string>>
  recoveryHash(email: string): Promise<Result<string>>
  linkClient(clientId: string, userId: string): Promise<Result<null>>
  unlinkClient(clientId: string): Promise<Result<null>>
  /** Clears an admin Disconnect so a Google sign-in with this email links again. */
  allowAutoLink(clientId: string): Promise<Result<null>>
  closeOpenInvites(clientId: string): Promise<Result<null>>
  recordInvite(row: InviteRecord): Promise<Result<null>>
  send: SendEmail
  newToken(): string
  now(): Date
  origin: string
  actorId: string | null
}

export type InviteOutcome = 'set_password_sent' | 'claim_sent'

/** No service-role key: invites cannot run. Lives here because a 'use server' file may only export async functions. */
export const NOT_SET_UP = "Portal invites aren't set up yet."

export const INVITE_MESSAGES = {
  noEmail: 'Add a valid email to this client first.',
  staff: 'This email belongs to a staff account.',
  connected: 'This client is already connected.',
  otherAccount: 'This client is connected to another account. Disconnect it first.',
  failed: "Couldn't send the invite. Try again.",
  emailFailed: "Invite saved but the email didn't send. Try Resend.",
} as const

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const HOUR = 60 * 60 * 1000
// Supabase email links last at most 24 h; the row only records when it was sent.
const SET_PASSWORD_TTL = 24 * HOUR
const CLAIM_TTL = 7 * 24 * HOUR

export function normalizeEmail(raw: string | null): string | null {
  const email = raw?.trim().toLowerCase() ?? ''
  return EMAIL_RE.test(email) ? email : null
}

const fail = (error: string): Result<never> => ({ ok: false, error })

/**
 * Staff "Invite to portal". New email → create the account, link it, email a
 * one-time set-password link. Existing, used account → never touch it; email
 * a claim link that only that inbox's owner can use.
 */
export async function inviteClientToPortal(given: InviteClient, deps: InviteDeps): Promise<Result<InviteOutcome>> {
  let client = given
  const email = normalizeEmail(client.email)
  if (!email) return fail(INVITE_MESSAGES.noEmail)

  const found = await deps.findUser(email)
  if (!found.ok) return fail(INVITE_MESSAGES.failed)
  let user = found.value
  if (user?.is_staff) return fail(INVITE_MESSAGES.staff)

  if (client.user_id && client.user_id !== user?.user_id) {
    // Linked to another account, e.g. one made for a mistyped email. Nobody has
    // used it yet → drop that link and invite the corrected email. Used → an
    // admin decides (Disconnect).
    const linked = await deps.findUserById(client.user_id)
    if (!linked.ok) return fail(INVITE_MESSAGES.failed)
    if (linked.value?.signed_in) return fail(INVITE_MESSAGES.otherAccount)
    const unlinked = await deps.unlinkClient(client.id)
    if (!unlinked.ok) return fail(INVITE_MESSAGES.failed)
    client = { ...client, user_id: null }
  }
  if (user && client.user_id === user.user_id && user.signed_in) return fail(INVITE_MESSAGES.connected)

  const name = `${client.first_name} ${client.last_name}`.trim()
  const now = deps.now().getTime()

  if (!user) {
    const created = await deps.createUser(email)
    if (!created.ok) return fail(INVITE_MESSAGES.failed)
    user = { user_id: created.value, is_staff: false, signed_in: false, has_password: false, email }
  }

  if (!user.signed_in && !user.has_password) {
    // Nobody has ever signed in and no password was ever set, so only the inbox
    // owner can take this account over through the recovery link: linking
    // first is safe. An account with a password may belong to someone else.
    if (client.user_id !== user.user_id) {
      const linked = await deps.linkClient(client.id, user.user_id)
      if (!linked.ok) return fail(INVITE_MESSAGES.failed)
    }
    const hash = await deps.recoveryHash(email)
    if (!hash.ok) return fail(INVITE_MESSAGES.failed)
    const closed = await deps.closeOpenInvites(client.id)
    if (!closed.ok) return fail(INVITE_MESSAGES.failed)
    const recorded = await deps.recordInvite({
      client_id: client.id, kind: 'set_password', email, token_hash: null,
      expires_at: new Date(now + SET_PASSWORD_TTL).toISOString(), created_by: deps.actorId,
    })
    if (!recorded.ok) return fail(INVITE_MESSAGES.failed)
    const sent = await deps.send({ to: email, ...renderInviteEmail({ kind: 'set_password', clientName: name, link: setPasswordLink(deps.origin, hash.value) }) })
    return sent.ok ? { ok: true, value: 'set_password_sent' } : fail(INVITE_MESSAGES.emailFailed)
  }

  const token = deps.newToken()
  // An invite overrides an earlier admin Disconnect, as linkClient does: the
  // client may sign in with Google instead of opening the claim link.
  const allowed = await deps.allowAutoLink(client.id)
  if (!allowed.ok) return fail(INVITE_MESSAGES.failed)
  const closed = await deps.closeOpenInvites(client.id)
  if (!closed.ok) return fail(INVITE_MESSAGES.failed)
  const recorded = await deps.recordInvite({
    client_id: client.id, kind: 'claim', email, token_hash: hashInviteToken(token),
    expires_at: new Date(now + CLAIM_TTL).toISOString(), created_by: deps.actorId,
  })
  if (!recorded.ok) return fail(INVITE_MESSAGES.failed)
  const sent = await deps.send({ to: email, ...renderInviteEmail({ kind: 'claim', clientName: name, link: claimLink(deps.origin, token) }) })
  return sent.ok ? { ok: true, value: 'claim_sent' } : fail(INVITE_MESSAGES.emailFailed)
}
