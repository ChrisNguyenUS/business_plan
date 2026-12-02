import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBulletin, type ParsedBulletin } from './parse';
import type { Category, Chart, Country } from './categories';

const fixture = (key: string) => readFileSync(join(__dirname, '__fixtures__', `${key}.txt`), 'utf8');

function ok(key: string): ParsedBulletin {
  const r = parseBulletin(fixture(key));
  if (!r.ok) throw new Error(`${key}: ${r.errors.join('; ')}`);
  return r.bulletin;
}

function cell(b: ParsedBulletin, chart: Chart, category: Category, country: Country) {
  const c = b.cutoffs.find((x) => x.chart === chart && x.category === category && x.country === country);
  if (!c) return undefined;
  return c.kind === 'date' ? c.cutoffDate : c.kind;
}

const countriesOf = (b: ParsedBulletin, chart: Chart, category: Category) =>
  b.cutoffs.filter((x) => x.chart === chart && x.category === category).map((x) => x.country);

describe('parseBulletin — December 2026 (current layout)', () => {
  const b = ok('2026-12');

  it('reads the bulletin month', () => {
    expect(b.month).toBe('2026-12-01');
  });

  it('reads both family charts', () => {
    expect(cell(b, 'final_action', 'F4', 'ALL')).toBe('2012-10-22');
    expect(cell(b, 'final_action', 'F4', 'MX')).toBe('2001-04-22');
    expect(cell(b, 'final_action', 'F2A', 'MX')).toBe('2026-05-22');
    expect(cell(b, 'dates_for_filing', 'F2A', 'ALL')).toBe('current');
    expect(cell(b, 'dates_for_filing', 'F4', 'PH')).toBe('2009-11-15');
  });

  it('does not pick up the F2A exempt-number note under the table', () => {
    expect(b.cutoffs.filter((x) => x.chart === 'final_action' && x.category === 'F2A')).toHaveLength(5);
  });

  it('reads the employment charts with four EB-5 rows', () => {
    expect(cell(b, 'final_action', 'EB1', 'CN')).toBe('2023-08-01');
    expect(cell(b, 'final_action', 'EB3_OW', 'ALL')).toBe('2022-06-01');
    expect(cell(b, 'final_action', 'EB3_OW', 'IN')).toBe('2014-01-22');
    expect(cell(b, 'final_action', 'EB4_RW', 'PH')).toBe('2022-12-15');
    expect(cell(b, 'final_action', 'EB5_UNRESERVED', 'CN')).toBe('2017-01-01');
    expect(cell(b, 'final_action', 'EB5_INFRA', 'ALL')).toBe('current');
    expect(cell(b, 'dates_for_filing', 'EB3_OW', 'ALL')).toBe('2022-07-01');
    // value glued to the "AILA Doc. No." footer in the source text
    expect(cell(b, 'dates_for_filing', 'EB4', 'PH')).toBe('2025-01-01');
  });

  it('has 5 columns everywhere and no legacy EB-5 rows', () => {
    expect(countriesOf(b, 'final_action', 'EB2')).toEqual(['ALL', 'CN', 'IN', 'MX', 'PH']);
    expect(b.cutoffs.some((x) => x.category === 'EB5_RC')).toBe(false);
    // 2 charts × (5 family + 10 employment rows) × 5 columns
    expect(b.cutoffs).toHaveLength(2 * 15 * 5);
  });
});

describe('parseBulletin — June 2020 (Vietnam + Central America columns, regional center rows)', () => {
  const b = ok('2020-06');

  it('reads the 7-column employment final action chart incl. Vietnam', () => {
    expect(countriesOf(b, 'final_action', 'EB1')).toEqual(['ALL', 'CN', 'SV', 'IN', 'MX', 'PH', 'VN']);
    expect(cell(b, 'final_action', 'EB5_NRC', 'VN')).toBe('2017-04-22');
    expect(cell(b, 'final_action', 'EB5_RC', 'IN')).toBe('2020-01-01');
    expect(cell(b, 'final_action', 'EB3_OW', 'CN')).toBe('2008-07-15');
  });

  it('reads the 6-column employment filing chart without Vietnam', () => {
    expect(countriesOf(b, 'dates_for_filing', 'EB1')).toEqual(['ALL', 'CN', 'SV', 'IN', 'MX', 'PH']);
  });

  it('fixes the O-for-zero typo printed in the bulletin', () => {
    expect(cell(b, 'final_action', 'F4', 'ALL')).toBe('2006-08-08');
  });
});

describe('parseBulletin — other layouts', () => {
  it.each(['2015-11', '2016-04', '2022-06', '2024-04', '2026-11'])('%s parses', (key) => {
    const b = ok(key);
    expect(b.month).toBe(`${key}-01`);
    expect(b.cutoffs.filter((x) => x.category === 'F1')).toHaveLength(10);
  });

  it('reads the June 2022 filing chart that continues across a page break', () => {
    const b = ok('2022-06');
    expect(cell(b, 'dates_for_filing', 'EB5_RURAL', 'ALL')).toBe('current');
    expect(cell(b, 'dates_for_filing', 'EB3_OW', 'CN')).toBe('2015-08-01');
  });
});

describe('parseBulletin — May 2022 (Unreserved split into C5/T5 and I5/R5)', () => {
  const b = ok('2022-05');

  it('keeps the regional-center unreserved row apart', () => {
    expect(cell(b, 'final_action', 'EB5_UNRESERVED', 'CN')).toBe('current');
    expect(cell(b, 'final_action', 'EB5_UNRESERVED_RC', 'CN')).toBe('2015-11-22');
    expect(cell(b, 'final_action', 'EB5_INFRA', 'ALL')).toBe('current');
  });
});

describe('parseBulletin — typos in the source', () => {
  it('names an unreadable cell instead of shifting the table (October 2025 prints "15UL24")', () => {
    const r = parseBulletin(fixture('2025-10'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' ')).toContain('15UL24');
  });

  it('accepts a reviewed correction', () => {
    const r = parseBulletin(fixture('2025-10'), { corrections: { '15UL24': '15JUL24' } });
    expect(r.ok).toBe(true);
    if (r.ok) expect(cell(r.bulletin, 'dates_for_filing', 'EB2', 'MX')).toBe('2024-07-15');
  });
});

describe('parseBulletin — refuses to guess', () => {
  it.each(['2021-11', '2017-10'])('%s (broken PDF text) returns errors', (key) => {
    const r = parseBulletin(fixture(key));
    expect(r.ok).toBe(false);
  });

  it('rejects text that is not a bulletin', () => {
    const r = parseBulletin('hello world');
    expect(r.ok).toBe(false);
  });
});
