'use server'

import { refreshProspect } from './refresh'
import { createClient } from '@/lib/supabase/server'
import { convertRpc, scheduleFollowUpRpc } from '@/lib/crm/db'
import { parseConvertInput, isUuid } from '@/lib/crm/validate'
import type { ConvertResult, Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'


export async function convertProspect(prospectId: string, form: FormData): Promise<Result<ConvertResult>> {
  if (!isUuid(prospectId)) return { ok: false, error: vi.errors.notFound }
  const parsed = parseConvertInput(Object.fromEntries(form), new Date())
  if (!parsed.ok) return parsed
  const client = await createClient()
  const result = await convertRpc(client, prospectId, parsed.value)
  if (!result.ok) return result
  refreshProspect(prospectId)
  // Signed: no more follow-ups. Converting again is idempotent (L4 §B3), so a retry is safe.
  if (!(await scheduleFollowUpRpc(client, prospectId, null, null)).ok) return { ok: false, error: vi.errors.followUpNotCanceled }
  return result
}
