import type { Stage } from '@/lib/crm/stages'
import { formatDate, formatTime, zoneDay } from '@/lib/crm/tz'

/** Calendar days (in `tz`, default Chicago) since the last real conversation; null when there never was one. Works for every stage. */
export function daysSinceContact(lastContactedAt: string | null, now: Date, tz = 'America/Chicago'): number | null {
  if (lastContactedAt === null) return null
  return Math.max(0, zoneDay(now, tz) - zoneDay(new Date(lastContactedAt), tz))
}

/**
 * Lead temperature from the days since the last completed contact (crm_prospects.last_contacted_at:
 * a logged call / message / meeting that reached the customer, or a staff reply in chat, 041 + 047).
 * Edits, notes, stage changes and future follow-ups never move it, so a booked call does not warm a cold lead.
 * 0–3 active · 4–7 attention · 8–10 cooling · over 10 cold · never = no contact yet.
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
export function lastContactView(lastContactedAt: string | null, now: Date, tz: string): LastContact {
  const days = daysSinceContact(lastContactedAt, now, tz)
  const relative = days === null ? 'Chưa liên hệ' : days === 0 ? 'Hôm nay' : days === 1 ? 'Hôm qua' : `${days} ngày trước`
  const exact = lastContactedAt === null ? null : `${formatDate(lastContactedAt, tz)} ${formatTime(lastContactedAt, tz)}`
  return { days, temperature: temperatureOf(days), relative, exact }
}

/** "Lead nguội": an open lead (not signed / lost) whose last completed contact is more than 10 days old. Never-contacted leads are counted apart. */
export function isColdLead(p: { stage: Stage; last_contacted_at: string | null }, now: Date, tz: string): boolean {
  if (p.stage === 'signed' || p.stage === 'lost') return false
  return temperatureOf(daysSinceContact(p.last_contacted_at, now, tz)) === 'cold'
}

/** Oldest contact first; never-contacted customers before everyone else (they have waited longest). */
export function byOldestContact(a: { last_contacted_at: string | null }, b: { last_contacted_at: string | null }): number {
  if (a.last_contacted_at === b.last_contacted_at) return 0
  if (a.last_contacted_at === null) return -1
  if (b.last_contacted_at === null) return 1
  return new Date(a.last_contacted_at).getTime() - new Date(b.last_contacted_at).getTime()
}

/** Most recent contact first (today on top); never-contacted customers last. */
export function byNewestContact(a: { last_contacted_at: string | null }, b: { last_contacted_at: string | null }): number {
  if (a.last_contacted_at === b.last_contacted_at) return 0
  if (a.last_contacted_at === null) return 1
  if (b.last_contacted_at === null) return -1
  return new Date(b.last_contacted_at).getTime() - new Date(a.last_contacted_at).getTime()
}
