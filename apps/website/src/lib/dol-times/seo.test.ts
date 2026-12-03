import { describe, expect, it } from 'vitest';
import { dolJsonLd, dolMetadata } from './seo';
import type { DolSnapshot } from './types';

const s: DolSnapshot = {
  pwdAsOf: '2026-10-31', permAsOf: '2026-10-31', permDays: { d30: 300, d90: 315, d180: 360 },
  pwdQueues: [{ queue: 'PERM', oews: '2026-08', nonOews: '2026-07' }],
  pwdReviews: { redeterminations: {}, centerDirector: {} }, pwdBacklog: { PERM: [] },
};

describe('DOL times SEO', () => {
  it('VI title and description carry the live numbers', () => {
    const m = dolMetadata('vi', s);
    expect(String(m.title)).toContain('PERM');
    expect(m.description).toContain('300–360 ngày');
    expect(m.description).toContain('tháng 8/2026');
    expect(m.alternates?.canonical).toBeDefined();
  });
  it('JSON-LD has a Dataset credited to the Department of Labor, no partner name', () => {
    const json = JSON.stringify(dolJsonLd('en', s));
    expect(json).toContain('"Dataset"');
    expect(json).toContain('U.S. Department of Labor');
    expect(json).toContain('"dateModified":"2026-10-31"');
  });
});
