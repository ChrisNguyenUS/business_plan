// Helpers for the admin import preview.
import { groupOf, type Cutoff } from './categories';

const VALUE = /^(C|U|\d{2}[A-Z]{3}\d{2})$/;

/** "WRONG=RIGHT" per line, checked by a person against the official bulletin. */
export function parseCorrections(text: string):
  | { ok: true; corrections: Record<string, string> }
  | { ok: false; error: string } {
  const corrections: Record<string, string> = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(\S+)\s*=\s*(\S+)$/.exec(line);
    if (!m) return { ok: false, error: `Dòng sửa không đúng dạng SAI=ĐÚNG: "${line}"` };
    if (!VALUE.test(m[2])) return { ok: false, error: `Giá trị đúng phải là C, U hoặc dạng 01JAN22: "${m[2]}"` };
    corrections[m[1]] = m[2];
  }
  return { ok: true, corrections };
}

export interface Summary {
  cells: number;
  final_action: { family: number; employment: number };
  dates_for_filing: { family: number; employment: number };
}

export function summarize(cutoffs: Cutoff[]): Summary {
  const s: Summary = { cells: cutoffs.length, final_action: { family: 0, employment: 0 }, dates_for_filing: { family: 0, employment: 0 } };
  for (const c of cutoffs) s[c.chart][groupOf(c.category)]++;
  return s;
}
