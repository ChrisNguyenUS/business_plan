import { formatProgressLabel, type Progress } from '@/lib/jobs/progress'

export default function JobProgressBar({
  progress,
  stepCount,
}: {
  progress: Progress
  stepCount: number
}) {
  return (
    <div className="flex items-center gap-3 min-w-36">
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-label="Job progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
      >
        <div className="h-full rounded-full bg-brand" style={{ width: `${progress.percent}%` }} />
      </div>
      <span className="min-w-16 whitespace-nowrap text-right text-xs text-fg-tertiary tabular-nums">
        {formatProgressLabel(progress, stepCount)}
      </span>
    </div>
  )
}
