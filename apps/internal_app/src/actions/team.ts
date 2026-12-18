'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import { isUuid } from '@/lib/jobs/validation'
import { isTeamRole, LOCK_DURATION, parseNewAccount, parseNewPassword, TEAM_MESSAGES } from '@/lib/team/accounts'

const NOT_ADMIN = 'Only an admin can do this.'

/** A fresh check with the Auth server (getUser, not cached claims): this action hands out sign-ins. */
async function currentAdminId(): Promise<string | null> {
  const db = await createClient()
  const { data, error } = await db.auth.getUser()
  const id = data?.user?.id
  if (error || !id) return null
  const { data: profile } = await db.from('profiles').select('role').eq('id', id).maybeSingle()
  return (profile as { role?: string } | null)?.role === 'admin' ? id : null
}

/**
 * Creates a confirmed email/password sign-in and gives it the chosen role.
 * The signup trigger makes every new user a 'client' profile first, so the role
 * is set right after; if that fails the user is deleted again, so no half-made
 * account is left behind. An email that already has an account is refused and
 * left untouched (it may be a client's).
 */
export async function createTeamAccount(form: FormData): Promise<Result<{ id: string }>> {
  const actorId = await currentAdminId()
  if (!actorId) return { ok: false, error: NOT_ADMIN }

  const parsed = parseNewAccount(form)
  if (!parsed.ok) return parsed
  const { fullName, email, password, role } = parsed.value

  const admin = createAdminClient()
  if (!admin) return { ok: false, error: TEAM_MESSAGES.notSetUp }

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  })
  if (created.error || !created.data.user) {
    const code = (created.error as { code?: string } | null)?.code
    if (code === 'email_exists' || code === 'user_already_exists') return { ok: false, error: TEAM_MESSAGES.exists }
    // Supabase's own password rules (Auth settings) can be stricter than ours.
    if (code === 'weak_password') return { ok: false, error: TEAM_MESSAGES.weakPassword }
    if (code === 'email_address_invalid') return { ok: false, error: TEAM_MESSAGES.email }
    console.error('[team] create user failed', created.error)
    return { ok: false, error: TEAM_MESSAGES.failed }
  }
  const id = created.data.user.id

  const { data: rows, error } = await admin
    .from('profiles')
    .update({ role, full_name: fullName })
    .eq('id', id)
    .select('id')
  if (error || !rows || (rows as unknown[]).length !== 1) {
    console.error('[team] set role failed', error)
    const undo = await admin.auth.admin.deleteUser(id)
    if (undo.error) console.error('[team] rollback failed', undo.error)
    return { ok: false, error: TEAM_MESSAGES.failed }
  }

  // Who handed out which sign-in, in the server log (ids only, never the email or password).
  console.info('[team] account created', { by: actorId, id, role })
  revalidatePath('/team')
  return { ok: true, value: { id } }
}

type Target = { ok: true; admin: SupabaseClient; actorId: string } | { ok: false; error: string }

/**
 * Admin-only, and only for a staff or sales account that is not the admin's own.
 * The role is read with the service role, so RLS cannot hide or fake it.
 */
async function teamTarget(userId: string): Promise<Target> {
  const actorId = await currentAdminId()
  if (!actorId) return { ok: false, error: NOT_ADMIN }
  if (!isUuid(userId)) return { ok: false, error: TEAM_MESSAGES.unknown }
  if (userId === actorId) return { ok: false, error: TEAM_MESSAGES.protectedAccount }
  const admin = createAdminClient()
  if (!admin) return { ok: false, error: TEAM_MESSAGES.notSetUp }
  const { data, error } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (error) {
    console.error('[team] read target failed', error)
    return { ok: false, error: TEAM_MESSAGES.updateFailed }
  }
  if (!data) return { ok: false, error: TEAM_MESSAGES.unknown }
  if (!isTeamRole((data as { role?: string }).role)) return { ok: false, error: TEAM_MESSAGES.protectedAccount }
  return { ok: true, admin, actorId }
}

/**
 * Locks (bans) or unlocks a staff/sales sign-in. A locked account cannot sign
 * in or refresh its session; a page it already has open keeps working until
 * its current login token expires (at most about an hour).
 */
export async function setTeamAccountLocked(userId: string, locked: boolean): Promise<Result<null>> {
  const target = await teamTarget(userId)
  if (!target.ok) return target
  const { error } = await target.admin.auth.admin.updateUserById(userId, {
    ban_duration: locked ? LOCK_DURATION : 'none',
  })
  if (error) {
    console.error('[team] lock failed', error)
    return { ok: false, error: TEAM_MESSAGES.updateFailed }
  }
  console.info(locked ? '[team] account locked' : '[team] account unlocked', { by: target.actorId, id: userId })
  revalidatePath('/team')
  return { ok: true, value: null }
}

/** Sets a new password the admin chose (the old one stops working at once). */
export async function setTeamAccountPassword(userId: string, form: FormData): Promise<Result<null>> {
  const target = await teamTarget(userId)
  if (!target.ok) return target
  const password = parseNewPassword(form)
  if (!password.ok) return password
  const { error } = await target.admin.auth.admin.updateUserById(userId, { password: password.value })
  if (error) {
    if ((error as { code?: string }).code === 'weak_password') return { ok: false, error: TEAM_MESSAGES.weakPassword }
    console.error('[team] password reset failed', error)
    return { ok: false, error: TEAM_MESSAGES.updateFailed }
  }
  console.info('[team] password reset', { by: target.actorId, id: userId })
  return { ok: true, value: null }
}
