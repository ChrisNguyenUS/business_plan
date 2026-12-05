import { isUuid } from '@/lib/jobs/validation'
import { PEEK_KINDS, type Peek } from '@/lib/peek/param'

// Recent records live in this browser only (localStorage), as {kind, id, label}.
export const RECENT_KEY = 'mos.recent'
export const RECENT_LIMIT = 5

export interface RecentItem extends Peek {
  label: string
}

function isRecentItem(value: unknown): value is RecentItem {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    (PEEK_KINDS as readonly unknown[]).includes(v.kind) &&
    isUuid(v.id) &&
    typeof v.label === 'string' &&
    v.label.length > 0 &&
    v.label.length <= 200
  )
}

export function readRecent(store: Pick<Storage, 'getItem'>): RecentItem[] {
  try {
    const parsed: unknown = JSON.parse(store.getItem(RECENT_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(isRecentItem)
      .map(({ kind, id, label }) => ({ kind, id, label }))
      .slice(0, RECENT_LIMIT)
  } catch {
    return []
  }
}

export function pushRecent(store: Pick<Storage, 'getItem' | 'setItem'>, item: RecentItem): RecentItem[] {
  const next = [item, ...readRecent(store).filter((r) => !(r.kind === item.kind && r.id === item.id))].slice(0, RECENT_LIMIT)
  try {
    store.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // Private mode or a full quota: Recent is a convenience, never an error.
  }
  return next
}
