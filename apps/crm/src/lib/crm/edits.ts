// apps/crm/src/lib/crm/edits.ts
// Readable lines for one crm_prospect_edits row (045). Pure.
import { isResidence, isSource } from './stages'
import type { ChildEntry, ProspectEdit, ProspectSection } from './types'
import { vi } from '@/i18n/vi'

const SECTION_OF: Record<string, ProspectSection> = {
  full_name: 'contact', phone: 'contact', email: 'contact', facebook_name: 'contact', facebook_url: 'contact',
  source: 'source', source_detail: 'source',
  birth_year: 'family', residence: 'family', city: 'family', state_region: 'family', has_spouse: 'family', children: 'family',
}

/** "2007-01-31" → "31/01/2007". */
export function formatDob(s: string): string {
  const [y, m, d] = s.split('-')
  return `${d}/${m}/${y}`
}

function childLabel(c: ChildEntry, i: number): string {
  const who = c.name ?? vi.inline.child(i + 1)
  if (c.dob) return `${who} (${formatDob(c.dob)})`
  return c.age === null ? who : `${who} (${vi.inline.ageYears(c.age)})`
}

export function formatEditValue(field: string, value: unknown): string {
  if (field === 'children') {
    const list = Array.isArray(value) ? (value as ChildEntry[]) : []
    return list.length ? list.map(childLabel).join(', ') : vi.edits.noChildren
  }
  if (value === null || value === undefined || value === '') return vi.edits.blank
  if (field === 'has_spouse') return value ? vi.inline.yes : vi.inline.no
  if (field === 'source' && typeof value === 'string' && isSource(value)) return vi.source[value]
  if (field === 'residence' && typeof value === 'string' && isResidence(value)) return vi.residence[value]
  return String(value)
}

export type EditLine = { field: string; label: string; from: string; to: string }

export function editLines(edit: ProspectEdit): EditLine[] {
  return edit.changes.map((c) => ({
    field: c.field,
    label: vi.edits.fields[c.field] ?? c.field,
    from: formatEditValue(c.field, c.from),
    to: formatEditValue(c.field, c.to),
  }))
}

/** The card the change was made on, when all fields belong to one (always, from the page). */
export function editSection(edit: ProspectEdit): ProspectSection | null {
  const sections = new Set(edit.changes.map((c) => SECTION_OF[c.field]))
  return sections.size === 1 ? [...sections][0] ?? null : null
}
