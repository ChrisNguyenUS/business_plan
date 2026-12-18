import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isLocked, LISTED_ROLES, type ListedRole, type TeamMember } from './accounts'

/**
 * Everyone who signs in to an internal app, for the admin Team page.
 * Kept out of the 'use server' actions file on purpose: an exported server
 * action is a public endpoint, and a read like this has no reason to be one.
 * RLS (admins_read_all_profiles) still limits a non-admin to their own row.
 */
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
  const rows = (data ?? []) as { id: string; full_name: string | null; email: string | null; role: ListedRole; created_at: string | null }[]
  const locked = await lockStates(rows.map((row) => row.id))
  return rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
    locked: locked.get(row.id) ?? null,
  }))
}

/**
 * Lock state lives in Supabase Auth (banned_until), which only the service role
 * reads. One lookup per member, in parallel; the team is a handful of people.
 */
async function lockStates(ids: string[]): Promise<Map<string, boolean>> {
  const states = new Map<string, boolean>()
  const admin = createAdminClient()
  if (!admin || ids.length === 0) return states
  const now = new Date()
  await Promise.all(
    ids.map(async (id) => {
      const { data, error } = await admin.auth.admin.getUserById(id)
      if (!error && data.user) states.set(id, isLocked(data.user.banned_until, now))
    }),
  )
  return states
}
