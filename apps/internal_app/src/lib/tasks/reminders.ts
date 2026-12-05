import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Turns the caller's tasks due by today into bell rows (024 notify_due_tasks).
 * Runs on every app layout load; a failure only costs this load's reminders.
 */
export async function runDueReminders(db: Pick<SupabaseClient, 'rpc'>): Promise<number> {
  try {
    const { data, error } = await db.rpc('notify_due_tasks')
    if (error) {
      console.error('[tasks] due reminders failed', error.message)
      return 0
    }
    return typeof data === 'number' ? data : 0
  } catch (error) {
    console.error('[tasks] due reminders failed', error)
    return 0
  }
}
