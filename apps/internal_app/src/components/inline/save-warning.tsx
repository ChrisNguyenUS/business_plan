'use client'

import { TriangleAlert } from 'lucide-react'
import { useT } from '@/i18n/client'

/** The ⚠ next to a cell whose last save was refused; the reason is in the tooltip and read aloud. */
export function SaveWarning({ reason }: { reason: string }) {
  const t = useT().list.inline
  return (
    <span className="shrink-0 text-amber-600" title={reason}>
      <TriangleAlert className="size-3.5" aria-hidden />
      <span role="alert" className="sr-only">
        {t.notSaved(reason)}
      </span>
    </span>
  )
}
