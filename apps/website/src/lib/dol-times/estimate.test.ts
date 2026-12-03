import { describe, expect, it } from 'vitest';
import { cleanPageLocation, estimate, parseEstimateParams, parseFiledInput, permRangeDays, toEstimateParams } from './estimate';
import type { DolSnapshot } from './types';

const snap: DolSnapshot = {
  pwdAsOf: '2026-10-31', permAsOf: '2026-10-31',
  permDays: { d30: 300, d90: 315, d180: 360 },
  pwdQueues: [
    { queue: 'PERM', oews: '2026-08', nonOews: '2026-07' },
    { queue: 'H-2B', oews: '2026-09', nonOews: null },
  ],
  pwdReviews: { redeterminations: {}, centerDirector: {} },
  pwdBacklog: { PERM: [] },
};
const TODAY = '2026-12-02';

describe('permRangeDays', () => {
  it('min and max of the three averages, whatever the order', () => {
    expect(permRangeDays(snap)).toEqual({ min: 300, max: 360 });
    expect(permRangeDays({ ...snap, permDays: { d30: 400, d90: 250, d180: 310 } })).toEqual({ min: 250, max: 400 });
  });
});

describe('estimate — PERM', () => {
  it('expected: filed 3/2026 -> Dec 2026 .. Mar 2027', () => {
    expect(estimate({ step: 'perm', filed: '2026-03' }, snap, TODAY))
      .toEqual({ kind: 'expected', from: '2026-12', to: '2027-03', future: false });
  });
  it('in_window: as-of date falls inside the range', () => {
    expect(estimate({ step: 'perm', filed: '2025-11' }, snap, TODAY))
      .toEqual({ kind: 'in_window', from: '2026-08', to: '2026-11' });
  });
  it('past_average: whole range before the as-of date', () => {
    expect(estimate({ step: 'perm', filed: '2025-06' }, snap, TODAY))
      .toEqual({ kind: 'past_average', from: '2026-03', to: '2026-06' });
  });
  it('future filing month is still estimated and flagged', () => {
    expect(estimate({ step: 'perm', filed: '2027-02' }, snap, TODAY))
      .toMatchObject({ kind: 'expected', future: true });
  });
  it('filed before June 2023 -> old system, no estimate', () => {
    expect(estimate({ step: 'perm', filed: '2023-05' }, snap, TODAY)).toEqual({ kind: 'too_old' });
    expect(estimate({ step: 'perm', filed: '2023-06' }, snap, TODAY).kind).not.toBe('too_old');
  });
});

describe('estimate — PWD', () => {
  const pwd = (filed: string, queue: 'PERM' | 'H-2B' | 'CW-1' = 'PERM', source: 'oews' | 'non_oews' = 'oews') =>
    estimate({ step: 'pwd', filed, queue, source }, snap, TODAY);

  it('filed on or before the month in process -> in_process', () => {
    expect(pwd('2026-08')).toEqual({ kind: 'in_process', processing: '2026-08' });
    expect(pwd('2026-01')).toEqual({ kind: 'in_process', processing: '2026-08' });
  });
  it('later month -> filed + lag .. +1 (lag = as-of month - processing month)', () => {
    // as-of 2026-10, processing 2026-08 -> lag 2
    expect(pwd('2026-10')).toEqual({ kind: 'expected', from: '2026-12', to: '2027-01', future: false });
  });
  it('non-OEWS uses its own column', () => {
    // processing 2026-07 -> lag 3
    expect(pwd('2026-10', 'PERM', 'non_oews')).toEqual({ kind: 'expected', from: '2027-01', to: '2027-02', future: false });
  });
  it('"--" or a queue DOL did not list -> not_published', () => {
    expect(pwd('2026-10', 'H-2B', 'non_oews')).toEqual({ kind: 'not_published' });
    expect(pwd('2026-10', 'CW-1')).toEqual({ kind: 'not_published' });
  });
});

describe('URL params', () => {
  it('round-trips', () => {
    const a = { step: 'perm' as const, filed: '2026-03' };
    const b = { step: 'pwd' as const, filed: '2026-10', queue: 'H-1B' as const, source: 'non_oews' as const };
    expect(parseEstimateParams(toEstimateParams(a))).toEqual(a);
    expect(parseEstimateParams(toEstimateParams(b))).toEqual(b);
  });
  it('junk is ignored, never throws', () => {
    expect(parseEstimateParams(new URLSearchParams('step=x&filed=2026-03'))).toBeNull();
    expect(parseEstimateParams(new URLSearchParams('step=perm&filed=2026-13'))).toBeNull();
    expect(parseEstimateParams(new URLSearchParams('step=pwd&filed=2026-03&queue=EB3'))).toBeNull();
    expect(parseEstimateParams(new URLSearchParams(''))).toBeNull();
  });
  it('pwd without queue/source falls back to PERM + OEWS', () => {
    expect(parseEstimateParams(new URLSearchParams('step=pwd&filed=2026-03')))
      .toEqual({ step: 'pwd', filed: '2026-03', queue: 'PERM', source: 'oews' });
  });
});

describe('parseFiledInput (review #4: browsers without a month picker)', () => {
  it('accepts YYYY-MM and the ways people type a month', () => {
    expect(parseFiledInput('2026-03')).toBe('2026-03');
    expect(parseFiledInput('03/2026')).toBe('2026-03');
    expect(parseFiledInput('3/2026')).toBe('2026-03');
    expect(parseFiledInput(' 3-2026 ')).toBe('2026-03');
  });
  it('rejects anything else', () => {
    expect(parseFiledInput('')).toBeNull();
    expect(parseFiledInput('13/2026')).toBeNull();
    expect(parseFiledInput('March 2026')).toBeNull();
    expect(parseFiledInput('2026')).toBeNull();
  });
});

describe('cleanPageLocation (review #3: GA4 must not get the filing month)', () => {
  it('drops the query and hash', () => {
    expect(cleanPageLocation('https://www.mannaos.com/vi/dol-processing-times?step=perm&filed=2026-03#uoc-tinh'))
      .toBe('https://www.mannaos.com/vi/dol-processing-times');
  });
});
