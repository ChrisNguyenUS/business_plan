import type { SupabaseClient } from '@supabase/supabase-js'
import {
  deleteRequest,
  generateChecklist,
  insertRequest,
  listCaseDocuments,
  recordStaffFile,
  reviewRequest,
  setCategoryArchived,
  updateRequest,
  signedFileUrl,
} from '@/lib/eb3/documents-db'
import type { RequestInput } from '@/lib/eb3/documents'
import { fakeSupabase, has, type Op, type Reply } from '../deletion/fake-supabase'

const CASE = '11111111-1111-4111-8111-111111111111'
const REQ = '44444444-4444-4444-8444-444444444444'
const FILE = '55555555-5555-4555-8555-555555555555'
const DEP = '33333333-3333-4333-8333-333333333333'
const CAT = '22222222-2222-4222-8222-222222222222'

function withStorage(reply: (op: Op) => Reply, storageError: string | null = null) {
  const fake = fakeSupabase(reply)
  const calls: unknown[][] = []
  const bucket = {
    remove: async (paths: string[]) => (calls.push(['remove', paths]), { error: storageError ? { message: storageError } : null }),
    createSignedUrl: async (path: string, ttl: number, opts?: unknown) => (
      calls.push(['sign', path, ttl, opts]), { data: storageError ? null : { signedUrl: 'https://s/signed' }, error: storageError ? { message: storageError } : null }
    ),
  }
  const client = Object.assign(fake.client, { storage: { from: (b: string) => (calls.push(['bucket', b]), bucket) } }) as unknown as SupabaseClient
  return { client, ops: fake.ops, calls }
}

const eventOf = (ops: Op[]) => ops.find((o) => o.table === 'eb3_events' && o.action === 'insert')

describe('listCaseDocuments', () => {
  it('maps rows and puts the newest file first', async () => {
    const { client, ops } = fakeSupabase(() => ({
      data: [
        {
          id: REQ, eb3_case_id: CASE, dependent_id: null, category_id: CAT, direction: 'to_client', source: 'staff', template_key: 'passport',
          title_en: 'Passport', title_vi: 'Hộ chiếu', required: true, requested_on: '2026-12-06', due_on: null, instructions: null,
          status: 'uploaded', review_note: null, internal_note: 'x', created_at: '2026-12-06T00:00:00Z',
          files: [
            { id: 'f1', storage_path: 'p1', file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 10, uploaded_by_staff: false, comment: null, created_at: '2026-12-06T01:00:00Z', uploader: { full_name: 'John' } },
            { id: 'f2', storage_path: 'p2', file_name: 'b.pdf', mime_type: 'application/pdf', size_bytes: 20, uploaded_by_staff: false, comment: 'second', created_at: '2026-12-07T01:00:00Z', uploader: null },
          ],
        },
      ],
    }))
    const [doc] = await listCaseDocuments(client, CASE)
    expect(has(ops[0], 'eq', 'eb3_case_id', CASE)).toBe(true)
    expect(doc.files.map((f) => f.id)).toEqual(['f2', 'f1'])
    expect(doc.files[1].uploader_name).toBe('John')
    expect(doc.template_key).toBe('passport')
  })
})

describe('generateChecklist', () => {
  function reply(existing: unknown[]) {
    return (op: Op): Reply => {
      if (op.table === 'eb3_dependents') return { data: [{ id: DEP, relation: 'spouse', date_of_birth: '1990-01-01' }] }
      if (op.table === 'document_categories') return { data: { id: CAT } }
      if (op.table === 'eb3_document_requests' && op.action === 'select') return { data: existing }
      return {}
    }
  }

  it('inserts only the missing items in Personal Identity and logs one staff-only line', async () => {
    const { client, ops } = fakeSupabase(reply([{ dependent_id: null, template_key: 'passport' }]))
    expect(await generateChecklist(client, CASE, '2026-12-06')).toEqual({ ok: true, value: { added: 7 } })
    const insert = ops.find((o) => o.table === 'eb3_document_requests' && o.action === 'insert')
    const rows = insert?.payload as Record<string, unknown>[]
    expect(rows).toHaveLength(7)
    expect(rows[0]).toEqual({
      eb3_case_id: CASE, dependent_id: null, category_id: CAT, direction: 'to_client', source: 'staff',
      template_key: 'birth_certificate', title_en: 'Birth certificate', title_vi: 'Giấy khai sinh', required: true,
    })
    expect(eventOf(ops)?.payload).toEqual({
      eb3_case_id: CASE, kind: 'document_update', document_request_id: null, body: 'Standard checklist: 7 documents requested', client_visible: false,
    })
  })

  it('writes nothing when the checklist is complete', async () => {
    const all = ['passport', 'birth_certificate', 'police_clearance', 'photo', 'marriage_certificate'].map((k) => ({ dependent_id: null, template_key: k }))
    const spouse = ['passport', 'birth_certificate', 'police_clearance'].map((k) => ({ dependent_id: DEP, template_key: k }))
    const { client, ops } = fakeSupabase(reply([...all, ...spouse]))
    expect(await generateChecklist(client, CASE, '2026-12-06')).toEqual({ ok: true, value: { added: 0 } })
    expect(ops.some((o) => o.action === 'insert')).toBe(false)
  })
})

describe('insertRequest', () => {
  const input: RequestInput = { dependentId: DEP, categoryId: CAT, titleEn: 'Agreement', titleVi: null, required: true, dueOn: '2027-01-01', instructions: 'Sign page 3' }

  it('creates a to_client request as Required and logs it', async () => {
    const { client, ops } = fakeSupabase((op) => (op.table === 'eb3_document_requests' ? { data: { id: REQ } } : {}))
    expect(await insertRequest(client, CASE, input, 'to_client')).toEqual({ ok: true, value: { id: REQ } })
    expect(ops[0].payload).toMatchObject({ direction: 'to_client', source: 'staff', status: 'required', required: true, due_on: '2027-01-01' })
    expect((eventOf(ops)?.payload as { body: string }).body).toBe('Requested: Agreement')
  })

  it('creates a from_manna document as Approved, never required and with no due date', async () => {
    const { client, ops } = fakeSupabase((op) => (op.table === 'eb3_document_requests' ? { data: { id: REQ } } : {}))
    await insertRequest(client, CASE, input, 'from_manna')
    expect(ops[0].payload).toMatchObject({ direction: 'from_manna', status: 'approved', required: false, due_on: null })
    expect((eventOf(ops)?.payload as { body: string }).body).toBe('Sent to client: Agreement')
  })
})

describe('updateRequest', () => {
  const input: RequestInput = { dependentId: null, categoryId: CAT, titleEn: 'Agreement', titleVi: null, required: true, dueOn: '2027-01-01', instructions: null }
  const run = async (direction: string) => {
    const { client, ops } = fakeSupabase((op) => {
      if (op.table !== 'eb3_document_requests') return {}
      return op.action === 'update' ? { data: { eb3_case_id: CASE } } : { data: { direction } }
    })
    expect(await updateRequest(client, REQ, input)).toEqual({ ok: true, value: null })
    return ops.find((o) => o.action === 'update')?.payload
  }

  it('forces required=false and no due date on a from_manna document', async () => {
    expect(await run('from_manna')).toMatchObject({ required: false, due_on: null })
  })

  it('keeps required and due date on a to_client request', async () => {
    expect(await run('to_client')).toMatchObject({ required: true, due_on: '2027-01-01' })
  })
})

describe('reviewRequest', () => {
  const prev = { eb3_case_id: CASE, title_en: 'Passport', status: 'uploaded', review_note: null, internal_note: null }

  it('saves the review and logs what changed without the note text', async () => {
    const { client, ops } = fakeSupabase((op) => (op.action === 'select' && op.table === 'eb3_document_requests' ? { data: prev } : {}))
    const result = await reviewRequest(client, REQ, { status: 'action_required', reviewNote: 'Blurry', internalNote: 'SECRET' })
    expect(result).toEqual({ ok: true, value: null })
    const update = ops.find((o) => o.action === 'update')
    expect(update?.payload).toEqual({ status: 'action_required', review_note: 'Blurry', internal_note: 'SECRET' })
    const body = (eventOf(ops)?.payload as { body: string }).body
    expect(body).toBe('Passport: status: Action required, client note updated, internal note updated')
    expect(body).not.toContain('SECRET')
  })

  it('writes nothing when nothing changed, and refuses an unknown document', async () => {
    const same = fakeSupabase((op) => (op.action === 'select' ? { data: prev } : {}))
    expect(await reviewRequest(same.client, REQ, { status: 'uploaded', reviewNote: null, internalNote: null })).toEqual({ ok: true, value: null })
    expect(same.ops.some((o) => o.action !== 'select')).toBe(false)
    const none = fakeSupabase(() => ({ data: null }))
    expect(await reviewRequest(none.client, REQ, { status: 'approved', reviewNote: null, internalNote: null })).toEqual({ ok: false, error: 'Unknown document.' })
  })
})

describe('deleteRequest', () => {
  it('deletes, removes the stored files and logs the title', async () => {
    const { client, ops, calls } = withStorage((op) => {
      if (op.action === 'select') return { data: { eb3_case_id: CASE, title_en: 'Passport', files: [{ storage_path: 'eb3/a' }] } }
      if (op.action === 'delete') return { data: [{ id: REQ }] }
      return {}
    })
    expect(await deleteRequest(client, REQ)).toEqual({ ok: true, value: null })
    expect(calls).toContainEqual(['remove', ['eb3/a']])
    expect(eventOf(ops)?.payload).toMatchObject({ document_request_id: null, body: 'Deleted: Passport' })
  })

  it('explains when RLS kept a document with files (staff, not admin)', async () => {
    const { client, calls } = withStorage((op) => {
      if (op.action === 'select') return { data: { eb3_case_id: CASE, title_en: 'Passport', files: [{ storage_path: 'eb3/a' }] } }
      if (op.action === 'delete') return { data: [] }
      return {}
    })
    expect(await deleteRequest(client, REQ)).toEqual({ ok: false, error: 'Only an admin can delete a document that already has files.' })
    expect(calls.some((c) => c[0] === 'remove')).toBe(false)
  })
})

describe('recordStaffFile', () => {
  const file = { fileId: FILE, mimeType: 'application/pdf' as const, fileName: '  scan.pdf ', sizeBytes: 1234 }

  it('records the version at the path built from ids and moves an open request to Uploaded', async () => {
    const { client, ops } = fakeSupabase((op) =>
      op.action === 'select' ? { data: { eb3_case_id: CASE, title_en: 'Passport', direction: 'to_client', status: 'action_required' } } : {}
    )
    expect(await recordStaffFile(client, CASE, REQ, file)).toEqual({ ok: true, value: null })
    expect(ops.find((o) => o.table === 'eb3_document_files')?.payload).toEqual({
      request_id: REQ, storage_path: `eb3/${CASE}/${REQ}/${FILE}.pdf`, file_name: 'scan.pdf', mime_type: 'application/pdf', size_bytes: 1234, uploaded_by_staff: true,
    })
    expect(ops.find((o) => o.action === 'update')?.payload).toEqual({ status: 'uploaded' })
    expect((eventOf(ops)?.payload as { body: string }).body).toBe('File added by Manna: Passport')
  })

  it('keeps a Manna document approved and refuses a request of another case', async () => {
    const manna = fakeSupabase((op) => (op.action === 'select' ? { data: { eb3_case_id: CASE, title_en: 'Agreement', direction: 'from_manna', status: 'approved' } } : {}))
    await recordStaffFile(manna.client, CASE, REQ, file)
    expect(manna.ops.some((o) => o.action === 'update')).toBe(false)
    const other = fakeSupabase((op) => (op.action === 'select' ? { data: { eb3_case_id: 'other', title_en: 'x', direction: 'to_client', status: 'required' } } : {}))
    expect(await recordStaffFile(other.client, CASE, REQ, file)).toEqual({ ok: false, error: 'Unknown document.' })
    expect(other.ops.some((o) => o.action === 'insert')).toBe(false)
  })
})

describe('signedFileUrl and categories', () => {
  it('signs for 300 seconds, as a download when asked', async () => {
    const { client, calls } = withStorage(() => ({}))
    expect(await signedFileUrl(client, 'eb3/x.pdf', true)).toEqual({ ok: true, value: 'https://s/signed' })
    expect(calls).toContainEqual(['sign', 'eb3/x.pdf', 300, { download: true }])
  })

  it('explains when RLS refused an archive (not admin)', async () => {
    const { client } = fakeSupabase(() => ({ data: null }))
    expect(await setCategoryArchived(client, CAT, true)).toEqual({ ok: false, error: 'Only an admin can change categories.' })
  })
})
