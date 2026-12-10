'use client'

import { useT } from '@/i18n/client'
import { Skeleton } from '@/components/ui/skeleton'

// Shown at once when a sidebar link is clicked, while the next page's data
// loads. The sidebar (layout) stays in place; only the page area changes.
export default function Loading() {
  const t = useT()
  return (
    <div role="status" aria-label={t.common.loading} className="space-y-4">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-9 w-full" />
      <div className="space-y-2">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  )
}
