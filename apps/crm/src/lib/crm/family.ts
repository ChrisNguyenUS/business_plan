// apps/crm/src/lib/crm/family.ts
import type { ChildEntry } from './types'

// From this age a child may age out before the visa is issued. CSPA can still
// protect them, so the app only asks for a check; it never says "cannot come".
export const AGE_OUT_CHECK_FROM = 17

export function totalApplicants(hasSpouse: boolean, childrenAges: number[]): number {
  return 1 + (hasSpouse ? 1 : 0) + childrenAges.length
}

export function ageOutCheckChildren(childrenAges: number[]): number[] {
  return childrenAges.filter((a) => a >= AGE_OUT_CHECK_FROM)
}

export function ageFromBirthYear(year: number | null, now: Date): number | null {
  return year === null ? null : now.getUTCFullYear() - year
}

export function isMinorAgeOutCheck(age: number): boolean {
  return age >= AGE_OUT_CHECK_FROM
}

/** Full years on `today` ('YYYY-MM-DD', the Chicago date) from the date of birth, else the hand-entered age. */
export function childAge(c: ChildEntry, today: string): number | null {
  if (c.dob) {
    const [by, bm, bd] = c.dob.split('-').map(Number)
    const [ty, tm, td] = today.split('-').map(Number)
    return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
  }
  return c.age
}

/** Known ages, in order; for totals and the age-out check. */
export function childrenAges(children: ChildEntry[], today: string): number[] {
  return children.map((c) => childAge(c, today)).filter((a): a is number => a !== null)
}
