// apps/crm/src/lib/crm/today.ts
import { followUpStatus, type FollowUp } from '@/lib/followup/status'
import type { Prospect } from './types'

export type TodayKpis = { needsAction: number; callBack: number; appointments: number; hot: number }

export type TodayRow = { prospect: Prospect; follow: FollowUp; lastQuestion: string | null }
export type TodaySections = { appointments: TodayRow[]; unclaimed: TodayRow[]; overdue: TodayRow[]; due: TodayRow[] }

export function buildToday(prospects: Prospect[], lastQuestions: Map<string, string>, now: Date, mineOnly: string | null): TodaySections {
  const rows: TodayRow[] = prospects
    .filter((p) => p.stage !== 'signed' && p.stage !== 'lost')
    .filter((p) => mineOnly === null || p.owner_id === mineOnly || p.owner_id === null)
    .map((p) => ({ prospect: p, follow: followUpStatus(p, now), lastQuestion: lastQuestions.get(p.id) ?? null }))

  const appointments = rows
    .filter((r) => r.follow.reason === 'appointment_today')
    .sort((a, b) => (a.prospect.appointment_at ?? '').localeCompare(b.prospect.appointment_at ?? ''))
  const taken = new Set(appointments.map((r) => r.prospect.id))

  const unclaimed = rows
    .filter((r) => !taken.has(r.prospect.id) && r.prospect.owner_id === null)
    .sort((a, b) => a.prospect.created_at.localeCompare(b.prospect.created_at))
  for (const r of unclaimed) taken.add(r.prospect.id)

  const oldestFirst = (a: TodayRow, b: TodayRow) => (b.follow.days ?? 0) - (a.follow.days ?? 0)
  const rest = rows.filter((r) => !taken.has(r.prospect.id))
  const overdue = rest.filter((r) => r.follow.level === 'red').sort(oldestFirst)
  const due = rest.filter((r) => r.follow.level === 'yellow').sort(oldestFirst)

  return { appointments, unclaimed, overdue, due }
}

/** The four KPI cards, from data already loaded (no extra query). `hot` = open hot prospects in the same scope as the queue. */
export function todayKpis(s: TodaySections, prospects: Prospect[], mineOnly: string | null): TodayKpis {
  const queue = [...s.appointments, ...s.unclaimed, ...s.overdue, ...s.due]
  return {
    needsAction: s.overdue.length + s.due.length + s.unclaimed.length,
    callBack: queue.filter((r) => r.follow.reason === 'follow_up_today' || r.follow.reason === 'follow_up_overdue').length,
    appointments: s.appointments.length,
    hot: prospects.filter((p) => p.stage === 'hot' && (mineOnly === null || p.owner_id === mineOnly || p.owner_id === null)).length,
  }
}
