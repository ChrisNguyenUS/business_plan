'use client'

import type { FollowUp } from '@/lib/followup/status'
import type { FollowUpTask } from '@/lib/crm/types'
import type { ListProspect } from '@/lib/crm/list'
import { formatShort } from '@/lib/crm/tz'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { nextActionNotes, todoLabel } from '@/lib/crm/next-action'
import { vi } from '@/i18n/vi'

/** "Việc cần làm": the next step, then the last unanswered attempt or the last question the customer asked. */
export function NextAction({ prospect: p, follow, lastQuestion, task = null }: { prospect: ListProspect; follow: FollowUp; lastQuestion: string | null; task?: FollowUpTask | null }) {
  const tz = useTimeZone()
  const { attemptAt, question } = nextActionNotes(p, lastQuestion)
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <p className="line-clamp-2 text-sm text-neutral-800">{todoLabel({ prospect: p, follow, task })}</p>
      {attemptAt && <p className="line-clamp-1 text-xs text-neutral-500">{vi.today.lastAttempt(formatShort(attemptAt, tz))}</p>}
      {question && <p className="line-clamp-1 text-xs text-neutral-500">“{question}”</p>}
    </div>
  )
}
