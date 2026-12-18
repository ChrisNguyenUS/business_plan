'use server'

import { refreshProspect } from './refresh'
import { createClient } from '@/lib/supabase/server'
import { logInteractionRpc } from '@/lib/crm/db'
import { parseInteractionInput, parseStageChange, isUuid } from '@/lib/crm/validate'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'


export async function logInteraction(prospectId: string, form: FormData): Promise<Result<{ id: string }>> {
  if (!isUuid(prospectId)) return { ok: false, error: vi.errors.notFound }
  const raw = { ...Object.fromEntries(form), topics: form.getAll('topics') }
  const interaction = parseInteractionInput(raw, new Date())
  const stage = parseStageChange(raw)
  if (!interaction.ok || !stage.ok) {
    return {
      ok: false,
      error: !stage.ok && !stage.fieldErrors ? stage.error : vi.errors.invalid,
      fieldErrors: { ...(interaction.ok ? {} : interaction.fieldErrors), ...(stage.ok ? {} : stage.fieldErrors) },
    }
  }
  const result = await logInteractionRpc(await createClient(), prospectId, interaction.value, stage.value)
  if (result.ok) refreshProspect(prospectId)
  return result
}
