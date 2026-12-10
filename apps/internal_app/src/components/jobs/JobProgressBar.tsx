'use client'

import { useT } from '@/i18n/client'
import { formatProgressLabel, type Progress } from '@/lib/jobs/progress'

export default function JobProgressBar({
  progress,
  stepCount,
}: {
  progress: Progress
  stepCount: number
}) {
  const t = useT().jobs
  // formatProgressLabel feeds the client emails, so only the one word is swapped here.
  const label = stepCount > 0 && progress.total === 0 ? t.allSkipped : formatProgressLabel(progress, stepCount)
  return (
    <div className="flex items-center gap-3 min-w-36">
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-label={t.progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
      >
        <div className="h-full rounded-full bg-brand" style={{ width: `${progress.percent}%` }} />
      </div>
      <span className="min-w-16 whitespace-nowrap text-right text-xs text-fg-tertiary tabular-nums">
        {label}
      </span>
    </div>
  )
}
