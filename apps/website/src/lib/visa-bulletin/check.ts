// "Has my priority date been reached, and roughly when will it be?"
// Pure: the caller passes the bulletin and the history series for the chosen cell.
import { groupOf, type Category, type Chart, type Country, type Cutoff } from './categories';
import { addMonths, daysBetween } from './format';
import { pace, type SeriesPoint } from './history';

export type BirthCountry = 'VN' | 'CN' | 'IN' | 'MX' | 'PH' | 'SV' | 'GT' | 'HN' | 'OTHER';
export type Filing = 'in_us' | 'abroad';

export interface CheckInput {
  category: Category;
  birthCountry: BirthCountry;
  filing: Filing;
  /** ISO date from the I-130 / I-140 receipt */
  priorityDate: string;
}

export interface BulletinForCheck {
  month: string;
  uscisFamilyChart: Chart | null;
  uscisEmploymentChart: Chart | null;
  cutoffs: Cutoff[];
}

export type Estimate =
  | { kind: 'range'; earliest: string; latest: string; paceDaysPerMonth: number }
  | { kind: 'over_30_years' }
  | { kind: 'unknown'; reason: 'not_enough_history' | 'not_moving' };

export interface CheckResult {
  chart: Chart;
  /** consular = abroad, always Final Action; uscis = USCIS chose this chart; uscis_unknown = no choice on file */
  chartReason: 'consular' | 'uscis' | 'uscis_unknown';
  column: Country;
  cutoff: Cutoff | null;
  status: 'current' | 'not_yet' | 'unavailable' | 'no_data';
  estimate: Estimate | null;
}

const PACE_WINDOWS = [12, 24, 60];
const MAX_MONTHS = 30 * 12;

export function columnFor(birth: BirthCountry, available: Country[]): Country {
  const wanted: Country | null =
    birth === 'GT' || birth === 'HN' || birth === 'SV' ? 'SV'
      : birth === 'OTHER' ? null : birth;
  return wanted && available.includes(wanted) ? wanted : 'ALL';
}

export function chartFor(input: Pick<CheckInput, 'category' | 'filing'>, b: BulletinForCheck): Pick<CheckResult, 'chart' | 'chartReason'> {
  if (input.filing === 'abroad') return { chart: 'final_action', chartReason: 'consular' };
  const choice = groupOf(input.category) === 'family' ? b.uscisFamilyChart : b.uscisEmploymentChart;
  return choice ? { chart: choice, chartReason: 'uscis' } : { chart: 'final_action', chartReason: 'uscis_unknown' };
}

export function estimate(gapDays: number, series: SeriesPoint[], fromMonth: string): Estimate {
  const paces = PACE_WINDOWS.map((w) => pace(series, w)).filter((p): p is number => p !== null);
  if (paces.length === 0) return { kind: 'unknown', reason: 'not_enough_history' };
  const forward = paces.filter((p) => p > 0);
  if (forward.length === 0) return { kind: 'unknown', reason: 'not_moving' };
  const fast = Math.max(...forward);
  const slow = Math.min(...forward);
  const soonest = Math.ceil(gapDays / fast);
  const longest = Math.ceil(gapDays / slow);
  if (soonest > MAX_MONTHS) return { kind: 'over_30_years' };
  return {
    kind: 'range',
    earliest: addMonths(fromMonth, soonest),
    latest: addMonths(fromMonth, Math.min(longest, MAX_MONTHS)),
    paceDaysPerMonth: Math.round(pace(series, 24) ?? fast),
  };
}

export function checkPriorityDate(input: CheckInput, b: BulletinForCheck, series: SeriesPoint[]): CheckResult {
  const { chart, chartReason } = chartFor(input, b);
  const row = b.cutoffs.filter((c) => c.chart === chart && c.category === input.category);
  const column = columnFor(input.birthCountry, row.map((c) => c.country));
  const cutoff = row.find((c) => c.country === column) ?? null;
  const base = { chart, chartReason, column, cutoff };
  if (!cutoff) return { ...base, status: 'no_data', estimate: null };
  if (cutoff.kind === 'current') return { ...base, status: 'current', estimate: null };
  if (cutoff.kind === 'unavailable') return { ...base, status: 'unavailable', estimate: null };
  if (input.priorityDate < cutoff.cutoffDate!) return { ...base, status: 'current', estimate: null };
  const gap = daysBetween(cutoff.cutoffDate!, input.priorityDate);
  return { ...base, status: 'not_yet', estimate: estimate(Math.max(gap, 1), series, b.month) };
}
