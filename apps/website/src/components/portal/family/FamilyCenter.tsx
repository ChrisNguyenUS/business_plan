import type { PortalLocale } from '@/lib/portal/copy';
import type { PortalCaseFamily } from '@/lib/portal/family';

// Temporary stub, replaced in Task 10.
export function FamilyCenter({ family }: { family: PortalCaseFamily; locale: PortalLocale; onChanged: () => void }) {
  return <p>{family.people.length}</p>;
}
