'use client'

import { FollowUpBadge } from '@/components/followup/FollowUpBadge'
import type { FollowUp } from '@/lib/followup/status'
import type { FollowUpTask, Prospect } from '@/lib/crm/types'
import { formatShort } from '@/lib/crm/tz'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { nextActionNotes } from '@/lib/crm/next-action'
import { vi } from '@/i18n/vi'

/** "Việc cần làm": follow-up dot, then the last question the customer asked, or the last unanswered attempt. */
/** `task`: the open follow-up, when the caller has it (Today); its time and next step come first. */
export function NextAction({ prospect: p, follow, lastQuestion, task = null }: { prospect: Prospect; follow: FollowUp; lastQuestion: string | null; task?: FollowUpTask | null }) {
  const tz = useTimeZone()
  const { attemptAt, question } = nextActionNotes(p, lastQuestion)
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <FollowUpBadge follow={follow} />
      {task && (
        <p className="line-clamp-1 text-xs font-medium text-neutral-700">
          {vi.today.followUpAt(formatShort(task.due_at, tz))}{task.next_action ? ` · ${task.next_action}` : ''}
        </p>
      )}
      {attemptAt && <p className="line-clamp-1 text-xs text-neutral-500">{vi.today.lastAttempt(formatShort(attemptAt, tz))}</p>}
      {question && <p className="line-clamp-1 text-xs text-neutral-500">{question}</p>}
    </div>
  )
}
