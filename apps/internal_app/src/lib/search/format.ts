type Person = { first_name: string | null; last_name: string | null } | null | undefined

/** "Last, First", the way every list in the app names a client. */
export function personName(person: Person): string {
  if (!person) return 'Unknown client'
  return `${person.last_name ?? ''}, ${person.first_name ?? ''}`
}

/** "n400" → "N400", "i130_i485" → "I130 I485". */
export function caseTypeLabel(type: string | null | undefined): string {
  return type ? type.replace(/_/g, ' ').toUpperCase() : 'Case'
}
