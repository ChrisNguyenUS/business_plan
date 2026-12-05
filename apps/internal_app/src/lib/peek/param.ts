import { isUuid } from '@/lib/jobs/validation'

/**
 * The side panel lives in the address: `?peek=client:<uuid>`. A bad value is
 * ignored (no panel), never an error, so a stale or hand-edited link still
 * shows the list.
 */
export const PEEK_KINDS = ['client', 'case', 'eb3', 'lead'] as const
export type PeekKind = (typeof PEEK_KINDS)[number]

export interface Peek {
  kind: PeekKind
  id: string
}

/** The list page each kind's panel opens on. */
export const PEEK_LIST: Record<PeekKind, string> = {
  client: '/clients',
  case: '/cases',
  eb3: '/eb3',
  lead: '/leads',
}

export function parsePeek(raw: unknown): Peek | null {
  if (typeof raw !== 'string') return null
  const [kind, id, ...rest] = raw.split(':')
  if (rest.length > 0 || !(PEEK_KINDS as readonly string[]).includes(kind) || !isUuid(id)) return null
  return { kind: kind as PeekKind, id }
}

export function formatPeek(peek: Peek): string {
  return `${peek.kind}:${peek.id}`
}

/** The same page and filters, with the panel set (or removed when `peek` is null). */
export function peekHref(pathname: string, search: string, peek: Peek | null): string {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  if (peek) params.set('peek', formatPeek(peek))
  else params.delete('peek')
  const query = params.toString()
  return query ? `${pathname}?${query}` : pathname
}

export function recordHref(peek: Peek): string {
  return `${PEEK_LIST[peek.kind]}/${peek.id}`
}
