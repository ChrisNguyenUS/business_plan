import { PICKABLE_SOURCES, isService, isSource, type Service, type Source } from './stages'
import type { Result } from './types'
import { isUuid } from './validate'
import { vi } from '@/i18n/vi'

/** What an admin can change on many customers at once. Stage is left out: it needs a reason, a date or the convert step per customer. */
export const BULK_FIELDS = ['owner_id', 'source', 'service'] as const
export type BulkField = (typeof BULK_FIELDS)[number]
export type BulkPatch = { owner_id: string | null } | { source: Source } | { service: Service }

/** Customers per save. */
export const BULK_LIMIT = 500

/** The ids the browser sent: uuids only, no repeats, 1 to BULK_LIMIT. */
export function parseBulkIds(input: unknown): Result<string[]> {
  if (!Array.isArray(input) || !input.every((x) => typeof x === 'string' && isUuid(x))) return { ok: false, error: vi.errors.invalid }
  const ids = [...new Set(input as string[])]
  if (ids.length === 0) return { ok: false, error: vi.bulk.pickSome }
  if (ids.length > BULK_LIMIT) return { ok: false, error: vi.bulk.tooMany(BULK_LIMIT) }
  return { ok: true, value: ids }
}

/** `value` '' on owner_id = nobody ("Chưa phân công"). */
export function parseBulkChange(field: unknown, value: unknown): Result<BulkPatch> {
  if (typeof value === 'string') {
    if (field === 'owner_id' && (value === '' || isUuid(value))) return { ok: true, value: { owner_id: value || null } }
    if (field === 'source' && isSource(value) && (PICKABLE_SOURCES as readonly string[]).includes(value)) return { ok: true, value: { source: value } }
    if (field === 'service' && isService(value)) return { ok: true, value: { service: value } }
  }
  return { ok: false, error: vi.errors.invalid }
}

