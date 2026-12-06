import { findEb3Case, saveMilestone } from '@/lib/eb3/eb3-db'
import type { MilestoneInput } from '@/lib/eb3/milestones'
import { fakeSupabase, type Op } from '../deletion/fake-supabase'

const ID = '11111111-1111-4111-8111-111111111111'
const input = (over: Partial<MilestoneInput> = {}): MilestoneInput => ({
  stage: 'dq', flag: 'waiting_government', completedOn: null, clientNote: 'Waiting on NVC', internalNote: 'SECRET', ...over,
})

function reply(path: 'vn_consular' | 'us_aos', prev: unknown = null) {
  return (op: Op) => {
    if (op.table === 'eb3_cases') return { data: { path, stage: 'nvc' } }
    if (op.table === 'eb3_milestones' && op.action === 'select') return { data: prev }
    return {}
  }
}

describe('saveMilestone', () => {
  it('upserts the overlay and writes one staff-only audit event without note text', async () => {
    const { client, ops } = fakeSupabase(reply('vn_consular'))
    const result = await saveMilestone(client, ID, input())
    expect(result).toEqual({ ok: true, value: null })
    const upsert = ops.find((o) => o.table === 'eb3_milestones' && o.action === 'upsert')
    expect(upsert?.payload).toEqual({
      eb3_case_id: ID, stage: 'dq', flag: 'waiting_government', completed_on: null, client_note: 'Waiting on NVC', internal_note: 'SECRET',
    })
    const event = ops.find((o) => o.table === 'eb3_events' && o.action === 'insert')
    expect(event?.payload).toMatchObject({ eb3_case_id: ID, kind: 'milestone_update', milestone_stage: 'dq', client_visible: false })
    const body = (event?.payload as { body: string }).body
    expect(body).toBe('Documentarily qualified: status: Waiting for government, client note updated, internal note updated')
    expect(body).not.toContain('SECRET')
  })

  it('refuses a milestone that is not on the case path and writes nothing', async () => {
    const { client, ops } = fakeSupabase(reply('us_aos'))
    const result = await saveMilestone(client, ID, input())
    expect(result).toEqual({ ok: false, error: "Documentarily qualified is not a milestone on this case's path." })
    expect(ops.some((o) => o.action === 'upsert' || o.action === 'insert')).toBe(false)
  })

  it('does nothing when nothing changed', async () => {
    const prev = { stage: 'dq', flag: 'waiting_government', completed_on: null, client_note: 'Waiting on NVC', internal_note: 'SECRET', updated_at: 'x' }
    const { client, ops } = fakeSupabase(reply('vn_consular', prev))
    expect(await saveMilestone(client, ID, input())).toEqual({ ok: true, value: null })
    expect(ops.some((o) => o.action === 'upsert' || o.action === 'insert')).toBe(false)
  })

  it('reports a database error instead of pretending it saved', async () => {
    const { client } = fakeSupabase((op) => (op.action === 'upsert' ? { error: { message: 'boom' } } : reply('vn_consular')(op)))
    expect(await saveMilestone(client, ID, input())).toEqual({ ok: false, error: 'boom' })
  })
})

describe('findEb3Case milestones', () => {
  it('reads the overlay rows with the case, newest data intact', async () => {
    const { client, ops } = fakeSupabase(() => ({
      data: {
        id: ID, stage: 'dq', fee_total: null, wage_amount: null, hours_per_week: null, client: null, events: [], dependents: [], payments: [],
        milestones: [{ stage: 'dq', flag: 'on_hold', completed_on: null, client_note: 'Hold', internal_note: 'why', updated_at: '2026-12-06T00:00:00Z' }],
      },
    }))
    const detail = await findEb3Case(client, ID)
    expect(detail?.milestones).toEqual([
      { stage: 'dq', flag: 'on_hold', completed_on: null, client_note: 'Hold', internal_note: 'why', updated_at: '2026-12-06T00:00:00Z' },
    ])
    const select = ops[0].calls.find((c) => c[0] === 'select')?.[1] as string
    expect(select).toContain('milestones:eb3_milestones(')
    expect(select).toContain('milestone_stage')
  })

  it('has no milestones when none were saved', async () => {
    const { client } = fakeSupabase(() => ({ data: { id: ID, stage: 'dq', fee_total: null, wage_amount: null, client: null, events: [], dependents: [], payments: [] } }))
    expect((await findEb3Case(client, ID))?.milestones).toEqual([])
  })
})
