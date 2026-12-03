import { Chip } from '@/components/ui/chip'
import { STAGE_LABELS, stageTone, type Eb3Stage } from '@/lib/eb3/stages'

export function Eb3StageChip({ stage }: { stage: Eb3Stage }) {
  return <Chip tone={stageTone(stage)}>{STAGE_LABELS[stage]}</Chip>
}
