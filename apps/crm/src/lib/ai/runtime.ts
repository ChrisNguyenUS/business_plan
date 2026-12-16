import { createClient } from '@/lib/supabase/server'
import { getMe } from '@/lib/crm/db'
import { memoryDailyLimiter } from './limit'

// One limiter per server instance, shared by ask and confirm-free reads.
export const aiLimiter = memoryDailyLimiter()

/** Only CRM users (admin, sales) may use the assistant. */
export async function getAiUser(): Promise<{ id: string; isAdmin: boolean } | null> {
  const me = await getMe(await createClient()).catch(() => null)
  return me && (me.role === 'admin' || me.role === 'sales') ? { id: me.id, isAdmin: me.role === 'admin' } : null
}
