'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import type { Result } from '@/lib/jobs/types'
import { CASE_STATUSES, type CaseStatus } from '@/types'
import * as eb3 from '@/lib/eb3/eb3-db'
import { isEb3Stage } from '@/lib/eb3/stages'
import { deleteCaseRow, deleteClientRow, hideLeadRow } from '@/lib/deletion/perform'
import { closePendingFor, deletionDeps, submitRequest } from '@/lib/deletion/flow'
import { entityHref, parseDeletionRequest } from '@/lib/deletion/requests'
import { parseIds } from '@/lib/bulk/ids'
import { runEach, type BulkOutcome } from '@/lib/bulk/run'
import { DELETE_KINDS, type DeleteKind } from '@/lib/bulk/types'

// Bulk versions of the one-row actions: the same per-row code and the same
// RLS decide every row. A row that fails is skipped with its reason; the rest
// still run (owner decision 2026-12-04).

const ADMIN_ONLY = 'Only an admin can do this.'

function refresh(paths: Iterable<string>) {
  for (const path of new Set(paths)) revalidatePath(path)
}

export async function bulkSetCaseStatus(ids: unknown, status: unknown): Promise<Result<BulkOutcome>> {
  const parsed = parseIds(ids)
  if (!parsed.ok) return parsed
  if (!(CASE_STATUSES as readonly unknown[]).includes(status)) return { ok: false, error: 'Unknown status.' }
  const supabase = await createClient()
  const outcome = await runEach(parsed.value, async (id) => {
    const { data, error } = await supabase
      .from('cases')
      .update({ status: status as CaseStatus })
      .eq('id', id)
      .select('id')
    if (error) return { ok: false, error: error.message }
    // RLS filters a refused update to zero rows instead of raising.
    if (!data || data.length === 0) return { ok: false, error: 'Case not found or not editable.' }
    return { ok: true, value: null }
  })
  refresh(['/cases', ...outcome.done.map((id) => `/cases/${id}`)])
  return { ok: true, value: outcome }
}

export async function bulkSetEb3Stage(ids: unknown, stage: unknown): Promise<Result<BulkOutcome>> {
  const parsed = parseIds(ids)
  if (!parsed.ok) return parsed
  if (!isEb3Stage(stage)) return { ok: false, error: 'Unknown stage.' }
  const supabase = await createClient()
  const outcome = await runEach(parsed.value, (id) => eb3.setStage(supabase, id, stage))
  refresh(['/eb3', ...outcome.done.map((id) => `/eb3/${id}`)])
  return { ok: true, value: outcome }
}

/** Admin only. Never redirects, unlike the one-row delete buttons. */
export async function bulkDelete(kind: unknown, ids: unknown): Promise<Result<BulkOutcome>> {
  if (!(DELETE_KINDS as readonly unknown[]).includes(kind)) return { ok: false, error: 'Unknown item type.' }
  const type = kind as DeleteKind
  const parsed = parseIds(ids)
  if (!parsed.ok) return parsed
  const adminId = await getCurrentAdminId()
  if (!adminId) return { ok: false, error: ADMIN_ONLY }

  const supabase = await createClient()
  const paths: string[] = []
  const outcome = await runEach(parsed.value, async (id) => {
    if (type === 'eb3') {
      const result = await eb3.deleteEb3Case(supabase, id)
      if (result.ok) paths.push('/eb3', `/eb3/${id}`, `/clients/${result.value.clientId}`)
      return result
    }
    const result = type === 'case' ? await deleteCaseRow(supabase, id) : await deleteClientRow(supabase, id)
    if (!result.ok) return result
    paths.push(...result.value)
    await closePendingFor(deletionDeps(supabase), type, id, adminId)
    return result
  })
  if (type !== 'eb3' && outcome.done.length > 0) paths.push('/deletion-requests')
  refresh([type === 'eb3' ? '/eb3' : `/${type}s`, ...paths])
  return { ok: true, value: outcome }
}

/** Staff: one request per row, one reason for the whole batch. */
export async function bulkRequestDeletion(kind: unknown, ids: unknown, reason: unknown): Promise<Result<BulkOutcome>> {
  const parsed = parseIds(ids)
  if (!parsed.ok) return parsed
  const checked = parseDeletionRequest({ entityType: kind, entityId: parsed.value[0], reason })
  if (!checked.ok) return checked
  const { entityType, reason: cleanReason } = checked.value

  const deps = deletionDeps(await createClient())
  let emailFailures = 0
  const outcome = await runEach(parsed.value, async (id) => {
    const result = await submitRequest(deps, { entityType, entityId: id, reason: cleanReason })
    if (result.ok && result.value.emailError) emailFailures++
    return result
  })
  refresh(['/deletion-requests', ...outcome.done.map((id) => entityHref(entityType, id))])
  // The one-row button tells staff when the admin email failed; so does the batch.
  if (emailFailures > 0) {
    outcome.notice = `The admin email was not sent for ${emailFailures} ${emailFailures === 1 ? 'request' : 'requests'}.`
  }
  return { ok: true, value: outcome }
}

/** Admin only. Hiding closes any pending staff request, as the one-row button does. */
export async function bulkSetLeadHidden(ids: unknown, hidden: unknown): Promise<Result<BulkOutcome>> {
  const parsed = parseIds(ids)
  if (!parsed.ok) return parsed
  if (typeof hidden !== 'boolean') return { ok: false, error: 'Unknown choice.' }
  const adminId = await getCurrentAdminId()
  if (!adminId) return { ok: false, error: ADMIN_ONLY }

  const supabase = await createClient()
  const outcome = await runEach(parsed.value, async (id) => {
    if (hidden) {
      const result = await hideLeadRow(supabase, id)
      if (!result.ok) return result
      await closePendingFor(deletionDeps(supabase), 'lead', id, adminId)
      return result
    }
    const { error } = await supabase.from('hidden_leads').delete().eq('user_id', id)
    return error ? { ok: false, error: error.message } : { ok: true, value: null }
  })
  refresh([
    '/leads',
    ...(hidden && outcome.done.length > 0 ? ['/deletion-requests'] : []),
    ...outcome.done.map((id) => `/leads/${id}`),
  ])
  return { ok: true, value: outcome }
}
