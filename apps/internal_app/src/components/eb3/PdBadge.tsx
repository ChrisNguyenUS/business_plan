'use client'

import { Chip } from '@/components/ui/chip'
import { useT } from '@/i18n/client'
import type { ChipTone } from '@/lib/ui/chip-tones'
import type { PdResult } from '@/lib/eb3/priority-date'

const TONES: Record<PdResult['status'], ChipTone> = {
  current: 'green',
  waiting: 'amber',
  unavailable: 'red',
  no_pd: 'gray',
  no_bulletin: 'gray',
}

/** Priority date against the latest Visa Bulletin. */
export function PdBadge({ result }: { result: PdResult }) {
  const labels = useT().statuses.pd
  return (
    <Chip tone={TONES[result.status]} dot>
      {labels[result.status]}
    </Chip>
  )
}
