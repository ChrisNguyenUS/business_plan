import type { Stage } from '@/lib/crm/stages'
import { formatDate, formatTime, zoneDay } from '@/lib/crm/tz'

/** Calendar days (in `tz`, default Chicago) since the last call; null when staff never called. Works for every stage. */
export function daysSinceContact(lastCalledAt: string | null, now: Date, tz = 'America/Chicago'): number | null {
  if (lastCalledAt === null) return null
  return Math.max(0, zoneDay(now, tz) - zoneDay(new Date(lastCalledAt), tz))
}

/**
 * "Lần liên hệ cuối" = the last time staff called the customer, answered or not (crm_prospects.last_called_at, 057).
 * Lead temperature counts the days since that call. Chat, Zalo, in-person records, edits, notes, stage changes and future follow-ups never move it, so a booked call does not warm a cold lead.
 * 0–3 active · 4–7 attention · 8–10 cooling · over 10 cold · never = no call yet.
 */
export type Temperature = 'active' | 'attention' | 'cooling' | 'cold' | 'never'
export const COLD_AFTER_DAYS = 10

export function temperatureOf(days: number | null): Temperature {
  if (days === null) return 'never'
  if (days <= 3) return 'active'
  if (days <= 7) return 'attention'
  if (days <= COLD_AFTER_DAYS) return 'cooling'
  return 'cold'
}

export type LastContact = { days: number | null; temperature: Temperature; relative: string; exact: string | null }

/** "Hôm nay" · "Hôm qua" · "10 ngày trước" · "Chưa liên hệ", plus "14/12/2026 10:30" in the viewer's zone. */
export function lastContactView(lastCalledAt: string | null, now: Date, tz: string): LastContact {
  const days = daysSinceContact(lastCalledAt, now, tz)
  const relative = days === null ? 'Chưa liên hệ' : days === 0 ? 'Hôm nay' : days === 1 ? 'Hôm qua' : `${days} ngày trước`
  const exact = lastCalledAt === null ? null : `${formatDate(lastCalledAt, tz)} ${formatTime(lastCalledAt, tz)}`
  return { days, temperature: temperatureOf(days), relative, exact }
}

/** "Lead nguội": an open lead (not signed / lost) whose last call is more than 10 days old. Never-contacted leads are counted apart. */
export function isColdLead(p: { stage: Stage; last_called_at: string | null }, now: Date, tz: string): boolean {
  if (p.stage === 'signed' || p.stage === 'lost') return false
  return temperatureOf(daysSinceContact(p.last_called_at, now, tz)) === 'cold'
}

/** Oldest contact first; never-contacted customers before everyone else (they have waited longest). */
export function byOldestContact(a: { last_called_at: string | null }, b: { last_called_at: string | null }): number {
  if (a.last_called_at === b.last_called_at) return 0
  if (a.last_called_at === null) return -1
  if (b.last_called_at === null) return 1
  return new Date(a.last_called_at).getTime() - new Date(b.last_called_at).getTime()
}

/** Most recent contact first (today on top); never-contacted customers last. */
export function byNewestContact(a: { last_called_at: string | null }, b: { last_called_at: string | null }): number {
  if (a.last_called_at === b.last_called_at) return 0
  if (a.last_called_at === null) return 1
  if (b.last_called_at === null) return -1
  return new Date(b.last_called_at).getTime() - new Date(a.last_called_at).getTime()
}
