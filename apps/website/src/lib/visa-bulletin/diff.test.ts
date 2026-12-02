import { describe, expect, it } from 'vitest';
import { diffCutoffs } from './diff';
import type { Cutoff } from './categories';

const date = (category: Cutoff['category'], country: Cutoff['country'], iso: string): Cutoff =>
  ({ chart: 'final_action', category, country, kind: 'date', cutoffDate: iso });
const current = (category: Cutoff['category'], country: Cutoff['country']): Cutoff =>
  ({ chart: 'final_action', category, country, kind: 'current', cutoffDate: null });

describe('diffCutoffs', () => {
  const prev = [date('F4', 'ALL', '2008-01-08'), date('F1', 'ALL', '2015-01-01'), current('EB1', 'ALL'), date('EB2', 'IN', '2013-01-01')];
  const next = [date('F4', 'ALL', '2008-03-22'), date('F1', 'ALL', '2015-01-01'), date('EB1', 'ALL', '2023-01-01'), date('EB5_INFRA', 'ALL', '2020-01-01')];
  const changes = diffCutoffs(prev, next);

  it('lists only cells that changed, with direction and days', () => {
    const f4 = changes.find((c) => c.category === 'F4');
    expect(f4).toMatchObject({ direction: 'forward', days: 74, from: '08JAN08', to: '22MAR08' });
    expect(changes.find((c) => c.category === 'F1')).toBeUndefined();
  });

  it('reports a current category that gets a date as retrogression', () => {
    expect(changes.find((c) => c.category === 'EB1')).toMatchObject({ direction: 'from_current', from: 'C', to: '01JAN23' });
  });

  it('reports rows that appear or disappear', () => {
    expect(changes.find((c) => c.category === 'EB5_INFRA')?.direction).toBe('added');
    expect(changes.find((c) => c.category === 'EB2')?.direction).toBe('removed');
  });
});
