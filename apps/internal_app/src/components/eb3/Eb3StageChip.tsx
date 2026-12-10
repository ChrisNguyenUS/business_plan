'use client'

import { Chip } from '@/components/ui/chip'
import { useT } from '@/i18n/client'
import { STAGE_LABELS, stageTone, type Eb3Stage } from '@/lib/eb3/stages'

export function Eb3StageChip({ stage }: { stage: Eb3Stage }) {
  const labels = useT().statuses.eb3Stage
  return <Chip tone={stageTone(stage)}>{labels[stage] ?? STAGE_LABELS[stage]}</Chip>
}
