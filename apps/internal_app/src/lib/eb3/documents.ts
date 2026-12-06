import type { Result } from '@/lib/jobs/types'
import { isUuid, parseDeadline, type FieldReader } from '@/lib/jobs/validation'

// Pure rules for EB-3 documents (migration 027). No database access here.

export const DOCUMENT_STATUSES = ['required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable'] as const
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number]

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  required: 'Required',
  uploaded: 'Uploaded',
  under_review: 'Under review',
  approved: 'Approved',
  action_required: 'Action required',
  not_applicable: 'Not applicable',
}

export type DocumentDirection = 'to_client' | 'from_manna'

export const CHECKLIST_KEYS = ['passport', 'birth_certificate', 'police_clearance', 'photo', 'marriage_certificate'] as const
export type ChecklistKey = (typeof CHECKLIST_KEYS)[number]

export const CHECKLIST_TITLES: Record<ChecklistKey, { en: string; vi: string }> = {
  passport: { en: 'Passport', vi: 'Hộ chiếu' },
  birth_certificate: { en: 'Birth certificate', vi: 'Giấy khai sinh' },
  police_clearance: { en: 'Police clearance certificate', vi: 'Lý lịch tư pháp' },
  photo: { en: '2x2 passport photo', vi: 'Ảnh 2x2' },
  marriage_certificate: { en: 'Marriage certificate', vi: 'Giấy đăng ký kết hôn' },
}

export const MAX_FILE_BYTES = 10_485_760
export const FILE_EXTENSIONS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' } as const
export type FileMime = keyof typeof FILE_EXTENSIONS

const MAX_TITLE = 200
const MAX_TEXT = 2000
const MAX_CATEGORY = 80

export interface DocumentCategory {
  id: string
  system_key: 'personal_identity' | 'other' | null
  name_en: string
  name_vi: string
  position: number
  archived: boolean
}

export interface DocumentFile {
  id: string
  storage_path: string
  file_name: string
  mime_type: FileMime
  size_bytes: number
  uploaded_by_staff: boolean
  comment: string | null
  created_at: string
  uploader_name: string | null
}

export interface DocumentRequest {
  id: string
  eb3_case_id: string
  dependent_id: string | null
  category_id: string
  direction: DocumentDirection
  source: 'staff' | 'client'
  template_key: ChecklistKey | null
  title_en: string
  title_vi: string | null
  required: boolean
  requested_on: string
  due_on: string | null
  instructions: string | null
  status: DocumentStatus
  review_note: string | null
  internal_note: string | null
  created_at: string
  /** Newest first: files[0] is the current version. */
  files: DocumentFile[]
}

export type PersonRelation = 'principal' | 'spouse' | 'child'

export interface ChecklistPerson {
  dependentId: string | null
  relation: PersonRelation
  dateOfBirth: string | null
}

export interface ChecklistItem {
  dependentId: string | null
  templateKey: ChecklistKey
  titleEn: string
  titleVi: string
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const text = (form: FieldReader, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

/** Whole years between two YYYY-MM-DD dates. */
export function ageOn(dateOfBirth: string, today: string): number {
  const [by, bm, bd] = dateOfBirth.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}

/** The standard EB-3 documents for one person (owner-approved list, 2026-12-06). */
export function checklistFor(person: ChecklistPerson, hasSpouse: boolean, today: string): ChecklistKey[] {
  if (person.relation === 'principal') {
    return ['passport', 'birth_certificate', 'police_clearance', 'photo', ...(hasSpouse ? (['marriage_certificate'] as const) : [])]
  }
  if (person.relation === 'spouse') return ['passport', 'birth_certificate', 'police_clearance']
  const needsPolice = person.dateOfBirth === null || ageOn(person.dateOfBirth, today) >= 16
  return ['passport', 'birth_certificate', ...(needsPolice ? (['police_clearance'] as const) : [])]
}

/** Checklist items nobody has requested yet; running it twice adds nothing the second time. */
export function missingChecklist(
  people: ChecklistPerson[],
  existing: { dependent_id: string | null; template_key: string | null }[],
  today: string
): ChecklistItem[] {
  const have = new Set(existing.filter((e) => e.template_key).map((e) => `${e.dependent_id ?? ''}:${e.template_key}`))
  const hasSpouse = people.some((p) => p.relation === 'spouse')
  return people.flatMap((person) =>
    checklistFor(person, hasSpouse, today)
      .filter((key) => !have.has(`${person.dependentId ?? ''}:${key}`))
      .map((key) => ({ dependentId: person.dependentId, templateKey: key, titleEn: CHECKLIST_TITLES[key].en, titleVi: CHECKLIST_TITLES[key].vi }))
  )
}

export interface RequestInput {
  dependentId: string | null
  categoryId: string
  titleEn: string
  titleVi: string | null
  required: boolean
  dueOn: string | null
  instructions: string | null
}

export function parseRequest(form: FieldReader): Result<RequestInput> {
  const dependent = text(form, 'dependent_id').trim()
  if (dependent !== '' && !isUuid(dependent)) return fail('Unknown person.')
  const categoryId = text(form, 'category_id').trim()
  if (!isUuid(categoryId)) return fail('Pick a category.')
  const titleEn = text(form, 'title_en').trim()
  if (titleEn === '') return fail('Document name is required.')
  if (titleEn.length > MAX_TITLE) return fail(`Document name is too long (at most ${MAX_TITLE} characters).`)
  const titleVi = text(form, 'title_vi').trim()
  if (titleVi.length > MAX_TITLE) return fail(`Vietnamese name is too long (at most ${MAX_TITLE} characters).`)
  const due = parseDeadline(text(form, 'due_on'))
  if (!due.ok) return fail('Due date must be a real date.')
  const instructions = text(form, 'instructions').trim()
  if (instructions.length > MAX_TEXT) return fail(`Instructions are too long (at most ${MAX_TEXT} characters).`)
  const required = text(form, 'required')
  return {
    ok: true,
    value: {
      dependentId: dependent === '' ? null : dependent,
      categoryId,
      titleEn,
      titleVi: titleVi === '' ? null : titleVi,
      required: required === 'on' || required === 'true',
      dueOn: due.value,
      instructions: instructions === '' ? null : instructions,
    },
  }
}

export interface ReviewInput {
  status: DocumentStatus
  reviewNote: string | null
  internalNote: string | null
}

export function parseReview(form: FieldReader): Result<ReviewInput> {
  const status = text(form, 'status')
  if (!(DOCUMENT_STATUSES as readonly string[]).includes(status)) return fail('Unknown status.')
  const reviewNote = text(form, 'review_note').trim()
  if (reviewNote.length > MAX_TEXT) return fail(`The note for the client is too long (at most ${MAX_TEXT} characters).`)
  const internalNote = text(form, 'internal_note').trim()
  if (internalNote.length > MAX_TEXT) return fail(`The internal note is too long (at most ${MAX_TEXT} characters).`)
  if (status === 'action_required' && reviewNote === '') return fail('Tell the client what to fix.')
  return {
    ok: true,
    value: {
      status: status as DocumentStatus,
      reviewNote: reviewNote === '' ? null : reviewNote,
      internalNote: internalNote === '' ? null : internalNote,
    },
  }
}

/** One audit line: names what changed, never the text of a note. Empty = nothing changed. */
export function describeReview(
  prev: { status: DocumentStatus; review_note: string | null; internal_note: string | null },
  next: ReviewInput
): string {
  const parts: string[] = []
  if (prev.status !== next.status) parts.push(`status: ${DOCUMENT_STATUS_LABELS[next.status]}`)
  if (prev.review_note !== next.reviewNote) parts.push('client note updated')
  if (prev.internal_note !== next.internalNote) parts.push('internal note updated')
  return parts.join(', ')
}

export interface CategoryInput {
  nameEn: string
  nameVi: string
  position: number
}

export function parseCategory(form: FieldReader): Result<CategoryInput> {
  const nameEn = text(form, 'name_en').trim()
  if (nameEn === '') return fail('English name is required.')
  const nameVi = text(form, 'name_vi').trim()
  if (nameVi === '') return fail('Vietnamese name is required.')
  if (nameEn.length > MAX_CATEGORY || nameVi.length > MAX_CATEGORY) return fail(`Names are at most ${MAX_CATEGORY} characters.`)
  const raw = text(form, 'position').trim()
  if (raw !== '' && !/^\d{1,4}$/.test(raw)) return fail('Order must be a whole number from 0 to 9999.')
  return { ok: true, value: { nameEn, nameVi, position: raw === '' ? 0 : Number(raw) } }
}

/** The bucket enforces the same limits; this gives a readable message before uploading. */
export function checkFile(file: { type: string; size: number }): Result<FileMime> {
  if (!Object.hasOwn(FILE_EXTENSIONS, file.type)) return fail('Only PDF, JPG or PNG files.')
  if (file.size <= 0) return fail('The file is empty.')
  if (file.size > MAX_FILE_BYTES) return fail('The file is larger than 10 MB.')
  return { ok: true, value: file.type as FileMime }
}

/** eb3/<case>/<request>/<file id>.<ext> — never the uploader's own file name. */
export function storagePath(caseId: string, requestId: string, fileId: string, mime: FileMime): string {
  return `eb3/${caseId}/${requestId}/${fileId}.${FILE_EXTENSIONS[mime]}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1_048_576) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1_048_576).toFixed(1)} MB`
}
