// apps/crm/__tests__/lib/crm/calls.test.ts
import { callStats, callStatus } from '@/lib/crm/calls'

describe('callStats', () => {
  it('counts phone calls only; the customer picked up unless nobody answered or the number is wrong', () => {
    expect(callStats([])).toEqual({ total: 0, reached: 0 })
    expect(callStats([
      { channel: 'call', outcome: 'reached' },
      { channel: 'call', outcome: 'callback' },
      { channel: 'call', outcome: 'refused' },
      { channel: 'call', outcome: 'no_answer' },
      { channel: 'call', outcome: 'invalid_number' },
      { channel: 'zalo', outcome: 'reached' },
      { channel: 'in_person', outcome: 'reached' },
    ])).toEqual({ total: 5, reached: 3 })
  })
})

describe('callStatus', () => {
  it('one answered call is enough to be reached', () => {
    expect(callStatus({ total: 4, reached: 1 })).toBe('reached')
    expect(callStatus({ total: 2, reached: 0 })).toBe('missed')
    expect(callStatus({ total: 0, reached: 0 })).toBe('never')
    expect(callStatus(undefined)).toBe('never')
  })
})
