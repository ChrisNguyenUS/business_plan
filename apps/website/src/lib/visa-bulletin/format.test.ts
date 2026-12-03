import { describe, expect, it } from 'vitest';
import { parseBulletinDate, toBulletinCode, formatViDate, formatTableDate, addMonths, monthKey } from './format';

describe('parseBulletinDate', () => {
  it('reads DDMMMYY into an ISO date', () => {
    expect(parseBulletinDate('22JAN21')).toBe('2021-01-22');
    expect(parseBulletinDate('01NOV13')).toBe('2013-11-01');
  });

  it('puts two-digit years 70-99 in the 1900s', () => {
    expect(parseBulletinDate('01DEC94')).toBe('1994-12-01');
    expect(parseBulletinDate('15NOV97')).toBe('1997-11-15');
  });

  it('rejects impossible or malformed dates', () => {
    expect(parseBulletinDate('31FEB21')).toBeNull();
    expect(parseBulletinDate('00JAN21')).toBeNull();
    expect(parseBulletinDate('22XYZ21')).toBeNull();
    expect(parseBulletinDate('2JAN21')).toBeNull();
    expect(parseBulletinDate('O8AUG06')).toBeNull();
  });

  it('accepts 29 Feb only in leap years', () => {
    expect(parseBulletinDate('29FEB24')).toBe('2024-02-29');
    expect(parseBulletinDate('29FEB23')).toBeNull();
  });
});

describe('toBulletinCode', () => {
  it('is the inverse of parseBulletinDate', () => {
    expect(toBulletinCode('2021-01-22')).toBe('22JAN21');
    expect(toBulletinCode('1994-12-01')).toBe('01DEC94');
  });
});

describe('formatViDate', () => {
  it('writes day/month/year without leading zeros', () => {
    expect(formatViDate('2022-06-01')).toBe('1/6/2022');
    expect(formatViDate('2015-03-15')).toBe('15/3/2015');
  });
});

describe('month helpers', () => {
  it('builds YYYY-MM keys and steps across years', () => {
    expect(monthKey('2026-12-01')).toBe('2026-12');
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-01', -1)).toBe('2025-12-01');
  });
});

describe('formatTableDate', () => {
  it('writes day-month-year for Vietnamese readers', () => {
    expect(formatTableDate('2001-04-22', 'vi')).toBe('22/04/01');
  });

  it('writes month-day-year for English readers', () => {
    expect(formatTableDate('2001-04-22', 'en')).toBe('04/22/01');
  });
});
