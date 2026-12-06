import { EB3_NUMBER_KEYS, EB3_TEXT_KEYS, type PortalEb3 } from './types';

/** A minimal EB-3 case for tests: every fact blank, no milestones, no events. */
export function eb3Case(over: Partial<PortalEb3> = {}): PortalEb3 {
  const blank = Object.fromEntries([...EB3_TEXT_KEYS, ...EB3_NUMBER_KEYS].map((key) => [key, null]));
  return {
    ...blank,
    id: 'e1',
    stage: 'screening',
    path: 'vn_consular',
    wage_unit: null,
    dependents_count: 0,
    milestones: [],
    events: [],
    ...over,
  } as PortalEb3;
}
