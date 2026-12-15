import type { Prospect } from '@/lib/crm/types'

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
