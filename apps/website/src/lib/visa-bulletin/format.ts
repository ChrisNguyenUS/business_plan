// Date helpers for Visa Bulletin cut-off codes (DDMMMYY) and display.
// All dates are plain ISO strings (YYYY-MM-DD) to stay timezone-free.

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const pad = (n: number) => String(n).padStart(2, '0');

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** "22JAN21" -> "2021-01-22"; null when the code is not a real date. */
export function parseBulletinDate(code: string): string | null {
  const m = /^(\d{2})([A-Z]{3})(\d{2})$/.exec(code);
  if (!m) return null;
  const day = Number(m[1]);
  const month = MONTHS.indexOf(m[2]) + 1;
  const yy = Number(m[3]);
  if (month === 0) return null;
  const year = yy >= 70 ? 1900 + yy : 2000 + yy;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** "2021-01-22" -> "22JAN21" */
export function toBulletinCode(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}${MONTHS[Number(m) - 1]}${y.slice(2)}`;
}

/**
 * Cut-off date as the table shows it, in the reader's order:
 * vi "2001-04-22" -> "22-04-01" (DD-MM-YY), en -> "04-22-01" (MM-DD-YY).
 */
export function formatTableDate(iso: string, locale: 'vi' | 'en'): string {
  const [y, m, d] = iso.split('-');
  return locale === 'vi' ? `${d}-${m}-${y.slice(2)}` : `${m}-${d}-${y.slice(2)}`;
}

/** "2022-06-01" -> "1/6/2022" */
export function formatViDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}/${m}/${y}`;
}

/** "2026-12-01" -> "2026-12" */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

/** Shift a first-of-month ISO date by n months. */
export function addMonths(iso: string, n: number): string {
  const [y, m] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}-01`;
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
