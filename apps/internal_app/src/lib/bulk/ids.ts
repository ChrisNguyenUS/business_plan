import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'

export const BULK_LIMIT = 200

/** The ids a bulk action got from the browser: uuids only, no repeats, 1–200. */
export function parseIds(input: unknown): Result<string[]> {
  if (!Array.isArray(input) || !input.every(isUuid)) return { ok: false, error: 'Unknown rows.' }
  const ids = [...new Set(input)]
  if (ids.length === 0) return { ok: false, error: 'Select at least one row.' }
  if (ids.length > BULK_LIMIT) return { ok: false, error: `Select at most ${BULK_LIMIT} rows at a time.` }
  return { ok: true, value: ids }
}
