'use client'

import { useMemo } from 'react'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { SelectionProvider } from './selection'
import { BulkBar } from './BulkBar'

/** Wraps a `DataTable selectable` (server-rendered rows) with selection and the bulk bar. */
export function BulkTable({
  rows,
  config,
  children,
}: {
  rows: BulkRow[]
  config: BulkConfig
  children: React.ReactNode
}) {
  const ids = useMemo(() => rows.map((row) => row.id), [rows])
  return (
    <SelectionProvider ids={ids}>
      {children}
      <BulkBar rows={rows} config={config} />
    </SelectionProvider>
  )
}
