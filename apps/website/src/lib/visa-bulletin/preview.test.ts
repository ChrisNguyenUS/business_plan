import { describe, expect, it } from 'vitest';
import { parseCorrections, summarize } from './preview';
import type { Cutoff } from './categories';

describe('parseCorrections', () => {
  it('reads one WRONG=RIGHT pair per line and ignores blanks', () => {
    expect(parseCorrections('15UL24=15JUL24\n\n O8AUG06 = 08AUG06 ')).toEqual({ ok: true, corrections: { '15UL24': '15JUL24', O8AUG06: '08AUG06' } });
  });

  it('rejects a line that is not a pair or whose right side is not a bulletin value', () => {
    expect(parseCorrections('15UL24').ok).toBe(false);
    expect(parseCorrections('15UL24=july').ok).toBe(false);
  });
});

describe('summarize', () => {
  const c = (chart: Cutoff['chart'], category: Cutoff['category']): Cutoff => ({ chart, category, country: 'ALL', kind: 'current', cutoffDate: null });

  it('counts rows and columns per chart', () => {
    const s = summarize([c('final_action', 'F1'), c('final_action', 'EB1'), c('dates_for_filing', 'F1')]);
    expect(s).toEqual({ cells: 3, final_action: { family: 1, employment: 1 }, dates_for_filing: { family: 1, employment: 0 } });
  });
});
