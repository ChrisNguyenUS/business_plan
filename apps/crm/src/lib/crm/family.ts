// apps/crm/src/lib/crm/family.ts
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
