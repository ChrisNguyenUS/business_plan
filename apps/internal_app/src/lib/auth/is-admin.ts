import { getStaffSession } from '@/lib/auth/session'

/**
 * True when the signed-in account's profile role is 'admin'. Server-only.
 *
 * Jobs are admin-only in v1 (the 2026-04-16 roles plan keeps staff out of
 * them), so pages that mention jobs use this to decide what to show staff.
 */
export async function isCurrentUserAdmin(): Promise<boolean> {
  return (await getStaffSession())?.role === 'admin'
}

/** The signed-in admin's id, or null for staff / signed-out. Server-only. */
export async function getCurrentAdminId(): Promise<string | null> {
  const session = await getStaffSession()
  return session?.role === 'admin' ? session.id : null
}
