import { describe, expect, it } from 'vitest';
import { ownedServices, suggestServices } from './suggest';
import { EMPTY_PORTAL, type PortalJob } from './types';

const job = (service_type: PortalJob['service_type'], id: string = service_type): PortalJob => ({
  id, service_type, template_key: null, title_en: null, title_vi: null, status: 'open', updated_at: '2026-12-01T00:00:00Z', steps: [],
});

describe('ownedServices', () => {
  it('puts immigration first when there is a case or an EB-3 case, then job types by count', () => {
    const data = { ...EMPTY_PORTAL, jobs: [job('tax', 'a'), job('business', 'b'), job('business', 'c')], cases: [{ id: 'k', case_type: 'n400', status: 'submitted' as const, forms: [] }] };
    expect(ownedServices(data)).toEqual(['immigration', 'business', 'tax']);
  });
});

describe('suggestServices', () => {
  it('follows the rule table, skipping what the client has, at most three', () => {
    expect(suggestServices(['business'])).toEqual(['tax', 'insurance', 'ai']);
    expect(suggestServices(['immigration'])).toEqual(['personal-documents', 'tax', 'insurance']);
    expect(suggestServices(['immigration', 'tax'])).toEqual(['personal-documents', 'insurance', 'business']);
    expect(suggestServices(['business', 'tax', 'insurance', 'ai'])).toEqual([]);
  });

  it('suggests the core services when the client has nothing yet', () => {
    expect(suggestServices([])).toEqual(['immigration', 'tax', 'insurance']);
  });
});
