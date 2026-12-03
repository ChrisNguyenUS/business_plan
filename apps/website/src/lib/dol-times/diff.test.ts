import { describe, expect, it } from 'vitest';
import { diffSnapshots } from './diff';
import type { DolSnapshot } from './types';

const base: DolSnapshot = {
  pwdAsOf: '2026-09-30', permAsOf: '2026-09-30',
  permDays: { d30: 290, d90: 315, d180: 360 },
  pwdQueues: [{ queue: 'PERM', oews: '2026-07', nonOews: '2026-07' }, { queue: 'H-2B', oews: '2026-09', nonOews: null }],
  pwdReviews: { redeterminations: {}, centerDirector: {} }, pwdBacklog: { PERM: [] },
};

describe('diffSnapshots', () => {
  it('lists only changed values, PERM first', () => {
    const next: DolSnapshot = { ...base, permDays: { ...base.permDays, d30: 300 },
      pwdQueues: [{ queue: 'PERM', oews: '2026-08', nonOews: '2026-07' }, base.pwdQueues[1]] };
    expect(diffSnapshots(base, next)).toEqual([
      { key: 'perm.d30', from: 290, to: 300 },
      { key: 'pwd.PERM.oews', from: '2026-07', to: '2026-08' },
    ]);
  });
  it('a queue that appears or disappears counts as null on the other side', () => {
    const next: DolSnapshot = { ...base, pwdQueues: [base.pwdQueues[0]] };
    expect(diffSnapshots(base, next)).toEqual([{ key: 'pwd.H-2B.oews', from: '2026-09', to: null }]);
  });
  it('identical -> empty', () => {
    expect(diffSnapshots(base, base)).toEqual([]);
  });
});
