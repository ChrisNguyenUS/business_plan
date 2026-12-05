'use server'

import { createClient } from '@/lib/supabase/server'
import type { Result } from '@/lib/jobs/types'
import { MIN_TERM, cleanSearchTerm } from '@/lib/search/term'
import { EMPTY_HITS, SEARCH_FAILED, type SearchHits } from '@/lib/search/types'
import { clientIdsByName, searchCases, searchClients, searchEb3, searchLeads } from '@/lib/search/search-db'

/** Cmd+K record search: four RLS-limited queries, at most five hits each. */
export async function searchRecords(raw: unknown): Promise<Result<SearchHits>> {
  const term = cleanSearchTerm(raw)
  if (term.length < MIN_TERM) return { ok: true, value: EMPTY_HITS }
  try {
    const db = await createClient()
    const [clients, nameIds, leads] = await Promise.all([
      searchClients(db, term),
      clientIdsByName(db, term),
      searchLeads(db, term),
    ])
    const [cases, eb3] = await Promise.all([searchCases(db, term, nameIds), searchEb3(db, term, nameIds)])
    return { ok: true, value: { clients, cases, eb3, leads } }
  } catch (error) {
    console.error('[search] failed', error)
    return { ok: false, error: SEARCH_FAILED }
  }
}
