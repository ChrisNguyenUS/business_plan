// apps/crm/src/lib/crm/team.ts
// How a staff member's name is shown everywhere. Never a UUID: an account
// without a name shows its role instead.
import type { TeamMember } from './types'
import { vi } from '@/i18n/vi'

export function memberLabel(m: Pick<TeamMember, 'full_name' | 'role'> | null | undefined): string {
  if (!m) return vi.team.unknown
  const name = m.full_name?.trim()
  if (name) return name
  return m.role === 'admin' ? vi.nav.roleAdmin : vi.team.unnamedSales
}

/** id → shown name, for tables. */
export function teamNames(team: TeamMember[]): Record<string, string> {
  return Object.fromEntries(team.map((m) => [m.id, memberLabel(m)]))
}

/** Shown name of an id, or null when nobody is assigned. */
export function nameOf(names: Record<string, string>, id: string | null): string | null {
  if (!id) return null
  return names[id] ?? vi.team.unknown
}
