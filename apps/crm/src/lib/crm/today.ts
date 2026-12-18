// apps/crm/src/lib/crm/today.ts
import { followUpStatus, type FollowUp } from '@/lib/followup/status'
import type { FollowUpTask, Prospect } from './types'
import { toListProspect, type ListProspect } from './list'

export type TodayKpis = { needsAction: number; callBack: number; appointments: number; hot: number }

/** `task` = the open follow-up (041), with its time, next step and assignee. */
export type TodayRow<P = Prospect> = { prospect: P; follow: FollowUp; lastQuestion: string | null; task: FollowUpTask | null }

export type TodayOptions = { tz?: string; tasks?: Map<string, FollowUpTask> }
export type TodaySections<P = Prospect> = { appointments: TodayRow<P>[]; unclaimed: TodayRow<P>[]; overdue: TodayRow<P>[]; due: TodayRow<P>[] }

/** "Mine" = I own it, nobody owns it, or its open follow-up is assigned to me. */
export function buildToday(prospects: Prospect[], lastQuestions: Map<string, string>, now: Date, mineOnly: string | null, opts: TodayOptions = {}): TodaySections {
  const tasks = opts.tasks ?? new Map<string, FollowUpTask>()
  const rows: TodayRow[] = prospects
    .filter((p) => p.stage !== 'signed' && p.stage !== 'lost')
    .filter((p) => mineOnly === null || p.owner_id === mineOnly || p.owner_id === null || tasks.get(p.id)?.assigned_to === mineOnly)
    .map((p) => ({ prospect: p, follow: followUpStatus(p, now, opts.tz), lastQuestion: lastQuestions.get(p.id) ?? null, task: tasks.get(p.id) ?? null }))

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
  // Timed follow-ups by due time (most late / soonest first), then the rest oldest-contact first.
  const byTime = (a: TodayRow, b: TodayRow) =>
    a.task && b.task ? a.task.due_at.localeCompare(b.task.due_at) : a.task ? -1 : b.task ? 1 : oldestFirst(a, b)
  const overdue = rest.filter((r) => r.follow.level === 'red').sort(byTime)
  const due = rest.filter((r) => r.follow.level === 'yellow').sort(byTime)

  return { appointments, unclaimed, overdue, due }
}

/** The same sections with only the list columns, for the browser (see LIST_PROSPECT_KEYS). */
export function toListSections(s: TodaySections): TodaySections<ListProspect> {
  const rows = (rs: TodayRow[]) => rs.map((r) => ({ ...r, prospect: toListProspect(r.prospect) }))
  return { appointments: rows(s.appointments), unclaimed: rows(s.unclaimed), overdue: rows(s.overdue), due: rows(s.due) }
}

/**
 * The four KPI cards, from data already loaded (no extra query).
 * needsAction = everyone in the queue; callBack and appointments are parts of it; `hot` = open hot prospects in the same scope.
 */
export function todayKpis(s: TodaySections, prospects: Prospect[], mineOnly: string | null): TodayKpis {
  // `hot` uses owner only: a hot prospect is someone's, follow-up assignee aside.
  const queue = [...s.appointments, ...s.unclaimed, ...s.overdue, ...s.due]
  return {
    needsAction: queue.length, // = the four tab counts added up; the tabs never share a prospect
    callBack: queue.filter((r) => r.follow.reason === 'follow_up_today' || r.follow.reason === 'follow_up_overdue').length,
    appointments: s.appointments.length,
    hot: prospects.filter((p) => p.stage === 'hot' && (mineOnly === null || p.owner_id === mineOnly || p.owner_id === null)).length,
  }
}
