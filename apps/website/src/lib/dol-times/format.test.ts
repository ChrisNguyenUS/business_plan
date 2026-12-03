import { describe, expect, it } from 'vitest';
import { addDaysIso, addMonthsYm, dateLabel, daysToMonths, isYm, lastDayIso, monthLabel, monthsBetween, parseUsDate, ymOf } from './format';

describe('format', () => {
  it('parseUsDate rejects impossible dates', () => {
    expect(parseUsDate('10/31/2026')).toBe('2026-10-31');
    expect(parseUsDate('02/30/2026')).toBeNull();
  });
  it('month arithmetic crosses years', () => {
    expect(ymOf('2026-10-31')).toBe('2026-10');
    expect(addMonthsYm('2026-11', 2)).toBe('2027-01');
    expect(addMonthsYm('2026-01', -1)).toBe('2025-12');
    expect(monthsBetween('2026-08', '2026-10')).toBe(2);
    expect(monthsBetween('2026-10', '2026-08')).toBe(-2);
  });
  it('day arithmetic', () => {
    expect(addDaysIso('2026-03-01', 300)).toBe('2026-12-26');
    expect(addDaysIso('2026-03-31', 360)).toBe('2027-03-26');
    expect(lastDayIso('2026-02')).toBe('2026-02-28');
    expect(lastDayIso('2028-02')).toBe('2028-02-29');
  });
  it('days to months rounds to nearest', () => {
    expect(daysToMonths(300)).toBe(10);
    expect(daysToMonths(360)).toBe(12);
  });
  it('isYm', () => {
    expect(isYm('2026-03')).toBe(true);
    expect(isYm('2026-13')).toBe(false);
    expect(isYm('2026-3')).toBe(false);
  });
  it('labels', () => {
    expect(monthLabel('2026-08', 'vi')).toBe('tháng 8/2026');
    expect(monthLabel('2026-08', 'en')).toBe('August 2026');
    expect(dateLabel('2026-10-31', 'vi')).toBe('31/10/2026');
    expect(dateLabel('2026-10-31', 'en')).toBe('October 31, 2026');
  });
});
