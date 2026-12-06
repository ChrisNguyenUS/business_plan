import type { FamilyCopy } from '@/lib/portal/family-copy';
import { isComplete, passportState, type FamilyPerson } from '@/lib/portal/family';

export function FamilyBadges({ person, today, text }: { person: FamilyPerson; today: string; text: FamilyCopy }) {
  const complete = isComplete(person, today);
  const passport = passportState(person.passport_expires_on, today);
  return (
    <span className="flex flex-wrap gap-1.5">
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${complete ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
        {complete ? text.complete : text.incomplete}
      </span>
      {passport === 'expiring' && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">{text.passportExpiring}</span>}
      {passport === 'expired' && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">{text.passportExpired}</span>}
    </span>
  );
}
