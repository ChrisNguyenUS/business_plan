type Person = { first_name: string | null; last_name: string | null } | null | undefined

/**
 * "Last, First", the way every list in the app names a client. Used for every
 * Cmd+K label (search, panel, detail page) so one record keeps one name.
 */
export function personName(person: Person): string {
  const parts = [person?.last_name?.trim(), person?.first_name?.trim()].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : 'Unknown client'
}

/** "n400" → "N400", "i130_i485" → "I130 I485". */
export function caseTypeLabel(type: string | null | undefined): string {
  return type ? type.replace(/_/g, ' ').toUpperCase() : 'Case'
}
