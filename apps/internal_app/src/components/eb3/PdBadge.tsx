import { Chip } from '@/components/ui/chip'
import type { ChipTone } from '@/lib/ui/chip-tones'
import type { PdResult } from '@/lib/eb3/priority-date'

const LOOK: Record<PdResult['status'], [ChipTone, string]> = {
  current: ['green', 'Current'],
  waiting: ['amber', 'Waiting'],
  unavailable: ['red', 'Unavailable'],
  no_pd: ['gray', 'No PD'],
  no_bulletin: ['gray', 'No bulletin'],
}

/** Priority date against the latest Visa Bulletin. */
export function PdBadge({ result }: { result: PdResult }) {
  const [tone, label] = LOOK[result.status]
  return (
    <Chip tone={tone} dot>
      {label}
    </Chip>
  )
}
