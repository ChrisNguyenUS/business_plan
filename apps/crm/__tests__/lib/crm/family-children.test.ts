// apps/crm/__tests__/lib/crm/family-children.test.ts
import { childAge, childrenAges, isMinorAgeOutCheck } from '@/lib/crm/family'

describe('children with a date of birth', () => {
  const today = '2026-12-18'
  it('counts full years from the date of birth, birthday not yet reached', () => {
    expect(childAge({ name: null, dob: '2007-12-19', age: null }, today)).toBe(18)
    expect(childAge({ name: null, dob: '2007-12-18', age: null }, today)).toBe(19)
    expect(childAge({ name: null, dob: '2008-02-29', age: null }, '2026-02-28')).toBe(17)
  })
  it('falls back to the hand-entered age', () => {
    expect(childAge({ name: 'Bé', dob: null, age: 13 }, today)).toBe(13)
    expect(childAge({ name: null, dob: null, age: null }, today)).toBeNull()
  })
  it('lists the known ages for the totals and the age-out check', () => {
    expect(childrenAges([{ name: null, dob: '2007-01-01', age: null }, { name: null, dob: null, age: 13 }], today)).toEqual([19, 13])
    expect(isMinorAgeOutCheck(17)).toBe(true)
    expect(isMinorAgeOutCheck(16)).toBe(false)
  })
})
