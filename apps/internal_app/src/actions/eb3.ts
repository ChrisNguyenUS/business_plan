'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as db from '@/lib/eb3/eb3-db'
import { parseMilestone } from '@/lib/eb3/milestones'
import { isEb3Path, isEb3Stage } from '@/lib/eb3/stages'
import {
  isFieldGroup,
  parseDependent,
  parseFieldGroup,
  parseNewEb3Case,
  parseNote,
  parsePayment,
} from '@/lib/eb3/validation'

// Thin Next.js boundary over src/lib/eb3/eb3-db.ts: validate, call, revalidate.
// Access is decided by RLS (migration 021).

const UNKNOWN: { ok: false; error: string } = { ok: false, error: 'Unknown EB-3 case.' }

function refresh(id?: string) {
  revalidatePath('/eb3')
  if (id) revalidatePath(`/eb3/${id}`)
}

async function after<T>(id: string, result: Result<T>): Promise<Result<T>> {
  if (result.ok) refresh(id)
  return result
}

export async function getEb3Cases() {
  return db.listEb3Cases(await createClient())
}

export async function getEb3Case(id: string) {
  if (!isUuid(id)) return null
  return db.findEb3Case(await createClient(), id)
}

export async function getLatestBulletin() {
  return db.latestBulletin(await createClient())
}

export async function getEb3CasesForClient(clientId: string) {
  if (!isUuid(clientId)) return []
  return db.listEb3CasesForClient(await createClient(), clientId)
}

export async function createEb3Case(formData: FormData): Promise<Result<{ id: string }>> {
  const parsed = parseNewEb3Case(formData)
  if (!parsed.ok) return parsed
  const result = await db.insertEb3Case(await createClient(), parsed.value)
  if (result.ok) {
    refresh()
    revalidatePath(`/clients/${parsed.value.clientId}`)
  }
  return result
}

export async function changeEb3Stage(id: string, stage: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  if (!isEb3Stage(stage)) return { ok: false, error: 'Unknown stage.' }
  return after(id, await db.setStage(await createClient(), id, stage))
}

export async function changeEb3Path(id: string, path: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  if (!isEb3Path(path)) return { ok: false, error: 'Unknown path.' }
  return after(id, await db.setPath(await createClient(), id, path))
}

export async function updateEb3Fields(id: string, group: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  if (!isFieldGroup(group)) return { ok: false, error: 'Unknown section.' }
  const parsed = parseFieldGroup(group, formData)
  if (!parsed.ok) return parsed
  return after(id, await db.updateFields(await createClient(), id, parsed.value))
}

export async function addEb3Note(id: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  const parsed = parseNote(formData)
  if (!parsed.ok) return parsed
  return after(id, await db.insertNote(await createClient(), id, parsed.value))
}

export async function saveEb3Milestone(id: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  const parsed = parseMilestone(formData)
  if (!parsed.ok) return parsed
  return after(id, await db.saveMilestone(await createClient(), id, parsed.value))
}

/** A posted dependent_id means edit, none means add. */
export async function saveEb3Dependent(caseId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId)) return UNKNOWN
  const parsed = parseDependent(formData)
  if (!parsed.ok) return parsed
  const dependentId = formData.get('dependent_id')
  const supabase = await createClient()
  if (typeof dependentId === 'string' && dependentId !== '') {
    if (!isUuid(dependentId)) return { ok: false, error: 'Unknown person.' }
    return after(caseId, await db.updateDependent(supabase, dependentId, parsed.value))
  }
  return after(caseId, await db.insertDependent(supabase, caseId, parsed.value))
}

export async function removeEb3Dependent(caseId: string, dependentId: string): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(dependentId)) return UNKNOWN
  return after(caseId, await db.deleteDependent(await createClient(), dependentId))
}

export async function logEb3Payment(caseId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId)) return UNKNOWN
  const parsed = parsePayment(formData)
  if (!parsed.ok) return parsed
  return after(caseId, await db.insertPayment(await createClient(), caseId, parsed.value))
}

export async function removeEb3Payment(caseId: string, paymentId: string): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(paymentId)) return UNKNOWN
  return after(caseId, await db.deletePayment(await createClient(), paymentId))
}

/** Admin only (RLS). On success it redirects to /eb3 and never returns. */
export async function removeEb3Case(id: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  const result = await db.deleteEb3Case(await createClient(), id)
  if (!result.ok) return result
  refresh(id)
  revalidatePath(`/clients/${result.value.clientId}`)
  redirect('/eb3')
}
