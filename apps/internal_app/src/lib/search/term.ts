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

/**
 * The PostgREST or() filter for a client search. `term` must already be
 * cleaned. "A123456038" also matches an A-Number saved as "123456038".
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
  return parts.join(',')
}
