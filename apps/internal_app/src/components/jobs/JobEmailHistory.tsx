'use client'

import { Chip } from '@/components/ui/chip'
import { useLang, useT } from '@/i18n/client'
import { formatTimeAgo } from '@/i18n/format'
import type { NotificationRow } from '@/lib/jobs/types'

const KIND_LABEL: Record<NotificationRow['kind'], string> = {
  step_done: 'Step done',
  step_waiting_client: 'Waiting on client',
}

export default function JobEmailHistory({ notifications }: { notifications: NotificationRow[] }) {
  const t = useT().jobs.emails
  const lang = useLang()
  return (
    <div className="bg-background rounded-lg p-6 border border-line">
      <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
        {t.title}
      </h3>
      {notifications.length === 0 ? (
        <p className="text-sm text-fg-tertiary py-4 text-center">{t.empty}</p>
      ) : (
        <ul className="divide-y divide-line-light">
          {notifications.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0">
              <Chip tone={n.status === 'sent' ? 'green' : 'red'}>
                {t.statuses[n.status] ?? n.status}
              </Chip>
              <span className="text-sm text-fg">{n.to_email}</span>
              <span className="text-xs text-fg-tertiary">
                {t.kinds[n.kind] ?? KIND_LABEL[n.kind]}
                {n.step ? t.step(n.step.position, n.step.title_en) : t.stepRemoved}
                {' · '}
                {formatTimeAgo(n.created_at, lang)}
              </span>
              {n.error && <span className="w-full text-xs text-red-600">{n.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
