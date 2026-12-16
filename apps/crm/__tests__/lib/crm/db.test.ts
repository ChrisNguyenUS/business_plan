import type { SupabaseClient } from '@supabase/supabase-js'
import { LIST_CAP, applyStageChange, claimRpc, convertRpc, findDuplicates, lastQuestions, listProspects, logInteractionRpc } from '@/lib/crm/db'

type Call = { op: string; args: unknown[] }

function fake(result: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const calls: Call[] = []
  const chain: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'ilike', 'neq', 'in', 'not', 'order', 'limit', 'update', 'insert', 'single', 'maybeSingle']) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ op, args })
      return chain
    }
  }
  chain.then = (resolve: (v: unknown) => void) => resolve({ data: result.data ?? null, error: result.error ?? null })
  const client = {
    from: (t: string) => {
      calls.push({ op: 'from', args: [t] })
      return chain
    },
    rpc: (fn: string, params: unknown) => {
      calls.push({ op: 'rpc', args: [fn, params] })
      return Promise.resolve({ data: result.data ?? null, error: result.error ?? null })
    },
  } as unknown as SupabaseClient
  return { client, calls }
}

const PID = '11111111-1111-4111-8111-111111111111'

describe('logInteractionRpc', () => {
  it('sends the interaction and the stage change to crm_log_interaction', async () => {
    const { client, calls } = fake({ data: 'new-id' })
    const r = await logInteractionRpc(client, PID,
      { outcome: 'no_answer', next_follow_up_on: '2026-12-17', occurred_at: '2026-12-15T16:00:00.000Z', duration_minutes: 10, channel: 'call', topics: ['cost'], customer_questions: 'Q', notes_to_remember: null },
      { stage: 'lost', lost_reason: 'price', lost_note: null })
    expect(r).toEqual({ ok: true, value: { id: 'new-id' } })
    expect(calls).toEqual([{ op: 'rpc', args: ['crm_log_interaction', {
      p_prospect_id: PID,
      p_interaction: { outcome: 'no_answer', next_follow_up_on: '2026-12-17', occurred_at: '2026-12-15T16:00:00.000Z', duration_minutes: 10, channel: 'call', topics: ['cost'], customer_questions: 'Q', notes_to_remember: null },
      p_stage: { stage: 'lost', lost_reason: 'price', lost_note: null },
    }] }])
  })
  it('turns a database refusal into Vietnamese', async () => {
    const { client } = fake({ error: { code: '23514', message: 'crm_use_convert' } })
    const r = await logInteractionRpc(client, PID, { outcome: 'reached', next_follow_up_on: null, occurred_at: 'x', duration_minutes: null, channel: 'call', topics: [], customer_questions: null, notes_to_remember: null }, null)
    expect(r).toEqual({ ok: false, error: 'Muốn chuyển sang Đã ký, dùng nút Chuyển thành client.' })
  })
})

describe('applyStageChange', () => {
  it('clears the lost fields when moving to another stage', async () => {
    const { client, calls } = fake({ data: [{ id: PID }] })
    await applyStageChange(client, PID, { stage: 'hot' })
    expect(calls.find((c) => c.op === 'update')?.args[0]).toEqual({ stage: 'hot', lost_reason: null, lost_note: null })
  })
  it('keeps the appointment time for appointment', async () => {
    const { client, calls } = fake({ data: [{ id: PID }] })
    await applyStageChange(client, PID, { stage: 'appointment', appointment_at: '2026-12-18T15:00:00.000Z' })
    expect(calls.find((c) => c.op === 'update')?.args[0]).toEqual({ stage: 'appointment', appointment_at: '2026-12-18T15:00:00.000Z', lost_reason: null, lost_note: null })
  })
  it('reports a hidden or missing row as not found', async () => {
    const { client } = fake({ data: [] })
    expect(await applyStageChange(client, PID, { stage: 'hot' })).toEqual({ ok: false, error: 'Không tìm thấy khách.' })
  })
})

describe('claimRpc', () => {
  it('calls crm_claim_prospect', async () => {
    const { client, calls } = fake({})
    expect(await claimRpc(client, PID)).toEqual({ ok: true, value: null })
    expect(calls).toEqual([{ op: 'rpc', args: ['crm_claim_prospect', { p_prospect_id: PID }] }])
  })
  it('tells the loser of a race in Vietnamese', async () => {
    const { client } = fake({ error: { code: '23514', message: 'crm_already_claimed' } })
    expect(await claimRpc(client, PID)).toEqual({ ok: false, error: 'Khách này vừa được người khác nhận.' })
  })
})

describe('listProspects', () => {
  it('asks for one row more than it shows and reports truncation', async () => {
    const many = Array.from({ length: LIST_CAP + 1 }, (_, i) => ({ id: String(i) }))
    const { client, calls } = fake({ data: many })
    const r = await listProspects(client)
    expect(r.rows).toHaveLength(LIST_CAP)
    expect(r.truncated).toBe(true)
    expect(calls.find((c) => c.op === 'limit')?.args).toEqual([LIST_CAP + 1])
  })
  it('is not truncated under the cap', async () => {
    const { client } = fake({ data: [{ id: 'a' }] })
    expect(await listProspects(client)).toEqual({ rows: [{ id: 'a' }], truncated: false })
  })
})

describe('convertRpc', () => {
  it('passes the form to crm_convert_prospect and returns its ids', async () => {
    const { client, calls } = fake({ data: { client_id: 'c', eb3_case_id: 'e', already: false } })
    const r = await convertRpc(client, PID, { first_name: 'An', last_name: 'Nguyen', dob: '1985-03-02', path: 'vn_consular' })
    expect(r).toEqual({ ok: true, value: { client_id: 'c', eb3_case_id: 'e', already: false } })
    expect(calls[0]).toEqual({ op: 'rpc', args: ['crm_convert_prospect', { p_prospect_id: PID, p_first_name: 'An', p_last_name: 'Nguyen', p_dob: '1985-03-02', p_path: 'vn_consular' }] })
  })
})

describe('findDuplicates', () => {
  it('asks nothing when there is no phone or link to compare', async () => {
    const { client, calls } = fake({ data: [] })
    expect(await findDuplicates(client, '  ', null, null)).toEqual([])
    expect(calls).toEqual([])
  })
  it('matches normalised phone and exact Facebook link with two plain filters, one result per prospect', async () => {
    const { client, calls } = fake({ data: [{ id: 'x', full_name: 'An' }] })
    expect(await findDuplicates(client, '(713) 555-0100', 'https://facebook.com/an?a=1,b=(2)', PID)).toEqual([{ id: 'x', full_name: 'An' }])
    const eqs = calls.filter((c) => c.op === 'eq').map((c) => c.args)
    expect(eqs).toEqual(expect.arrayContaining([['phone_normalized', '7135550100'], ['facebook_url', 'https://facebook.com/an?a=1,b=(2)']]))
    expect(calls.filter((c) => c.op === 'neq').map((c) => c.args)).toEqual([['id', PID], ['id', PID]])
  })
})

describe('findDuplicates by email', () => {
  it('compares a Facebook link typed without https:// to the stored form', async () => {
    const { client, calls } = fake({ data: [] })
    await findDuplicates(client, null, 'facebook.com/an', null)
    expect(calls.filter((c) => c.op === 'eq').map((c) => c.args)).toEqual([['facebook_url', 'https://facebook.com/an']])
  })
  it('matches the email without case and escapes LIKE wildcards', async () => {
    const { client, calls } = fake({ data: [] })
    await findDuplicates(client, null, null, null, ' An_1%@Mail.com ')
    expect(calls.filter((c) => c.op === 'ilike').map((c) => c.args)).toEqual([['email', 'an\\_1\\%@mail.com']])
  })
})

describe('lastQuestions', () => {
  it('reads one row per prospect from the crm_last_questions view', async () => {
    const { client, calls } = fake({ data: [
      { prospect_id: 'a', customer_questions: 'mới' },
      { prospect_id: 'b', customer_questions: 'b1' },
    ] })
    expect(await lastQuestions(client)).toEqual(new Map([['a', 'mới'], ['b', 'b1']]))
    expect(calls[0]).toEqual({ op: 'from', args: ['crm_last_questions'] })
    expect(calls.some((c) => c.op === 'in')).toBe(false)
  })
})
