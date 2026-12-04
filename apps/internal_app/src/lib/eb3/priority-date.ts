import { formatDate } from '@/lib/utils'
import type { Eb3Category, Eb3Path } from './stages'

export type Chart = 'final_action' | 'dates_for_filing'

/** EB-3 clients are born in Vietnam; the bulletin row is per country of birth. */
export const EB3_COUNTRY = 'VN'
/** Vietnam has no column of its own in most bulletins: it then goes by "All Chargeability". */
export const FALLBACK_COUNTRY = 'ALL'

export interface Cutoff {
  chart: Chart
  category: string
  country: string
  kind: 'date' | 'current' | 'unavailable'
  cutoff_date: string | null
}

export interface BulletinSnapshot {
  /** First day of the bulletin month, YYYY-MM-01. */
  month: string
  uscisEmploymentChart: Chart | null
  cutoffs: Cutoff[]
}

export type PdResult =
  | { status: 'no_pd' }
  | { status: 'no_bulletin' }
  | {
      status: 'current' | 'waiting' | 'unavailable'
      chart: Chart
      bulletinMonth: string
      cutoffDate: string | null
    }

/** Consular cases go by Final Action; adjustment cases by the chart USCIS names that month. */
export function chartForPath(path: Eb3Path, uscisEmploymentChart: Chart | null): Chart {
  if (path === 'us_aos' && uscisEmploymentChart) return uscisEmploymentChart
  return 'final_action'
}

export function checkPriorityDate({
  priorityDate,
  path,
  category,
  bulletin,
}: {
  priorityDate: string | null
  path: Eb3Path
  category: Eb3Category
  bulletin: BulletinSnapshot | null
}): PdResult {
  if (!priorityDate) return { status: 'no_pd' }
  if (!bulletin) return { status: 'no_bulletin' }
  const chart = chartForPath(path, bulletin.uscisEmploymentChart)
  const cells = bulletin.cutoffs.filter((c) => c.chart === chart && c.category === category)
  const cell =
    cells.find((c) => c.country === EB3_COUNTRY) ?? cells.find((c) => c.country === FALLBACK_COUNTRY)
  if (!cell) return { status: 'no_bulletin' }
  const base = { chart, bulletinMonth: bulletin.month, cutoffDate: cell.cutoff_date }
  if (cell.kind === 'current') return { status: 'current', ...base }
  if (cell.kind === 'unavailable') return { status: 'unavailable', ...base }
  // The bulletin's rule: a priority date EARLIER than the listed date is current.
  // YYYY-MM-DD strings compare correctly as text.
  const isCurrent = cell.cutoff_date !== null && priorityDate < cell.cutoff_date
  return { status: isCurrent ? 'current' : 'waiting', ...base }
}

const CHART_LABELS: Record<Chart, string> = {
  final_action: 'Final Action',
  dates_for_filing: 'Dates for Filing',
}
const STATUS_WORDS = { current: 'Current', waiting: 'Waiting', unavailable: 'Unavailable' } as const
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function monthName(month: string): string {
  const [year, m] = month.split('-')
  return `${MONTHS[Number(m) - 1]} ${year}`
}

/** One line for the record page, e.g. "Priority date 03/15/2024 · Final Action, December 2026: 01/01/2023 · Waiting". */
export function describePd(result: PdResult, priorityDate: string | null): string {
  if (result.status === 'no_pd') return 'No priority date yet. Add it under Dates and numbers.'
  const pd = `Priority date ${formatDate(priorityDate)}`
  if (result.status === 'no_bulletin') return `${pd} · No Visa Bulletin data for this category yet.`
  const where = `${CHART_LABELS[result.chart]}, ${monthName(result.bulletinMonth)}`
  if (result.cutoffDate === null) return `${pd} · ${where}: ${STATUS_WORDS[result.status]}`
  return `${pd} · ${where}: ${formatDate(result.cutoffDate)} · ${STATUS_WORDS[result.status]}`
}
