import type { EntityType } from '@/lib/deletion/requests'
import type { ViewPage } from '@/lib/views/query'

// Shared by the list pages (server) and the bulk bar (client). Pure.

export const DELETE_KINDS = ['case', 'client', 'eb3'] as const
export type DeleteKind = (typeof DELETE_KINDS)[number]

/** One row on screen: its id, a human label for messages, and its CSV cells. */
export interface BulkRow {
  id: string
  label: string
  csv: string[]
}

/** What the bar offers on one page, decided on the server for this viewer. */
export interface BulkConfig {
  page: ViewPage
  /** Singular and plural, e.g. ['case', 'cases']. */
  noun: [string, string]
  status?: { kind: 'case' | 'eb3'; label: string; options: { value: string; label: string }[] }
  remove?: { mode: 'delete'; kind: DeleteKind } | { mode: 'request'; kind: EntityType }
  /** Leads, admins only: true offers Hide (active view), false offers Unhide (Hidden view). */
  hide?: boolean
  csvColumns: string[]
}
