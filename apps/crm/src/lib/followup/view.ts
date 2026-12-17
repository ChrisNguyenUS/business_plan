// apps/crm/src/lib/followup/view.ts
// The ONE place that turns a prospect into a follow-up status for the screens:
// category (colour + filter) and the text shown ("Quá hạn 2 ngày", "Hôm nay 10:00").
// Built on followUpStatus, so Today's tabs, the list chips and the detail page agree.
import { formatDate, formatTime, zoneDay } from '@/lib/crm/tz'
import { chicagoDay, dayOfDate, followUpStatus, type FollowUp, type FollowUpInput } from './status'

/** overdue = red · today = yellow · scheduled = green · none = gray · closed = signed / lost. */
export type FollowCategory = 'overdue' | 'today' | 'scheduled' | 'none' | 'closed'
export const FOLLOW_CATEGORIES = ['overdue', 'today', 'scheduled', 'none'] as const
export type FollowFilter = (typeof FOLLOW_CATEGORIES)[number]

export type FollowView = {
  category: FollowCategory
  /** What the chip says; never just a colour name. */
  text: string
  /** True when the due time is a meeting (appointment), not a call-back. */
  appointment: boolean
  follow: FollowUp
}

export const isFollowFilter = (x: unknown): x is FollowFilter =>
  typeof x === 'string' && (FOLLOW_CATEGORIES as readonly string[]).includes(x)

export function categoryOf(f: FollowUp, hasDue: boolean): FollowCategory {
  if (f.reason === 'closed') return 'closed'
  if (f.level === 'red') return 'overdue'
  if (f.level === 'yellow') return 'today'
  return hasDue ? 'scheduled' : 'none'
}

type Due = { at: string; dayOnly: boolean; appointment: boolean }

/** The time this prospect is due, if any: meeting first while it is still the thing to do, then the follow-up. */
function dueOf(p: FollowUpInput, f: FollowUp, now: Date): Due | null {
  const appt = p.stage === 'appointment' && p.appointment_at ? p.appointment_at : null
  if (appt && (f.reason === 'appointment_today' || f.reason === 'appointment_overdue')) return { at: appt, dayOnly: false, appointment: true }
  if (p.next_follow_up_at) return { at: p.next_follow_up_at, dayOnly: false, appointment: false }
  if (p.next_follow_up_on) return { at: p.next_follow_up_on, dayOnly: true, appointment: false }
  if (appt && new Date(appt).getTime() > now.getTime()) return { at: appt, dayOnly: false, appointment: true }
  return null
}

export function followUpView(p: FollowUpInput, now: Date, tz: string): FollowView {
  const follow = followUpStatus(p, now, tz)
  const due = follow.reason === 'closed' ? null : dueOf(p, follow, now)
  const category = categoryOf(follow, due !== null)
  const appointment = due?.appointment ?? false

  if (category === 'closed') return { category, text: '—', appointment, follow }
  if (!due) {
    const days = follow.days ?? 0
    const text =
      category === 'overdue' ? `${days} ngày chưa liên hệ`
        : category === 'today' ? 'Nên liên hệ hôm nay'
          : 'Chưa có lịch'
    return { category, text, appointment, follow }
  }

  // Legacy date-only follow-ups are Chicago calendar dates (status.ts does the same).
  const today = due.dayOnly ? chicagoDay(now) : zoneDay(now, tz)
  const day = due.dayOnly ? dayOfDate(due.at) : zoneDay(new Date(due.at), tz)
  const time = due.dayOnly ? '' : ` ${formatTime(due.at, tz)}`
  const prefix = appointment ? 'Hẹn gặp · ' : ''
  let text: string
  if (category === 'overdue') {
    const late = Math.max(0, today - day)
    text = late === 0 ? `Quá hạn từ${time || ' hôm nay'}` : `Quá hạn ${late} ngày`
  } else if (day === today) {
    text = `Hôm nay${time}`
  } else if (day === today + 1) {
    text = `Ngày mai${time}`
  } else {
    const [y, m, d] = due.dayOnly ? due.at.split('-') : []
    text = `${due.dayOnly ? `${d}/${m}/${y}` : formatDate(due.at, tz)}${time}`
  }
  return { category, text: prefix + text, appointment, follow }
}
