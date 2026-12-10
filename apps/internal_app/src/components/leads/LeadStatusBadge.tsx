'use client'

import type { LeadStatus } from '@mannaos/n400-growth'
import type { ChipTone } from '@/lib/ui/chip-tones'
import { Chip } from '@/components/ui/chip'
import { useT } from '@/i18n/client'

const STATUS_TONES: Record<LeadStatus, ChipTone> = {
  cold: 'gray',
  warm: 'amber',
  hot: 'red',
  sales_ready: 'teal',
}

const STATUS_LABELS: Record<LeadStatus, string> = {
  cold: 'Cold',
  warm: 'Warm',
  hot: 'Hot',
  sales_ready: 'Sales Ready',
}

export default function LeadStatusBadge({ status }: { status: LeadStatus }) {
  const t = useT().leads.statuses
  return (
    <Chip tone={STATUS_TONES[status] ?? 'gray'} dot>
      {t[status] ?? STATUS_LABELS[status] ?? status}
    </Chip>
  )
}
