import { chicagoDay } from '@/lib/followup/status'

/** Chicago calendar days since the last real conversation; null when there never was one. Works for every stage. */
export function daysSinceContact(lastContactedAt: string | null, now: Date): number | null {
  if (lastContactedAt === null) return null
  return Math.max(0, chicagoDay(now) - chicagoDay(new Date(lastContactedAt)))
}
