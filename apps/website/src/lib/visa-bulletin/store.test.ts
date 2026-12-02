import { describe, expect, it } from 'vitest';
import { toRows, fromRows, officialSourceUrl } from './store';
import type { Cutoff } from './categories';

const cutoffs: Cutoff[] = [
  { chart: 'final_action', category: 'F4', country: 'ALL', kind: 'date', cutoffDate: '2012-10-22' },
  { chart: 'dates_for_filing', category: 'F2A', country: 'MX', kind: 'current', cutoffDate: null },
];

describe('toRows / fromRows', () => {
  it('maps cutoffs to table rows and back', () => {
    const rows = toRows('b1', cutoffs);
    expect(rows[0]).toEqual({ bulletin_id: 'b1', chart: 'final_action', category: 'F4', country: 'ALL', kind: 'date', cutoff_date: '2012-10-22' });
    expect(fromRows(rows)).toEqual(cutoffs);
  });
});

describe('officialSourceUrl', () => {
  it('files October–December under the next fiscal year', () => {
    expect(officialSourceUrl('2026-12-01')).toBe(
      'https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin/2027/visa-bulletin-for-december-2026.html');
    expect(officialSourceUrl('2026-09-01')).toBe(
      'https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin/2026/visa-bulletin-for-september-2026.html');
  });
});
