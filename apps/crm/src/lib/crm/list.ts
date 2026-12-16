// apps/crm/src/lib/crm/list.ts
import { followUpStatus } from '@/lib/followup/status'
import { normalizePhone } from './phone'
import { isSource, isStage, type Source, type Stage } from './stages'
import type { Prospect } from './types'

/** Only keys and uuids: these travel in the URL. Search text never does. */
export type ListFilters = {
  stage: Stage | null
  owner: 'me' | 'none' | string | null
  color: 'red' | 'yellow' | 'ok' | null
  source: Source | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined)

export function parseListFilters(sp: Record<string, string | string[] | undefined>): ListFilters {
  const owner = one(sp.owner)
  const color = one(sp.color)
  return {
    stage: isStage(one(sp.stage)) ? (one(sp.stage) as Stage) : null,
    owner: owner === 'me' || owner === 'none' || (owner && UUID.test(owner)) ? owner : null,
    color: color === 'red' || color === 'yellow' || color === 'ok' ? color : null,
    source: isSource(one(sp.source)) ? (one(sp.source) as Source) : null,
  }
}

/** Lowercase, no Vietnamese accents (đ → d), single spaces. */
function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function filterProspects(rows: Prospect[], f: ListFilters, now: Date, meId: string | null, tz?: string): Prospect[] {
  return rows.filter((p) => {
    if (f.stage && p.stage !== f.stage) return false
    if (f.source && p.source !== f.source) return false
    if (f.owner === 'me' && p.owner_id !== meId) return false
    if (f.owner === 'none' && p.owner_id !== null) return false
    if (f.owner && f.owner !== 'me' && f.owner !== 'none' && p.owner_id !== f.owner) return false
    if (f.color && followUpStatus(p, now, tz).level !== f.color) return false
    return true
  })
}

/** Runs in the browser (ProspectList); the text is never sent anywhere. */
export function searchProspects(rows: Prospect[], query: string): Prospect[] {
  const q = fold(query)
  if (!q) return rows
  const qDigits = normalizePhone(query)
  return rows.filter((p) => {
    const inName = fold(p.full_name).includes(q) || fold(p.facebook_name ?? '').includes(q)
    const inPhone = qDigits !== null && qDigits.length >= 4 && (normalizePhone(p.phone) ?? '').includes(qDigits)
    return inName || inPhone
  })
}

const RANK = { red: 0, yellow: 1, ok: 2, none: 3 } as const

export function sortByUrgency(rows: Prospect[], now: Date, tz?: string): Prospect[] {
  return rows
    .map((p) => ({ p, f: followUpStatus(p, now, tz) }))
    .sort((a, b) => RANK[a.f.level] - RANK[b.f.level] || (b.f.days ?? -1) - (a.f.days ?? -1))
    .map(({ p }) => p)
}
