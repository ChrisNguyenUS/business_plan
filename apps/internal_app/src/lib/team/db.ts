import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { LISTED_ROLES, type ListedRole, type TeamMember } from './accounts'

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
  return ((data ?? []) as { id: string; full_name: string | null; email: string | null; role: ListedRole; created_at: string | null }[]).map(
    (row) => ({ id: row.id, fullName: row.full_name, email: row.email, role: row.role, createdAt: row.created_at }),
  )
}
