import { describe, expect, it } from 'vitest';
import { checkPriorityDate, type BulletinForCheck } from './check';
import type { Cutoff } from './categories';
import type { SeriesPoint } from './history';
import { addMonths } from './format';

const fa = (category: Cutoff['category'], country: Cutoff['country'], iso: string | 'C' | 'U'): Cutoff => ({
  chart: 'final_action', category, country,
  kind: iso === 'C' ? 'current' : iso === 'U' ? 'unavailable' : 'date',
  cutoffDate: iso === 'C' || iso === 'U' ? null : iso,
});
const dff = (c: Cutoff): Cutoff => ({ ...c, chart: 'dates_for_filing' });

const bulletin: BulletinForCheck = {
  month: '2026-12-01',
  uscisFamilyChart: 'dates_for_filing',
  uscisEmploymentChart: null,
  cutoffs: [
    fa('F4', 'ALL', '2012-10-22'),
    dff(fa('F4', 'ALL', '2012-11-01')),
    fa('F4', 'PH', '2009-05-15'),
    fa('EB3_OW', 'ALL', '2022-06-01'),
    fa('EB3_OW', 'VN', '2021-01-01'),
    fa('EB1', 'ALL', 'C'),
    fa('EB4_RW', 'ALL', 'U'),
  ],
};

/** 61 monthly points ending at the bulletin month, moving `step` days a month */
function steady(endIso: string, step: number): SeriesPoint[] {
  const end = Date.parse(`${endIso}T00:00:00Z`);
  return Array.from({ length: 61 }, (_, i) => {
    const back = 60 - i;
    return {
      month: addMonths('2026-12-01', -back),
      kind: 'date' as const,
      cutoffDate: new Date(end - back * step * 86_400_000).toISOString().slice(0, 10),
    };
  });
}

describe('checkPriorityDate', () => {
  it('abroad uses Final Action and says the date is reached when PD is before the cut-off', () => {
    const r = checkPriorityDate({ category: 'F4', birthCountry: 'VN', filing: 'abroad', priorityDate: '2012-01-01' }, bulletin, []);
    expect(r).toMatchObject({ chart: 'final_action', chartReason: 'consular', column: 'ALL', status: 'current' });
  });

  it('a PD equal to the cut-off is not yet current (must be earlier)', () => {
    const r = checkPriorityDate({ category: 'F4', birthCountry: 'VN', filing: 'abroad', priorityDate: '2012-10-22' }, bulletin, []);
    expect(r.status).toBe('not_yet');
  });

  it('in the U.S. follows the USCIS chart choice for the group', () => {
    const r = checkPriorityDate({ category: 'F4', birthCountry: 'VN', filing: 'in_us', priorityDate: '2012-10-25' }, bulletin, []);
    expect(r).toMatchObject({ chart: 'dates_for_filing', chartReason: 'uscis', status: 'current' });
  });

  it('falls back to Final Action when USCIS has not chosen', () => {
    const r = checkPriorityDate({ category: 'EB3_OW', birthCountry: 'OTHER', filing: 'in_us', priorityDate: '2020-01-01' }, bulletin, []);
    expect(r).toMatchObject({ chart: 'final_action', chartReason: 'uscis_unknown' });
  });

  it('uses the Vietnam column when the bulletin prints one', () => {
    const r = checkPriorityDate({ category: 'EB3_OW', birthCountry: 'VN', filing: 'abroad', priorityDate: '2021-06-01' }, bulletin, []);
    expect(r).toMatchObject({ column: 'VN', status: 'not_yet' });
  });

  it('maps birth countries to their column', () => {
    const r = checkPriorityDate({ category: 'F4', birthCountry: 'PH', filing: 'abroad', priorityDate: '2009-01-01' }, bulletin, []);
    expect(r).toMatchObject({ column: 'PH', status: 'current' });
  });

  it('reports C and U', () => {
    expect(checkPriorityDate({ category: 'EB1', birthCountry: 'VN', filing: 'abroad', priorityDate: '2026-01-01' }, bulletin, []).status).toBe('current');
    expect(checkPriorityDate({ category: 'EB4_RW', birthCountry: 'VN', filing: 'abroad', priorityDate: '2020-01-01' }, bulletin, []).status).toBe('unavailable');
  });

  it('estimates a range from the fastest and slowest of the 12/24/60-month paces', () => {
    // steady 10 days/month for 60 months; PD is 365 days after the cut-off
    const series = steady('2012-10-22', 10);
    const r = checkPriorityDate({ category: 'F4', birthCountry: 'VN', filing: 'abroad', priorityDate: '2013-10-22' }, bulletin, series);
    expect(r.estimate).toEqual({ kind: 'range', earliest: addMonths('2026-12-01', 37), latest: addMonths('2026-12-01', 37), paceDaysPerMonth: 10 });
  });

  it('gives no estimate with too little history or no forward movement', () => {
    const pd = { category: 'F4' as const, birthCountry: 'VN' as const, filing: 'abroad' as const, priorityDate: '2013-10-22' };
    expect(checkPriorityDate(pd, bulletin, steady('2012-10-22', 10).slice(-6)).estimate).toEqual({ kind: 'unknown', reason: 'not_enough_history' });
    expect(checkPriorityDate(pd, bulletin, steady('2012-10-22', 0)).estimate).toEqual({ kind: 'unknown', reason: 'not_moving' });
  });

  it('caps very long waits at 30 years', () => {
    const r = checkPriorityDate({ category: 'F4', birthCountry: 'VN', filing: 'abroad', priorityDate: '2025-01-01' }, bulletin, steady('2012-10-22', 1));
    expect(r.estimate).toMatchObject({ kind: 'over_30_years' });
  });
});
