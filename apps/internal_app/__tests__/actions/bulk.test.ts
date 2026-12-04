import {
  bulkDelete,
  bulkRequestDeletion,
  bulkSetCaseStatus,
  bulkSetEb3Stage,
  bulkSetLeadHidden,
} from '@/actions/bulk'
import { createClient } from '@/lib/supabase/server'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import { revalidatePath } from 'next/cache'
import { sendWithResend } from '@/lib/jobs/mailer'
import { fakeSupabase, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/auth/is-admin', () => ({ getCurrentAdminId: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/jobs/mailer', () => ({ sendWithResend: jest.fn(async () => ({ ok: true, value: { id: null } })) }))

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const ADMIN = '33333333-3333-4333-8333-333333333333'

const mentions = (op: Op, id: string) => JSON.stringify([op.calls, op.payload]).includes(id)
function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}
const revalidated = (path: string) => (revalidatePath as jest.Mock).mock.calls.filter(([p]) => p === path).length

beforeEach(() => {
  jest.clearAllMocks()
  ;(getCurrentAdminId as jest.Mock).mockResolvedValue(ADMIN)
})

it('refuses bad input before touching the database', async () => {
  expect(await bulkSetCaseStatus(['nope'], 'approved')).toEqual({ ok: false, error: 'Unknown rows.' })
  expect(await bulkSetCaseStatus([A], 'lost')).toEqual({ ok: false, error: 'Unknown status.' })
  expect(await bulkSetEb3Stage([A], 'moon')).toEqual({ ok: false, error: 'Unknown stage.' })
  expect(await bulkDelete('job', [A])).toEqual({ ok: false, error: 'Unknown item type.' })
  expect(await bulkSetLeadHidden([A], 'yes')).toEqual({ ok: false, error: 'Unknown choice.' })
  expect(await bulkRequestDeletion('case', [A], '   ')).toEqual({ ok: false, error: 'Say why this should be deleted.' })
  expect(await bulkRequestDeletion('eb3', [A], 'Duplicate')).toEqual({ ok: false, error: 'Unknown item type.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('keeps staff out of admin-only actions without writing anything', async () => {
  ;(getCurrentAdminId as jest.Mock).mockResolvedValue(null)
  expect(await bulkDelete('client', [A])).toEqual({ ok: false, error: 'Only an admin can do this.' })
  expect(await bulkSetLeadHidden([A], true)).toEqual({ ok: false, error: 'Only an admin can do this.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('updates the cases it can and reports the rest', async () => {
  const fake = useDb((op) => ({ data: mentions(op, A) ? [{ id: A }] : [] }))
  expect(await bulkSetCaseStatus([A, B], 'approved')).toEqual({
    ok: true,
    value: { done: [A], skipped: [{ id: B, reason: 'Case not found or not editable.' }] },
  })
  expect(fake.ops.every((op) => op.action === 'update' && mentions(op, 'approved'))).toBe(true)
  expect(revalidated('/cases')).toBe(1)
  expect(revalidatePath).toHaveBeenCalledWith(`/cases/${A}`)
  expect(revalidatePath).not.toHaveBeenCalledWith(`/cases/${B}`)
})

it('moves EB-3 cases to a stage, skipping one whose path does not have it', async () => {
  useDb((op) => {
    if (op.action === 'select') return { data: { path: mentions(op, A) ? 'us_aos' : 'vn_consular', stage: 'i140_filed' } }
    return { data: [{ id: A }] }
  })
  const result = await bulkSetEb3Stage([A, B], 'i485_filed')
  expect(result.ok && result.value.done).toEqual([A])
  expect(result.ok && result.value.skipped.map((s) => s.id)).toEqual([B])
  expect(revalidated('/eb3')).toBe(1)
})

it('deletes the clients it can and skips one that still has a case', async () => {
  const fake = useDb((op) => {
    if (op.table === 'cases' && mentions(op, B)) return { count: 1 }
    if (op.table === 'clients' && op.action === 'delete') return { data: [{ source_lead_id: null }] }
    return { data: [], count: 0 }
  })
  expect(await bulkDelete('client', [A, B])).toEqual({
    ok: true,
    value: { done: [A], skipped: [{ id: B, reason: 'This client still has 1 case. Delete it first.' }] },
  })
  const deleted = fake.ops.filter((op) => op.table === 'clients' && op.action === 'delete')
  expect(deleted).toHaveLength(1)
  expect(mentions(deleted[0], A)).toBe(true)
  expect(fake.ops.some((op) => op.table === 'deletion_requests' && mentions(op, A))).toBe(true)
  expect(revalidated('/clients')).toBe(1)
  expect(revalidatePath).toHaveBeenCalledWith('/deletion-requests')
})

it('deletes EB-3 cases and refreshes their client page', async () => {
  const fake = useDb(() => ({ data: [{ client_id: 'c1' }] }))
  expect(await bulkDelete('eb3', [A])).toEqual({ ok: true, value: { done: [A], skipped: [] } })
  expect(fake.ops.some((op) => op.table === 'deletion_requests')).toBe(false)
  expect(revalidatePath).toHaveBeenCalledWith('/clients/c1')
  expect(revalidatePath).toHaveBeenCalledWith(`/eb3/${A}`)
})

it('files one request per row with the shared reason, skipping one already pending', async () => {
  const fake = useDb((op) => {
    if (op.table === 'cases') return { data: { id: A, primary_client: { first_name: 'An', last_name: 'Nguyen' } } }
    if (op.table === 'deletion_requests' && mentions(op, B)) return { error: { message: 'dup', code: '23505' } }
    return {
      data: {
        id: 'r1', entity_type: 'case', entity_id: A, entity_label: 'MOS-11111111 (An Nguyen)', reason: 'Duplicate',
        status: 'pending', requested_by: null, decided_by: null, decided_at: null, decision_note: null,
        created_at: '2026-12-04T00:00:00Z',
      },
    }
  })
  expect(await bulkRequestDeletion('case', [A, B], '  Duplicate  ')).toEqual({
    ok: true,
    value: { done: [A], skipped: [{ id: B, reason: 'A request for this is already pending.' }] },
  })
  const inserts = fake.ops.filter((op) => op.table === 'deletion_requests' && op.action === 'insert')
  expect(inserts.map((op) => (op.payload as { reason: string }).reason)).toEqual(['Duplicate', 'Duplicate'])
  expect(revalidatePath).toHaveBeenCalledWith('/deletion-requests')
  expect(revalidatePath).toHaveBeenCalledWith(`/cases/${A}`)
})

it('hides leads, counting one already hidden as done', async () => {
  useDb((op) =>
    op.table === 'hidden_leads' && mentions(op, B) ? { error: { message: 'dup', code: '23505' } } : { data: [] }
  )
  expect(await bulkSetLeadHidden([A, B], true)).toEqual({ ok: true, value: { done: [A, B], skipped: [] } })
  expect(revalidated('/leads')).toBe(1)
})

it('unhides leads', async () => {
  const fake = useDb(() => ({ data: [] }))
  expect(await bulkSetLeadHidden([A], false)).toEqual({ ok: true, value: { done: [A], skipped: [] } })
  expect(fake.ops.map((op) => [op.table, op.action])).toEqual([['hidden_leads', 'delete']])
})

it('says when the admin email failed for some requests', async () => {
  ;(sendWithResend as jest.Mock).mockResolvedValueOnce({ ok: false, error: 'rate limited' })
  useDb((op) => {
    if (op.table === 'cases') return { data: { id: A, primary_client: null } }
    return {
      data: {
        id: 'r1', entity_type: 'case', entity_id: A, entity_label: 'MOS-11111111', reason: 'Duplicate',
        status: 'pending', requested_by: null, decided_by: null, decided_at: null, decision_note: null,
        created_at: '2026-12-04T00:00:00Z',
      },
    }
  })
  const result = await bulkRequestDeletion('case', [A, B], 'Duplicate')
  expect(result).toEqual({
    ok: true,
    value: { done: [A, B], skipped: [], notice: 'The admin email was not sent for 1 request.' },
  })
})
