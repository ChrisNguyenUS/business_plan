import { describe, expect, it } from 'vitest';
import { needsReminder } from './reminder';

describe('needsReminder', () => {
  it('no data at all -> remind', () => {
    expect(needsReminder('2026-12-09', null)).toBe(true);
  });
  it('latest is October data on Dec 9 -> November data is due -> remind', () => {
    expect(needsReminder('2026-12-09', '2026-10-31')).toBe(true);
  });
  it('November data already in -> quiet', () => {
    expect(needsReminder('2026-12-09', '2026-11-30')).toBe(false);
  });
  it('January: previous month is December of last year', () => {
    expect(needsReminder('2027-01-12', '2026-11-30')).toBe(true);
    expect(needsReminder('2027-01-12', '2026-12-31')).toBe(false);
  });
});
