import { describe, expect, it } from 'vitest';
import { fromRow, toInsert, type SnapshotRow } from './store';
import type { DolSnapshot } from './types';

const s: DolSnapshot = {
  pwdAsOf: '2026-10-31', permAsOf: '2026-10-31', permDays: { d30: 300, d90: 315, d180: 360 },
  pwdQueues: [{ queue: 'PERM', oews: '2026-08', nonOews: '2026-07' }],
  pwdReviews: { redeterminations: { PERM: '2026-08' }, centerDirector: {} },
  pwdBacklog: { PERM: [{ month: '2026-08', remaining: 14925 }] },
};

describe('store row mapping', () => {
  it('round-trips a snapshot', () => {
    const ins = toInsert(s, 'raw', 'published');
    expect(ins.status).toBe('published');
    expect(ins.raw_source).toBe('raw');
    const row: SnapshotRow = { ...ins, id: 'x', published_at: null, updated_at: '2026-12-02T00:00:00Z' };
    expect(fromRow(row)).toEqual(s);
  });
});
