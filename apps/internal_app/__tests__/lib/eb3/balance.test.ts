import { balanceDue, totalPaid } from '@/lib/eb3/balance'

describe('balanceDue', () => {
  it('is null until a fee is entered', () => {
    expect(balanceDue(null, [{ amount: 100 }])).toBeNull()
  })

  it('subtracts every payment, to the cent', () => {
    expect(balanceDue(5000, [{ amount: 1500 }, { amount: 1000.1 }])).toBe(2499.9)
    expect(balanceDue(0.3, [{ amount: 0.1 }, { amount: 0.2 }])).toBe(0)
  })

  it('goes negative when the client overpaid', () => {
    expect(balanceDue(1000, [{ amount: 1100 }])).toBe(-100)
  })
})

describe('totalPaid', () => {
  it('sums to the cent and is 0 with no payments', () => {
    expect(totalPaid([])).toBe(0)
    expect(totalPaid([{ amount: 0.1 }, { amount: 0.2 }])).toBe(0.3)
  })
})
