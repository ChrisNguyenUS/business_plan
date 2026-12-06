import {
  deleteDependent,
  deleteEb3Case,
  findEb3Case,
  insertDependent,
  insertPayment,
  latestBulletin,
  listEb3Cases,
  setPath,
  setStage,
  updateDependent,
} from '@/lib/eb3/eb3-db'
import type { DependentInput } from '@/lib/eb3/validation'
import { fakeSupabase, has } from '../deletion/fake-supabase'

const ID = '11111111-1111-4111-8111-111111111111'

describe('listEb3Cases', () => {
  it('turns numeric strings into numbers and sums payments', async () => {
    const { client } = fakeSupabase(() => ({
      data: [{ id: ID, stage: 'screening', fee_total: '5000.00', wage_amount: null, client: null, payments: [{ amount: '1500.00' }, { amount: '0.10' }] }],
    }))
    const [row] = await listEb3Cases(client)
    expect(row.fee_total).toBe(5000)
    expect(row.paid).toBe(1500.1)
    expect(row.client).toBeNull()
    expect('payments' in row).toBe(false)
  })

  it('throws on a database error instead of showing an empty list', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'boom' } }))
    await expect(listEb3Cases(client)).rejects.toEqual({ message: 'boom' })
  })
})

describe('findEb3Case', () => {
  it('is null for a missing or hidden row', async () => {
    const { client } = fakeSupabase(() => ({ data: null }))
    expect(await findEb3Case(client, ID)).toBeNull()
  })

  it('puts the newest timeline row first and names its author', async () => {
    const { client } = fakeSupabase(() => ({
      data: {
        id: ID,
        stage: 'contract',
        fee_total: null,
        client: { id: 'c1', first_name: 'An', last_name: 'Nguyen' },
        events: [
          { id: 'e1', kind: 'stage_change', created_at: '2026-12-01T10:00:00+00:00', author: { full_name: 'Linh' } },
          { id: 'e2', kind: 'note', body: 'hi', created_at: '2026-12-02T10:00:00+00:00', author: null },
        ],
        dependents: [
          { id: 'd2', full_name: 'Bao', relation: 'child' },
          { id: 'd1', full_name: 'Mai', relation: 'spouse' },
        ],
        payments: [
          { id: 'p1', amount: '100', payment_date: '2026-11-01' },
          { id: 'p2', amount: '200', payment_date: '2026-12-01' },
        ],
      },
    }))
    const detail = await findEb3Case(client, ID)
    expect(detail?.events.map((e) => [e.id, e.author_name])).toEqual([['e2', null], ['e1', 'Linh']])
    expect(detail?.dependents.map((d) => d.id)).toEqual(['d1', 'd2'])
    expect(detail?.payments.map((p) => [p.id, p.amount])).toEqual([['p2', 200], ['p1', 100]])
  })
})

describe('latestBulletin', () => {
  it('keeps Vietnam and All Chargeability EB-3 cells of the newest published bulletin', async () => {
    const { client, ops } = fakeSupabase(() => ({
      data: {
        month: '2026-12-01',
        uscis_employment_chart: 'final_action',
        cutoffs: [
          { chart: 'final_action', category: 'EB3_OW', country: 'VN', kind: 'date', cutoff_date: '2023-01-01' },
          { chart: 'final_action', category: 'EB3_OW', country: 'CN', kind: 'date', cutoff_date: '2021-01-01' },
          { chart: 'final_action', category: 'EB2', country: 'VN', kind: 'current', cutoff_date: null },
          { chart: 'final_action', category: 'EB3_OW', country: 'ALL', kind: 'date', cutoff_date: '2022-06-01' },
        ],
      },
    }))
    const b = await latestBulletin(client)
    expect(b?.cutoffs.map((c) => c.country)).toEqual(['VN', 'ALL'])
    expect(has(ops[0], 'eq', 'status', 'published')).toBe(true)
  })

  it('returns null on an error so the page still renders', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'relation does not exist' } }))
    expect(await latestBulletin(client)).toBeNull()
  })
})

describe('setStage', () => {
  const reading = (row: object | null, updated: unknown[] = [{ id: ID }]) =>
    fakeSupabase((op) => (op.action === 'select' ? { data: row } : { data: updated }))

  it('refuses a stage of the other path and never writes', async () => {
    const { client, ops } = reading({ path: 'vn_consular', stage: 'waiting_pd' })
    expect(await setStage(client, ID, 'i485_filed')).toEqual({
      ok: false,
      error: 'I-485 filed is not a stage on this case\'s path.',
    })
    expect(ops.some((o) => o.action === 'update')).toBe(false)
  })

  it('does nothing when the stage is unchanged', async () => {
    const { client, ops } = reading({ path: 'vn_consular', stage: 'nvc' })
    expect(await setStage(client, ID, 'nvc')).toEqual({ ok: true, value: null })
    expect(ops.some((o) => o.action === 'update')).toBe(false)
  })

  it('writes only the stage (the trigger writes the timeline)', async () => {
    const { client, ops } = reading({ path: 'vn_consular', stage: 'screening' })
    expect(await setStage(client, ID, 'contract')).toEqual({ ok: true, value: null })
    const update = ops.find((o) => o.action === 'update')
    expect(update?.payload).toEqual({ stage: 'contract' })
    expect(ops.some((o) => o.table === 'eb3_events')).toBe(false)
  })

  it('reports a refused update', async () => {
    const { client } = reading({ path: 'vn_consular', stage: 'screening' }, [])
    expect(await setStage(client, ID, 'contract')).toEqual({ ok: false, error: 'EB-3 case not found or not editable.' })
  })

  it('reports a missing case', async () => {
    const { client } = reading(null)
    expect(await setStage(client, ID, 'contract')).toEqual({ ok: false, error: 'EB-3 case not found.' })
  })
})

describe('setPath', () => {
  it('refuses once the case is inside a branch', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: { path: 'vn_consular', stage: 'nvc' } }))
    expect(await setPath(client, ID, 'us_aos')).toEqual({
      ok: false,
      error: 'Move the case back to a shared stage (before NVC or I-485) to change its path.',
    })
    expect(ops.some((o) => o.action === 'update')).toBe(false)
  })

  it('changes the path while shared', async () => {
    const { client, ops } = fakeSupabase((op) =>
      op.action === 'select' ? { data: { path: 'vn_consular', stage: 'waiting_pd' } } : { data: [{ id: ID }] }
    )
    expect(await setPath(client, ID, 'us_aos')).toEqual({ ok: true, value: null })
    expect(ops.find((o) => o.action === 'update')?.payload).toEqual({ path: 'us_aos' })
  })
})

describe('insertPayment', () => {
  it('links the payment to the EB-3 case', async () => {
    const { client, ops } = fakeSupabase(() => ({}))
    await insertPayment(client, ID, { amount: 1500, paymentDate: '2026-12-01', method: 'zelle', milestoneLabel: null })
    expect(ops[0].table).toBe('payments')
    expect(ops[0].payload).toEqual({
      eb3_case_id: ID,
      amount: 1500,
      payment_date: '2026-12-01',
      method: 'zelle',
      milestone_label: null,
    })
  })
})

describe('deleteEb3Case', () => {
  it('fails readably when nothing was deleted (missing, or staff refused by RLS)', async () => {
    const { client } = fakeSupabase(() => ({ data: [] }))
    expect(await deleteEb3Case(client, ID)).toEqual({ ok: false, error: 'EB-3 case not found or not deletable.' })
  })

  it('returns the client id for revalidation', async () => {
    const { client } = fakeSupabase(() => ({ data: [{ client_id: 'c1' }] }))
    expect(await deleteEb3Case(client, ID)).toEqual({ ok: true, value: { clientId: 'c1' } })
  })
})

describe('deleteDependent', () => {
  it('explains a foreign-key block caused by the dependent\'s documents', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'violates foreign key', code: '23503' } }))
    expect(await deleteDependent(client, ID)).toEqual({
      ok: false,
      error: 'This person has documents. Remove their documents first, then remove the person.',
    })
  })

  it('passes other errors through', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'boom' } }))
    expect(await deleteDependent(client, ID)).toEqual({ ok: false, error: 'boom' })
  })
})

describe('insertDependent / updateDependent', () => {
  const input: DependentInput = {
    firstName: 'Bao', middleName: null, lastName: 'Tran', relation: 'child', dateOfBirth: '2015-06-01',
    countryOfBirth: 'Vietnam', citizenshipCountry: 'Vietnam', passportNumber: 'C1234567',
    passportExpiresOn: '2030-01-01', applicantStatus: 'included', clientNote: null, internalNote: 'x',
  }
  const row = {
    first_name: 'Bao', middle_name: null, last_name: 'Tran', relation: 'child', date_of_birth: '2015-06-01',
    country_of_birth: 'Vietnam', citizenship_country: 'Vietnam', passport_number: 'C1234567',
    passport_expires_on: '2030-01-01', applicant_status: 'included', client_note: null, internal_note: 'x',
  }

  it('writes every field and never full_name (the trigger derives it)', async () => {
    const { client, ops } = fakeSupabase()
    expect(await insertDependent(client, ID, input)).toEqual({ ok: true, value: null })
    expect(ops[0].payload).toEqual({ eb3_case_id: ID, ...row })
  })

  it('updates the same fields', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: ID }] }))
    expect(await updateDependent(client, ID, input)).toEqual({ ok: true, value: null })
    expect(ops[0].payload).toEqual(row)
  })
})
