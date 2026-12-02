// Plain-language movement ("advanced 2 months 14 days") and the month's highlights.
import { EMPLOYMENT_BASE_ROWS, FAMILY_ROWS, type Category, type Country } from './categories';
import type { CutoffChange } from './diff';
import { daysInMonth, parseBulletinDate } from './format';

export interface Shift { sign: 1 | -1 | 0; months: number; days: number }

/** Calendar difference between two ISO dates: whole months, then leftover days. */
export function calendarShift(fromIso: string, toIso: string): Shift {
  const sign = toIso > fromIso ? 1 : toIso < fromIso ? -1 : 0;
  const [a, b] = sign >= 0 ? [fromIso, toIso] : [toIso, fromIso];
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  // a + n months, with the day clamped to that month's length (Jan 31 + 1 → Feb 29)
  const plus = (n: number) => {
    const y = ay + Math.floor((am - 1 + n) / 12);
    const m = ((am - 1 + n) % 12) + 1;
    return Date.UTC(y, m - 1, Math.min(ad, daysInMonth(y, m)));
  };
  let months = (by - ay) * 12 + (bm - am);
  const end = Date.UTC(by, bm - 1, bd);
  let anchor = plus(months);
  if (anchor > end) { months -= 1; anchor = plus(months); }
  return { sign, months, days: Math.round((end - anchor) / 86_400_000) };
}

export function formatShift(fromIso: string, toIso: string, locale: 'vi' | 'en'): string {
  const s = calendarShift(fromIso, toIso);
  const verb = locale === 'vi' ? (s.sign >= 0 ? 'tiến' : 'lùi') : (s.sign >= 0 ? 'advanced' : 'retrogressed');
  const years = Math.floor(s.months / 12);
  const months = s.months % 12;
  const parts: string[] = [];
  if (years) parts.push(locale === 'vi' ? `${years} năm` : `${years} year${years > 1 ? 's' : ''}`);
  if (months) parts.push(locale === 'vi' ? `${months} tháng` : `${months} month${months > 1 ? 's' : ''}`);
  if (s.days && years === 0) parts.push(locale === 'vi' ? `${s.days} ngày` : `${s.days} day${s.days > 1 ? 's' : ''}`);
  if (parts.length === 0) return locale === 'vi' ? 'không đổi' : 'no change';
  return `${verb} ${parts.join(' ')}`;
}

/** ISO date for a bulletin code, or null for C/U. */
export function codeToIso(code: string | null): string | null {
  return code && code !== 'C' && code !== 'U' ? parseBulletinDate(code) : null;
}

const ORDER: Category[] = [...FAMILY_ROWS, ...EMPLOYMENT_BASE_ROWS];

/** Changes for one column: family before employment, Final Action before Filing, then row order. */
export function highlights(changes: CutoffChange[], column: Country): CutoffChange[] {
  const rank = (c: CutoffChange) => {
    const i = ORDER.indexOf(c.category);
    return (c.category.startsWith('F') ? 0 : 1000) + (c.chart === 'final_action' ? 0 : 100) + (i < 0 ? 99 : i);
  };
  return changes
    .filter((c) => c.country === column && c.direction !== 'added' && c.direction !== 'removed')
    .sort((a, b) => rank(a) - rank(b));
}
