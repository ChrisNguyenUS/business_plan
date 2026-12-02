import { describe, expect, it } from 'vitest';
import { calendarShift, formatShift, highlights } from './summary';
import type { CutoffChange } from './diff';

describe('calendarShift', () => {
  it('counts whole months then days', () => {
    expect(calendarShift('2008-01-08', '2008-03-22')).toEqual({ sign: 1, months: 2, days: 14 });
    expect(calendarShift('2012-02-01', '2011-12-01')).toEqual({ sign: -1, months: 2, days: 0 });
    expect(calendarShift('2020-01-31', '2020-03-01')).toEqual({ sign: 1, months: 1, days: 1 });
  });
});

describe('formatShift', () => {
  it('writes the shift in Vietnamese and English', () => {
    expect(formatShift('2008-01-08', '2008-03-22', 'vi')).toBe('tiến 2 tháng 14 ngày');
    expect(formatShift('2008-01-08', '2008-03-22', 'en')).toBe('advanced 2 months 14 days');
    expect(formatShift('2012-02-01', '2011-12-01', 'vi')).toBe('lùi 2 tháng');
    expect(formatShift('2014-01-22', '2014-02-05', 'en')).toBe('advanced 14 days');
    expect(formatShift('2013-01-01', '2020-01-01', 'vi')).toBe('tiến 7 năm');
  });
});

describe('highlights', () => {
  const ch = (p: Partial<CutoffChange>): CutoffChange => ({
    chart: 'final_action', category: 'F4', country: 'ALL', direction: 'forward', from: '08JAN08', to: '22MAR08', days: 74, ...p,
  });

  it('keeps the All Areas column, family first, Final Action before Filing', () => {
    const h = highlights([
      ch({ category: 'EB3_OW', chart: 'dates_for_filing' }),
      ch({ country: 'IN' }),
      ch({ category: 'F1', chart: 'dates_for_filing' }),
      ch({ category: 'F4' }),
    ], 'ALL');
    expect(h.map((x) => `${x.chart}:${x.category}`)).toEqual(['final_action:F4', 'dates_for_filing:F1', 'dates_for_filing:EB3_OW']);
  });
});
