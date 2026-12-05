export const MIN_TERM = 2
export const MAX_TERM = 100

// `,` `(` `)` split or group a PostgREST `or()` filter, `%` `*` are wildcards,
// `\` and `"` quote. None of them is useful in a name, email or receipt number.
const RESERVED = /[,()%*\\"]/g

/** The text a search may send to the database: safe characters, single spaces, at most 100. */
export function cleanSearchTerm(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw.replace(RESERVED, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TERM).trim()
}

const NAME_COLUMNS = ['last_name', 'first_name', 'middle_name']

/**
 * "john doe", "Doe John" or "Nguyen Van An": every word must appear in some
 * name column, in any order. Null for a one-word term (the plain filters cover it).
 */
function everyWord(term: string, columns: string[]): string | null {
  const words = term.split(' ').filter(Boolean)
  if (words.length < 2) return null
  const each = words.map((word) =>
    columns.length === 1 ? `${columns[0]}.ilike.%${word}%` : `or(${columns.map((c) => `${c}.ilike.%${word}%`).join(',')})`
  )
  return `and(${each.join(',')})`
}

/** The or() filter for finding clients by name. `term` must already be cleaned. */
export function clientNameFilter(term: string): string {
  const parts = [`last_name.ilike.%${term}%`, `first_name.ilike.%${term}%`]
  const full = everyWord(term, NAME_COLUMNS)
  if (full) parts.push(full)
  return parts.join(',')
}

/**
 * The PostgREST or() filter for a client search. `term` must already be
 * cleaned. "A123456038" also matches an A-Number saved as "123456038", and a
 * full name matches whatever order its words are in.
 */
export function clientSearchFilter(term: string): string {
  const like = `%${term}%`
  const parts = [
    `last_name.ilike.${like}`,
    `first_name.ilike.${like}`,
    `a_number.ilike.${like}`,
    `phone.ilike.${like}`,
    `email.ilike.${like}`,
  ]
  const digits = /^a(\d{6,})$/i.exec(term)?.[1]
  if (digits) parts.push(`a_number.ilike.%${digits}%`)
  const full = everyWord(term, NAME_COLUMNS)
  if (full) parts.push(full)
  return parts.join(',')
}

/** The or() filter for a lead search: name or email, and a full name in any order. */
export function leadSearchFilter(term: string): string {
  const parts = [`full_name.ilike.%${term}%`, `email.ilike.%${term}%`]
  const full = everyWord(term, ['full_name'])
  if (full) parts.push(full)
  return parts.join(',')
}
