import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { DOCUMENTS_COPY } from './documents-copy';
import { DOCUMENT_STATUSES } from './documents';

describe('documents copy', () => {
  it('is attached to both locales of the portal copy', () => {
    expect(PORTAL_COPY.en.documents.nav).toBe('Documents');
    expect(PORTAL_COPY.vi.documents.nav).toBe('Giấy tờ');
  });

  it('has a label for every status in both languages, and no empty strings anywhere', () => {
    for (const locale of ['en', 'vi'] as const) {
      const c = DOCUMENTS_COPY[locale];
      for (const s of DOCUMENT_STATUSES) expect(c.status[s].length).toBeGreaterThan(0);
      const strings = JSON.stringify(c, (_k, v) => (typeof v === 'function' ? v('A', 'B') : v));
      expect(strings).not.toMatch(/""/);
    }
  });

  it('states the file rules and the empty state the spec asks for', () => {
    expect(DOCUMENTS_COPY.en.dialog.rules).toBe('PDF, JPG or PNG · up to 10 MB');
    expect(DOCUMENTS_COPY.en.emptyAll).toBe('Manna has not requested any documents yet.');
    expect(DOCUMENTS_COPY.vi.dialog.rules).toBe('PDF, JPG hoặc PNG · tối đa 10 MB');
  });
});
