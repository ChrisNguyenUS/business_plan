import { StatusBadge } from '@/components/portal/StatusBadge';
import type { DocumentStatus } from '@/lib/portal/documents';
import type { MilestoneStatus } from '@/lib/portal/types';

// Reuses the one portal badge style; each document status borrows a milestone tone.
const TONE: Record<DocumentStatus, MilestoneStatus> = {
  required: 'upcoming',
  uploaded: 'current',
  under_review: 'waiting_government',
  approved: 'completed',
  action_required: 'action_required',
  not_applicable: 'not_applicable',
};

export function DocStatusBadge({ status, label }: { status: DocumentStatus; label: string }) {
  return <StatusBadge status={TONE[status]} label={label} />;
}
