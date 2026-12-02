// Month-over-month movement of one (chart, category, country) series.
import type { CutoffKind } from './categories';
import { addMonths, daysBetween } from './format';

export interface SeriesPoint {
  /** first of month, ISO */
  month: string;
  kind: CutoffKind;
  cutoffDate: string | null;
}

export type Direction =
  | 'forward' | 'backward' | 'none'
  | 'to_current' | 'from_current' | 'to_unavailable' | 'from_unavailable'
  | 'gap';

export interface Move {
  month: string;
  direction: Direction;
  /** days the cut-off moved; null when either side is not a date */
  days: number | null;
}

const sorted = (s: SeriesPoint[]) => [...s].sort((a, b) => a.month.localeCompare(b.month));

export function moves(series: SeriesPoint[]): Move[] {
  const s = sorted(series);
  const out: Move[] = [];
  for (let i = 1; i < s.length; i++) {
    const prev = s[i - 1];
    const cur = s[i];
    if (addMonths(prev.month, 1) !== cur.month) { out.push({ month: cur.month, direction: 'gap', days: null }); continue; }
    if (prev.kind === 'date' && cur.kind === 'date') {
      const days = daysBetween(prev.cutoffDate!, cur.cutoffDate!);
      out.push({ month: cur.month, direction: days > 0 ? 'forward' : days < 0 ? 'backward' : 'none', days });
      continue;
    }
    // C→C or U→U: unchanged, but there is no date that stood still, so no day count
    if (prev.kind === cur.kind) { out.push({ month: cur.month, direction: 'none', days: null }); continue; }
    const direction: Direction =
      cur.kind === 'current' ? 'to_current'
        : cur.kind === 'unavailable' ? 'to_unavailable'
          : prev.kind === 'current' ? 'from_current' : 'from_unavailable';
    out.push({ month: cur.month, direction, days: null });
  }
  return out;
}

/**
 * Net days the cut-off moved per month over the last `windowMonths` months
 * (latest point vs the point `windowMonths` earlier). Null when either end is
 * missing or is C/U, so callers never extrapolate from a guess.
 */
export function pace(series: SeriesPoint[], windowMonths: number): number | null {
  const s = sorted(series);
  const last = s.at(-1);
  if (!last || last.kind !== 'date') return null;
  const startMonth = addMonths(last.month, -windowMonths);
  const first = s.find((p) => p.month === startMonth);
  if (!first || first.kind !== 'date') return null;
  return daysBetween(first.cutoffDate!, last.cutoffDate!) / windowMonths;
}

/** Longest run of consecutive months where a dated cut-off did not move (C/U months are not stalls). */
export function longestStall(series: SeriesPoint[]): number {
  let best = 0;
  let run = 0;
  for (const m of moves(series)) {
    run = m.direction === 'none' && m.days === 0 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

export function retrogressions(series: SeriesPoint[]): number {
  return moves(series).filter((m) => m.direction === 'backward' || m.direction === 'from_current').length;
}
