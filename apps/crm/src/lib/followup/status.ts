// apps/crm/src/lib/followup/status.ts
import type { Stage } from '@/lib/crm/stages'
import { THRESHOLDS } from './thresholds'

export type FollowLevel = 'none' | 'ok' | 'yellow' | 'red'
export type FollowReason =
  | 'closed' | 'appointment_today' | 'appointment_overdue'
  | 'follow_up_today' | 'follow_up_overdue' | 'scheduled' | 'stale' | 'fresh'
export type FollowUp = { level: FollowLevel; days: number | null; reason: FollowReason }
export type FollowUpInput = {
  stage: Stage
  last_contacted_at: string | null
  created_at: string
  appointment_at: string | null
  next_follow_up_on: string | null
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

export function followUpStatus(p: FollowUpInput, now: Date): FollowUp {
  if (p.stage === 'signed' || p.stage === 'lost') return { level: 'none', days: null, reason: 'closed' }

  const today = chicagoDay(now)
  const since = p.last_contacted_at ?? p.created_at
  const days = Math.max(0, today - chicagoDay(new Date(since)))

  if (p.stage === 'appointment' && p.appointment_at) {
    const appt = new Date(p.appointment_at)
    const apptDay = chicagoDay(appt)
    if (apptDay > today) return { level: 'ok', days, reason: 'fresh' }
    if (apptDay === today) return { level: 'yellow', days, reason: 'appointment_today' }
    const talkedAfter = p.last_contacted_at !== null && new Date(p.last_contacted_at) >= appt
    if (!talkedAfter) return { level: 'red', days, reason: 'appointment_overdue' }
  }

  if (p.next_follow_up_on) {
    const due = dayOfDate(p.next_follow_up_on)
    if (due > today) return { level: 'ok', days, reason: 'scheduled' }
    if (due === today) return { level: 'yellow', days, reason: 'follow_up_today' }
    return { level: 'red', days, reason: 'follow_up_overdue' }
  }

  const t = THRESHOLDS[p.stage]
  if (days >= t.red) return { level: 'red', days, reason: 'stale' }
  if (days >= t.yellow) return { level: 'yellow', days, reason: 'stale' }
  return { level: 'ok', days, reason: 'fresh' }
}
