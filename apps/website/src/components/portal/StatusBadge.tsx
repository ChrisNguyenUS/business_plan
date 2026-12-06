import type { MilestoneStatus } from '@/lib/portal/types';

const TONES: Record<MilestoneStatus, string> = {
  completed: 'bg-green-50 text-green-700',
  current: 'bg-teal-light text-primary',
  upcoming: 'bg-muted text-muted-foreground',
  waiting_government: 'bg-sky-50 text-sky-700',
  action_required: 'bg-amber-50 text-amber-800',
  on_hold: 'bg-slate-100 text-slate-600',
  not_applicable: 'bg-muted text-muted-foreground',
};

/** One badge style for every status in the portal. */
export function StatusBadge({ status, label }: { status: MilestoneStatus; label: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[status]}`}>{label}</span>;
}
