import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDolTimes } from './parse';
import type { DolSnapshot } from './types';

const fixture = readFileSync(join(__dirname, '__fixtures__', '2026-10-31.txt'), 'utf8');

function ok(text: string): DolSnapshot {
  const r = parseDolTimes(text);
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.snapshot;
}

describe('parseDolTimes — 10/31/2026 page', () => {
  const s = ok(fixture);

  it('reads both as-of dates', () => {
    expect(s.pwdAsOf).toBe('2026-10-31');
    expect(s.permAsOf).toBe('2026-10-31');
  });

  it('reads the three PERM averages', () => {
    expect(s.permDays).toEqual({ d30: 300, d90: 315, d180: 360 });
  });

  it('reads every PWD queue, -- as null', () => {
    expect(s.pwdQueues).toEqual([
      { queue: 'PERM', oews: '2026-08', nonOews: '2026-07' },
      { queue: 'H-1B', oews: '2026-07', nonOews: '2026-07' },
      { queue: 'H-2B', oews: '2026-09', nonOews: null },
      { queue: 'CW-1', oews: '2026-09', nonOews: null },
    ]);
  });

  it('reads redeterminations and center director reviews', () => {
    expect(s.pwdReviews.redeterminations).toEqual({ 'H-1B': '2026-09', PERM: '2026-08' });
    expect(s.pwdReviews.centerDirector).toEqual({ 'CW-1': '2026-09', 'H-1B': '2026-10', 'H-2B': '2026-09', PERM: '2026-09' });
  });

  it('reads the PERM backlog with thousands separators', () => {
    expect(s.pwdBacklog.PERM).toEqual([
      { month: '2026-05', remaining: 12 }, { month: '2026-06', remaining: 30 },
      { month: '2026-07', remaining: 1346 }, { month: '2026-08', remaining: 14925 },
      { month: '2026-09', remaining: 14400 }, { month: '2026-10', remaining: 13179 },
    ]);
    expect(s.pwdBacklog['H-2B']?.at(-1)).toEqual({ month: '2026-10', remaining: 3239 });
  });

  it('ignores the weekly H-2A section', () => {
    expect(JSON.stringify(s)).not.toContain('NOA');
  });
});

describe('parseDolTimes — paste variants', () => {
  it('reads the same numbers when every cell is on its own line (Safari paste)', () => {
    expect(ok(fixture.replace(/\t/g, '\n'))).toEqual(ok(fixture));
  });

  it('reads the same numbers with non-breaking spaces and CRLF', () => {
    expect(ok(fixture.replace(/ /g, ' ').replace(/\n/g, '\r\n'))).toEqual(ok(fixture));
  });
});

describe('parseDolTimes — refuses to guess', () => {
  const errorsOf = (text: string) => {
    const r = parseDolTimes(text);
    expect(r.ok).toBe(false);
    return r.ok ? [] : r.errors;
  };

  it('empty text', () => {
    expect(errorsOf('')).toEqual(['Chưa có nội dung.']);
  });

  it('missing PERM heading', () => {
    expect(errorsOf(fixture.replace('PERM Processing Times (as of', 'PERM Times (as of')).join(' ')).toMatch(/PERM Processing Times/);
  });

  it('missing the 90-day row', () => {
    expect(errorsOf(fixture.replace(/Analyst Review\tLast 90 Days\t315/, 'Analyst Review')).join(' ')).toMatch(/90/);
  });

  it('PWD table without a PERM row', () => {
    expect(errorsOf(fixture.replace('PERM\tAugust 2026\tJuly 2026', '')).join(' ')).toMatch(/PWD.*PERM/);
  });

  it('unknown month word in the PERM PWD row', () => {
    expect(errorsOf(fixture.replace('PERM\tAugust 2026', 'PERM\tAugst 2026')).length).toBeGreaterThan(0);
  });

  it('missing PERM backlog table', () => {
    expect(errorsOf(fixture.replace(/PERM\nReceipt Monthii[\s\S]*?13,179/, '')).join(' ')).toMatch(/tồn/);
  });

  it('a zero average', () => {
    expect(errorsOf(fixture.replace('Last 30 Days\t300', 'Last 30 Days\t0')).join(' ')).toMatch(/30/);
  });

  it('a non-PERM PWD row whose month cannot be read (review #1)', () => {
    expect(errorsOf(fixture.replace('H-1B\tJuly 2026\tJuly 2026', 'H-1B\tJul. 2026\tJuly 2026')).join(' ')).toMatch(/H-1B/);
  });

  it('one unreadable row inside a backlog table (review #2)', () => {
    expect(errorsOf(fixture.replace('June 2026\t30', 'Jun 2026\t30')).join(' ')).toMatch(/tồn.*PERM|PERM.*tồn/);
  });
});
