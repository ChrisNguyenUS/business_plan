// The office is in Texas: "today" is the Central-time day, never the UTC one.

export const TASK_TIME_ZONE = 'America/Chicago'

export type Dated = { due_on: string | null; done_at: string | null }

export interface TaskGroups<T> {
  overdue: T[]
  today: T[]
  upcoming: T[]
  later: T[]
  noDate: T[]
}

/** YYYY-MM-DD of `now` in Texas (en-CA formats dates as YYYY-MM-DD). */
export function todayInTexas(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TASK_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

export function dueTone(due: string | null, today: string): 'overdue' | 'today' | null {
  if (!due) return null
  if (due < today) return 'overdue'
  return due === today ? 'today' : null
}

/** Open first by due date (no date last), then done. Stable for equal keys. */
export function sortTasks<T extends Dated>(tasks: T[]): T[] {
  const key = (task: T) => `${task.done_at ? 1 : 0}|${task.due_on ?? '9999-99-99'}`
  return [...tasks].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
}

/** Open tasks only; "upcoming" is the next 7 days, anything after that is "later". */
export function groupTasks<T extends Dated>(tasks: T[], today: string): TaskGroups<T> {
  const week = addDays(today, 7)
  const groups: TaskGroups<T> = { overdue: [], today: [], upcoming: [], later: [], noDate: [] }
  for (const task of sortTasks(tasks)) {
    if (task.done_at) continue
    if (!task.due_on) groups.noDate.push(task)
    else if (task.due_on < today) groups.overdue.push(task)
    else if (task.due_on === today) groups.today.push(task)
    else if (task.due_on <= week) groups.upcoming.push(task)
    else groups.later.push(task)
  }
  return groups
}
