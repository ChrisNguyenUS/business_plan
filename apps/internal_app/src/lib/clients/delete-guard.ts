/**
 * Why a client cannot be deleted yet, or null when it can.
 *
 * cases (primary or secondary client), jobs and eb3_cases (021, ON DELETE
 * RESTRICT) point at clients with no cascade, so the database would refuse anyway; this turns that into a message
 * an admin can act on instead of a raw foreign-key error. Owner decision
 * 2026-10-20: block, never delete cases or jobs along with the client.
 */
export function clientDeleteBlocker(counts: { cases: number; jobs: number; eb3Cases?: number }): string | null {
  const eb3 = counts.eb3Cases ?? 0
  const parts: string[] = []
  if (counts.cases > 0) parts.push(`${counts.cases} ${counts.cases === 1 ? 'case' : 'cases'}`)
  if (counts.jobs > 0) parts.push(`${counts.jobs} ${counts.jobs === 1 ? 'job' : 'jobs'}`)
  if (eb3 > 0) parts.push(`${eb3} EB-3 ${eb3 === 1 ? 'case' : 'cases'}`)
  if (parts.length === 0) return null
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  const single = counts.cases + counts.jobs + eb3 === 1
  return `This client still has ${list}. Delete ${single ? 'it' : 'them'} first.`
}
