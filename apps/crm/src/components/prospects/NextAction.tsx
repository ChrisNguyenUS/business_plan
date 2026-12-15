import { FollowUpBadge } from '@/components/followup/FollowUpBadge'
import type { FollowUp } from '@/lib/followup/status'
import type { Prospect } from '@/lib/crm/types'
import { formatChicago } from '@/lib/crm/format'
import { nextActionNotes } from '@/lib/crm/next-action'
import { vi } from '@/i18n/vi'

/** "Việc cần làm": follow-up dot, then the last question the customer asked, or the last unanswered attempt. */
export function NextAction({ prospect: p, follow, lastQuestion }: { prospect: Prospect; follow: FollowUp; lastQuestion: string | null }) {
  const { attemptAt, question } = nextActionNotes(p, lastQuestion)
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <FollowUpBadge follow={follow} />
      {attemptAt && <p className="line-clamp-1 text-xs text-neutral-500">{vi.today.lastAttempt(formatChicago(attemptAt))}</p>}
      {question && <p className="line-clamp-1 text-xs text-neutral-500">{question}</p>}
    </div>
  )
}
