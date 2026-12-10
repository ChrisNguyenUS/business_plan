'use client'

import type { JobStatus } from '@/lib/jobs/progress'
import type { ChipTone } from '@/lib/ui/chip-tones'
import { Chip } from '@/components/ui/chip'
import { useT } from '@/i18n/client'

const TONES: Record<JobStatus, ChipTone> = {
  open: 'blue',
  in_progress: 'amber',
  complete: 'green',
}

const LABELS: Record<JobStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  complete: 'Complete',
}

export default function JobStatusBadge({ status }: { status: JobStatus }) {
  const t = useT().jobs.statuses
  return (
    <Chip tone={TONES[status] ?? 'gray'} dot>
      {t[status] ?? LABELS[status] ?? status}
    </Chip>
  )
}
