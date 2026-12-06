import { describe, expect, it } from 'vitest';
import { PORTAL_COPY, toPortalLocale } from './copy';
import { CASE_STATUSES, EB3_STAGES, SERVICE_KEYS } from './types';

describe('portal copy', () => {
  it.each(['vi', 'en'] as const)('names every EB-3 stage, case status and service in %s', (loc) => {
    const c = PORTAL_COPY[loc];
    for (const s of EB3_STAGES) expect(c.eb3Stage[s]).toMatch(/\S/);
    for (const s of CASE_STATUSES) expect(c.caseStatus[s]).toMatch(/\S/);
    for (const k of SERVICE_KEYS) {
      expect(c.service[k].name).toMatch(/\S/);
      expect(c.service[k].line).toMatch(/\S/);
    }
  });

  it('falls back to Vietnamese for anything but en', () => {
    expect(toPortalLocale('en')).toBe('en');
    expect(toPortalLocale('fr')).toBe('vi');
    expect(toPortalLocale(undefined)).toBe('vi');
  });
});
