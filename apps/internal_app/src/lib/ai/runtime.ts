import { getStaffSession } from '@/lib/auth/session'
import { memoryDailyLimiter } from './limit'

// What every AI server action shares: one daily limiter (so fill-from-note and
// chat count against the same cap) and one staff check.

export const aiLimiter = memoryDailyLimiter()

/** Portal clients share this Supabase project; only staff and admins may use AI. */
export async function getAiStaff(): Promise<{ id: string; isAdmin: boolean } | null> {
  const s = await getStaffSession()
  return s && (s.role === 'staff' || s.role === 'admin') ? { id: s.id, isAdmin: s.role === 'admin' } : null
}
