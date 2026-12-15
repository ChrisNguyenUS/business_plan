'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { logInteractionRpc } from '@/lib/crm/db'
import { parseInteractionInput, parseStageChange } from '@/lib/crm/validate'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function logInteraction(prospectId: string, form: FormData): Promise<Result<{ id: string }>> {
  if (!UUID.test(prospectId)) return { ok: false, error: vi.errors.notFound }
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
  if (result.ok) {
    revalidatePath('/today')
    revalidatePath('/prospects')
    revalidatePath(`/prospects/${prospectId}`)
  }
  return result
}
