import { saveCaseStatus, saveClientField, saveEb3Field, saveEb3Stage, saveReceiptNumber } from '@/actions/inline'
import { bulkSetCaseStatus, bulkSetEb3Stage } from '@/actions/bulk'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { fakeSupabase, has, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/actions/bulk', () => ({ bulkSetCaseStatus: jest.fn(), bulkSetEb3Stage: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'
const F = '22222222-2222-4222-8222-222222222222'

function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}

beforeEach(() => jest.clearAllMocks())

it('refuses unknown ids and fields before touching the database', async () => {
  expect(await saveClientField('x', 'phone', '8325550101')).toEqual({ ok: false, error: 'Unknown client.' })
  expect(await saveClientField(A, 'ssn', '123')).toEqual({ ok: false, error: 'Unknown field.' })
  expect(await saveEb3Field(A, 'fee_total', '1')).toEqual({ ok: false, error: 'Unknown field.' })
  expect(await saveEb3Field('x', 'employer_name', 'Acme')).toEqual({ ok: false, error: 'Unknown EB-3 case.' })
  expect(await saveReceiptNumber(A, 'nope', 'IOE0912345678')).toEqual({ ok: false, error: 'Unknown form.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('refuses a bad value before touching the database', async () => {
  expect(await saveClientField(A, 'a_number', '123')).toEqual({
    ok: false,
    error: 'A-Number must look like A123456789 (A and 8–9 digits).',
  })
  expect(createClient).not.toHaveBeenCalled()
})

it('saves the normalized client value and refreshes the client pages', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await saveClientField(A, 'a_number', '123456789')).toEqual({ ok: true, value: { value: 'A123456789' } })
  expect(fake.ops[0].table).toBe('clients')
  expect(fake.ops[0].payload).toEqual({ a_number: 'A123456789' })
  expect(has(fake.ops[0], 'eq', 'id', A)).toBe(true)
  expect(revalidatePath).toHaveBeenCalledWith('/clients')
  expect(revalidatePath).toHaveBeenCalledWith(`/clients/${A}`)
})

it('clears a client value when the cell is blank', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await saveClientField(A, 'email', '')).toEqual({ ok: true, value: { value: null } })
  expect(fake.ops[0].payload).toEqual({ email: null })
})

it('reports a refused update (zero rows) and refreshes nothing', async () => {
  useDb(() => ({ data: [] }))
  expect(await saveClientField(A, 'phone', '8325550101')).toEqual({
    ok: false,
    error: 'Client not found or not editable.',
  })
  expect(revalidatePath).not.toHaveBeenCalled()
})

it('updates a receipt only on a form of that case', async () => {
  const fake = useDb(() => ({ data: [{ id: F }] }))
  expect(await saveReceiptNumber(A, F, 'ioe 0912345678')).toEqual({ ok: true, value: { value: 'IOE0912345678' } })
  expect(fake.ops[0].table).toBe('case_forms')
  expect(fake.ops[0].payload).toEqual({ receipt_number: 'IOE0912345678' })
  expect(has(fake.ops[0], 'eq', 'id', F)).toBe(true)
  expect(has(fake.ops[0], 'eq', 'case_id', A)).toBe(true)
  expect(revalidatePath).toHaveBeenCalledWith(`/cases/${A}`)
})

it('says so when the form is not on that case', async () => {
  useDb(() => ({ data: [] }))
  expect(await saveReceiptNumber(A, F, 'IOE0912345678')).toEqual({
    ok: false,
    error: 'Form not found or not editable.',
  })
})

it('saves an EB-3 field through the EB-3 data layer', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await saveEb3Field(A, 'priority_date', '2026-01-31')).toEqual({ ok: true, value: { value: '2026-01-31' } })
  expect(fake.ops[0].table).toBe('eb3_cases')
  expect(fake.ops[0].payload).toEqual({ priority_date: '2026-01-31' })
  expect(revalidatePath).toHaveBeenCalledWith('/eb3')
  expect(revalidatePath).toHaveBeenCalledWith(`/eb3/${A}`)
})

it('changes status and stage through the bulk actions, turning a skip into an error', async () => {
  ;(bulkSetCaseStatus as jest.Mock).mockResolvedValue({ ok: true, value: { done: [A], skipped: [] } })
  expect(await saveCaseStatus(A, 'approved')).toEqual({ ok: true, value: { value: 'approved' } })
  expect(bulkSetCaseStatus).toHaveBeenCalledWith([A], 'approved')

  ;(bulkSetEb3Stage as jest.Mock).mockResolvedValue({
    ok: true,
    value: { done: [], skipped: [{ id: A, reason: 'NVC is not a stage on this case\'s path.' }] },
  })
  expect(await saveEb3Stage(A, 'nvc')).toEqual({ ok: false, error: 'NVC is not a stage on this case\'s path.' })

  ;(bulkSetEb3Stage as jest.Mock).mockResolvedValue({ ok: false, error: 'Unknown stage.' })
  expect(await saveEb3Stage(A, 'moon')).toEqual({ ok: false, error: 'Unknown stage.' })
})
