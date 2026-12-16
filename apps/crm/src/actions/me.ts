'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { setMyTimezoneRpc } from '@/lib/crm/db'
import { isTimeZone } from '@/lib/crm/stages'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

export async function setMyTimezone(tz: string): Promise<Result<null>> {
  if (!isTimeZone(tz)) return { ok: false, error: vi.errors.invalid }
  const r = await setMyTimezoneRpc(await createClient(), tz)
  if (r.ok) revalidatePath('/', 'layout')
  return r
}
