// Month/date helpers for the DOL processing times tool. Pure, UTC only.
import type { Ym } from './types';

export const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december'];

/** "10/31/2026" -> "2026-10-31"; null when not a real date. */
export function parseUsDate(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');

export const isYm = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const ymOf = (iso: string): Ym => iso.slice(0, 7);

export function addMonthsYm(ym: Ym, n: number): Ym {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}

export function monthsBetween(a: Ym, b: Ym): number {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by * 12 + bm) - (ay * 12 + am);
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function lastDayIso(ym: Ym): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export const daysToMonths = (days: number) => Math.round(days / 30.44);

export function monthLabel(ym: Ym, locale: 'vi' | 'en'): string {
  const [y, m] = ym.split('-').map(Number);
  return locale === 'vi' ? `tháng ${m}/${y}` : `${EN_MONTHS[m - 1]} ${y}`;
}

export function dateLabel(iso: string, locale: 'vi' | 'en'): string {
  const [y, m, d] = iso.split('-').map(Number);
  return locale === 'vi' ? `${d}/${m}/${y}` : `${EN_MONTHS[m - 1]} ${d}, ${y}`;
}
