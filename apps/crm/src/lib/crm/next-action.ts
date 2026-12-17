import type { FollowUpTask, Prospect } from '@/lib/crm/types'
import type { FollowUp } from '@/lib/followup/status'
import { vi } from '@/i18n/vi'

/**
 * What the "Việc cần làm" cell shows besides the follow-up dot.
 * attemptAt: the newest attempt, when it was not a real conversation.
 * question: the last thing the customer asked. Attempt goes first.
 */
export function nextActionNotes(
  p: Pick<Prospect, 'last_attempt_at' | 'last_contacted_at'>,
  lastQuestion: string | null,
): { attemptAt: string | null; question: string | null } {
  const attemptNewer = p.last_attempt_at !== null && (p.last_contacted_at === null || p.last_attempt_at > p.last_contacted_at)
  return { attemptAt: attemptNewer ? p.last_attempt_at : null, question: lastQuestion }
}

/** The "Việc cần làm" line on Today: the follow-up's own next step, else what the row is in the queue for. */
export function todoLabel(r: { prospect: Pick<Prospect, 'owner_id' | 'last_contacted_at'>; follow: FollowUp; task: Pick<FollowUpTask, 'next_action'> | null }): string {
  const next = r.task?.next_action?.trim()
  if (next) return next
  const t = vi.today.todo
  if (r.follow.reason === 'appointment_today' || r.follow.reason === 'appointment_overdue') return t.appointment
  if (r.prospect.owner_id === null) return t.unclaimed
  if (r.prospect.last_contacted_at === null) return t.firstContact
  if (r.task || r.follow.reason === 'follow_up_today' || r.follow.reason === 'follow_up_overdue') return t.followUp
  return t.stale
}
