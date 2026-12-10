'use client'

import { Chip } from '@/components/ui/chip'
import { useT } from '@/i18n/client'
import { CASE_STATUS_COLORS, CASE_STATUS_SOLID, CASE_STATUS_TITLES, type CaseStatus } from '@/types'

/** Status chip for a case. Unknown values (old rows) show as a gray chip with the raw text. */
export default function CaseStatusChip({ status }: { status: string }) {
  const titles = useT().statuses.case
  const known = status in CASE_STATUS_COLORS ? (status as CaseStatus) : null
  return (
    <Chip tone={known ? CASE_STATUS_COLORS[known] : 'gray'} solid={known ? CASE_STATUS_SOLID.has(known) : false} dot={!known || !CASE_STATUS_SOLID.has(known)}>
      {known ? (titles[known] ?? CASE_STATUS_TITLES[known]) : status}
    </Chip>
  )
}
