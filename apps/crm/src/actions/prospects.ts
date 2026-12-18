'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { applyStageChange, claimRpc, findDuplicates, getMe, insertProspect, updateProspect, scheduleFollowUpRpc } from '@/lib/crm/db'
import { parseProspectInput, parseStageChange } from '@/lib/crm/validate'
import type { ProspectInput, Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const UNKNOWN = { ok: false, error: vi.errors.notFound } as const

function refresh(id?: string) {
  revalidatePath('/today')
  revalidatePath('/prospects')
  if (id) revalidatePath(`/prospects/${id}`)
}

export async function createProspect(form: FormData): Promise<Result<{ id: string }>> {
  const parsed = parseProspectInput(Object.fromEntries(form))
  if (!parsed.ok) return parsed
  const result = await insertProspect(await createClient(), parsed.value)
  if (result.ok) refresh()
  return result
}

export async function saveProspect(id: string, form: FormData): Promise<Result<null>> {
  if (!UUID.test(id)) return UNKNOWN
  const parsed = parseProspectInput(Object.fromEntries(form))
  if (!parsed.ok) return parsed
  // The edit form has no owner field: owner changes go through claimProspect / setOwner only.
  const patch: Partial<ProspectInput> = { ...parsed.value }
  delete patch.owner_id
  const result = await updateProspect(await createClient(), id, patch)
  if (result.ok) refresh(id)
  return result
}

export async function checkDuplicates(phone: string, facebookUrl: string, excludeId: string | null, email = ''): Promise<{ id: string; full_name: string }[]> {
  if (excludeId !== null && !UUID.test(excludeId)) return []
  return findDuplicates(await createClient(), phone.slice(0, 40), facebookUrl.slice(0, 500), excludeId, email.slice(0, 200))
}

/** Atomic: crm_claim_prospect only takes a prospect nobody owns yet. */
export async function claimProspect(id: string): Promise<Result<null>> {
  if (!UUID.test(id)) return UNKNOWN
  const result = await claimRpc(await createClient(), id)
  if (result.ok) refresh(id)
  return result
}

/** Admin only (also enforced by crm_guard_owner in the database). */
export async function setOwner(id: string, ownerId: string | null): Promise<Result<null>> {
  if (!UUID.test(id) || (ownerId !== null && !UUID.test(ownerId))) return UNKNOWN
  const client = await createClient()
  const me = await getMe(client)
  if (me?.role !== 'admin') return { ok: false, error: vi.errors.ownerAdminOnly }
  const result = await updateProspect(client, id, { owner_id: ownerId })
  if (result.ok) refresh(id)
  return result
}

/**
 * Admin only: takes a signed prospect back to Chờ quyết định. The guard trigger
 * clears converted_*; the client and EB-3 case stay in the internal app and are
 * reused if the prospect is converted again.
 */
export async function unsignProspect(id: string): Promise<Result<null>> {
  if (!UUID.test(id)) return UNKNOWN
  const client = await createClient()
  const me = await getMe(client)
  if (me?.role !== 'admin') return { ok: false, error: vi.errors.unsignAdminOnly }
  const result = await applyStageChange(client, id, { stage: 'deciding' })
  if (result.ok) refresh(id)
  return result
}

export async function changeStage(id: string, form: FormData): Promise<Result<null>> {
  if (!UUID.test(id)) return UNKNOWN
  const parsed = parseStageChange(Object.fromEntries(form))
  if (!parsed.ok) return parsed
  if (parsed.value === null) return { ok: true, value: null }
  const client = await createClient()
  const result = await applyStageChange(client, id, parsed.value)
  if (!result.ok) return result
  refresh(id)
  // A closed prospect has nobody to call back. Saving again is safe (same stage, cancel again).
  if (parsed.value.stage === 'lost' && !(await scheduleFollowUpRpc(client, id, null, null)).ok) {
    return { ok: false, error: vi.errors.followUpNotCanceled }
  }
  return result
}
