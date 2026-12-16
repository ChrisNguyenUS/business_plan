import { zoneDay } from '@/lib/crm/tz'

/** Calendar days (in `tz`, default Chicago) since the last real conversation; null when there never was one. Works for every stage. */
export function daysSinceContact(lastContactedAt: string | null, now: Date, tz = 'America/Chicago'): number | null {
  if (lastContactedAt === null) return null
  return Math.max(0, zoneDay(now, tz) - zoneDay(new Date(lastContactedAt), tz))
}
