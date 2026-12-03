import { describe, expect, it } from 'vitest';
import { changeSentences, estimateSentence } from './copy';

describe('estimateSentence', () => {
  it('expected PERM range in Vietnamese', () => {
    const r = estimateSentence({ kind: 'expected', from: '2026-12', to: '2027-03', future: false }, { step: 'perm', filed: '2026-03' }, 'vi');
    expect(r.range).toBe('tháng 12/2026 – tháng 3/2027');
    expect(r.label).toBe('Dự kiến');
  });
  it('future filing says "nếu nộp"', () => {
    const r = estimateSentence({ kind: 'expected', from: '2027-12', to: '2028-03', future: true }, { step: 'perm', filed: '2027-02' }, 'vi');
    expect(r.why).toMatch(/nếu nộp/i);
  });
  it('too_old points to plc.doleta.gov and has no range', () => {
    const r = estimateSentence({ kind: 'too_old' }, { step: 'perm', filed: '2022-01' }, 'vi');
    expect(r.range).toBeNull();
    expect(r.why).toMatch(/plc\.doleta\.gov/);
  });
  it('past_average mentions FLAG and Audit', () => {
    const r = estimateSentence({ kind: 'past_average', from: '2026-03', to: '2026-06' }, { step: 'perm', filed: '2025-06' }, 'vi');
    expect(r.why).toMatch(/FLAG/);
    expect(r.why).toMatch(/Audit/);
  });
  it('English mirror', () => {
    const r = estimateSentence({ kind: 'in_process', processing: '2026-08' }, { step: 'pwd', filed: '2026-07', queue: 'PERM', source: 'oews' }, 'en');
    expect(r.why).toMatch(/August 2026/);
  });
});

describe('changeSentences', () => {
  it('PERM faster + PWD moved', () => {
    expect(changeSentences([
      { key: 'perm.d30', from: 310, to: 300 },
      { key: 'pwd.PERM.oews', from: '2026-07', to: '2026-08' },
      { key: 'pwd.H-2B.oews', from: '2026-08', to: '2026-09' },
    ], 'vi')).toEqual([
      'PERM nhanh hơn 10 ngày so với tháng trước (trung bình 30 ngày: 310 → 300 ngày).',
      'PWD loại PERM tiến từ tháng 7/2026 sang tháng 8/2026.',
    ]);
  });
  it('nothing relevant -> empty', () => {
    expect(changeSentences([{ key: 'pwd.H-2B.oews', from: '2026-08', to: '2026-09' }], 'vi')).toEqual([]);
  });
});
