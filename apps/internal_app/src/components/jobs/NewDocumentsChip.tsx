'use client'

import { useT } from '@/i18n/client'
import { Chip } from '@/components/ui/chip'
import { newDocumentCount } from '@/lib/jobs/documents'

/** "N new documents": client uploads that staff have not reviewed yet. */
export function NewDocumentsChip({ documents }: { documents: { status: string }[] | null | undefined }) {
  const t = useT().jobs
  const n = newDocumentCount(documents)
  if (n === 0) return null
  return <Chip tone="amber">{t.newDocuments(n)}</Chip>
}
