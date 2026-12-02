// Visa Bulletin text -> cut-off cells. Input is the text of one monthly bulletin
// (PDF text via unpdf, or text copied from travel.state.gov). Reads the four
// preference charts in print order: family FA, family DFF, employment FA,
// employment DFF. Never guesses: any doubt returns errors instead of numbers.
// Layout history and pitfalls: docs/superpowers/spikes/2026-12-01-visa-bulletin-s0.md

import {
  COUNTRY_ORDER, EMPLOYMENT_BASE_ROWS, FAMILY_ROWS,
  type Category, type Chart, type Country, type Cutoff, type EmploymentCategory,
} from './categories';
import { parseBulletinDate } from './format';

export interface ParsedBulletin {
  /** first day of the bulletin month, e.g. "2026-12-01" */
  month: string;
  cutoffs: Cutoff[];
}

export type ParseResult = { ok: true; bulletin: ParsedBulletin } | { ok: false; errors: string[] };

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december'];

const VALUE = /^(C|U|\d{2}[A-Z]{3}\d{2})$/;
/** Longest run of words allowed between two values of one employment table
 *  (multi-line row labels + a page header). Longer = the table has ended. */
const MAX_GAP = 30;

function normalize(text: string): string {
  return text
    // AILA reposts stamp every page; the stamp is glued to the last cell of a row
    .replace(/AILA Doc\. No\.\s*\d+\.?\s*\(Posted [^)]*\)/g, ' ')
    // the bulletin itself sometimes prints the letter O for a leading zero
    .replace(/(^|\s)O(\d[A-Z]{3}\d{2})(?=\s|$)/g, '$10$2')
    .replace(/[ \t]/g, ' ');
}

function findMonth(text: string): string | null {
  const re = new RegExp(`(?:visa bulletin for|immigrant numbers for)\\s+(${MONTHS.join('|')})\\s+(\\d{4})`, 'i');
  const m = re.exec(text);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
  return `${m[2]}-${String(month).padStart(2, '0')}-01`;
}

interface Header { start: number; end: number; countries: Country[] }

/** Chart headers: "All Chargeability Areas Except Those Listed … PHILIPPINES". */
function findHeaders(text: string): Header[] {
  const re = /(All\s+)?Charge-?\s*ability\s+Areas/gi;
  const out: Header[] = [];
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (/\bDV\s*$/.test(text.slice(Math.max(0, m.index - 4), m.index))) continue; // Diversity Visa table
    // the header ends where the first row starts: a family label, an employment
    // ordinal, or "5th" when a chart continues after a page break
    const rest = text.slice(m.index);
    const stop = /\s(F1|1st|5th)\s/.exec(rest);
    if (!stop) continue;
    const head = rest.slice(0, stop.index).toUpperCase();
    if (head.length > 400) continue;
    const countries: Country[] = ['ALL'];
    if (/CHINA/.test(head)) countries.push('CN');
    if (/SALVADOR/.test(head)) countries.push('SV');
    if (/INDIA/.test(head)) countries.push('IN');
    if (/MEXICO/.test(head)) countries.push('MX');
    if (/PHILIPPINES/.test(head)) countries.push('PH');
    if (/VIETNAM/.test(head)) countries.push('VN');
    countries.sort((a, b) => COUNTRY_ORDER.indexOf(a) - COUNTRY_ORDER.indexOf(b));
    out.push({ start: m.index, end: m.index + stop.index, countries });
  }
  return out;
}

function toCutoff(chart: Chart, category: Category, country: Country, token: string): Cutoff | string {
  if (token === 'C') return { chart, category, country, kind: 'current', cutoffDate: null };
  if (token === 'U') return { chart, category, country, kind: 'unavailable', cutoffDate: null };
  const iso = parseBulletinDate(token);
  if (!iso) return `invalid date "${token}" (${chart} ${category} ${country})`;
  return { chart, category, country, kind: 'date', cutoffDate: iso };
}

function readFamily(tokens: string[], chart: Chart, countries: Country[], errors: string[]): Cutoff[] {
  const out: Cutoff[] = [];
  for (const category of FAMILY_ROWS) {
    const i = tokens.indexOf(category);
    if (i < 0) { errors.push(`${chart}: row ${category} not found`); continue; }
    const values = tokens.slice(i + 1, i + 1 + countries.length);
    if (values.length < countries.length || !values.every((v) => VALUE.test(v))) {
      const odd = values.filter((v) => !VALUE.test(v)).map((v) => `"${v}"`).join(', ');
      errors.push(`${chart}: row ${category} does not have ${countries.length} values${odd ? ` (unreadable: ${odd})` : ''}`);
      continue;
    }
    values.forEach((v, k) => {
      const c = toCutoff(chart, category, countries[k], v);
      if (typeof c === 'string') errors.push(c); else out.push(c);
    });
  }
  return out;
}

/** Looks like a cut-off date but is not a valid one, e.g. "15UL24" (missing J). */
const NEAR_VALUE = /^\d{1,2}[A-Z]{2,4}\d{2}$/;

/** Values of one employment table, in reading order, until a long run of prose. */
function employmentValues(tokens: string[]): { values: string[]; words: string; bad: string[] } {
  const values: string[] = [];
  const words: string[] = [];
  const bad: string[] = [];
  let gap = 0;
  for (const t of tokens) {
    if (VALUE.test(t)) { values.push(t); gap = 0; continue; }
    if (values.length > 0 && ++gap > MAX_GAP) break;
    if (NEAR_VALUE.test(t)) bad.push(t);
    words.push(t);
  }
  return { values, words: words.join(' '), bad };
}

function employmentRows(rowCount: number, words: string): EmploymentCategory[] | string {
  const base = EMPLOYMENT_BASE_ROWS;
  if (/Unreserved/i.test(words)) {
    const eb5: EmploymentCategory[] = ['EB5_UNRESERVED', 'EB5_RURAL', 'EB5_HIGH_UNEMP', 'EB5_INFRA'];
    const n = rowCount - base.length;
    if (n === 5 && (words.match(/Unreserved/gi) ?? []).length >= 2 && /I5\s+and\s+R5/i.test(words)) {
      return [...base, 'EB5_UNRESERVED', 'EB5_UNRESERVED_RC', ...eb5.slice(1)];
    }
    if (n === 4) return [...base, ...eb5];
    if (n === 3 && !/Infrastructure/i.test(words)) return [...base, ...eb5.slice(0, 3)];
  } else if (/Regional\s+Center/i.test(words)) {
    const hasNon = /Non-?\s*Regional/i.test(words);
    if (hasNon && rowCount === base.length + 2) return [...base, 'EB5_NRC', 'EB5_RC'];
    if (!hasNon && rowCount === base.length + 1) return [...base, 'EB5_RC'];
  }
  return `employment chart: cannot match ${rowCount} rows to a known layout`;
}

function readEmployment(tokens: string[], chart: Chart, countries: Country[], errors: string[]): Cutoff[] {
  const { values, words, bad } = employmentValues(tokens);
  if (bad.length) {
    errors.push(`${chart} employment: unreadable cell value(s) ${bad.map((b) => `"${b}"`).join(', ')}`);
    return [];
  }
  if (!/\b1st\b/.test(words) || !/\b4th\b/.test(words)) {
    errors.push(`${chart} employment: row labels not found`);
    return [];
  }
  if (values.length % countries.length !== 0) {
    errors.push(`${chart} employment: ${values.length} values do not fill ${countries.length} columns`);
    return [];
  }
  const rows = employmentRows(values.length / countries.length, words);
  if (typeof rows === 'string') { errors.push(`${chart} ${rows}`); return []; }
  const out: Cutoff[] = [];
  rows.forEach((category, r) => {
    countries.forEach((country, k) => {
      const c = toCutoff(chart, category, country, values[r * countries.length + k]);
      if (typeof c === 'string') errors.push(c); else out.push(c);
    });
  });
  return out;
}

export interface ParseOptions {
  /** Whole-token fixes a person has checked against the official bulletin,
   *  e.g. { "15UL24": "15JUL24" }. Never filled in automatically. */
  corrections?: Record<string, string>;
}

export function parseBulletin(raw: string, options: ParseOptions = {}): ParseResult {
  let text = normalize(raw);
  for (const [from, to] of Object.entries(options.corrections ?? {})) {
    const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g'), `$1${to}`);
  }
  const errors: string[] = [];
  const month = findMonth(text);
  if (!month) errors.push('bulletin month not found');

  const headers = findHeaders(text);
  const dv = text.search(/All\s+DV\s+Chargeability/i);
  const limit = dv > 0 ? dv : text.length;
  const tables = headers.filter((h) => h.start < limit);

  const family = tables.filter((h) => /^F1\b/.test(text.slice(h.end).trimStart()));
  const employment = tables.filter((h) => /^1st\b/.test(text.slice(h.end).trimStart()));
  if (family.length !== 2) errors.push(`expected 2 family charts, found ${family.length}`);
  if (employment.length < 2) errors.push(`expected 2 employment charts, found ${employment.length}`);
  if (errors.length) return { ok: false, errors };

  const charts: Chart[] = ['final_action', 'dates_for_filing'];
  const cutoffs: Cutoff[] = [];
  const tokensFrom = (start: number, end: number) => text.slice(start, end).split(/\s+/).filter(Boolean);

  family.forEach((h, i) => {
    const next = tables.find((t) => t.start > h.start)?.start ?? limit;
    cutoffs.push(...readFamily(tokensFrom(h.end, next), charts[i], h.countries, errors));
  });

  // A chart can continue on the next page under a repeated header (starting at a
  // "5th" row): read straight through and cut the repeated header words out.
  employment.slice(0, 2).forEach((h, i) => {
    const end = i === 0 ? employment[1].start : limit;
    const inner = tables.filter((t) => t.start > h.end && t.start < end);
    let body = '';
    let from = h.end;
    for (const t of inner) {
      if (t.countries.join() !== h.countries.join()) {
        errors.push(`${charts[i]} employment: continued chart has different columns`);
      }
      body += ' ' + text.slice(from, t.start);
      from = t.end;
    }
    body += ' ' + text.slice(from, end);
    const tokens = body.split(/\s+/).filter(Boolean);
    cutoffs.push(...readEmployment(tokens, charts[i], h.countries, errors));
  });

  if (errors.length) return { ok: false, errors };
  return { ok: true, bulletin: { month: month!, cutoffs } };
}
