import type { Result } from '@/lib/jobs/types'

/**
 * Roles an admin can hand out from the Team page. 'staff' signs in to this
 * app; 'sales' signs in to the EB-3 sales CRM (crm.mannaos.com) only.
 * Admins are still made by hand in the database.
 */
export const TEAM_ROLES = ['staff', 'sales'] as const
export type TeamRole = (typeof TEAM_ROLES)[number]

/** Roles listed on the Team page (admins included, clients never). */
export const LISTED_ROLES = ['admin', 'staff', 'sales'] as const
export type ListedRole = (typeof LISTED_ROLES)[number]

export const MIN_PASSWORD_LENGTH = 8
const MAX_PASSWORD_LENGTH = 72 // bcrypt ignores anything past 72 bytes
const MAX_NAME_LENGTH = 120

export interface NewAccount {
  fullName: string
  email: string
  password: string
  role: TeamRole
}

export interface TeamMember {
  id: string
  fullName: string | null
  email: string | null
  role: ListedRole
  createdAt: string | null
  /** true = signed out for good (banned in Supabase Auth); null = could not tell. */
  locked: boolean | null
}

export const TEAM_MESSAGES = {
  name: 'Enter a name.',
  email: 'Enter a valid email.',
  password: `Use a password of ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`,
  role: 'Pick a role.',
  notSetUp: "Account creation isn't set up on this server.",
  exists: 'An account with this email already exists.',
  weakPassword: 'This password is too weak. Use a longer one with letters and numbers.',
  failed: "Couldn't create the account. Try again.",
  unknown: 'Unknown account.',
  protectedAccount: 'Only staff and sales accounts can be changed here.',
  updateFailed: "Couldn't update the account. Try again.",
} as const

/** Supabase ban length for a locked account (about 100 years); 'none' lifts it. */
export const LOCK_DURATION = '876000h'

/** True while Supabase Auth's banned_until lies in the future. */
export function isLocked(bannedUntil: string | null | undefined, now: Date = new Date()): boolean {
  if (!bannedUntil) return false
  const until = Date.parse(bannedUntil)
  return Number.isFinite(until) && until > now.getTime()
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const text = (form: FormData, key: string) => {
  const value = form.get(key)
  return typeof value === 'string' ? value : ''
}

export function isTeamRole(value: unknown): value is TeamRole {
  return typeof value === 'string' && (TEAM_ROLES as readonly string[]).includes(value)
}

function checkPassword(password: string): Result<string> {
  return password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH
    ? { ok: false, error: TEAM_MESSAGES.password }
    : { ok: true, value: password }
}

/** The New password form: the password, exactly as typed. */
export function parseNewPassword(form: FormData): Result<string> {
  return checkPassword(text(form, 'password'))
}

/** Checks the Create account form. The password is kept exactly as typed. */
export function parseNewAccount(form: FormData): Result<NewAccount> {
  const fullName = text(form, 'fullName').trim().replace(/\s+/g, ' ')
  const email = text(form, 'email').trim().toLowerCase()
  const password = text(form, 'password')
  const role = text(form, 'role')

  if (!fullName || fullName.length > MAX_NAME_LENGTH) return { ok: false, error: TEAM_MESSAGES.name }
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, error: TEAM_MESSAGES.email }
  if (!checkPassword(password).ok) return { ok: false, error: TEAM_MESSAGES.password }
  if (!isTeamRole(role)) return { ok: false, error: TEAM_MESSAGES.role }
  return { ok: true, value: { fullName, email, password, role } }
}
