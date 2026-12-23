// apps/crm/src/lib/followup/status.ts
import type { Stage } from '@/lib/crm/stages'
import { lastContactAt } from '@/lib/crm/last-contact'
import { zoneDay } from '@/lib/crm/tz'
import { THRESHOLDS } from './thresholds'

export type FollowLevel = 'none' | 'ok' | 'yellow' | 'red'
export type FollowReason =
  | 'closed' | 'appointment_today' | 'appointment_overdue'
  | 'follow_up_today' | 'follow_up_overdue' | 'scheduled' | 'stale' | 'fresh'
export type FollowUp = { level: FollowLevel; days: number | null; reason: FollowReason }
export type FollowUpInput = {
  stage: Stage
  last_contacted_at: string | null // really talked: closes a past appointment
  last_attempt_at: string | null
  last_inbound_at: string | null
  created_at: string
  appointment_at: string | null
  next_follow_up_on: string | null
  next_follow_up_at?: string | null // 041: exact due time of the open follow-up; wins over the date
}

const CHICAGO_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' })

/** Day number of the Chicago calendar date of `d` (days since 1970-01-01). */
export function chicagoDay(d: Date): number {
  const [y, m, day] = CHICAGO_DATE.format(d).split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, day) / 86_400_000)
}

/** Day number of a plain calendar date "YYYY-MM-DD" (already a Chicago date), same scale as chicagoDay. */
export function dayOfDate(s: string): number {
  const [y, m, day] = s.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, day) / 86_400_000)
}

/**
 * `tz` is the viewer's zone (041); days are counted on that calendar.
 * With an exact due time: past = overdue, later today = due today.
 */
export function followUpStatus(p: FollowUpInput, now: Date, tz = 'America/Chicago'): FollowUp {
  if (p.stage === 'signed' || p.stage === 'lost') return { level: 'none', days: null, reason: 'closed' }

  const today = zoneDay(now, tz)
  const since = lastContactAt(p) ?? p.created_at
  const days = Math.max(0, today - zoneDay(new Date(since), tz))

  if (p.stage === 'appointment' && p.appointment_at) {
    const appt = new Date(p.appointment_at)
    const apptDay = zoneDay(appt, tz)
    if (apptDay > today) return { level: 'ok', days, reason: 'fresh' }
    if (apptDay === today) return { level: 'yellow', days, reason: 'appointment_today' }
    const talkedAfter = p.last_contacted_at !== null && new Date(p.last_contacted_at) >= appt
    if (!talkedAfter) return { level: 'red', days, reason: 'appointment_overdue' }
  }

  if (p.next_follow_up_at) {
    const due = new Date(p.next_follow_up_at)
    if (due.getTime() <= now.getTime()) return { level: 'red', days, reason: 'follow_up_overdue' }
    if (zoneDay(due, tz) === today) return { level: 'yellow', days, reason: 'follow_up_today' }
    return { level: 'ok', days, reason: 'scheduled' }
  }

  if (p.next_follow_up_on) {
    const due = dayOfDate(p.next_follow_up_on)
    const chicagoToday = chicagoDay(now)
    if (due > chicagoToday) return { level: 'ok', days, reason: 'scheduled' }
    if (due === chicagoToday) return { level: 'yellow', days, reason: 'follow_up_today' }
    return { level: 'red', days, reason: 'follow_up_overdue' }
  }

  const t = THRESHOLDS[p.stage]
  if (days >= t.red) return { level: 'red', days, reason: 'stale' }
  if (days >= t.yellow) return { level: 'yellow', days, reason: 'stale' }
  return { level: 'ok', days, reason: 'fresh' }
}
