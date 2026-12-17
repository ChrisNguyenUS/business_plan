'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Result } from '@/lib/jobs/types'
import { LISTED_ROLES, parseNewAccount, TEAM_MESSAGES, type ListedRole, type TeamMember } from '@/lib/team/accounts'

const NOT_ADMIN = 'Only an admin can do this.'

/** Everyone who signs in to an internal app. RLS (admins_read_all_profiles) shows admins all of them. */
export async function getTeamMembers(): Promise<TeamMember[]> {
  const db = await createClient()
  const { data, error } = await db
    .from('profiles')
    .select('id, full_name, email, role, created_at')
    .in('role', [...LISTED_ROLES])
    .order('created_at', { ascending: false })
  if (error) {
    console.error('[team] list failed', error)
    return []
  }
  return ((data ?? []) as { id: string; full_name: string | null; email: string | null; role: ListedRole; created_at: string | null }[]).map(
    (row) => ({ id: row.id, fullName: row.full_name, email: row.email, role: row.role, createdAt: row.created_at }),
  )
}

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
  if (!(await currentAdminId())) return { ok: false, error: NOT_ADMIN }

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

  revalidatePath('/team')
  return { ok: true, value: { id } }
}
