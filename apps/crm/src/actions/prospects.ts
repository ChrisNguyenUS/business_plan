'use server'

import { refreshProspect as refresh } from './refresh'
import { createClient } from '@/lib/supabase/server'
import { applyStageChange, deleteProspectRow, claimRpc, findDuplicates, getMe, insertProspect, updateProspect, updateProspects, scheduleFollowUpRpc } from '@/lib/crm/db'
import { parseProspectInput, parseProspectSection, parseStageChange, isUuid } from '@/lib/crm/validate'
import { parseBulkChange, parseBulkIds } from '@/lib/crm/bulk'
import { chicagoDay } from '@/lib/followup/status'
import { dayToIso } from '@/lib/crm/tz'
import type { ProspectInput, ProspectSection, Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const UNKNOWN = { ok: false, error: vi.errors.notFound } as const

export async function createProspect(form: FormData): Promise<Result<{ id: string }>> {
  const parsed = parseProspectInput(Object.fromEntries(form))
  if (!parsed.ok) return parsed
  const result = await insertProspect(await createClient(), parsed.value)
  if (result.ok) refresh()
  return result
}

export async function saveProspect(id: string, form: FormData): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  const parsed = parseProspectInput(Object.fromEntries(form))
  if (!parsed.ok) return parsed
  // The edit form has no owner field: owner changes go through claimProspect / setOwner only.
  const patch: Partial<ProspectInput> = { ...parsed.value }
  delete patch.owner_id
  const result = await updateProspect(await createClient(), id, patch)
  if (result.ok) refresh(id)
  return result
}

const SECTIONS: readonly ProspectSection[] = ['contact', 'source', 'family']

/**
 * One card of the prospect page (contact / source / family). Only that card's
 * columns are written; the 045 trigger records the change in crm_prospect_edits.
 */
export async function saveProspectSection(id: string, section: ProspectSection, form: FormData): Promise<Result<null>> {
  if (!isUuid(id) || !SECTIONS.includes(section)) return UNKNOWN
  const parsed = parseProspectSection(section, Object.fromEntries(form), dayToIso(chicagoDay(new Date())))
  if (!parsed.ok) return parsed
  const result = await updateProspect(await createClient(), id, parsed.value)
  if (result.ok) refresh(id)
  return result
}

export async function checkDuplicates(phone: string, facebookUrl: string, excludeId: string | null, email = ''): Promise<{ id: string; full_name: string }[]> {
  if (excludeId !== null && !isUuid(excludeId)) return []
  return findDuplicates(await createClient(), phone.slice(0, 40), facebookUrl.slice(0, 500), excludeId, email.slice(0, 200))
}

/** Atomic: crm_claim_prospect only takes a prospect nobody owns yet. */
export async function claimProspect(id: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  const result = await claimRpc(await createClient(), id)
  if (result.ok) refresh(id)
  return result
}

/** Admin only (also enforced by crm_guard_owner in the database). */
export async function setOwner(id: string, ownerId: string | null): Promise<Result<null>> {
  if (!isUuid(id) || (ownerId !== null && !isUuid(ownerId))) return UNKNOWN
  const client = await createClient()
  const me = await getMe(client)
  if (me?.role !== 'admin') return { ok: false, error: vi.errors.ownerAdminOnly }
  const result = await updateProspect(client, id, { owner_id: ownerId })
  if (result.ok) refresh(id)
  return result
}

/** Admin only: one change (owner, source or service) on many customers. */
export async function bulkUpdateProspects(ids: unknown, field: unknown, value: unknown): Promise<Result<{ changed: number }>> {
  const parsedIds = parseBulkIds(ids)
  if (!parsedIds.ok) return parsedIds
  const change = parseBulkChange(field, value)
  if (!change.ok) return change
  const client = await createClient()
  const me = await getMe(client)
  if (me?.role !== 'admin') return { ok: false, error: vi.bulk.adminOnly }
  const result = await updateProspects(client, parsedIds.value, change.value)
  refresh() // also after a partial save: some rows did change
  return result
}

/**
 * Admin only: takes a signed prospect back to Chờ quyết định. The guard trigger
 * clears converted_*; the client and EB-3 case stay in the internal app and are
 * reused if the prospect is converted again.
 */
export async function unsignProspect(id: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  const client = await createClient()
  const me = await getMe(client)
  if (me?.role !== 'admin') return { ok: false, error: vi.errors.unsignAdminOnly }
  const result = await applyStageChange(client, id, { stage: 'deciding' })
  if (result.ok) refresh(id)
  return result
}

/**
 * Admin only (RLS "admin delete" enforces it too). Interactions, notes history,
 * follow-ups and stage events go with the prospect (ON DELETE CASCADE). A signed
 * prospect must be unsigned first so the client link is never dropped silently.
 */
export async function deleteProspect(id: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  const client = await createClient()
  const me = await getMe(client)
  if (me?.role !== 'admin') return { ok: false, error: vi.errors.deleteAdminOnly }
  const { data } = await client.from('crm_prospects').select('converted_client_id').eq('id', id).maybeSingle()
  if ((data as { converted_client_id: string | null } | null)?.converted_client_id) return { ok: false, error: vi.errors.deleteSigned }
  const result = await deleteProspectRow(client, id)
  if (result.ok) refresh()
  return result
}

export async function changeStage(id: string, form: FormData): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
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
