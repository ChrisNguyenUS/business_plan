// Priority-date checker helpers: shareable URL params and the history figures
// shown next to a result.
import { CATEGORY_LABELS, type Category } from './categories';
import type { BirthCountry, CheckInput, Filing } from './check';
import { addMonths, daysInMonth } from './format';
import { longestStall, moves, pace, retrogressions, type Move, type SeriesPoint } from './history';

export const BIRTH_COUNTRIES: BirthCountry[] = ['VN', 'CN', 'IN', 'MX', 'PH', 'SV', 'GT', 'HN', 'OTHER'];
const FILINGS: Filing[] = ['abroad', 'in_us'];

function validIso(s: string | null): s is string {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null;
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return y >= 1970 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export function toCheckParams(input: CheckInput): URLSearchParams {
  return new URLSearchParams({ cat: input.category, born: input.birthCountry, at: input.filing, pd: input.priorityDate });
}

/** A complete, valid input from ?cat=&born=&at=&pd=, or null. */
export function parseCheckParams(params: URLSearchParams): CheckInput | null {
  const cat = params.get('cat');
  const born = params.get('born');
  const at = params.get('at');
  const pd = params.get('pd');
  if (!cat || !(cat in CATEGORY_LABELS)) return null;
  if (!born || !(BIRTH_COUNTRIES as string[]).includes(born)) return null;
  if (!at || !(FILINGS as string[]).includes(at)) return null;
  if (!validIso(pd)) return null;
  return { category: cat as Category, birthCountry: born as BirthCountry, filing: at as Filing, priorityDate: pd };
}

export interface SeriesStats {
  /** the last 12 month-to-month moves, oldest first */
  recent: Move[];
  pace24: number | null;
  longestStall24: number;
  retrogressions24: number;
}

export function seriesStats(series: SeriesPoint[]): SeriesStats {
  const sorted = [...series].sort((a, b) => a.month.localeCompare(b.month));
  const last = sorted.at(-1);
  const window = last ? sorted.filter((p) => p.month >= addMonths(last.month, -24)) : [];
  return {
    recent: moves(sorted).slice(-12),
    pace24: pace(sorted, 24),
    longestStall24: longestStall(window),
    retrogressions24: retrogressions(window),
  };
}
