// apps/internal_app/__tests__/lib/jobs/documents-db.test.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  deleteJobDocument,
  insertJobDocument,
  listJobDocuments,
  recordJobStaffFile,
  reviewJobDocument,
  updateJobDocument,
} from '@/lib/jobs/documents-db'
import { fakeSupabase, has, type Op, type Reply } from '../deletion/fake-supabase'

const JOB = '11111111-1111-4111-8111-111111111111'
const REQ = '44444444-4444-4444-8444-444444444444'
const FILE = '55555555-5555-4555-8555-555555555555'
const input = { titleEn: 'EIN letter', titleVi: 'Thư EIN', dueOn: '2026-12-20', instructions: 'PDF please' }
const db = (reply: (op: Op) => Reply) => fakeSupabase(reply)
const write = (ops: Op[], action: Op['action']) => ops.find((o) => o.table === 'job_document_requests' && o.action === action)

describe('listJobDocuments', () => {
  it('reads one job, oldest request first, newest file first', async () => {
    const { client, ops } = db(() => ({
      data: [{
        id: REQ, job_id: JOB, direction: 'to_client', source: 'client', title_en: 'Lease', title_vi: null, instructions: null, due_on: null,
        status: 'uploaded', review_note: null, internal_note: 'x', created_at: '2026-12-07T00:00:00Z',
        files: [
          { id: 'f1', storage_path: 'p1', file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 10, uploaded_by_staff: false, comment: null, created_at: '2026-12-07T01:00:00Z', uploader: { full_name: 'Minh' } },
          { id: 'f2', storage_path: 'p2', file_name: 'b.pdf', mime_type: 'application/pdf', size_bytes: 20, uploaded_by_staff: false, comment: 'v2', created_at: '2026-12-07T02:00:00Z', uploader: null },
        ],
      }],
    }))
    const [doc] = await listJobDocuments(client, JOB)
    expect(ops[0].table).toBe('job_document_requests')
    expect(has(ops[0], 'eq', 'job_id', JOB)).toBe(true)
    expect(String(ops[0].calls.find((c) => c[0] === 'select')?.[1])).toContain('uploader:profiles!job_document_files_uploaded_by_fkey(full_name)')
    expect(doc.files.map((f) => f.id)).toEqual(['f2', 'f1'])
    expect(doc.files[1].uploader_name).toBe('Minh')
    expect(doc.source).toBe('client')
    expect(has(ops[0], 'order', 'created_at', { ascending: true })).toBe(true)
  })

  it('throws on a read error', async () => {
    const { client } = db(() => ({ error: { message: 'boom' } }))
    await expect(listJobDocuments(client, JOB)).rejects.toEqual({ message: 'boom' })
  })
})

describe('insertJobDocument', () => {
  it('asks the client: status required with the due date', async () => {
    const { client, ops } = db(() => ({ data: { id: REQ } }))
    expect(await insertJobDocument(client, JOB, input, 'to_client')).toEqual({ ok: true, value: { id: REQ } })
    expect(write(ops, 'insert')?.payload).toEqual({
      job_id: JOB, direction: 'to_client', source: 'staff', title_en: 'EIN letter', title_vi: 'Thư EIN',
      due_on: '2026-12-20', instructions: 'PDF please', status: 'required',
    })
  })

  it('a Manna document is approved and never due', async () => {
    const { client, ops } = db(() => ({ data: { id: REQ } }))
    await insertJobDocument(client, JOB, input, 'from_manna')
    expect(write(ops, 'insert')?.payload).toMatchObject({ direction: 'from_manna', due_on: null, status: 'approved' })
  })
})

describe('updateJobDocument and reviewJobDocument', () => {
  it('edits names, instructions and due date (none for Manna documents) on this job only', async () => {
    const { client, ops } = db((op) => (op.action === 'select' && op.table === 'job_document_requests' && !op.payload ? { data: { direction: 'from_manna' } } : { data: { id: REQ } }))
    expect(await updateJobDocument(client, JOB, REQ, input)).toEqual({ ok: true, value: null })
    const update = write(ops, 'update')
    expect(update?.payload).toEqual({ title_en: 'EIN letter', title_vi: 'Thư EIN', due_on: null, instructions: 'PDF please' })
    expect(has(update!, 'eq', 'id', REQ) && has(update!, 'eq', 'job_id', JOB)).toBe(true)
  })

  it('keeps the due date of a document asked of the client', async () => {
    const { client, ops } = db((op) => (op.action === 'select' && op.table === 'job_document_requests' && !op.payload ? { data: { direction: 'to_client' } } : { data: { id: REQ } }))
    await updateJobDocument(client, JOB, REQ, input)
    expect(write(ops, 'update')?.payload).toMatchObject({ due_on: '2026-12-20' })
  })

  it('reports an unknown document', async () => {
    const { client } = db(() => ({ data: null }))
    expect(await updateJobDocument(client, JOB, REQ, input)).toEqual({ ok: false, error: 'Unknown document.' })
    expect(await reviewJobDocument(client, JOB, REQ, { status: 'approved', reviewNote: null, internalNote: null })).toEqual({ ok: false, error: 'Unknown document.' })
  })

  it('saves the review on this job', async () => {
    const { client, ops } = db(() => ({ data: { id: REQ } }))
    expect(await reviewJobDocument(client, JOB, REQ, { status: 'action_required', reviewNote: 'Blurry', internalNote: 'call' })).toEqual({ ok: true, value: null })
    const update = write(ops, 'update')
    expect(update?.payload).toEqual({ status: 'action_required', review_note: 'Blurry', internal_note: 'call' })
    expect(has(update!, 'eq', 'job_id', JOB)).toBe(true)
  })
})

describe('deleteJobDocument', () => {
  it('deletes a document without files', async () => {
    const { client, ops } = db((op) => (op.action === 'delete' ? { data: [{ id: REQ }] } : { data: { id: REQ, files: [] } }))
    expect(await deleteJobDocument(client, JOB, REQ)).toEqual({ ok: true, value: null })
    expect(has(write(ops, 'delete')!, 'eq', 'job_id', JOB)).toBe(true)
  })

  it('reports a document that is already gone', async () => {
    const { client } = db((op) => (op.action === 'delete' ? { data: [] } : { data: { id: REQ, files: [] } }))
    expect(await deleteJobDocument(client, JOB, REQ)).toEqual({ ok: false, error: 'Unknown document.' })
  })

  it('refuses a document that has files', async () => {
    const { client, ops } = db(() => ({ data: { id: REQ, files: [{ id: 'f1' }] } }))
    expect(await deleteJobDocument(client, JOB, REQ)).toEqual({ ok: false, error: 'A document with files cannot be deleted.' })
    expect(write(ops, 'delete')).toBeUndefined()
  })
})

describe('recordJobStaffFile', () => {
  const file = { fileId: FILE, mimeType: 'application/pdf' as const, fileName: ' Cert.pdf ', sizeBytes: 99 }

  it('records a Manna file under the job path and marks the document approved', async () => {
    const { client, ops } = db((op) => (op.action === 'select' ? { data: { job_id: JOB, direction: 'from_manna', status: 'required' } } : {}))
    expect(await recordJobStaffFile(client as unknown as SupabaseClient, JOB, REQ, file)).toEqual({ ok: true, value: null })
    expect(ops.find((o) => o.table === 'job_document_files')?.payload).toEqual({
      request_id: REQ, storage_path: `jobs/${JOB}/${REQ}/${FILE}.pdf`, file_name: 'Cert.pdf', mime_type: 'application/pdf', size_bytes: 99, uploaded_by_staff: true,
    })
    expect(write(ops, 'update')?.payload).toEqual({ status: 'approved' })
    expect(has(write(ops, 'update')!, 'eq', 'job_id', JOB)).toBe(true)
  })

  it('does not update a Manna document that is already approved', async () => {
    const { client, ops } = db((op) => (op.action === 'select' ? { data: { job_id: JOB, direction: 'from_manna', status: 'approved' } } : {}))
    await recordJobStaffFile(client as unknown as SupabaseClient, JOB, REQ, file)
    expect(write(ops, 'update')).toBeUndefined()
  })

  it('a staff upload on an open client request moves it to uploaded; a reviewed one keeps its status', async () => {
    const open = db((op) => (op.action === 'select' ? { data: { job_id: JOB, direction: 'to_client', status: 'action_required' } } : {}))
    await recordJobStaffFile(open.client as unknown as SupabaseClient, JOB, REQ, file)
    expect(write(open.ops, 'update')?.payload).toEqual({ status: 'uploaded' })
    const done = db((op) => (op.action === 'select' ? { data: { job_id: JOB, direction: 'to_client', status: 'approved' } } : {}))
    await recordJobStaffFile(done.client as unknown as SupabaseClient, JOB, REQ, file)
    expect(write(done.ops, 'update')).toBeUndefined()
  })

  it('refuses a document of another job', async () => {
    const { client } = db(() => ({ data: { job_id: 'other', direction: 'to_client', status: 'required' } }))
    expect(await recordJobStaffFile(client as unknown as SupabaseClient, JOB, REQ, file)).toEqual({ ok: false, error: 'Unknown document.' })
  })
})
