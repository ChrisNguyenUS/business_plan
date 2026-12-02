import { describe, expect, it } from 'vitest';
import { parseCheckParams, toCheckParams, seriesStats } from './checker';
import type { SeriesPoint } from './history';
import { addMonths } from './format';

describe('check URL params', () => {
  it('round-trips a full input', () => {
    const input = { category: 'F4' as const, birthCountry: 'VN' as const, filing: 'abroad' as const, priorityDate: '2015-03-01' };
    const qs = toCheckParams(input).toString();
    expect(qs).toBe('cat=F4&born=VN&at=abroad&pd=2015-03-01');
    expect(parseCheckParams(new URLSearchParams(qs))).toEqual(input);
  });

  it('ignores unknown or malformed values', () => {
    expect(parseCheckParams(new URLSearchParams('cat=XX&born=VN&at=abroad&pd=2015-03-01'))).toBeNull();
    expect(parseCheckParams(new URLSearchParams('cat=F4&born=VN&at=abroad&pd=2015-02-30'))).toBeNull();
    expect(parseCheckParams(new URLSearchParams('cat=F4&born=ZZ&at=abroad&pd=2015-03-01'))).toBeNull();
    expect(parseCheckParams(new URLSearchParams(''))).toBeNull();
  });
});

describe('seriesStats', () => {
  // 30 months: +10 days a month, except a 3-month stall and one 20-day retrogression
  const points: SeriesPoint[] = [];
  let d = Date.parse('2015-01-01T00:00:00Z');
  for (let i = 0; i < 30; i++) {
    if (i === 10 || i === 11 || i === 12) { /* stall */ } else if (i === 20) d -= 20 * 86_400_000; else if (i > 0) d += 10 * 86_400_000;
    points.push({ month: addMonths('2024-07-01', i), kind: 'date', cutoffDate: new Date(d).toISOString().slice(0, 10) });
  }

  it('reports the last 12 moves and 24-month figures', () => {
    const s = seriesStats(points);
    expect(s.recent).toHaveLength(12);
    expect(s.recent.at(-1)?.month).toBe(points.at(-1)!.month);
    expect(s.retrogressions24).toBe(1);
    expect(s.longestStall24).toBe(3);
    expect(s.pace24).not.toBeNull();
  });
});
