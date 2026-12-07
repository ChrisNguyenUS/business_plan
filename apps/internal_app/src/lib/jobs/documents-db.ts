import type { Result } from '@/lib/jobs/types'
import type { Db, StaffFile } from '@/lib/eb3/documents-db'
import type { DocumentDirection, DocumentFile, FileMime, ReviewInput } from '@/lib/eb3/documents'
import { jobStoragePath, type JobDocumentInput, type JobDocumentRequest } from './documents'

// All job document reads and writes. Access is decided by RLS (migration 033): admins only.
// Every write is scoped to its job id as well as its request id.

type Raw = Record<string, unknown>

const REQUEST_COLUMNS =
  'id, job_id, direction, source, title_en, title_vi, instructions, due_on, status, review_note, internal_note, created_at'
const FILE_EMBED =
  'files:job_document_files(id, storage_path, file_name, mime_type, size_bytes, uploaded_by_staff, comment, created_at, ' +
  'uploader:profiles!job_document_files_uploaded_by_fkey(full_name))'
const OPEN_FOR_STAFF_UPLOAD = new Set(['required', 'action_required'])

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const done = { ok: true as const, value: null }
const UNKNOWN = fail('Unknown document.')

function toFile(raw: Raw): DocumentFile {
  return {
    id: raw.id as string,
    storage_path: raw.storage_path as string,
    file_name: raw.file_name as string,
    mime_type: raw.mime_type as FileMime,
    size_bytes: Number(raw.size_bytes),
    uploaded_by_staff: Boolean(raw.uploaded_by_staff),
    comment: (raw.comment as string | null) ?? null,
    created_at: raw.created_at as string,
    uploader_name: (raw.uploader as { full_name: string | null } | null)?.full_name ?? null,
  }
}

function toRequest(raw: Raw): JobDocumentRequest {
  return {
    id: raw.id as string,
    job_id: raw.job_id as string,
    direction: raw.direction as DocumentDirection,
    source: raw.source as 'staff' | 'client',
    title_en: raw.title_en as string,
    title_vi: (raw.title_vi as string | null) ?? null,
    instructions: (raw.instructions as string | null) ?? null,
    due_on: (raw.due_on as string | null) ?? null,
    status: raw.status as JobDocumentRequest['status'],
    review_note: (raw.review_note as string | null) ?? null,
    internal_note: (raw.internal_note as string | null) ?? null,
    created_at: raw.created_at as string,
    files: ((raw.files as Raw[] | null) ?? []).map(toFile).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  }
}

export async function listJobDocuments(db: Db, jobId: string): Promise<JobDocumentRequest[]> {
  const { data, error } = await db
    .from('job_document_requests')
    .select(`${REQUEST_COLUMNS}, ${FILE_EMBED}`)
    .eq('job_id', jobId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return ((data as unknown as Raw[] | null) ?? []).map(toRequest)
}

export async function insertJobDocument(
  db: Db,
  jobId: string,
  input: JobDocumentInput,
  direction: DocumentDirection
): Promise<Result<{ id: string }>> {
  const toClient = direction === 'to_client'
  const { data, error } = await db
    .from('job_document_requests')
    .insert({
      job_id: jobId,
      direction,
      source: 'staff',
      title_en: input.titleEn,
      title_vi: input.titleVi,
      due_on: toClient ? input.dueOn : null,
      instructions: input.instructions,
      status: toClient ? 'required' : 'approved',
    })
    .select('id')
    .single()
  if (error) return fail(error.message)
  return { ok: true, value: { id: (data as { id: string }).id } }
}

export async function updateJobDocument(db: Db, jobId: string, requestId: string, input: JobDocumentInput): Promise<Result<null>> {
  const current = await db.from('job_document_requests').select('direction').eq('id', requestId).eq('job_id', jobId).maybeSingle()
  if (current.error) return fail(current.error.message)
  if (!current.data) return UNKNOWN
  // A document sent by Manna is never something the client owes, so it has no due date.
  const fromManna = (current.data as { direction: string }).direction === 'from_manna'
  const { data, error } = await db
    .from('job_document_requests')
    .update({ title_en: input.titleEn, title_vi: input.titleVi, due_on: fromManna ? null : input.dueOn, instructions: input.instructions })
    .eq('id', requestId)
    .eq('job_id', jobId)
    .select('id')
    .maybeSingle()
  if (error) return fail(error.message)
  return data ? done : UNKNOWN
}

export async function reviewJobDocument(db: Db, jobId: string, requestId: string, input: ReviewInput): Promise<Result<null>> {
  const { data, error } = await db
    .from('job_document_requests')
    .update({ status: input.status, review_note: input.reviewNote, internal_note: input.internalNote })
    .eq('id', requestId)
    .eq('job_id', jobId)
    .select('id')
    .maybeSingle()
  if (error) return fail(error.message)
  return data ? done : UNKNOWN
}

/** Only a document with no files may be deleted (spec F3 §3). */
export async function deleteJobDocument(db: Db, jobId: string, requestId: string): Promise<Result<null>> {
  const { data, error } = await db
    .from('job_document_requests')
    .select('id, files:job_document_files(id)')
    .eq('id', requestId)
    .eq('job_id', jobId)
    .maybeSingle()
  if (error) return fail(error.message)
  if (!data) return UNKNOWN
  if (((data as { files: unknown[] | null }).files ?? []).length > 0) return fail('A document with files cannot be deleted.')
  const { data: deleted, error: deleteError } = await db.from('job_document_requests').delete().eq('id', requestId).eq('job_id', jobId).select('id')
  if (deleteError) return fail(deleteError.message)
  return deleted && (deleted as unknown[]).length > 0 ? done : UNKNOWN
}

/** The browser already uploaded the object; record it as a new version. */
export async function recordJobStaffFile(db: Db, jobId: string, requestId: string, file: StaffFile): Promise<Result<null>> {
  const { data, error } = await db.from('job_document_requests').select('job_id, direction, status').eq('id', requestId).maybeSingle()
  if (error) return fail(error.message)
  const request = data as { job_id: string; direction: DocumentDirection; status: string } | null
  if (!request || request.job_id !== jobId) return UNKNOWN

  const { error: insertError } = await db.from('job_document_files').insert({
    request_id: requestId,
    storage_path: jobStoragePath(jobId, requestId, file.fileId, file.mimeType),
    file_name: file.fileName.trim().slice(0, 200) || 'document',
    mime_type: file.mimeType,
    size_bytes: file.sizeBytes,
    uploaded_by_staff: true,
  })
  if (insertError) return fail(insertError.message)

  const next =
    request.direction === 'from_manna' ? (request.status === 'approved' ? null : 'approved')
    : OPEN_FOR_STAFF_UPLOAD.has(request.status) ? 'uploaded'
    : null
  if (next) {
    const { error: statusError } = await db.from('job_document_requests').update({ status: next }).eq('id', requestId).eq('job_id', jobId)
    if (statusError) return fail(statusError.message)
  }
  return done
}
