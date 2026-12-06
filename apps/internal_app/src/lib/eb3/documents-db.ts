import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import {
  describeReview,
  missingChecklist,
  storagePath,
  type CategoryInput,
  type ChecklistPerson,
  type DocumentCategory,
  type DocumentDirection,
  type DocumentFile,
  type DocumentRequest,
  type FileMime,
  type RequestInput,
  type ReviewInput,
} from './documents'

// All EB-3 document reads and writes. Access is decided by RLS (migration 027):
// staff + admin read/write, admins delete files and edit categories.

export type Db = Pick<SupabaseClient, 'from'>
export type StorageDb = Pick<SupabaseClient, 'from' | 'storage'>
type Raw = Record<string, unknown>

export interface StaffFile {
  fileId: string
  mimeType: FileMime
  fileName: string
  sizeBytes: number
}

const BUCKET = 'documents'
const SIGNED_URL_SECONDS = 300
const REQUEST_COLUMNS =
  'id, eb3_case_id, dependent_id, category_id, direction, source, template_key, title_en, title_vi, required, ' +
  'requested_on, due_on, instructions, status, review_note, internal_note, created_at'
const FILE_EMBED =
  'files:eb3_document_files(id, storage_path, file_name, mime_type, size_bytes, uploaded_by_staff, comment, created_at, ' +
  'uploader:profiles!eb3_document_files_uploaded_by_fkey(full_name))'
const CATEGORY_COLUMNS = 'id, system_key, name_en, name_vi, position, archived'
const OPEN_FOR_STAFF_UPLOAD = new Set(['required', 'action_required'])

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const done = { ok: true as const, value: null }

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

function toRequest(raw: Raw): DocumentRequest {
  return {
    id: raw.id as string,
    eb3_case_id: raw.eb3_case_id as string,
    dependent_id: (raw.dependent_id as string | null) ?? null,
    category_id: raw.category_id as string,
    direction: raw.direction as DocumentDirection,
    source: raw.source as 'staff' | 'client',
    template_key: (raw.template_key as DocumentRequest['template_key']) ?? null,
    title_en: raw.title_en as string,
    title_vi: (raw.title_vi as string | null) ?? null,
    required: Boolean(raw.required),
    requested_on: raw.requested_on as string,
    due_on: (raw.due_on as string | null) ?? null,
    instructions: (raw.instructions as string | null) ?? null,
    status: raw.status as DocumentRequest['status'],
    review_note: (raw.review_note as string | null) ?? null,
    internal_note: (raw.internal_note as string | null) ?? null,
    created_at: raw.created_at as string,
    files: ((raw.files as Raw[] | null) ?? []).map(toFile).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  }
}

/** One staff-only history line; never the text of a note. */
async function audit(db: Db, caseId: string, requestId: string | null, body: string): Promise<Result<null>> {
  const { error } = await db.from('eb3_events').insert({
    eb3_case_id: caseId,
    kind: 'document_update',
    document_request_id: requestId,
    body,
    client_visible: false,
  })
  return error ? fail(`Saved, but the history line failed: ${error.message}`) : done
}

export async function listCaseDocuments(db: Db, caseId: string): Promise<DocumentRequest[]> {
  const { data, error } = await db
    .from('eb3_document_requests')
    .select(`${REQUEST_COLUMNS}, ${FILE_EMBED}`)
    .eq('eb3_case_id', caseId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return ((data as unknown as Raw[] | null) ?? []).map(toRequest)
}

export async function listCategories(db: Db): Promise<DocumentCategory[]> {
  const { data, error } = await db.from('document_categories').select(CATEGORY_COLUMNS).order('position').order('name_en')
  if (error) throw error
  return ((data as unknown as DocumentCategory[] | null) ?? []).map((c) => ({ ...c, system_key: c.system_key ?? null }))
}

export async function generateChecklist(db: Db, caseId: string, today: string): Promise<Result<{ added: number }>> {
  const [deps, existing, category] = await Promise.all([
    db.from('eb3_dependents').select('id, relation, date_of_birth').eq('eb3_case_id', caseId),
    db.from('eb3_document_requests').select('dependent_id, template_key').eq('eb3_case_id', caseId),
    db.from('document_categories').select('id').eq('system_key', 'personal_identity').maybeSingle(),
  ])
  const error = deps.error ?? existing.error ?? category.error
  if (error) return fail(error.message)
  const categoryId = (category.data as { id: string } | null)?.id
  if (!categoryId) return fail('The Personal Identity category is missing.')

  const people: ChecklistPerson[] = [
    { dependentId: null, relation: 'principal', dateOfBirth: null },
    ...((deps.data as Raw[] | null) ?? []).map((d) => ({
      dependentId: d.id as string,
      relation: d.relation as 'spouse' | 'child',
      dateOfBirth: (d.date_of_birth as string | null) ?? null,
    })),
  ]
  const items = missingChecklist(people, (existing.data as { dependent_id: string | null; template_key: string | null }[] | null) ?? [], today)
  if (items.length === 0) return { ok: true, value: { added: 0 } }

  const { error: insertError } = await db.from('eb3_document_requests').insert(
    items.map((item) => ({
      eb3_case_id: caseId,
      dependent_id: item.dependentId,
      category_id: categoryId,
      direction: 'to_client',
      source: 'staff',
      template_key: item.templateKey,
      title_en: item.titleEn,
      title_vi: item.titleVi,
      required: true,
    }))
  )
  if (insertError) return fail(insertError.message)
  const logged = await audit(db, caseId, null, `Standard checklist: ${items.length} document${items.length === 1 ? '' : 's'} requested`)
  return logged.ok ? { ok: true, value: { added: items.length } } : logged
}

export async function insertRequest(
  db: Db,
  caseId: string,
  input: RequestInput,
  direction: DocumentDirection
): Promise<Result<{ id: string }>> {
  const toClient = direction === 'to_client'
  const { data, error } = await db
    .from('eb3_document_requests')
    .insert({
      eb3_case_id: caseId,
      dependent_id: input.dependentId,
      category_id: input.categoryId,
      direction,
      source: 'staff',
      title_en: input.titleEn,
      title_vi: input.titleVi,
      required: toClient ? input.required : false,
      due_on: toClient ? input.dueOn : null,
      instructions: input.instructions,
      status: toClient ? 'required' : 'approved',
    })
    .select('id')
    .single()
  if (error) return fail(error.message)
  const id = (data as { id: string }).id
  const logged = await audit(db, caseId, id, `${toClient ? 'Requested' : 'Sent to client'}: ${input.titleEn}`)
  return logged.ok ? { ok: true, value: { id } } : logged
}

export async function updateRequest(db: Db, requestId: string, input: RequestInput): Promise<Result<null>> {
  const current = await db.from('eb3_document_requests').select('direction').eq('id', requestId).maybeSingle()
  if (current.error) return fail(current.error.message)
  if (!current.data) return fail('Unknown document.')
  // A document sent by Manna is never something the client owes, so it can't be required or due.
  const fromManna = (current.data as { direction: string }).direction === 'from_manna'
  const { data, error } = await db
    .from('eb3_document_requests')
    .update({
      dependent_id: input.dependentId,
      category_id: input.categoryId,
      title_en: input.titleEn,
      title_vi: input.titleVi,
      required: fromManna ? false : input.required,
      due_on: fromManna ? null : input.dueOn,
      instructions: input.instructions,
    })
    .eq('id', requestId)
    .select('eb3_case_id')
    .maybeSingle()
  if (error) return fail(error.message)
  if (!data) return fail('Unknown document.')
  return audit(db, (data as { eb3_case_id: string }).eb3_case_id, requestId, `Edited: ${input.titleEn}`)
}

export async function reviewRequest(db: Db, requestId: string, input: ReviewInput): Promise<Result<null>> {
  const { data, error } = await db
    .from('eb3_document_requests')
    .select('eb3_case_id, title_en, status, review_note, internal_note')
    .eq('id', requestId)
    .maybeSingle()
  if (error) return fail(error.message)
  if (!data) return fail('Unknown document.')
  const prev = data as { eb3_case_id: string; title_en: string; status: DocumentRequest['status']; review_note: string | null; internal_note: string | null }
  const summary = describeReview(prev, input)
  if (summary === '') return done
  const { error: updateError } = await db
    .from('eb3_document_requests')
    .update({ status: input.status, review_note: input.reviewNote, internal_note: input.internalNote })
    .eq('id', requestId)
  if (updateError) return fail(updateError.message)
  return audit(db, prev.eb3_case_id, requestId, `${prev.title_en}: ${summary}`)
}

/** RLS lets staff delete only a document with no files; admins may delete any (files go too). */
export async function deleteRequest(db: StorageDb, requestId: string): Promise<Result<null>> {
  const { data, error } = await db
    .from('eb3_document_requests')
    .select('eb3_case_id, title_en, files:eb3_document_files(storage_path)')
    .eq('id', requestId)
    .maybeSingle()
  if (error) return fail(error.message)
  if (!data) return fail('Unknown document.')
  const row = data as unknown as { eb3_case_id: string; title_en: string; files: { storage_path: string }[] | null }

  const { data: deleted, error: deleteError } = await db.from('eb3_document_requests').delete().eq('id', requestId).select('id')
  if (deleteError) return fail(deleteError.message)
  if (!deleted || (deleted as unknown[]).length === 0) return fail('Only an admin can delete a document that already has files.')

  const paths = (row.files ?? []).map((f) => f.storage_path)
  if (paths.length > 0) {
    const { error: removeError } = await db.storage.from(BUCKET).remove(paths)
    if (removeError) return fail(`Deleted, but the files could not be removed: ${removeError.message}`)
  }
  return audit(db, row.eb3_case_id, null, `Deleted: ${row.title_en}`)
}

/** The browser already uploaded the object; record it as a new version. */
export async function recordStaffFile(db: Db, caseId: string, requestId: string, file: StaffFile): Promise<Result<null>> {
  const { data, error } = await db
    .from('eb3_document_requests')
    .select('eb3_case_id, title_en, direction, status')
    .eq('id', requestId)
    .maybeSingle()
  if (error) return fail(error.message)
  const request = data as { eb3_case_id: string; title_en: string; direction: DocumentDirection; status: string } | null
  if (!request || request.eb3_case_id !== caseId) return fail('Unknown document.')

  const { error: insertError } = await db.from('eb3_document_files').insert({
    request_id: requestId,
    storage_path: storagePath(caseId, requestId, file.fileId, file.mimeType),
    file_name: file.fileName.trim().slice(0, 200) || 'document',
    mime_type: file.mimeType,
    size_bytes: file.sizeBytes,
    uploaded_by_staff: true,
  })
  if (insertError) return fail(insertError.message)
  if (request.direction === 'to_client' && OPEN_FOR_STAFF_UPLOAD.has(request.status)) {
    const { error: statusError } = await db.from('eb3_document_requests').update({ status: 'uploaded' }).eq('id', requestId)
    if (statusError) return fail(statusError.message)
  }
  return audit(db, caseId, requestId, `File added by Manna: ${request.title_en}`)
}

export async function signedFileUrl(db: StorageDb, path: string, download: boolean): Promise<Result<string>> {
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS, download ? { download: true } : undefined)
  if (error || !data) return fail(error?.message ?? 'Could not open the file.')
  return { ok: true, value: data.signedUrl }
}

export async function insertCategory(db: Db, input: CategoryInput): Promise<Result<null>> {
  const { error } = await db.from('document_categories').insert({ name_en: input.nameEn, name_vi: input.nameVi, position: input.position })
  return error ? fail(error.message) : done
}

export async function updateCategory(db: Db, id: string, input: CategoryInput): Promise<Result<null>> {
  const { data, error } = await db
    .from('document_categories')
    .update({ name_en: input.nameEn, name_vi: input.nameVi, position: input.position })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) return fail(error.message)
  return data ? done : fail('Only an admin can change categories.')
}

export async function setCategoryArchived(db: Db, id: string, archived: boolean): Promise<Result<null>> {
  const { data, error } = await db.from('document_categories').update({ archived }).eq('id', id).select('id').maybeSingle()
  if (error) return fail(error.message.includes('system_not_archived') ? 'This category is used by the system and cannot be archived.' : error.message)
  return data ? done : fail('Only an admin can change categories.')
}
