'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as family from '@/lib/eb3/family-db'

// Thin Next.js boundary over src/lib/eb3/family-db.ts. Access is decided by RLS (migration 028).

const UNKNOWN: { ok: false; error: string } = { ok: false, error: 'Unknown request.' }

async function after<T>(caseId: string, result: Result<T>): Promise<Result<T>> {
  if (result.ok) revalidatePath(`/eb3/${caseId}`)
  return result
}

export async function getEb3Family(caseId: string, clientId: string) {
  if (!isUuid(caseId) || !isUuid(clientId)) return { principal: null, requests: [] }
  const db = await createClient()
  const [principal, requests] = await Promise.all([family.loadPrincipal(db, clientId), family.listChangeRequests(db, caseId)])
  return { principal, requests }
}

export async function resolveFamilyRequest(caseId: string, requestId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  const raw = formData.get('staff_reply')
  const reply = typeof raw === 'string' ? raw.trim() : ''
  if (reply.length > 1000) return { ok: false, error: 'The reply is too long (at most 1000 characters).' }
  return after(caseId, await family.setRequestStatus(await createClient(), requestId, 'resolved', reply === '' ? null : reply))
}

export async function reopenFamilyRequest(caseId: string, requestId: string): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  const db = await createClient()
  const { data, error } = await db.from('eb3_family_change_requests').select('staff_reply').eq('id', requestId).maybeSingle()
  if (error) return { ok: false, error: error.message }
  return after(caseId, await family.setRequestStatus(db, requestId, 'open', (data?.staff_reply as string | null) ?? null))
}

export async function removeFamilyRequest(caseId: string, requestId: string): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  return after(caseId, await family.deleteChangeRequest(await createClient(), requestId))
}
