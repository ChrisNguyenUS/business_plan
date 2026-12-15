import { FollowUpBadge } from '@/components/followup/FollowUpBadge'
import type { FollowUp } from '@/lib/followup/status'
import type { Prospect } from '@/lib/crm/types'
import { formatChicago } from '@/lib/crm/format'
import { vi } from '@/i18n/vi'

/** "Việc cần làm": follow-up dot, then the last question the customer asked, or the last unanswered attempt. */
export function NextAction({ prospect: p, follow, lastQuestion }: { prospect: Prospect; follow: FollowUp; lastQuestion: string | null }) {
  const attemptNewer = p.last_attempt_at !== null && (p.last_contacted_at === null || p.last_attempt_at > p.last_contacted_at)
  const note = lastQuestion ?? (attemptNewer && p.last_attempt_at ? vi.today.lastAttempt(formatChicago(p.last_attempt_at)) : null)
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <FollowUpBadge follow={follow} />
      {note && <p className="line-clamp-2 text-xs text-neutral-500">{note}</p>}
    </div>
  )
}
