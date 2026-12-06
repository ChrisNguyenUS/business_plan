import type { PortalData, ServiceKey } from './types';

// Fixed related-service rules (spec Part 2). Order matters: first is strongest.
const RULES: Partial<Record<ServiceKey, ServiceKey[]>> = {
  business: ['tax', 'insurance', 'ai'],
  immigration: ['personal-documents', 'tax', 'insurance'],
  tax: ['business', 'insurance'],
  insurance: ['tax', 'business'],
  ai: ['business', 'tax'],
};
// Nothing owned yet (or the file did not load): the core services.
const DEFAULT: ServiceKey[] = ['immigration', 'tax', 'insurance'];
const MAX = 3;

/** Immigration first when there is a case or EB-3 case, then job types by count. */
export function ownedServices(data: PortalData): ServiceKey[] {
  const counts = new Map<ServiceKey, number>();
  if (data.cases.length || data.eb3.length) counts.set('immigration', Number.MAX_SAFE_INTEGER);
  for (const j of data.jobs) counts.set(j.service_type, (counts.get(j.service_type) ?? 0) + 1);
  // Map keeps insertion order, and sort is stable, so ties keep first appearance.
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

export function suggestServices(owned: ServiceKey[]): ServiceKey[] {
  if (!owned.length) return DEFAULT.slice(0, MAX);
  const out: ServiceKey[] = [];
  for (const o of owned) {
    for (const s of RULES[o] ?? []) {
      if (!owned.includes(s) && !out.includes(s)) out.push(s);
    }
  }
  return out.slice(0, MAX);
}
