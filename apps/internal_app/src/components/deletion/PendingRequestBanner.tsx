'use client'

import { Clock } from 'lucide-react'
import { useLang, useT } from '@/i18n/client'
import { formatDateShort, toAppDate } from '@/i18n/format'
import { actionLabel, type EntityType } from '@/lib/deletion/requests'

export default function PendingRequestBanner({
  entityType,
  requesterName,
  createdAt,
}: {
  entityType: EntityType
  requesterName: string
  createdAt: string
}) {
  const t = useT().deletion
  const lang = useLang()
  const date =
    lang === 'vi'
      ? formatDateShort(toAppDate(createdAt), lang)
      : new Date(createdAt).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' })
  return (
    <div className="flex items-center gap-2 p-4 rounded-lg bg-amber-50 text-sm text-amber-800">
      <Clock className="size-3.5" aria-hidden />
      <span>
        {t.banner(t.actions[entityType] ?? actionLabel(entityType), requesterName, date)}
      </span>
    </div>
  )
}
