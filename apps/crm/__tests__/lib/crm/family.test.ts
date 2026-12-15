// apps/crm/__tests__/lib/crm/family.test.ts
import { ageFromBirthYear, ageOutCheckChildren, totalApplicants } from '@/lib/crm/family'

describe('family', () => {
  it('counts the principal, the spouse and every child', () => {
    expect(totalApplicants(false, [])).toBe(1)
    expect(totalApplicants(true, [14, 22])).toBe(4)
  })
  it('flags children from 17 for an Age-Out / CSPA check, without deciding anything', () => {
    expect(ageOutCheckChildren([16, 17, 21, 14, 25])).toEqual([17, 21, 25])
    expect(ageOutCheckChildren([])).toEqual([])
  })
  it('estimates age from the birth year', () => {
    expect(ageFromBirthYear(1985, new Date('2026-12-15T12:00:00Z'))).toBe(41)
    expect(ageFromBirthYear(null, new Date())).toBeNull()
  })
})
