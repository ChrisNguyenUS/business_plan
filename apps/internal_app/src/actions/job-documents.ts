'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as docs from '@/lib/jobs/documents-db'
import { signedFileUrl } from '@/lib/eb3/documents-db'
import { checkFile, parseReview } from '@/lib/eb3/documents'
import { parseJobDocument, type JobDocumentRequest } from '@/lib/jobs/documents'

// Thin Next.js boundary over src/lib/jobs/documents-db.ts. Access is decided by RLS (migration 033): admins only.

const UNKNOWN: { ok: false; error: string } = { ok: false, error: 'Unknown document.' }

async function after<T>(jobId: string, result: Result<T>): Promise<Result<T>> {
  if (result.ok) {
    revalidatePath(`/jobs/${jobId}`)
    revalidatePath('/jobs')
  }
  return result
}

export async function getJobDocuments(jobId: string): Promise<JobDocumentRequest[]> {
  if (!isUuid(jobId)) return []
  return docs.listJobDocuments(await createClient(), jobId)
}

export async function addJobDocument(jobId: string, direction: string, formData: FormData): Promise<Result<{ id: string }>> {
  if (!isUuid(jobId)) return UNKNOWN
  if (direction !== 'to_client' && direction !== 'from_manna') return { ok: false, error: 'Unknown direction.' }
  const parsed = parseJobDocument(formData)
  if (!parsed.ok) return parsed
  return after(jobId, await docs.insertJobDocument(await createClient(), jobId, parsed.value, direction))
}

export async function editJobDocument(jobId: string, requestId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(jobId) || !isUuid(requestId)) return UNKNOWN
  const parsed = parseJobDocument(formData)
  if (!parsed.ok) return parsed
  return after(jobId, await docs.updateJobDocument(await createClient(), jobId, requestId, parsed.value))
}

export async function reviewJobDocument(jobId: string, requestId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(jobId) || !isUuid(requestId)) return UNKNOWN
  const parsed = parseReview(formData)
  if (!parsed.ok) return parsed
  return after(jobId, await docs.reviewJobDocument(await createClient(), jobId, requestId, parsed.value))
}

export async function removeJobDocument(jobId: string, requestId: string): Promise<Result<null>> {
  if (!isUuid(jobId) || !isUuid(requestId)) return UNKNOWN
  return after(jobId, await docs.deleteJobDocument(await createClient(), jobId, requestId))
}

export async function recordJobDocumentFile(
  jobId: string,
  requestId: string,
  file: { fileId: string; mimeType: string; fileName: string; sizeBytes: number }
): Promise<Result<null>> {
  if (!isUuid(jobId) || !isUuid(requestId) || !isUuid(file.fileId)) return UNKNOWN
  const checked = checkFile({ type: file.mimeType, size: file.sizeBytes })
  if (!checked.ok) return checked
  return after(jobId, await docs.recordJobStaffFile(await createClient(), jobId, requestId, { ...file, mimeType: checked.value }))
}

const JOB_FILE = /^jobs\/([0-9a-f-]{36})\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|jpg|png)$/

/** A 5-minute link to one stored file of this job. */
export async function openJobDocumentFile(jobId: string, path: string, download: boolean): Promise<Result<string>> {
  const m = typeof path === 'string' ? JOB_FILE.exec(path) : null
  if (!isUuid(jobId) || !m || m[1] !== jobId) return UNKNOWN
  return signedFileUrl(await createClient(), path, download)
}
