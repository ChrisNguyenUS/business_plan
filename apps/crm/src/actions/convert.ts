'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { convertRpc } from '@/lib/crm/db'
import { parseConvertInput } from '@/lib/crm/validate'
import type { ConvertResult, Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function convertProspect(prospectId: string, form: FormData): Promise<Result<ConvertResult>> {
  if (!UUID.test(prospectId)) return { ok: false, error: vi.errors.notFound }
  const parsed = parseConvertInput(Object.fromEntries(form), new Date())
  if (!parsed.ok) return parsed
  const result = await convertRpc(await createClient(), prospectId, parsed.value)
  if (result.ok) {
    revalidatePath('/today')
    revalidatePath('/prospects')
    revalidatePath(`/prospects/${prospectId}`)
  }
  return result
}
