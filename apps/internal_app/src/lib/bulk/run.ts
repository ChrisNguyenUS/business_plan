import type { Result } from '@/lib/jobs/types'

export interface BulkSkip {
  id: string
  reason: string
}

export interface BulkOutcome {
  done: string[]
  skipped: BulkSkip[]
  /** Something the person should know about rows that were done, e.g. an email that failed. */
  notice?: string
}

/**
 * Runs fn for each id, one at a time and in order (predictable RLS checks and
 * email volume). A row that fails or throws is skipped with its reason; the
 * rest still run (owner decision 2026-12-04: partial success).
 */
export async function runEach(
  ids: readonly string[],
  fn: (id: string) => Promise<Result<unknown>>
): Promise<BulkOutcome> {
  const outcome: BulkOutcome = { done: [], skipped: [] }
  for (const id of ids) {
    try {
      const result = await fn(id)
      if (result.ok) outcome.done.push(id)
      else outcome.skipped.push({ id, reason: result.error })
    } catch (err) {
      outcome.skipped.push({ id, reason: err instanceof Error ? err.message : 'Something went wrong.' })
    }
  }
  return outcome
}

/** "Deleted 8" or "Deleted 8 · Skipped 2". */
export function describeOutcome(verb: string, outcome: BulkOutcome): string {
  const main = `${verb} ${outcome.done.length}`
  return outcome.skipped.length ? `${main} · Skipped ${outcome.skipped.length}` : main
}
