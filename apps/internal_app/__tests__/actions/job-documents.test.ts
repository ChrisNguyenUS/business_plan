// apps/internal_app/__tests__/actions/job-documents.test.ts
import {
  addJobDocument,
  editJobDocument,
  openJobDocumentFile,
  recordJobDocumentFile,
  removeJobDocument,
  reviewJobDocument,
} from '@/actions/job-documents'
import * as db from '@/lib/jobs/documents-db'
import { signedFileUrl } from '@/lib/eb3/documents-db'
import { revalidatePath } from 'next/cache'

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn(async () => ({})) }))
jest.mock('@/lib/jobs/documents-db', () => ({
  listJobDocuments: jest.fn(async () => []),
  insertJobDocument: jest.fn(async () => ({ ok: true, value: { id: 'r1' } })),
  updateJobDocument: jest.fn(async () => ({ ok: true, value: null })),
  reviewJobDocument: jest.fn(async () => ({ ok: true, value: null })),
  deleteJobDocument: jest.fn(async () => ({ ok: true, value: null })),
  recordJobStaffFile: jest.fn(async () => ({ ok: true, value: null })),
}))
jest.mock('@/lib/eb3/documents-db', () => ({ signedFileUrl: jest.fn(async () => ({ ok: true, value: 'https://s' })) }))

const JOB = '11111111-1111-4111-8111-111111111111'
const REQ = '44444444-4444-4444-8444-444444444444'
const FILE = '55555555-5555-4555-8555-555555555555'
const form = (fields: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

beforeEach(() => jest.clearAllMocks())

it('rejects bad ids and directions before touching the database', async () => {
  expect(await addJobDocument('nope', 'to_client', form({ title_en: 'a' }))).toEqual({ ok: false, error: 'Unknown document.' })
  expect(await addJobDocument(JOB, 'sideways', form({ title_en: 'a' }))).toEqual({ ok: false, error: 'Unknown direction.' })
  expect(await removeJobDocument(JOB, 'nope')).toEqual({ ok: false, error: 'Unknown document.' })
  expect(db.insertJobDocument).not.toHaveBeenCalled()
})

it('adds, edits, reviews and removes, then refreshes the job and the jobs list', async () => {
  expect(await addJobDocument(JOB, 'from_manna', form({ title_en: ' EIN ' }))).toEqual({ ok: true, value: { id: 'r1' } })
  expect(db.insertJobDocument).toHaveBeenCalledWith({}, JOB, { titleEn: 'EIN', titleVi: null, dueOn: null, instructions: null }, 'from_manna')
  await editJobDocument(JOB, REQ, form({ title_en: 'EIN letter' }))
  expect(db.updateJobDocument).toHaveBeenCalledWith({}, JOB, REQ, expect.objectContaining({ titleEn: 'EIN letter' }))
  expect(await reviewJobDocument(JOB, REQ, form({ status: 'action_required', review_note: '' }))).toEqual({ ok: false, error: 'Tell the client what to fix.' })
  await reviewJobDocument(JOB, REQ, form({ status: 'approved' }))
  expect(db.reviewJobDocument).toHaveBeenCalledWith({}, JOB, REQ, { status: 'approved', reviewNote: null, internalNote: null })
  await removeJobDocument(JOB, REQ)
  expect(db.deleteJobDocument).toHaveBeenCalledWith({}, JOB, REQ)
  expect(revalidatePath).toHaveBeenCalledWith(`/jobs/${JOB}`)
  expect(revalidatePath).toHaveBeenCalledWith('/jobs')
})

it('checks the file before recording it', async () => {
  expect(await recordJobDocumentFile(JOB, REQ, { fileId: FILE, mimeType: 'image/heic', fileName: 'a', sizeBytes: 1 })).toEqual({ ok: false, error: 'Only PDF, JPG or PNG files.' })
  await recordJobDocumentFile(JOB, REQ, { fileId: FILE, mimeType: 'application/pdf', fileName: 'a.pdf', sizeBytes: 5 })
  expect(db.recordJobStaffFile).toHaveBeenCalledWith({}, JOB, REQ, { fileId: FILE, mimeType: 'application/pdf', fileName: 'a.pdf', sizeBytes: 5 })
})

it('opens only a file of this job', async () => {
  expect(await openJobDocumentFile(JOB, `eb3/${JOB}/x.pdf`, false)).toEqual({ ok: false, error: 'Unknown document.' })
  expect(await openJobDocumentFile(JOB, `jobs/${REQ}/x.pdf`, false)).toEqual({ ok: false, error: 'Unknown document.' })
  expect(await openJobDocumentFile(JOB, `jobs/${JOB}/../eb3/x.pdf`, false)).toEqual({ ok: false, error: 'Unknown document.' })
  expect(await openJobDocumentFile(JOB, `jobs/${REQ}/${REQ}/${FILE}.pdf`, false)).toEqual({ ok: false, error: 'Unknown document.' })
  expect(await openJobDocumentFile(JOB, `jobs/${JOB}/${REQ}/${FILE}.pdf`, true)).toEqual({ ok: true, value: 'https://s' })
  expect(signedFileUrl).toHaveBeenCalledWith({}, `jobs/${JOB}/${REQ}/${FILE}.pdf`, true)
})
