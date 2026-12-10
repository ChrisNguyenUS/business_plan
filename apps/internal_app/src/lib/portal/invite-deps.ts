import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import { sendWithResend } from '@/lib/jobs/mailer'
import type { InviteDeps, PortalAuthUser } from './invite'
import type { LatestInvite } from './status'
import { websiteOrigin } from './links'
import { newInviteToken } from './tokens'

const fail = (where: string, error: unknown): Result<never> => {
  console.error(`[portal] ${where} failed`, error)
  return { ok: false, error: where }
}

export async function findPortalUser(admin: SupabaseClient, email: string): Promise<Result<PortalAuthUser | null>> {
  const { data, error } = await admin.rpc('portal_auth_user_for_email', { p_email: email })
  if (error) return fail('find user', error)
  const row = Array.isArray(data) ? (data[0] as PortalAuthUser | undefined) : undefined
  return { ok: true, value: row ?? null }
}

export async function findPortalUserById(admin: SupabaseClient, userId: string): Promise<Result<PortalAuthUser | null>> {
  const { data, error } = await admin.rpc('portal_auth_user_by_id', { p_user_id: userId })
  if (error) return fail('find user by id', error)
  const row = Array.isArray(data) ? (data[0] as PortalAuthUser | undefined) : undefined
  return { ok: true, value: row ?? null }
}

export async function latestInvite(admin: SupabaseClient, clientId: string): Promise<Result<LatestInvite | null>> {
  const { data, error } = await admin
    .from('client_portal_invites')
    .select('kind, created_at, used_at, expires_at')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) return fail('latest invite', error)
  return { ok: true, value: (data as LatestInvite | null) ?? null }
}

/** Marks every unused invite of the client used, so only the newest link works. */
export async function closeInvites(admin: SupabaseClient, clientId: string, now: Date): Promise<Result<null>> {
  const { error } = await admin
    .from('client_portal_invites')
    .update({ used_at: now.toISOString() })
    .eq('client_id', clientId)
    .is('used_at', null)
  return error ? fail('close invites', error) : { ok: true, value: null }
}

/**
 * db: the signed-in staff session (RLS decides who may link a client).
 * admin: the service-role client, for auth accounts and the invites table only.
 */
export function buildInviteDeps(db: SupabaseClient, admin: SupabaseClient, actorId: string | null): InviteDeps {
  return {
    findUser: (email) => findPortalUser(admin, email),
    findUserById: (userId) => findPortalUserById(admin, userId),
    async createUser(email) {
      const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true })
      if (error || !data.user) return fail('create user', error)
      return { ok: true, value: data.user.id }
    },
    async recoveryHash(email) {
      const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email })
      const hash = data?.properties?.hashed_token
      if (error || !hash) return fail('recovery link', error)
      return { ok: true, value: hash }
    },
    async linkClient(clientId, userId) {
      // An invite overrides an earlier admin Disconnect.
      const { data, error } = await db
        .from('clients')
        .update({ user_id: userId, portal_disconnected_at: null })
        .eq('id', clientId)
        .select('id')
      if (error || !data?.length) return fail('link client', error)
      return { ok: true, value: null }
    },
    async unlinkClient(clientId) {
      const { data, error } = await db.from('clients').update({ user_id: null }).eq('id', clientId).select('id')
      if (error || !data?.length) return fail('unlink client', error)
      return { ok: true, value: null }
    },
    async allowAutoLink(clientId) {
      const { error } = await db.from('clients').update({ portal_disconnected_at: null }).eq('id', clientId)
      return error ? fail('allow auto-link', error) : { ok: true, value: null }
    },
    closeOpenInvites: (clientId) => closeInvites(admin, clientId, new Date()),
    async recordInvite(row) {
      const { error } = await admin.from('client_portal_invites').insert(row)
      return error ? fail('record invite', error) : { ok: true, value: null }
    },
    send: sendWithResend,
    newToken: newInviteToken,
    now: () => new Date(),
    origin: websiteOrigin(),
    actorId,
  }
}
