// apps/crm/src/lib/crm/list.ts
import { isFollowFilter, type FollowCategory, type FollowFilter } from '@/lib/followup/view'
import { normalizePhone } from './phone'
import { isoToDay, zoneDay } from './tz'
import { isSource, isStage, type Source, type Stage } from './stages'
import type { Prospect } from './types'

/** Only keys and uuids: these travel in the URL. Search text never does. */
export type ListFilters = {
  stage: Stage | null
  owner: 'me' | 'none' | string | null
  /** Follow-up status chip. Applied in the browser, next to the counts (filterByFollow). */
  follow: FollowFilter | null
  source: Source | null
  /** Created between these calendar days (inclusive, viewer zone): links from "Tổng quan". */
  created: { from: string; to: string } | null
}

// Links from before the status chips (?color=red) still land on the matching chip.
const LEGACY_COLOR: Record<string, FollowFilter> = { red: 'overdue', yellow: 'today' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined)

/**
 * The columns the list screens (Danh sách, Hôm nay) send to the browser. Notes,
 * family, lost note and conversion ids stay on the server: they are not shown
 * there, and up to LIST_CAP customers travel in one page.
 */
export const LIST_PROSPECT_KEYS = [
  'id', 'full_name', 'phone', 'email', 'facebook_name', 'facebook_url', 'source', 'stage', 'appointment_at', 'lost_reason',
  'owner_id', 'next_follow_up_on', 'next_follow_up_at', 'last_contacted_at', 'last_attempt_at', 'last_inbound_at', 'stage_changed_at', 'created_at',
] as const satisfies readonly (keyof Prospect)[]

export type ListProspect = Pick<Prospect, (typeof LIST_PROSPECT_KEYS)[number]>

export function toListProspect(p: Prospect): ListProspect {
  const out: Record<string, unknown> = {}
  for (const k of LIST_PROSPECT_KEYS) if (k in p) out[k] = p[k]
  return out as ListProspect
}

export function parseListFilters(sp: Record<string, string | string[] | undefined>): ListFilters {
  const owner = one(sp.owner)
  const follow = one(sp.follow) ?? LEGACY_COLOR[one(sp.color) ?? '']
  return {
    stage: isStage(one(sp.stage)) ? (one(sp.stage) as Stage) : null,
    owner: owner === 'me' || owner === 'none' || (owner && UUID.test(owner)) ? owner : null,
    follow: isFollowFilter(follow) ? follow : null,
    source: isSource(one(sp.source)) ? (one(sp.source) as Source) : null,
    created: createdRange(one(sp.from), one(sp.to)),
  }
}

function createdRange(from: string | undefined, to: string | undefined): ListFilters['created'] {
  const f = isoToDay(from ?? '')
  const t = isoToDay(to ?? '')
  return f !== null && t !== null && f <= t ? { from: from!, to: to! } : null
}

/** Lowercase, no Vietnamese accents (đ → d), single spaces. */
function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Stage, source and owner. The follow-up chip is applied later, in the browser. */
export function filterProspects(rows: Prospect[], f: ListFilters, meId: string | null, tz = 'America/Chicago'): Prospect[] {
  const from = f.created ? isoToDay(f.created.from)! : null
  const to = f.created ? isoToDay(f.created.to)! : null
  return rows.filter((p) => {
    if (f.stage && p.stage !== f.stage) return false
    if (f.source && p.source !== f.source) return false
    if (f.owner === 'me' && p.owner_id !== meId) return false
    if (f.owner === 'none' && p.owner_id !== null) return false
    if (f.owner && f.owner !== 'me' && f.owner !== 'none' && p.owner_id !== f.owner) return false
    if (from !== null && to !== null) {
      const day = zoneDay(new Date(p.created_at), tz)
      if (day < from || day > to) return false
    }
    return true
  })
}

/** Runs in the browser (ProspectList); the text is never sent anywhere. */
export function searchProspects<P extends Pick<Prospect, 'full_name' | 'facebook_name' | 'email' | 'phone'>>(rows: P[], query: string): P[] {
  const q = fold(query)
  if (!q) return rows
  const qDigits = normalizePhone(query)
  return rows.filter((p) => {
    const inName = fold(p.full_name).includes(q) || fold(p.facebook_name ?? '').includes(q) || fold(p.email ?? '').includes(q)
    const inPhone = qDigits !== null && qDigits.length >= 4 && (normalizePhone(p.phone) ?? '').includes(qDigits)
    return inName || inPhone
  })
}

export type FollowCounts = Record<FollowFilter | 'all', number>

/** Chip counts; closed prospects count only in "Tất cả". */
export function countByFollow(categories: FollowCategory[]): FollowCounts {
  const c: FollowCounts = { all: categories.length, overdue: 0, today: 0, scheduled: 0, none: 0 }
  for (const k of categories) if (k !== 'closed') c[k]++
  return c
}

const RANK: Record<FollowCategory, number> = { overdue: 0, today: 1, scheduled: 2, none: 3, closed: 4 }

/** Overdue first, then due today, scheduled, nothing planned, closed; ties: longest without a talk first. */
export function sortByUrgency<T extends { category: FollowCategory; days: number | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => RANK[a.category] - RANK[b.category] || (b.days ?? -1) - (a.days ?? -1))
}

/** Page buttons: always first and last, the current page ±1, '…' for gaps. 1-based. */
export function pageItems(current: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const keep = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total))
  const out: (number | '…')[] = []
  let prev = 0
  for (const n of [...keep].sort((a, b) => a - b)) {
    if (n - prev > 1) out.push('…')
    out.push(n)
    prev = n
  }
  return out
}
