import type { Stage } from '@/lib/crm/stages'
import { formatDate, formatTime, zoneDay } from '@/lib/crm/tz'

export type ContactTimes = {
  last_contacted_at: string | null // talked (any channel), or a staff reply in the inbox
  last_attempt_at: string | null // newest logged call / message / meeting, answered or not
  last_inbound_at: string | null // newest message from the customer in the inbox
}

/**
 * "Lần liên hệ cuối" (owner rule 2026-12-23): the newest of an inbox message, from the customer or from staff,
 * and a contact staff logged, even when the customer did not pick up. Bot messages alone never count.
 */
export function lastContactAt(p: ContactTimes): string | null {
  let newest: string | null = null
  for (const at of [p.last_contacted_at, p.last_attempt_at, p.last_inbound_at]) {
    if (at !== null && (newest === null || new Date(at).getTime() > new Date(newest).getTime())) newest = at
  }
  return newest
}

/** Calendar days (in `tz`, default Chicago) since the last contact (lastContactAt); null when there was none. Works for every stage. */
export function daysSinceContact(contactAt: string | null, now: Date, tz = 'America/Chicago'): number | null {
  if (contactAt === null) return null
  return Math.max(0, zoneDay(now, tz) - zoneDay(new Date(contactAt), tz))
}

/**
 * Lead temperature: days since the last contact (lastContactAt).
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
export function lastContactView(contactAt: string | null, now: Date, tz: string): LastContact {
  const days = daysSinceContact(contactAt, now, tz)
  const relative = days === null ? 'Chưa liên hệ' : days === 0 ? 'Hôm nay' : days === 1 ? 'Hôm qua' : `${days} ngày trước`
  const exact = contactAt === null ? null : `${formatDate(contactAt, tz)} ${formatTime(contactAt, tz)}`
  return { days, temperature: temperatureOf(days), relative, exact }
}

/** "Lead nguội": an open lead (not signed / lost) whose last contact is more than 10 days old. Never-contacted leads are counted apart. */
export function isColdLead(p: { stage: Stage } & ContactTimes, now: Date, tz: string): boolean {
  if (p.stage === 'signed' || p.stage === 'lost') return false
  return temperatureOf(daysSinceContact(lastContactAt(p), now, tz)) === 'cold'
}

/** Oldest contact first; never-contacted customers before everyone else (they have waited longest). */
export function byOldestContact(a: ContactTimes, b: ContactTimes): number {
  const [x, y] = [lastContactAt(a), lastContactAt(b)]
  if (x === y) return 0
  if (x === null) return -1
  if (y === null) return 1
  return new Date(x).getTime() - new Date(y).getTime()
}

/** Most recent contact first (today on top); never-contacted customers last. */
export function byNewestContact(a: ContactTimes, b: ContactTimes): number {
  const [x, y] = [lastContactAt(a), lastContactAt(b)]
  if (x === y) return 0
  if (x === null) return 1
  if (y === null) return -1
  return new Date(y).getTime() - new Date(x).getTime()
}
