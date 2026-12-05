import type { Peek } from '@/lib/peek/param'

export const HIT_LIMIT = 5
export const SEARCH_FAILED = 'Search failed. Try again.'

export interface Hit extends Peek {
  label: string
  sub: string | null
}

export interface SearchHits {
  clients: Hit[]
  cases: Hit[]
  eb3: Hit[]
  leads: Hit[]
}

export const EMPTY_HITS: SearchHits = { clients: [], cases: [], eb3: [], leads: [] }
