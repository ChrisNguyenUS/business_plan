'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as docs from '@/lib/eb3/documents-db'
import { checkFile, parseRequest, parseReview } from '@/lib/eb3/documents'
import { todayInTexas } from '@/lib/tasks/dates'

// Thin Next.js boundary over src/lib/eb3/documents-db.ts. Access is decided by RLS (migration 027).

const UNKNOWN: { ok: false; error: string } = { ok: false, error: 'Unknown document.' }

async function after<T>(caseId: string, result: Result<T>): Promise<Result<T>> {
  if (result.ok) revalidatePath(`/eb3/${caseId}`)
  return result
}

export async function getEb3Documents(caseId: string) {
  if (!isUuid(caseId)) return { requests: [], categories: [] }
  const db = await createClient()
  const [requests, categories] = await Promise.all([docs.listCaseDocuments(db, caseId), docs.listCategories(db)])
  return { requests, categories }
}

export async function generateEb3Checklist(caseId: string): Promise<Result<{ added: number }>> {
  if (!isUuid(caseId)) return UNKNOWN
  return after(caseId, await docs.generateChecklist(await createClient(), caseId, todayInTexas(new Date())))
}

export async function addEb3Document(caseId: string, direction: string, formData: FormData): Promise<Result<{ id: string }>> {
  if (!isUuid(caseId)) return UNKNOWN
  if (direction !== 'to_client' && direction !== 'from_manna') return { ok: false, error: 'Unknown direction.' }
  const parsed = parseRequest(formData)
  if (!parsed.ok) return parsed
  const db = await createClient()
  const created = await docs.insertRequest(db, caseId, parsed.value, direction)
  // "Done" on the add form: the document is already in hand, so it starts approved.
  if (created.ok && direction === 'to_client' && formData.get('status') === 'done') {
    const approved = await docs.reviewRequest(db, created.value.id, { status: 'approved', reviewNote: null, internalNote: null })
    if (!approved.ok) return after(caseId, { ok: false, error: `The document was added but not marked done: ${approved.error}` })
  }
  return after(caseId, created)
}

export async function editEb3Document(caseId: string, requestId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  const parsed = parseRequest(formData)
  if (!parsed.ok) return parsed
  return after(caseId, await docs.updateRequest(await createClient(), requestId, parsed.value))
}

export async function reviewEb3Document(caseId: string, requestId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  const parsed = parseReview(formData)
  if (!parsed.ok) return parsed
  return after(caseId, await docs.reviewRequest(await createClient(), requestId, parsed.value))
}

export async function removeEb3Document(caseId: string, requestId: string): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  return after(caseId, await docs.deleteRequest(await createClient(), requestId))
}

export async function recordEb3DocumentFile(
  caseId: string,
  requestId: string,
  file: { fileId: string; mimeType: string; fileName: string; sizeBytes: number }
): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId) || !isUuid(file.fileId)) return UNKNOWN
  const checked = checkFile({ type: file.mimeType, size: file.sizeBytes })
  if (!checked.ok) return checked
  return after(
    caseId,
    await docs.recordStaffFile(await createClient(), caseId, requestId, { ...file, mimeType: checked.value })
  )
}

/** A 5-minute link to one stored file of this case. */
export async function openEb3DocumentFile(caseId: string, path: string, download: boolean): Promise<Result<string>> {
  if (!isUuid(caseId) || typeof path !== 'string' || !path.startsWith(`eb3/${caseId}/`)) return UNKNOWN
  return docs.signedFileUrl(await createClient(), path, download)
}
