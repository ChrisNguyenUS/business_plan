'use client'

import { CircleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/client'

export default function ConsultationsError({
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  const t = useT().consultations.error
  return (
    <div
      className="bg-background rounded-lg p-12 text-center max-w-4xl border border-line"
    >
      <CircleAlert className="mx-auto size-8 text-fg-light" strokeWidth={1.6} aria-hidden />
      <p className="mt-3 text-fg-secondary font-medium">{t.title}</p>
      <Button type="button" size="sm" className="mt-4" onClick={() => unstable_retry()}>
        {t.retry}
      </Button>
    </div>
  )
}
