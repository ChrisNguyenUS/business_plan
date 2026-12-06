// Pure family rules. The website keeps an identical copy (apps/website/src/lib/portal/family.ts)
// with the same test cases: the apps are isolated, so the rules are duplicated on purpose.

export const APPLICANT_STATUSES = ['included', 'follow_to_join', 'other'] as const
export type ApplicantStatus = (typeof APPLICANT_STATUSES)[number]
export const APPLICANT_STATUS_LABELS: Record<ApplicantStatus | 'principal', string> = {
  principal: 'Principal applicant',
  included: 'Included',
  follow_to_join: 'Follow-to-join',
  other: 'Other',
}

export interface FamilyFacts {
  first_name: string | null
  last_name: string | null
  date_of_birth: string | null
  citizenship_country: string | null
  passport_number: string | null
  passport_expires_on: string | null
}

export type MissingField = 'first_name' | 'last_name' | 'date_of_birth' | 'citizenship_country' | 'passport_number' | 'passport_expires_on'
export const MISSING_LABELS: Record<MissingField, string> = {
  first_name: 'first name',
  last_name: 'last name',
  date_of_birth: 'date of birth',
  citizenship_country: 'citizenship',
  passport_number: 'passport number',
  passport_expires_on: 'valid passport expiry date',
}

export type PassportState = 'ok' | 'expiring' | 'expired' | 'missing'

export const PASSPORT_RE = /^[A-Z0-9]{5,20}$/
export const normalizePassportNumber = (raw: string): string => raw.replace(/[\s-]+/g, '').toUpperCase()

type Ymd = { y: number; m: number; d: number }

function parseYmd(value: string | null): Ymd | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return { y, m, d }
}

const key = ({ y, m, d }: Ymd) => y * 10000 + m * 100 + d
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

function addMonths({ y, m, d }: Ymd, months: number): Ymd {
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return { y: ny, m: nm, d: Math.min(d, daysInMonth(ny, nm)) }
}

/** Whole years on `today`; null for a missing, malformed or future date of birth. */
export function ageOn(dob: string | null, today: string): number | null {
  const birth = parseYmd(dob)
  const now = parseYmd(today)
  if (!birth || !now || key(birth) > key(now)) return null
  let age = now.y - birth.y
  if (now.m * 100 + now.d < birth.m * 100 + birth.d) age -= 1
  return age
}

export function passportState(expiresOn: string | null, today: string): PassportState {
  const expires = parseYmd(expiresOn)
  const now = parseYmd(today)
  if (!expires || !now) return 'missing'
  if (key(expires) < key(now)) return 'expired'
  if (key(expires) < key(addMonths(now, 6))) return 'expiring'
  return 'ok'
}

const blank = (v: string | null) => v === null || v.trim() === ''

export function missingFields(p: FamilyFacts, today: string): MissingField[] {
  const missing: MissingField[] = []
  if (blank(p.first_name)) missing.push('first_name')
  if (blank(p.last_name)) missing.push('last_name')
  if (parseYmd(p.date_of_birth) === null) missing.push('date_of_birth')
  if (blank(p.citizenship_country)) missing.push('citizenship_country')
  if (blank(p.passport_number)) missing.push('passport_number')
  const state = passportState(p.passport_expires_on, today)
  if (state === 'missing' || state === 'expired') missing.push('passport_expires_on')
  return missing
}

export const isComplete = (p: FamilyFacts, today: string): boolean => missingFields(p, today).length === 0
