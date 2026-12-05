'use client'

import { useEffect } from 'react'
import { pushRecent, type RecentItem } from '@/lib/search/recent'

/** Rendered by record pages and panels: adds the record to Cmd+K's Recent. */
export function RecordVisit({ kind, id, label }: RecentItem) {
  useEffect(() => {
    pushRecent(window.localStorage, { kind, id, label })
  }, [kind, id, label])
  return null
}
