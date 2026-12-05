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
