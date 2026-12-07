import type { Result } from '@/lib/jobs/types'
import { parseDeadline, type FieldReader } from '@/lib/jobs/validation'
import { FILE_EXTENSIONS, type DocumentDirection, type DocumentFile, type DocumentStatus, type FileMime } from '@/lib/eb3/documents'

// Pure rules for job (service) documents (migration 033). No database access here.
// Statuses, file checks and the review form are shared with EB-3 (src/lib/eb3/documents.ts).

export interface JobDocumentRequest {
  id: string
  job_id: string
  direction: DocumentDirection
  source: 'staff' | 'client'
  title_en: string
  title_vi: string | null
  instructions: string | null
  due_on: string | null
  status: DocumentStatus
  review_note: string | null
  internal_note: string | null
  created_at: string
  /** Newest first: files[0] is the current version. */
  files: DocumentFile[]
}

export interface JobDocumentInput {
  titleEn: string
  titleVi: string | null
  dueOn: string | null
  instructions: string | null
}

const MAX_TITLE = 200
const MAX_TEXT = 2000
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const text = (form: FieldReader, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

export function parseJobDocument(form: FieldReader): Result<JobDocumentInput> {
  const titleEn = text(form, 'title_en').trim()
  if (titleEn === '') return fail('Document name is required.')
  if (titleEn.length > MAX_TITLE) return fail(`Document name is too long (at most ${MAX_TITLE} characters).`)
  const titleVi = text(form, 'title_vi').trim()
  if (titleVi.length > MAX_TITLE) return fail(`Vietnamese name is too long (at most ${MAX_TITLE} characters).`)
  const due = parseDeadline(text(form, 'due_on'))
  if (!due.ok) return fail('Due date must be a real date.')
  const instructions = text(form, 'instructions').trim()
  if (instructions.length > MAX_TEXT) return fail(`Instructions are too long (at most ${MAX_TEXT} characters).`)
  return {
    ok: true,
    value: {
      titleEn,
      titleVi: titleVi === '' ? null : titleVi,
      dueOn: due.value,
      instructions: instructions === '' ? null : instructions,
    },
  }
}

/** jobs/<job>/<request>/<file id>.<ext> — never the uploader's own file name. */
export function jobStoragePath(jobId: string, requestId: string, fileId: string, mime: FileMime): string {
  return `jobs/${jobId}/${requestId}/${fileId}.${FILE_EXTENSIONS[mime]}`
}

/** Documents the client uploaded that staff have not reviewed yet. */
export function newDocumentCount(rows: { status: string }[] | null | undefined): number {
  return (rows ?? []).filter((r) => r.status === 'uploaded').length
}
