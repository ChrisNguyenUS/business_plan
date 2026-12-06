import { findEb3Case } from '@/lib/eb3/eb3-db'
import { fakeSupabase } from '../deletion/fake-supabase'

const ID = '11111111-1111-4111-8111-111111111111'

describe('findEb3Case portal fields', () => {
  it('reads the new columns, hours as a number, missing ones as null', async () => {
    const { client, ops } = fakeSupabase(() => ({
      data: { id: ID, stage: 'contract', fee_total: null, wage_amount: null, hours_per_week: '37.50', soc_code: '35-2014', client: null, events: [], dependents: [], payments: [] },
    }))
    const detail = await findEb3Case(client, ID)
    expect(detail?.hours_per_week).toBe(37.5)
    expect(detail?.soc_code).toBe('35-2014')
    expect(detail?.embassy).toBeNull()
    const select = ops[0].calls.find((c) => c[0] === 'select')?.[1] as string
    expect(select).toContain('hours_per_week')
    expect(select).toContain('visa_issued_on')
  })
})
