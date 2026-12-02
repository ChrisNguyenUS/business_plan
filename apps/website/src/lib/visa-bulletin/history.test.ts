import { describe, expect, it } from 'vitest';
import { moves, pace, longestStall, retrogressions, type SeriesPoint } from './history';

const d = (month: string, date: string): SeriesPoint => ({ month, kind: 'date', cutoffDate: date });
const c = (month: string): SeriesPoint => ({ month, kind: 'current', cutoffDate: null });

// F4-like series: +1 month, stall, stall, -2 months (retrogression), +3 months
const series: SeriesPoint[] = [
  d('2026-01-01', '2012-01-01'),
  d('2026-02-01', '2012-02-01'),
  d('2026-03-01', '2012-02-01'),
  d('2026-04-01', '2012-02-01'),
  d('2026-05-01', '2011-12-01'),
  d('2026-06-01', '2012-03-01'),
];

describe('moves', () => {
  it('classifies each month against the one before', () => {
    expect(moves(series).map((m) => [m.month, m.direction, m.days])).toEqual([
      ['2026-02-01', 'forward', 31],
      ['2026-03-01', 'none', 0],
      ['2026-04-01', 'none', 0],
      ['2026-05-01', 'backward', -62],
      ['2026-06-01', 'forward', 91],
    ]);
  });

  it('marks switches to and from current without a day count', () => {
    const m = moves([d('2026-01-01', '2020-01-01'), c('2026-02-01'), d('2026-03-01', '2020-06-01')]);
    expect(m.map((x) => [x.direction, x.days])).toEqual([['to_current', null], ['from_current', null]]);
  });

  it('marks a missing month as a gap', () => {
    const m = moves([d('2026-01-01', '2020-01-01'), d('2026-03-01', '2020-02-01')]);
    expect(m[0].direction).toBe('gap');
  });
});

describe('pace', () => {
  it('is net days moved per month over the window', () => {
    // 2012-01-01 -> 2012-03-01 = 60 days over 5 months
    expect(pace(series, 5)).toBeCloseTo(12, 5);
  });

  it('is null when the window reaches past the data', () => {
    expect(pace(series, 12)).toBeNull();
  });

  it('is null when an endpoint is not a date', () => {
    expect(pace([c('2026-01-01'), d('2026-02-01', '2020-01-01')], 1)).toBeNull();
  });
});

describe('longestStall and retrogressions', () => {
  it('counts the longest run of unchanged months', () => {
    expect(longestStall(series)).toBe(2);
  });

  it('does not count months that stay current (C) as a stall', () => {
    const allC = [c('2026-01-01'), c('2026-02-01'), c('2026-03-01')];
    expect(moves(allC).map((m) => [m.direction, m.days])).toEqual([['none', null], ['none', null]]);
    expect(longestStall(allC)).toBe(0);
    expect(pace(allC, 2)).toBeNull();
  });

  it('counts backward moves', () => {
    expect(retrogressions(series)).toBe(1);
  });
});
