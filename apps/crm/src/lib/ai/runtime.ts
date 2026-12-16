import { createClient } from '@/lib/supabase/server'
import { getMe } from '@/lib/crm/db'
import { memoryDailyLimiter } from './limit'

// One limiter per server instance, shared by ask and confirm-free reads.
export const aiLimiter = memoryDailyLimiter()

export type AiUser = { id: string; isAdmin: boolean; tz: string }

/** Only CRM users (admin, sales) may use the assistant. `tz` is their own time zone (profiles.timezone). */
export async function getAiUser(): Promise<AiUser | null> {
  const me = await getMe(await createClient()).catch(() => null)
  return me && (me.role === 'admin' || me.role === 'sales') ? { id: me.id, isAdmin: me.role === 'admin', tz: me.timezone } : null
}
