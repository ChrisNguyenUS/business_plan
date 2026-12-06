import { deleteChangeRequest, listChangeRequests, loadPrincipal, setRequestStatus } from '@/lib/eb3/family-db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

const CASE = '11111111-1111-4111-8111-111111111111'
const CLIENT = '22222222-2222-4222-8222-222222222222'
const REQ = '44444444-4444-4444-8444-444444444444'

describe('loadPrincipal', () => {
  it('reads the identity columns of the case client', async () => {
    const row = {
      id: CLIENT, first_name: 'Lan', middle_name: null, last_name: 'Nguyen', date_of_birth: '1988-03-10',
      country_of_birth: 'Vietnam', citizenship_country: 'Vietnam', passport_number: 'C1234567', passport_expires_on: '2030-01-01',
    }
    const { client, ops } = fakeSupabase(() => ({ data: row }))
    expect(await loadPrincipal(client, CLIENT)).toEqual(row)
    expect(ops[0].table).toBe('clients')
    expect(has(ops[0], 'eq', 'id', CLIENT)).toBe(true)
  })

  it('returns null when the row is missing', async () => {
    const { client } = fakeSupabase(() => ({ data: null }))
    expect(await loadPrincipal(client, CLIENT)).toBeNull()
  })
})

describe('listChangeRequests', () => {
  it('puts open requests first, newest first within each group', async () => {
    const rows = [
      { id: 'a', dependent_id: null, person_label: 'Lan Nguyen', message: 'm1', status: 'resolved', staff_reply: 'Done', created_at: '2026-12-05T00:00:00Z', resolved_at: '2026-12-05T01:00:00Z' },
      { id: 'b', dependent_id: null, person_label: 'Lan Nguyen', message: 'm2', status: 'open', staff_reply: null, created_at: '2026-12-01T00:00:00Z', resolved_at: null },
      { id: 'c', dependent_id: 'd1', person_label: 'Bao Tran', message: 'm3', status: 'open', staff_reply: null, created_at: '2026-12-04T00:00:00Z', resolved_at: null },
    ]
    const { client, ops } = fakeSupabase(() => ({ data: rows }))
    expect((await listChangeRequests(client, CASE)).map((r) => r.id)).toEqual(['c', 'b', 'a'])
    expect(ops[0].table).toBe('eb3_family_change_requests')
    expect(has(ops[0], 'eq', 'eb3_case_id', CASE)).toBe(true)
  })

  it('keeps the old name of a removed person', async () => {
    const { client } = fakeSupabase(() => ({ data: [{ id: 'x', dependent_id: null, person_label: 'Old Name', message: 'm', status: 'open', staff_reply: null, created_at: '2026-12-01T00:00:00Z', resolved_at: null }] }))
    expect((await listChangeRequests(client, CASE))[0].person_label).toBe('Old Name')
  })
})

describe('setRequestStatus', () => {
  it('saves status and reply', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: REQ }] }))
    expect(await setRequestStatus(client, REQ, 'resolved', 'Fixed the date')).toEqual({ ok: true, value: null })
    expect(ops[0].payload).toEqual({ status: 'resolved', staff_reply: 'Fixed the date' })
    expect(has(ops[0], 'eq', 'id', REQ)).toBe(true)
  })

  it('reports a row it could not change', async () => {
    const { client } = fakeSupabase(() => ({ data: [] }))
    expect(await setRequestStatus(client, REQ, 'open', null)).toEqual({ ok: false, error: 'Request not found.' })
  })
})

describe('deleteChangeRequest', () => {
  it('explains that only an admin can delete', async () => {
    const { client } = fakeSupabase(() => ({ data: [] }))
    expect(await deleteChangeRequest(client, REQ)).toEqual({ ok: false, error: 'Only an admin can delete a request.' })
  })
})
