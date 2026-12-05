# Internal App Part 5: Side Panel + Cmd+K Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A record opens in a right-hand panel over its list (quick look + quick edit), and Cmd+K searches records, jumps to pages and runs create commands from anywhere.

**Architecture:** The panel is driven by the address (`?peek=kind:uuid`): each list page parses it, loads the record in the same `Promise.all` as the list, and renders a Radix `Sheet` whose body is a server component built from the existing 3c cells and part-4 panels. Cmd+K is a client `CommandMenu` (the `cmdk` library) mounted once in the app layout; record search is one server action over four RLS-limited queries.

**Tech Stack:** Next.js 16.4.5 App Router, React 19.2, Tailwind 4, Radix (`radix-ui`), `cmdk` (new), Supabase JS, Jest 29 + jsdom + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-05-internal-app-side-panel-cmdk-design.md`

## Global Constraints

- All work in `apps/internal_app`; every command below runs from `apps/internal_app` unless it says otherwise.
- No database migration. One new dependency: `cmdk`.
- Never run `shadcn init`; `components/ui/command.tsx` is written by hand.
- All UI copy is English.
- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next code (AGENTS.md).
- `react-hooks/set-state-in-effect` is a lint error: never call `setState` synchronously in an effect body; do it in event handlers or callbacks.
- Gates, run separately: `pnpm exec tsc --noEmit`, `pnpm exec jest`, `pnpm exec eslint` (at most **77** problems), `pnpm exec next build`.
- Server actions (`'use server'` files) export async functions only; constants and types live in `src/lib/…`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Opening and closing the panel on a filtered, paged list (Leads `?q=doe&status=hot&page=2&hidden=1`) must keep every filter; only `peek` comes and goes. Pinned in Task 1 (`peekHref` multi-filter case) and Task 6 (close keeps `view=table`).
2. A shared `peek` link to a record that was deleted or is hidden by RLS must show "This record isn't available." over a normally rendered list, never a 404 or a crash. Pinned in Task 7 (`loadPeek` returns null on missing/throwing reads) and Task 6 (unavailable body).
3. Typing fast on a slow connection must never show results for an older term over a newer one. Pinned in Task 4 (stale answer dropped).
4. Search input with PostgREST-reserved characters (`doe,(x)`, `%`, a 500-character paste) must neither error nor widen the filter. Pinned in Task 2 (`cleanSearchTerm`) and Task 3 (the cleaned term is what reaches `.or()`, for Cmd+K and for the Clients list search).
5. Shortcuts must not hijack typing: `/` typed in "Add a task…" or an inline cell types a slash. Pinned in Task 4.

---

### Task 1: The `peek` address

**Files:**
- Create: `src/lib/peek/param.ts`
- Test: `__tests__/lib/peek/param.test.ts`

**Interfaces:**
- Consumes: `isUuid(value: unknown): value is string` from `@/lib/jobs/validation`; `normalizeQuery(page, search)` from `@/lib/views/query`.
- Produces: `PEEK_KINDS`, `type PeekKind = 'client' | 'case' | 'eb3' | 'lead'`, `interface Peek { kind: PeekKind; id: string }`, `PEEK_LIST: Record<PeekKind, string>`, `parsePeek(raw: unknown): Peek | null`, `formatPeek(peek: Peek): string`, `peekHref(pathname: string, search: string, peek: Peek | null): string`, `recordHref(peek: Peek): string`.

- [ ] **Step 1: Write the failing test**

`__tests__/lib/peek/param.test.ts`:

```ts
import { formatPeek, parsePeek, peekHref, recordHref } from '@/lib/peek/param'
import { normalizeQuery } from '@/lib/views/query'

const ID = '11111111-1111-4111-8111-111111111111'

it('reads each record kind with a uuid', () => {
  for (const kind of ['client', 'case', 'eb3', 'lead'] as const) {
    expect(parsePeek(`${kind}:${ID}`)).toEqual({ kind, id: ID })
  }
})

it('ignores anything else as if there were no panel', () => {
  for (const raw of [undefined, '', 'job:' + ID, 'client:nope', `client:${ID}:x`, [`client:${ID}`, `client:${ID}`], 42]) {
    expect(parsePeek(raw)).toBeNull()
  }
})

it('adds the panel to the address and keeps every filter', () => {
  const peek = { kind: 'lead' as const, id: ID }
  expect(peekHref('/leads', '?q=doe&status=hot&page=2&hidden=1', peek)).toBe(
    `/leads?q=doe&status=hot&page=2&hidden=1&peek=lead%3A${ID}`
  )
})

it('removes only the panel when it closes', () => {
  expect(peekHref('/leads', `?q=doe&page=2&peek=lead%3A${ID}&hidden=1`, null)).toBe('/leads?q=doe&page=2&hidden=1')
  expect(peekHref('/clients', `peek=client%3A${ID}`, null)).toBe('/clients')
})

it('links each kind to its full page', () => {
  expect(recordHref({ kind: 'client', id: ID })).toBe(`/clients/${ID}`)
  expect(recordHref({ kind: 'case', id: ID })).toBe(`/cases/${ID}`)
  expect(recordHref({ kind: 'eb3', id: ID })).toBe(`/eb3/${ID}`)
  expect(recordHref({ kind: 'lead', id: ID })).toBe(`/leads/${ID}`)
  expect(formatPeek({ kind: 'eb3', id: ID })).toBe(`eb3:${ID}`)
})

it('never lets the panel into a saved view', () => {
  expect(normalizeQuery('clients', { q: 'doe', peek: `client:${ID}` })).toBe('q=doe')
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm exec jest __tests__/lib/peek/param.test.ts`
Expected: FAIL — `Cannot find module '@/lib/peek/param'`.

- [ ] **Step 3: Implement**

`src/lib/peek/param.ts`:

```ts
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
```

- [ ] **Step 4: Run it to see it pass**

Run: `pnpm exec jest __tests__/lib/peek/param.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/peek/param.ts __tests__/lib/peek/param.test.ts
git commit -m "feat(internal_app): peek address for the side panel

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Search term, commands and Recent

**Files:**
- Create: `src/lib/search/term.ts`, `src/lib/search/commands.ts`, `src/lib/search/recent.ts`
- Test: `__tests__/lib/search/term.test.ts`, `__tests__/lib/search/commands.test.ts`, `__tests__/lib/search/recent.test.ts`

**Interfaces:**
- Consumes: `buildNav({ isAdmin, pendingDeletions })` from `@/components/layout/nav-config` (returns `{ label, items: { href, label }[] }[]`, already filtered by role); `PEEK_KINDS`, `Peek` (Task 1); `isUuid`.
- Produces:
  - `MIN_TERM = 2`, `MAX_TERM = 100`, `cleanSearchTerm(raw: unknown): string`
  - `interface AppCommand { id: string; label: string; href: string; group: 'Go to' | 'Create' }`, `buildCommands({ isAdmin }: { isAdmin: boolean }): AppCommand[]`, `filterCommands(commands: AppCommand[], term: string): AppCommand[]`
  - `RECENT_KEY = 'mos.recent'`, `RECENT_LIMIT = 5`, `interface RecentItem extends Peek { label: string }`, `readRecent(store: Pick<Storage, 'getItem'>): RecentItem[]`, `pushRecent(store: Pick<Storage, 'getItem' | 'setItem'>, item: RecentItem): RecentItem[]`

Spec note: the spec lists `aNumberVariants(term)`; a substring `ilike` already finds `A123456038` from `123456038` or `A12345`, so it is not needed (ruling: cost if wrong, one helper later).

- [ ] **Step 1: Write the failing tests**

`__tests__/lib/search/term.test.ts`:

```ts
import { MAX_TERM, cleanSearchTerm } from '@/lib/search/term'

it('removes characters that would change a PostgREST filter', () => {
  expect(cleanSearchTerm('doe,(x)')).toBe('doe x')
  expect(cleanSearchTerm('50% *off* "a\\b"')).toBe('50 off a b')
})

it('keeps Vietnamese letters, emails and receipt numbers', () => {
  expect(cleanSearchTerm('  Nguyễn   Văn  ')).toBe('Nguyễn Văn')
  expect(cleanSearchTerm('john.doe@mail.com')).toBe('john.doe@mail.com')
  expect(cleanSearchTerm('IOE0912345678')).toBe('IOE0912345678')
})

it('cuts very long input and treats non-text as empty', () => {
  expect(cleanSearchTerm('a'.repeat(500))).toHaveLength(MAX_TERM)
  expect(cleanSearchTerm(undefined)).toBe('')
  expect(cleanSearchTerm(42)).toBe('')
  expect(cleanSearchTerm(' ,() ')).toBe('')
})
```

`__tests__/lib/search/commands.test.ts`:

```ts
import { buildCommands, filterCommands } from '@/lib/search/commands'

const hrefs = (isAdmin: boolean) => buildCommands({ isAdmin }).map((c) => c.href)

it('offers staff only the pages they may open', () => {
  expect(hrefs(false)).toContain('/dashboard')
  expect(hrefs(false)).toContain('/leads')
  expect(hrefs(false)).not.toContain('/jobs')
  expect(hrefs(false)).not.toContain('/deletion-requests')
  expect(hrefs(true)).toContain('/jobs')
  expect(hrefs(true)).toContain('/deletion-requests')
})

it('offers the four create commands to everyone', () => {
  const create = buildCommands({ isAdmin: false }).filter((c) => c.group === 'Create')
  expect(create.map((c) => [c.label, c.href])).toEqual([
    ['New client', '/clients/new'],
    ['New case', '/cases/new'],
    ['New EB-3 case', '/eb3/new'],
    ['New task', '/dashboard?add=task'],
  ])
})

it('filters by label, ignoring case and accents', () => {
  const all = buildCommands({ isAdmin: true })
  expect(filterCommands(all, 'TRAC').map((c) => c.label)).toEqual(['USCIS Tracker'])
  expect(filterCommands(all, 'new ta').map((c) => c.label)).toEqual(['New task'])
  expect(filterCommands(all, '')).toEqual(all)
})
```

`__tests__/lib/search/recent.test.ts`:

```ts
import { RECENT_KEY, pushRecent, readRecent, type RecentItem } from '@/lib/search/recent'

const id = (n: number) => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`
const item = (n: number): RecentItem => ({ kind: 'client', id: id(n), label: `Client ${n}` })

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[RECENT_KEY, initial]])
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

it('keeps the five newest, most recent first, without duplicates', () => {
  const store = memory()
  for (const n of [1, 2, 3, 4, 5, 6]) pushRecent(store, item(n))
  pushRecent(store, item(4))
  expect(readRecent(store).map((r) => r.label)).toEqual(['Client 4', 'Client 6', 'Client 5', 'Client 3', 'Client 2'])
})

it('treats broken or foreign data as empty', () => {
  expect(readRecent(memory('{not json'))).toEqual([])
  expect(readRecent(memory('{"a":1}'))).toEqual([])
  expect(readRecent(memory(JSON.stringify([{ kind: 'job', id: id(1), label: 'x' }, { kind: 'client', id: 'nope', label: 'y' }, item(2)])))).toEqual([item(2)])
})

it('still works when the browser refuses to store', () => {
  const store = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  expect(pushRecent(store, item(1))).toEqual([item(1)])
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec jest __tests__/lib/search`
Expected: FAIL — the three modules do not exist.

- [ ] **Step 3: Implement**

`src/lib/search/term.ts`:

```ts
export const MIN_TERM = 2
export const MAX_TERM = 100

// `,` `(` `)` split or group a PostgREST `or()` filter, `%` `*` are wildcards,
// `\` and `"` quote. None of them is useful in a name, email or receipt number.
const RESERVED = /[,()%*\\"]/g

/** The text a search may send to the database: safe characters, single spaces, at most 100. */
export function cleanSearchTerm(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw.replace(RESERVED, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TERM).trim()
}
```

`src/lib/search/commands.ts`:

```ts
import { buildNav } from '@/components/layout/nav-config'

export interface AppCommand {
  id: string
  label: string
  href: string
  group: 'Go to' | 'Create'
}

const CREATE: AppCommand[] = [
  { id: 'new-client', label: 'New client', href: '/clients/new', group: 'Create' },
  { id: 'new-case', label: 'New case', href: '/cases/new', group: 'Create' },
  { id: 'new-eb3', label: 'New EB-3 case', href: '/eb3/new', group: 'Create' },
  { id: 'new-task', label: 'New task', href: '/dashboard?add=task', group: 'Create' },
]

/** The sidebar's pages for this viewer (same role filter) plus the create commands. */
export function buildCommands({ isAdmin }: { isAdmin: boolean }): AppCommand[] {
  const pages = buildNav({ isAdmin, pendingDeletions: 0 }).flatMap((group) =>
    group.items.map((item): AppCommand => ({ id: `go:${item.href}`, label: item.label, href: item.href, group: 'Go to' }))
  )
  return [...pages, ...CREATE]
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
}

export function filterCommands(commands: AppCommand[], term: string): AppCommand[] {
  const needle = fold(term.trim())
  if (!needle) return commands
  return commands.filter((command) => fold(command.label).includes(needle))
}
```

`src/lib/search/recent.ts`:

```ts
import { isUuid } from '@/lib/jobs/validation'
import { PEEK_KINDS, type Peek } from '@/lib/peek/param'

// Recent records live in this browser only (localStorage), as {kind, id, label}.
export const RECENT_KEY = 'mos.recent'
export const RECENT_LIMIT = 5

export interface RecentItem extends Peek {
  label: string
}

function isRecentItem(value: unknown): value is RecentItem {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    (PEEK_KINDS as readonly unknown[]).includes(v.kind) &&
    isUuid(v.id) &&
    typeof v.label === 'string' &&
    v.label.length > 0 &&
    v.label.length <= 200
  )
}

export function readRecent(store: Pick<Storage, 'getItem'>): RecentItem[] {
  try {
    const parsed: unknown = JSON.parse(store.getItem(RECENT_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(isRecentItem)
      .map(({ kind, id, label }) => ({ kind, id, label }))
      .slice(0, RECENT_LIMIT)
  } catch {
    return []
  }
}

export function pushRecent(store: Pick<Storage, 'getItem' | 'setItem'>, item: RecentItem): RecentItem[] {
  const next = [item, ...readRecent(store).filter((r) => !(r.kind === item.kind && r.id === item.id))].slice(0, RECENT_LIMIT)
  try {
    store.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // Private mode or a full quota: Recent is a convenience, never an error.
  }
  return next
}
```

- [ ] **Step 4: Run them to see them pass**

Run: `pnpm exec jest __tests__/lib/search`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/search __tests__/lib/search
git commit -m "feat(internal_app): search term cleaning, command list and recent records

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Record search on the server

**Files:**
- Create: `src/lib/search/types.ts`, `src/lib/search/format.ts`, `src/lib/search/search-db.ts`, `src/actions/search.ts`
- Modify: `src/actions/clients.ts:12-30` (`getClients`), `src/actions/leads.ts:57-60` (lead search), `__tests__/lib/deletion/fake-supabase.ts` (record `ilike`)
- Test: `__tests__/actions/search.test.ts`

**Interfaces:**
- Consumes: `cleanSearchTerm`, `MIN_TERM` (Task 2); `Peek` (Task 1); `Result<T>` from `@/lib/jobs/types`; `createClient` from `@/lib/supabase/server`.
- Produces:
  - `interface Hit extends Peek { label: string; sub: string | null }`, `interface SearchHits { clients: Hit[]; cases: Hit[]; eb3: Hit[]; leads: Hit[] }`, `EMPTY_HITS: SearchHits`, `SEARCH_FAILED = 'Search failed. Try again.'`, `HIT_LIMIT = 5` (all in `types.ts`)
  - `personName(p: { first_name: string | null; last_name: string | null } | null): string` (`'Last, First'`, or `'Unknown client'`), `caseTypeLabel(type: string | null): string` (in `format.ts`)
  - `searchRecords(raw: unknown): Promise<Result<SearchHits>>` (server action)

- [ ] **Step 1: Let the fake record `ilike`**

In `__tests__/lib/deletion/fake-supabase.ts`, change the recorded methods line to:

```ts
      for (const m of ['select', 'eq', 'or', 'in', 'is', 'not', 'lte', 'ilike', 'order', 'limit', 'maybeSingle', 'single']) {
```

- [ ] **Step 2: Write the failing test**

`__tests__/actions/search.test.ts`:

```ts
import { searchRecords } from '@/actions/search'
import { getClients } from '@/actions/clients'
import { createClient } from '@/lib/supabase/server'
import { EMPTY_HITS } from '@/lib/search/types'
import { fakeSupabase, has, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('next/navigation', () => ({ redirect: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'
const E = '33333333-3333-4333-8333-333333333333'
const L = '44444444-4444-4444-8444-444444444444'

function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}

const john = { first_name: 'John', last_name: 'Doe' }
const rows = (op: Op): Reply => {
  if (op.table === 'clients') return { data: [{ id: A, ...john, a_number: 'A123456038' }] }
  if (op.table === 'case_forms') return { data: [{ case_id: C }] }
  if (op.table === 'cases') return { data: [{ id: C, case_type: 'n400', primary_client: john }] }
  if (op.table === 'eb3_cases') return { data: [{ id: E, employer_name: 'Acme', client: john }] }
  if (op.table === 'n400_leads_view') return { data: [{ user_id: L, full_name: 'Jane Roe', email: 'jane@x.com' }] }
  return {}
}

beforeEach(() => jest.clearAllMocks())

it('makes no database call for under two characters', async () => {
  const fake = useDb(rows)
  expect(await searchRecords(' a ')).toEqual({ ok: true, value: EMPTY_HITS })
  expect(await searchRecords(',()')).toEqual({ ok: true, value: EMPTY_HITS })
  expect(fake.ops).toHaveLength(0)
})

it('sends only the cleaned term to the filters', async () => {
  const fake = useDb(rows)
  await searchRecords('doe,(x)')
  const like = '%doe x%'
  const people = fake.ops.find((op) => op.table === 'clients' && has(op, 'select', 'id, first_name, last_name, a_number'))
  expect(has(people, 'or', `last_name.ilike.${like},first_name.ilike.${like},a_number.ilike.${like},phone.ilike.${like},email.ilike.${like}`)).toBe(true)
  expect(has(fake.ops.find((op) => op.table === 'case_forms'), 'ilike', 'receipt_number', like)).toBe(true)
  expect(has(fake.ops.find((op) => op.table === 'n400_leads_view'), 'or', `full_name.ilike.${like},email.ilike.${like}`)).toBe(true)
})

it('returns up to five hits per group with readable labels', async () => {
  const fake = useDb(rows)
  expect(await searchRecords('doe')).toEqual({
    ok: true,
    value: {
      clients: [{ kind: 'client', id: A, label: 'Doe, John', sub: 'A# A123456038' }],
      cases: [{ kind: 'case', id: C, label: 'Doe, John', sub: 'N400' }],
      eb3: [{ kind: 'eb3', id: E, label: 'Doe, John', sub: 'Acme' }],
      leads: [{ kind: 'lead', id: L, label: 'Jane Roe', sub: 'jane@x.com' }],
    },
  })
  expect(has(fake.ops.find((op) => op.table === 'cases'), 'or', `id.in.(${C}),primary_client_id.in.(${A})`)).toBe(true)
  expect(has(fake.ops.find((op) => op.table === 'eb3_cases'), 'or', `employer_name.ilike.%doe%,client_id.in.(${A})`)).toBe(true)
  for (const op of fake.ops) expect(op.calls.some(([name, n]) => name === 'limit' && typeof n === 'number' && n <= 50)).toBe(true)
})

it('reports one failing query as a failed search', async () => {
  useDb((op) => (op.table === 'n400_leads_view' ? { error: { message: 'boom' } } : rows(op)))
  expect(await searchRecords('doe')).toEqual({ ok: false, error: 'Search failed. Try again.' })
})

it('cleans the Clients list search too', async () => {
  const fake = useDb(() => ({ data: [] }))
  await getClients('doe,(x)')
  expect(fake.ops[0].calls.find(([name]) => name === 'or')?.[1]).toContain('last_name.ilike.%doe x%')
})
```

- [ ] **Step 3: Run it to see it fail**

Run: `pnpm exec jest __tests__/actions/search.test.ts`
Expected: FAIL — `Cannot find module '@/actions/search'`.

- [ ] **Step 4: Implement**

`src/lib/search/types.ts`:

```ts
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
```

`src/lib/search/format.ts`:

```ts
type Person = { first_name: string | null; last_name: string | null } | null | undefined

/** "Last, First", the way every list in the app names a client. */
export function personName(person: Person): string {
  if (!person) return 'Unknown client'
  return `${person.last_name ?? ''}, ${person.first_name ?? ''}`
}

/** "n400" → "N400", "i130_i485" → "I130 I485". */
export function caseTypeLabel(type: string | null | undefined): string {
  return type ? type.replace(/_/g, ' ').toUpperCase() : 'Case'
}
```

`src/lib/search/search-db.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import { caseTypeLabel, personName } from './format'
import { HIT_LIMIT, type Hit } from './types'

type Db = Pick<SupabaseClient, 'from'>
type Person = { first_name: string | null; last_name: string | null }

// Every query runs as the signed-in user, so RLS decides what comes back.
// `term` is already cleaned (cleanSearchTerm): safe inside an or() filter.

function rows<T>(result: { data: unknown; error: unknown }): T[] {
  if (result.error) throw result.error
  return (result.data as T[] | null) ?? []
}

export async function searchClients(db: Db, term: string): Promise<Hit[]> {
  const like = `%${term}%`
  const data = rows<Person & { id: string; a_number: string | null }>(
    await db
      .from('clients')
      .select('id, first_name, last_name, a_number')
      .or(`last_name.ilike.${like},first_name.ilike.${like},a_number.ilike.${like},phone.ilike.${like},email.ilike.${like}`)
      .order('last_name')
      .limit(HIT_LIMIT)
  )
  return data.map((c) => ({ kind: 'client', id: c.id, label: personName(c), sub: c.a_number ? `A# ${c.a_number}` : null }))
}

/** Clients whose name matches: the cases and EB-3 cases are found through them. */
export async function clientIdsByName(db: Db, term: string): Promise<string[]> {
  const like = `%${term}%`
  const data = rows<{ id: string }>(
    await db.from('clients').select('id').or(`last_name.ilike.${like},first_name.ilike.${like}`).limit(50)
  )
  return data.map((c) => c.id)
}

export async function searchCases(db: Db, term: string, clientIds: string[]): Promise<Hit[]> {
  const forms = rows<{ case_id: string }>(
    await db.from('case_forms').select('case_id').ilike('receipt_number', `%${term}%`).limit(HIT_LIMIT)
  )
  const caseIds = [...new Set(forms.map((f) => f.case_id))]
  const filters = [
    caseIds.length > 0 ? `id.in.(${caseIds.join(',')})` : null,
    clientIds.length > 0 ? `primary_client_id.in.(${clientIds.join(',')})` : null,
  ].filter((f): f is string => f !== null)
  if (filters.length === 0) return []
  const data = rows<{ id: string; case_type: string | null; primary_client: Person | null }>(
    await db
      .from('cases')
      .select('id, case_type, primary_client:clients!cases_primary_client_id_fkey(first_name, last_name)')
      .or(filters.join(','))
      .order('created_at', { ascending: false })
      .limit(HIT_LIMIT)
  )
  return data.map((c) => ({ kind: 'case', id: c.id, label: personName(c.primary_client), sub: caseTypeLabel(c.case_type) }))
}

export async function searchEb3(db: Db, term: string, clientIds: string[]): Promise<Hit[]> {
  const filters = [`employer_name.ilike.%${term}%`, clientIds.length > 0 ? `client_id.in.(${clientIds.join(',')})` : null].filter(
    (f): f is string => f !== null
  )
  const data = rows<{ id: string; employer_name: string | null; client: Person | null }>(
    await db
      .from('eb3_cases')
      .select('id, employer_name, client:clients!eb3_cases_client_id_fkey(first_name, last_name)')
      .or(filters.join(','))
      .order('updated_at', { ascending: false })
      .limit(HIT_LIMIT)
  )
  return data.map((e) => ({ kind: 'eb3', id: e.id, label: personName(e.client), sub: e.employer_name }))
}

export async function searchLeads(db: Db, term: string): Promise<Hit[]> {
  const like = `%${term}%`
  const data = rows<{ user_id: string; full_name: string | null; email: string | null }>(
    await db
      .from('n400_leads_view')
      .select('user_id, full_name, email')
      .eq('role', 'client')
      .or(`full_name.ilike.${like},email.ilike.${like}`)
      .limit(HIT_LIMIT)
  )
  return data.map((l) => ({ kind: 'lead', id: l.user_id, label: l.full_name || l.email || 'Unnamed', sub: l.email }))
}
```

`src/actions/search.ts`:

```ts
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
```

In `src/actions/clients.ts`, add `import { cleanSearchTerm } from '@/lib/search/term'` and replace the `if (query) { … }` block in `getClients` with:

```ts
  const term = cleanSearchTerm(query)
  if (term) {
    q = q.or(
      `last_name.ilike.%${term}%,first_name.ilike.%${term}%,a_number.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`
    )
  }
```

In `src/actions/leads.ts`, add the same import and replace

```ts
  if (params.q) {
    const term = params.q.replace(/[%,()]/g, '')
    if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`)
  }
```

with

```ts
  const term = cleanSearchTerm(params.q)
  if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`)
```

- [ ] **Step 5: Run it to see it pass, then the whole suite**

Run: `pnpm exec jest __tests__/actions/search.test.ts`
Expected: PASS, 5 tests.
Run: `pnpm exec jest`
Expected: all suites pass.

- [ ] **Step 6: Commit**

```bash
git add src/lib/search src/actions/search.ts src/actions/clients.ts src/actions/leads.ts __tests__/actions/search.test.ts __tests__/lib/deletion/fake-supabase.ts
git commit -m "feat(internal_app): record search action; clean list search terms

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The Cmd+K menu

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml` (repo root) — add `cmdk`
- Create: `src/components/ui/command.tsx`, `src/components/search/CommandMenu.tsx`
- Test: `__tests__/components/search/command-menu.test.tsx`

**Interfaces:**
- Consumes: `searchRecords` (Task 3); `EMPTY_HITS`, `Hit`, `SearchHits` (Task 3); `buildCommands`, `filterCommands`, `cleanSearchTerm`, `MIN_TERM`, `readRecent`, `pushRecent`, `RecentItem` (Task 2); `parsePeek`, `peekHref`, `recordHref`, `PEEK_LIST`, `Peek` (Task 1); `FavoriteLink` (`{ id, kind, label, href }`) from `@/lib/views/db`.
- Produces: `CommandMenu({ isAdmin, favorites }: { isAdmin: boolean; favorites: FavoriteLink[] })`, `OPEN_COMMAND_EVENT = 'mos:open-command'`, `openCommandMenu(): void`; `components/ui/command.tsx` exports `Command`, `CommandInput`, `CommandList`, `CommandGroup`, `CommandItem`.

- [ ] **Step 1: Add the dependency**

Run: `pnpm add cmdk@^1.1.1`
Expected: `cmdk` appears under `dependencies` in `apps/internal_app/package.json`.

- [ ] **Step 2: Write the failing test**

`__tests__/components/search/command-menu.test.tsx`:

```tsx
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { CommandMenu, openCommandMenu } from '@/components/search/CommandMenu'
import { searchRecords } from '@/actions/search'
import { EMPTY_HITS, type Hit } from '@/lib/search/types'
import { RECENT_KEY } from '@/lib/search/recent'

const push = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('@/actions/search', () => ({ searchRecords: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'
const hit = (label: string, id = A): Hit => ({ kind: 'client', id, label, sub: null })

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn()
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

beforeEach(() => {
  jest.clearAllMocks()
  window.localStorage.clear()
})

function menu(isAdmin = false) {
  return render(<CommandMenu isAdmin={isAdmin} favorites={[{ id: 'f1', kind: 'case', label: 'Roe, Jane', href: `/cases/${C}` }]} />)
}

it('toggles with Cmd+K and Ctrl+K', () => {
  menu()
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.keyDown(window, { key: 'k', metaKey: true })
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('opens on / but not while typing in a field', () => {
  render(
    <>
      <input aria-label="Add a task…" />
      <CommandMenu isAdmin={false} favorites={[]} />
    </>
  )
  fireEvent.keyDown(screen.getByLabelText('Add a task…'), { key: '/' })
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.keyDown(document.body, { key: '/' })
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('opens from the search button event', () => {
  menu()
  act(() => openCommandMenu())
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('shows recent records, favorites, pages and create commands when empty', () => {
  window.localStorage.setItem(RECENT_KEY, JSON.stringify([{ kind: 'client', id: A, label: 'Doe, John' }]))
  menu()
  act(() => openCommandMenu())
  expect(within(screen.getByRole('group', { name: 'Recent' })).getByRole('option', { name: /Doe, John/ })).toBeInTheDocument()
  expect(within(screen.getByRole('group', { name: 'Favorites' })).getByRole('option', { name: /Roe, Jane/ })).toBeInTheDocument()
  expect(within(screen.getByRole('group', { name: 'Go to' })).getByRole('option', { name: 'Dashboard' })).toBeInTheDocument()
  expect(screen.queryByRole('option', { name: 'Jobs' })).toBeNull()
  expect(within(screen.getByRole('group', { name: 'Create' })).getByRole('option', { name: 'New task' })).toBeInTheDocument()
})

it('opens a record on its full page and remembers it', () => {
  window.localStorage.setItem(RECENT_KEY, JSON.stringify([{ kind: 'client', id: A, label: 'Doe, John' }]))
  menu()
  act(() => openCommandMenu())
  fireEvent.click(screen.getByRole('option', { name: /Doe, John/ }))
  expect(push).toHaveBeenCalledWith(`/clients/${A}`)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')[0]).toEqual({ kind: 'client', id: A, label: 'Doe, John' })
})

it('opens the highlighted record in the side panel with Cmd+Enter', () => {
  window.localStorage.setItem(RECENT_KEY, JSON.stringify([{ kind: 'client', id: A, label: 'Doe, John' }]))
  menu()
  act(() => openCommandMenu())
  fireEvent.pointerMove(screen.getByRole('option', { name: /Doe, John/ }))
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter', metaKey: true })
  expect(push).toHaveBeenCalledWith(`/clients?peek=client%3A${A}`)
})

it('searches after a short pause and never shows an older answer over a newer one', async () => {
  jest.useFakeTimers()
  let answerOld: (value: unknown) => void = () => {}
  ;(searchRecords as jest.Mock)
    .mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)))
    .mockResolvedValueOnce({ ok: true, value: { ...EMPTY_HITS, clients: [hit('Doe, John')] } })
  menu()
  act(() => openCommandMenu())
  const input = screen.getByRole('combobox')
  fireEvent.change(input, { target: { value: 'do' } })
  await act(async () => void jest.advanceTimersByTime(250))
  fireEvent.change(input, { target: { value: 'doe' } })
  await act(async () => void jest.advanceTimersByTime(250))
  await act(async () => answerOld({ ok: true, value: { ...EMPTY_HITS, clients: [hit('Old answer', C)] } }))
  expect(within(screen.getByRole('group', { name: 'Clients' })).getByRole('option', { name: /Doe, John/ })).toBeInTheDocument()
  expect(screen.queryByText('Old answer')).toBeNull()
  expect(searchRecords).toHaveBeenNthCalledWith(1, 'do')
  expect(searchRecords).toHaveBeenNthCalledWith(2, 'doe')
  jest.useRealTimers()
})

it('says when nothing matches and when the search failed', async () => {
  jest.useFakeTimers()
  ;(searchRecords as jest.Mock)
    .mockResolvedValueOnce({ ok: true, value: EMPTY_HITS })
    .mockResolvedValueOnce({ ok: false, error: 'Search failed. Try again.' })
  menu()
  act(() => openCommandMenu())
  const input = screen.getByRole('combobox')
  fireEvent.change(input, { target: { value: 'zzzz' } })
  await act(async () => void jest.advanceTimersByTime(250))
  expect(screen.getByText('No matches')).toBeInTheDocument()
  fireEvent.change(input, { target: { value: 'zzzzy' } })
  await act(async () => void jest.advanceTimersByTime(250))
  expect(screen.getByRole('alert')).toHaveTextContent('Search failed. Try again.')
  jest.useRealTimers()
})
```

- [ ] **Step 3: Run it to see it fail**

Run: `pnpm exec jest __tests__/components/search/command-menu.test.tsx`
Expected: FAIL — `Cannot find module '@/components/search/CommandMenu'`.

- [ ] **Step 4: Implement**

`src/components/ui/command.tsx`:

```tsx
'use client'

import * as React from 'react'
import { Command as CommandPrimitive } from 'cmdk'
import { Search } from 'lucide-react'
import { cn } from 'cn'

// Hand-written in the shadcn style (no shadcn init): cmdk primitives with our tokens.

export function Command({ className, ...props }: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn('flex w-full flex-col overflow-hidden text-popover-foreground', className)}
      {...props}
    />
  )
}

export function CommandInput({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div className="flex items-center gap-2 border-b border-line px-3">
      <Search className="size-4 shrink-0 text-fg-tertiary" aria-hidden />
      <CommandPrimitive.Input
        data-slot="command-input"
        className={cn('h-11 w-full bg-transparent text-sm text-fg outline-none placeholder:text-fg-tertiary', className)}
        {...props}
      />
    </div>
  )
}

export function CommandList({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn('max-h-[min(24rem,60vh)] overflow-y-auto overscroll-contain p-1', className)}
      {...props}
    />
  )
}

export function CommandGroup({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        'overflow-hidden p-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-fg-tertiary',
        className
      )}
      {...props}
    />
  )
}

export function CommandItem({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        'flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm text-fg outline-none select-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-sidebar-accent',
        className
      )}
      {...props}
    />
  )
}
```

`src/components/search/CommandMenu.tsx`:

```tsx
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { searchRecords } from '@/actions/search'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { buildCommands, filterCommands, type AppCommand } from '@/lib/search/commands'
import { MIN_TERM, cleanSearchTerm } from '@/lib/search/term'
import { pushRecent, readRecent, type RecentItem } from '@/lib/search/recent'
import { PEEK_LIST, parsePeek, peekHref, recordHref, type Peek } from '@/lib/peek/param'
import type { Hit, SearchHits } from '@/lib/search/types'
import type { FavoriteLink } from '@/lib/views/db'

export const OPEN_COMMAND_EVENT = 'mos:open-command'

/** The sidebar and mobile search buttons open the menu through this event. */
export function openCommandMenu() {
  window.dispatchEvent(new Event(OPEN_COMMAND_EVENT))
}

const SEARCH_DELAY = 250
const HIT_GROUPS = [
  ['clients', 'Clients'],
  ['cases', 'Cases'],
  ['eb3', 'EB-3'],
  ['leads', 'Leads'],
] as const

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}

const recordValue = (peek: Peek) => `rec:${peek.kind}:${peek.id}`

function peekOfValue(value: string): Peek | null {
  const [tag, kind, id] = value.split(':')
  return tag === 'rec' ? parsePeek(`${kind}:${id}`) : null
}

function RecordRow({ label, sub }: { label: string; sub?: string | null }) {
  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-2">
      <span className="truncate">{label}</span>
      {sub && <span className="truncate text-xs text-fg-tertiary">{sub}</span>}
    </span>
  )
}

export function CommandMenu({ isAdmin, favorites }: { isAdmin: boolean; favorites: FavoriteLink[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const [hits, setHits] = useState<SearchHits | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [recent, setRecent] = useState<RecentItem[]>([])
  const [selected, setSelected] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const request = useRef(0)
  const commands = useMemo(() => buildCommands({ isAdmin }), [isAdmin])

  const show = useCallback((next: boolean) => {
    if (timer.current) clearTimeout(timer.current)
    request.current += 1
    setTerm('')
    setHits(null)
    setStatus('idle')
    if (next) setRecent(readRecent(window.localStorage))
    setOpen(next)
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        show(!open)
      } else if (event.key === '/' && !open && !event.metaKey && !event.ctrlKey && !isTyping(event.target)) {
        event.preventDefault()
        show(true)
      }
    }
    function onOpen() {
      show(true)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_COMMAND_EVENT, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_COMMAND_EVENT, onOpen)
    }
  }, [open, show])

  function onTermChange(value: string) {
    setTerm(value)
    if (timer.current) clearTimeout(timer.current)
    const id = ++request.current
    const clean = cleanSearchTerm(value)
    if (clean.length < MIN_TERM) {
      setHits(null)
      setStatus('idle')
      return
    }
    setStatus('loading')
    timer.current = setTimeout(async () => {
      try {
        const result = await searchRecords(clean)
        if (id !== request.current) return
        setHits(result.ok ? result.value : null)
        setStatus(result.ok ? 'idle' : 'error')
      } catch {
        if (id !== request.current) return
        setHits(null)
        setStatus('error')
      }
    }, SEARCH_DELAY)
  }

  function go(href: string) {
    show(false)
    router.push(href)
  }

  function openRecord(peek: Peek, label: string, inPanel: boolean) {
    pushRecent(window.localStorage, { kind: peek.kind, id: peek.id, label })
    go(inPanel ? peekHref(PEEK_LIST[peek.kind], '', peek) : recordHref(peek))
  }

  const records: (RecentItem | Hit)[] = [...recent, ...(hits ? HIT_GROUPS.flatMap(([key]) => hits[key]) : [])]
  const labels = new Map(records.map((r) => [recordValue(r), r.label]))

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return
    const peek = peekOfValue(selected)
    if (!peek) return
    event.preventDefault()
    openRecord(peek, labels.get(selected) ?? 'Record', true)
  }

  const clean = cleanSearchTerm(term)
  const shown = filterCommands(commands, clean)
  const byGroup = (group: AppCommand['group']) => shown.filter((c) => c.group === group)
  const hitCount = hits ? HIT_GROUPS.reduce((n, [key]) => n + hits[key].length, 0) : 0
  const noMatches = clean.length > 0 && status === 'idle' && shown.length === 0 && hitCount === 0

  return (
    <DialogPrimitive.Root open={open} onOpenChange={show}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed top-[15vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-lg border border-line bg-popover shadow-lg"
        >
          <DialogPrimitive.Title className="sr-only">Search</DialogPrimitive.Title>
          <Command label="Search" shouldFilter={false} value={selected} onValueChange={setSelected} onKeyDown={onKeyDown}>
            <CommandInput value={term} onValueChange={onTermChange} placeholder="Search records, pages, actions…" />
            <CommandList>
              {status === 'loading' && (
                <p role="status" className="px-3 py-2 text-xs text-fg-tertiary">
                  Searching…
                </p>
              )}
              {status === 'error' && (
                <p role="alert" className="px-3 py-2 text-xs text-red-600">
                  Search failed. Try again.
                </p>
              )}
              {noMatches && (
                <p role="status" className="px-3 py-6 text-center text-sm text-fg-tertiary">
                  No matches
                </p>
              )}
              {!clean && recent.length > 0 && (
                <CommandGroup heading="Recent">
                  {recent.map((item) => (
                    <CommandItem key={recordValue(item)} value={recordValue(item)} onSelect={() => openRecord(item, item.label, false)}>
                      <RecordRow label={item.label} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {!clean && favorites.length > 0 && (
                <CommandGroup heading="Favorites">
                  {favorites.map((fav) => (
                    <CommandItem key={fav.id} value={`fav:${fav.id}`} onSelect={() => go(fav.href)}>
                      <RecordRow label={fav.label} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {hits &&
                HIT_GROUPS.map(([key, heading]) =>
                  hits[key].length === 0 ? null : (
                    <CommandGroup key={key} heading={heading}>
                      {hits[key].map((hit) => (
                        <CommandItem key={recordValue(hit)} value={recordValue(hit)} onSelect={() => openRecord(hit, hit.label, false)}>
                          <RecordRow label={hit.label} sub={hit.sub} />
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )
                )}
              {(['Go to', 'Create'] as const).map((group) =>
                byGroup(group).length === 0 ? null : (
                  <CommandGroup key={group} heading={group}>
                    {byGroup(group).map((command) => (
                      <CommandItem key={command.id} value={`cmd:${command.id}`} onSelect={() => go(command.href)}>
                        {command.label}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )
              )}
            </CommandList>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
```

- [ ] **Step 5: Run it to see it pass**

Run: `pnpm exec jest __tests__/components/search/command-menu.test.tsx`
Expected: PASS, 8 tests. If cmdk needs another jsdom stub (for example `DOMRect`), add it to this test file's `beforeAll`, not to production code, and ledger it.

- [ ] **Step 6: Lint the new files**

Run: `pnpm exec eslint src/components/search src/components/ui/command.tsx`
Expected: no problems.

- [ ] **Step 7: Commit**

```bash
git add package.json ../../pnpm-lock.yaml src/components/ui/command.tsx src/components/search/CommandMenu.tsx __tests__/components/search/command-menu.test.tsx
git commit -m "feat(internal_app): Cmd+K command menu

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(If the lockfile lives in `apps/internal_app`, add that path instead; check with `git status`.)

---

### Task 5: Search button, recent visits, New task focus, layout mount

**Files:**
- Create: `src/components/search/SearchButton.tsx`, `src/components/search/RecordVisit.tsx`
- Modify: `src/components/layout/AppSidebar.tsx:29,63`, `src/components/layout/MobileNavBar.tsx`, `src/app/(app)/layout.tsx`, `src/components/tasks/AddTaskRow.tsx`, `src/components/tasks/MyTasks.tsx`, `src/app/(app)/dashboard/page.tsx`
- Delete: `src/components/layout/SearchBar.tsx`
- Test: `__tests__/components/search/search-button.test.tsx`, `__tests__/components/tasks/my-tasks.test.tsx` (add one test)

**Interfaces:**
- Consumes: `CommandMenu`, `openCommandMenu` (Task 4); `pushRecent`, `RecentItem` (Task 2).
- Produces: `SearchButton({ className }: { className?: string })`; `RecordVisit({ kind, id, label }: RecentItem)` (renders nothing, records the visit); `AddTaskRow({ link, autoFocus })`; `MyTasks({ tasks, today, focusAdd })`.

- [ ] **Step 1: Write the failing tests**

`__tests__/components/search/search-button.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { SearchButton } from '@/components/search/SearchButton'
import { RecordVisit } from '@/components/search/RecordVisit'
import { OPEN_COMMAND_EVENT } from '@/components/search/CommandMenu'
import { RECENT_KEY } from '@/lib/search/recent'

jest.mock('@/actions/search', () => ({ searchRecords: jest.fn() }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))

const A = '11111111-1111-4111-8111-111111111111'

it('asks the command menu to open', () => {
  const listener = jest.fn()
  window.addEventListener(OPEN_COMMAND_EVENT, listener)
  render(<SearchButton />)
  fireEvent.click(screen.getByRole('button', { name: /Search/ }))
  expect(listener).toHaveBeenCalledTimes(1)
  window.removeEventListener(OPEN_COMMAND_EVENT, listener)
})

it('remembers the record a page shows', () => {
  window.localStorage.clear()
  render(<RecordVisit kind="eb3" id={A} label="Doe, John" />)
  expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual([{ kind: 'eb3', id: A, label: 'Doe, John' }])
})
```

Append to `__tests__/components/tasks/my-tasks.test.tsx`:

```tsx
it('puts the cursor in Add a task when opened from New task', () => {
  render(<MyTasks today="2026-12-04" tasks={[]} focusAdd />)
  expect(screen.getByRole('textbox', { name: 'New task' })).toHaveFocus()
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec jest __tests__/components/search/search-button.test.tsx __tests__/components/tasks/my-tasks.test.tsx`
Expected: FAIL — missing modules, and the focus test fails (no `focusAdd`).

- [ ] **Step 3: Implement**

`src/components/search/SearchButton.tsx`:

```tsx
'use client'

import { Search } from 'lucide-react'
import { cn } from 'cn'
import { openCommandMenu } from './CommandMenu'

/** Replaces the old sidebar search box: opens Cmd+K. */
export function SearchButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={openCommandMenu}
      aria-keyshortcuts="Meta+K Control+K"
      className={cn(
        'flex h-7 w-full items-center gap-2 rounded-md px-2 text-sm text-fg-tertiary outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
    >
      <Search className="size-3.5 shrink-0" aria-hidden />
      <span className="flex-1 text-left">Search…</span>
      <kbd className="font-mono text-[10px] text-fg-tertiary">⌘K</kbd>
    </button>
  )
}
```

`src/components/search/RecordVisit.tsx`:

```tsx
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
```

`src/components/layout/AppSidebar.tsx`: replace `import SearchBar from '@/components/layout/SearchBar'` with `import { SearchButton } from '@/components/search/SearchButton'`, and `<SearchBar />` with `<SearchButton />`.

`src/components/layout/MobileNavBar.tsx`: add `import { SearchButton } from '@/components/search/SearchButton'` and render it after the trigger:

```tsx
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-2 md:hidden">
      <SidebarTrigger />
      <SearchButton className="w-auto flex-1" />
    </div>
```

Delete `src/components/layout/SearchBar.tsx` (`grep -rn "SearchBar" src __tests__` must print nothing afterwards).

`src/app/(app)/layout.tsx`: add `import { CommandMenu } from '@/components/search/CommandMenu'` and render it right after the closing `</SidebarInset>`:

```tsx
      <CommandMenu isAdmin={isAdmin} favorites={favorites} />
```

`src/components/tasks/AddTaskRow.tsx`: change the signature and add the focus effect (no setState in it):

```tsx
import { useEffect, useRef, useState, useTransition } from 'react'
…
export function AddTaskRow({ link, autoFocus = false }: { link: TaskLink | null; autoFocus?: boolean }) {
  const titleRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (autoFocus) titleRef.current?.focus()
  }, [autoFocus])
```

and pass `ref={titleRef}` to the `aria-label="New task"` `<Input>`.

`src/components/tasks/MyTasks.tsx`: signature `export function MyTasks({ tasks, today, focusAdd = false }: { tasks: TaskRow[]; today: string; focusAdd?: boolean })` and `<AddTaskRow link={null} autoFocus={focusAdd} />`.

`src/app/(app)/dashboard/page.tsx`:

```tsx
export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const { add } = await searchParams
```

and `<MyTasks tasks={myTasks} today={today} focusAdd={add === 'task'} />`.

- [ ] **Step 4: Run them to see them pass, then type-check**

Run: `pnpm exec jest __tests__/components/search __tests__/components/tasks`
Expected: PASS.
Run: `pnpm exec tsc --noEmit`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add -A src/components/search src/components/layout src/app/\(app\)/layout.tsx src/components/tasks src/app/\(app\)/dashboard/page.tsx __tests__/components/search __tests__/components/tasks/my-tasks.test.tsx
git commit -m "feat(internal_app): open Cmd+K from the sidebar, recent visits, New task focus

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Panel shell — link, sheet, header, unavailable

**Files:**
- Create: `src/components/peek/PeekLink.tsx`, `src/components/peek/PeekSheet.tsx`, `src/components/peek/PeekHeader.tsx`, `src/components/peek/PeekUnavailable.tsx`, `src/components/peek/parts.tsx`
- Modify: `src/components/ui/cells.tsx` (`NameCell` gets `peek`)
- Test: `__tests__/components/peek/peek-shell.test.tsx`

**Interfaces:**
- Consumes: `Peek`, `peekHref` (Task 1); `Sheet`, `SheetContent`, `SheetTitle`, `SheetClose` from `@/components/ui/sheet`; `FavoriteButton({ kind, target, initial })`; `Button` (`asChild`, size `icon-sm`).
- Produces:
  - `PeekLink({ href, peek, className, title, draggable, children })` — plain click → `router.push(peekHref(location.pathname, location.search, peek), { scroll: false })`; modified/middle click → browser default.
  - `PeekSheet({ children })` — open sheet; Esc, overlay, ✕ → `router.push(peekHref(…, null), { scroll: false })`.
  - `PeekHeader({ title, sub, href, favorite, children })`; `PeekUnavailable()`.
  - `PeekFields({ rows }: { rows: [string, React.ReactNode][] })`, `PeekSection({ title, children })`.
  - `NameCell({ href, name, initials, sub, peek? })`.

- [ ] **Step 1: Write the failing test**

`__tests__/components/peek/peek-shell.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { PeekLink } from '@/components/peek/PeekLink'
import { PeekSheet } from '@/components/peek/PeekSheet'
import { PeekUnavailable } from '@/components/peek/PeekUnavailable'
import { PeekHeader } from '@/components/peek/PeekHeader'

const push = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('@/actions/views', () => ({ toggleFavorite: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'

beforeEach(() => jest.clearAllMocks())

it('opens the panel on a plain click and keeps the filters', () => {
  window.history.pushState({}, '', '/clients?q=doe')
  render(<PeekLink href={`/clients/${A}`} peek={{ kind: 'client', id: A }}>Doe, John</PeekLink>)
  fireEvent.click(screen.getByRole('link', { name: 'Doe, John' }))
  expect(push).toHaveBeenCalledWith(`/clients?q=doe&peek=client%3A${A}`, { scroll: false })
})

it('leaves Cmd, Ctrl, Shift and middle clicks to the browser (full page)', () => {
  window.history.pushState({}, '', '/clients')
  render(<PeekLink href={`/clients/${A}`} peek={{ kind: 'client', id: A }}>Doe, John</PeekLink>)
  const link = screen.getByRole('link', { name: 'Doe, John' })
  expect(link).toHaveAttribute('href', `/clients/${A}`)
  for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }]) fireEvent.click(link, init)
  expect(push).not.toHaveBeenCalled()
})

it('closes with Esc and keeps the other filters', () => {
  window.history.pushState({}, '', `/eb3?view=table&peek=eb3%3A${A}`)
  render(
    <PeekSheet>
      <PeekUnavailable />
    </PeekSheet>
  )
  expect(screen.getByText("This record isn't available.")).toBeInTheDocument()
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
  expect(push).toHaveBeenCalledWith('/eb3?view=table', { scroll: false })
})

it('closes from the Close button too', () => {
  window.history.pushState({}, '', `/clients?peek=client%3A${A}`)
  render(
    <PeekSheet>
      <PeekUnavailable />
    </PeekSheet>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(push).toHaveBeenCalledWith('/clients', { scroll: false })
})

it('has the full-page link, favorite star and close button in the header', () => {
  window.history.pushState({}, '', `/clients?peek=client%3A${A}`)
  render(
    <PeekSheet>
      <PeekHeader title="Doe, John" sub="A# A123456038" href={`/clients/${A}`} favorite={{ kind: 'client', target: A, initial: false }} />
    </PeekSheet>
  )
  expect(screen.getByRole('heading', { name: 'Doe, John' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open full page' })).toHaveAttribute('href', `/clients/${A}`)
  expect(screen.getByRole('button', { name: 'Close panel' })).toBeInTheDocument()
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm exec jest __tests__/components/peek/peek-shell.test.tsx`
Expected: FAIL — missing modules.

- [ ] **Step 3: Implement**

`src/components/peek/PeekLink.tsx`:

```tsx
'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { peekHref, type Peek } from '@/lib/peek/param'

/**
 * The record name in a list. Its href is the full page, so Cmd/Ctrl-click,
 * middle-click and "open in new tab" still open it; a plain click opens the
 * side panel over the list instead.
 */
export function PeekLink({
  href,
  peek,
  className,
  title,
  draggable,
  children,
}: {
  href: string
  peek: Peek
  className?: string
  title?: string
  draggable?: boolean
  children: React.ReactNode
}) {
  const router = useRouter()
  return (
    <Link
      href={href}
      className={className}
      title={title}
      draggable={draggable}
      onClick={(event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        router.push(peekHref(window.location.pathname, window.location.search, peek), { scroll: false })
      }}
    >
      {children}
    </Link>
  )
}
```

`src/components/peek/PeekSheet.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { peekHref } from '@/lib/peek/param'

/** The open panel. Closing drops `peek` from the address and keeps the filters. */
export function PeekSheet({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [open, setOpen] = useState(true)

  function onOpenChange(next: boolean) {
    if (next) return
    setOpen(false)
    router.push(peekHref(window.location.pathname, window.location.search, null), { scroll: false })
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        aria-describedby={undefined}
        className="gap-0 overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        {children}
      </SheetContent>
    </Sheet>
  )
}
```

`src/components/peek/PeekHeader.tsx`:

```tsx
import Link from 'next/link'
import { ArrowUpRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SheetClose, SheetTitle } from '@/components/ui/sheet'
import { FavoriteButton } from '@/components/views/FavoriteButton'
import type { FavoriteKind } from '@/lib/views/query'

export function PeekHeader({
  title,
  sub,
  href,
  favorite,
  children,
}: {
  title: string
  sub?: string | null
  href: string
  favorite: { kind: Exclude<FavoriteKind, 'view'>; target: string; initial: boolean }
  children?: React.ReactNode
}) {
  return (
    <div className="sticky top-0 z-10 flex items-start gap-1 border-b border-line bg-popover px-4 py-3">
      <div className="min-w-0 flex-1">
        <SheetTitle className="truncate text-base font-semibold text-fg">{title}</SheetTitle>
        {sub && <p className="truncate text-xs text-fg-tertiary">{sub}</p>}
        {children && <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{children}</div>}
      </div>
      <FavoriteButton kind={favorite.kind} target={favorite.target} initial={favorite.initial} />
      <Button asChild variant="ghost" size="icon-sm">
        <Link href={href} aria-label="Open full page" title="Open full page">
          <ArrowUpRight aria-hidden />
        </Link>
      </Button>
      <SheetClose asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Close panel" title="Close (Esc)">
          <X aria-hidden />
        </Button>
      </SheetClose>
    </div>
  )
}
```

`src/components/peek/PeekUnavailable.tsx`:

```tsx
import { Button } from '@/components/ui/button'
import { SheetClose, SheetTitle } from '@/components/ui/sheet'

/** A peek link to a record that is gone or hidden from this user. */
export function PeekUnavailable() {
  return (
    <div className="space-y-3 p-4">
      <SheetTitle className="text-sm font-medium text-fg">Not available</SheetTitle>
      <p className="text-sm text-fg-secondary">This record isn&apos;t available.</p>
      <SheetClose asChild>
        <Button variant="outline" size="sm">
          Close
        </Button>
      </SheetClose>
    </div>
  )
}
```

`src/components/peek/parts.tsx`:

```tsx
import { Fragment } from 'react'

/** Label / value rows; values may be 3c inline cells. */
export function PeekFields({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <Fragment key={label}>
          <dt className="pt-0.5 text-xs text-fg-tertiary">{label}</dt>
          <dd className="min-w-0">{value ?? '—'}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

export function PeekSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="space-y-1.5">
      <h3 className="text-xs font-medium text-fg-secondary">{title}</h3>
      {children}
    </section>
  )
}
```

`src/components/ui/cells.tsx` — `NameCell` takes an optional `peek` and renders `PeekLink` when it is set:

```tsx
import Link from 'next/link'
import { timeAgo } from '@/lib/utils'
import { PeekLink } from '@/components/peek/PeekLink'
import type { Peek } from '@/lib/peek/param'

/** First column: initials avatar + name, linking to the record (or its side panel when `peek` is set). */
export function NameCell({
  href,
  name,
  initials,
  sub,
  peek,
}: {
  href: string
  name: string
  initials: string
  sub?: string
  peek?: Peek
}) {
  const className = 'group/name flex min-w-0 items-center gap-2'
  const title = sub ? `${name} · ${sub}` : name
  const content = (
    <>
      <span
        aria-hidden
        className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-brand text-[10px] font-semibold text-white"
      >
        {initials || '?'}
      </span>
      <span className="truncate font-medium text-fg group-hover/name:underline">{name}</span>
      {sub && <span className="truncate text-xs text-fg-tertiary">{sub}</span>}
    </>
  )
  return peek ? (
    <PeekLink href={href} peek={peek} className={className} title={title}>
      {content}
    </PeekLink>
  ) : (
    <Link href={href} className={className} title={title}>
      {content}
    </Link>
  )
}
```

- [ ] **Step 4: Run it to see it pass, then the whole suite**

Run: `pnpm exec jest __tests__/components/peek/peek-shell.test.tsx`
Expected: PASS, 5 tests.
Run: `pnpm exec jest`
Expected: all suites pass (existing `NameCell` users are unchanged without `peek`).

- [ ] **Step 5: Commit**

```bash
git add src/components/peek src/components/ui/cells.tsx __tests__/components/peek/peek-shell.test.tsx
git commit -m "feat(internal_app): side panel shell and peek links

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Panel data and bodies

**Files:**
- Create: `src/lib/peek/types.ts`, `src/lib/peek/load.ts`, `src/components/peek/ClientPeek.tsx`, `src/components/peek/CasePeek.tsx`, `src/components/peek/Eb3Peek.tsx`, `src/components/peek/LeadPeek.tsx`, `src/components/peek/PeekPanel.tsx`
- Test: `__tests__/lib/peek/load.test.ts`, `__tests__/components/peek/peek-bodies.test.tsx`

**Interfaces:**
- Consumes: `Peek` (Task 1); `personName`, `caseTypeLabel` (Task 3); `PeekSheet`, `PeekHeader`, `PeekUnavailable`, `PeekFields`, `PeekSection` (Task 6); `RecordVisit` (Task 5); 3c cells `ClientFieldCell`, `CaseStatusCell`, `ReceiptCell`, `Eb3StageCell`, `Eb3FieldCell` from `@/components/inline/cells`; part-4 `TasksPanel({ tasks, link, today })`, `NotesPanel({ record, notes, legacy, isAdmin })`, `listTasksFor(db, link)`, `listNotes(db, record)`, `todayInTexas(now)`; reads `getClient`, `getCase`, `getEb3Case`, `getEb3CasesForClient`, `getLead`, `getLeadHiddenAt`, `getIsFavorite`, `isCurrentUserAdmin`.
- Produces: `PeekData` union (`ClientPeekData | CasePeekData | Eb3PeekData | LeadPeekData`, each with `kind`); `loadPeek(peek: Peek): Promise<PeekData | null>` (never throws); `PeekPanel({ data }: { data: PeekData | null })`.

- [ ] **Step 1: Write the failing tests**

`__tests__/lib/peek/load.test.ts`:

```ts
import { loadPeek } from '@/lib/peek/load'
import { getClient } from '@/actions/clients'
import { getLead } from '@/actions/leads'
import { getEb3Case } from '@/actions/eb3'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn(async () => ({})) }))
jest.mock('@/actions/clients', () => ({ getClient: jest.fn() }))
jest.mock('@/actions/cases', () => ({ getCase: jest.fn() }))
jest.mock('@/actions/eb3', () => ({ getEb3Case: jest.fn(), getEb3CasesForClient: jest.fn() }))
jest.mock('@/actions/leads', () => ({ getLead: jest.fn(), getLeadHiddenAt: jest.fn() }))
jest.mock('@/actions/views', () => ({ getIsFavorite: jest.fn(async () => false) }))
jest.mock('@/lib/auth/is-admin', () => ({ isCurrentUserAdmin: jest.fn(async () => false) }))

const A = '11111111-1111-4111-8111-111111111111'

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => jest.restoreAllMocks())

it('returns null when the record is gone, hidden or the read fails', async () => {
  ;(getClient as jest.Mock).mockRejectedValue(new Error('PGRST116'))
  ;(getLead as jest.Mock).mockResolvedValue(null)
  ;(getEb3Case as jest.Mock).mockResolvedValue(null)
  expect(await loadPeek({ kind: 'client', id: A })).toBeNull()
  expect(await loadPeek({ kind: 'lead', id: A })).toBeNull()
  expect(await loadPeek({ kind: 'eb3', id: A })).toBeNull()
})
```

`__tests__/components/peek/peek-bodies.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { ClientPeek } from '@/components/peek/ClientPeek'
import { CasePeek } from '@/components/peek/CasePeek'
import { Eb3Peek } from '@/components/peek/Eb3Peek'
import { LeadPeek } from '@/components/peek/LeadPeek'
import type { CasePeekData, ClientPeekData, Eb3PeekData, LeadPeekData } from '@/lib/peek/types'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }), unstable_rethrow: () => {} }))
jest.mock('@/actions/inline', () => ({}))
jest.mock('@/actions/tasks', () => ({}))
jest.mock('@/actions/notes', () => ({}))
jest.mock('@/actions/views', () => ({ toggleFavorite: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'

function inSheet(node: React.ReactNode) {
  return render(
    <Sheet open>
      <SheetContent aria-describedby={undefined}>{node}</SheetContent>
    </Sheet>
  )
}

const common = { tasks: [], today: '2026-12-05', starred: false }

it('client panel edits phone, email and A-Number and shows tasks and notes', () => {
  const data: ClientPeekData = {
    ...common,
    kind: 'client',
    id: A,
    name: 'Doe, John',
    phone: null,
    email: null,
    aNumber: 'A123456038',
    dateOfBirth: '1943-04-16',
    address: '123 Main Street, Houston, Tx, 77083',
    cases: [{ id: C, status: 'active', caseType: 'N400' }],
    eb3: [],
    notes: [],
    legacyNotes: 'thử nghiệm',
    isAdmin: true,
  }
  inSheet(<ClientPeek data={data} />)
  for (const name of ['Edit Phone', 'Edit Email', 'Edit A-Number']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
  expect(screen.getByText('04/16/1943')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /N400/ })).toHaveAttribute('href', `/cases/${C}`)
  expect(screen.getByRole('region', { name: 'Tasks' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Notes' })).toBeInTheDocument()
  expect(screen.getByText('thử nghiệm')).toBeInTheDocument()
})

it('case panel edits status and receipt numbers', () => {
  const data: CasePeekData = {
    ...common,
    kind: 'case',
    id: C,
    name: 'Doe, John',
    clientId: A,
    status: 'active',
    caseType: 'N400',
    forms: [{ id: 'f1', formType: 'n400', receipt: null }],
    notes: [],
    legacyNotes: null,
    isAdmin: false,
  }
  inSheet(<CasePeek data={data} />)
  expect(screen.getByRole('button', { name: 'Change status' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit receipt numbers' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Doe, John' })).toHaveAttribute('href', `/clients/${A}`)
})

it('EB-3 panel edits stage, employer and priority date and lists recent activity', () => {
  const data: Eb3PeekData = {
    ...common,
    kind: 'eb3',
    id: C,
    name: 'Doe, John',
    clientId: A,
    stage: 'screening',
    path: 'vn_consular',
    category: 'EB3',
    employer: null,
    priorityDate: null,
    events: [
      { id: 'e1', kind: 'note', from_stage: null, to_stage: null, body: 'Called employer', client_visible: false, created_at: '2026-12-04T15:00:00Z', author_name: null },
    ],
  }
  inSheet(<Eb3Peek data={data} />)
  expect(screen.getByRole('button', { name: 'Change stage' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit Employer' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit Priority date' })).toBeInTheDocument()
  expect(screen.getByText('Called employer')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'See all' })).toHaveAttribute('href', `/eb3/${C}`)
})

it('lead panel is read only', () => {
  const data: LeadPeekData = {
    kind: 'lead',
    id: A,
    name: 'Jane Roe',
    email: 'jane@x.com',
    signedUp: '2026-11-01T10:00:00Z',
    journeyStage: null,
    score: 42,
    status: 'warm',
    lastActive: '2026-12-01',
    hiddenAt: null,
    starred: false,
  }
  inSheet(<LeadPeek data={data} />)
  expect(screen.getByRole('heading', { name: 'Jane Roe' })).toBeInTheDocument()
  expect(screen.getByText('11/01/2026')).toBeInTheDocument()
  expect(screen.queryAllByRole('button', { name: /^(Edit|Change)/ })).toHaveLength(0)
})
```

(`'screening'` must be a real `Eb3Stage` and `'warm'` a real `LeadStatus`; if tsc says otherwise, use a value from `EB3_STAGES` / the `LeadStatus` union and ledger it.)

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec jest __tests__/lib/peek/load.test.ts __tests__/components/peek/peek-bodies.test.tsx`
Expected: FAIL — missing modules.

- [ ] **Step 3: Implement**

`src/lib/peek/types.ts`:

```ts
import type { LeadStatus } from '@mannaos/n400-growth'
import type { Eb3Event } from '@/lib/eb3/types'
import type { Eb3Category, Eb3Path, Eb3Stage } from '@/lib/eb3/stages'
import type { TaskRow } from '@/lib/tasks/types'
import type { NoteRow } from '@/lib/notes/types'

interface WithTasks {
  tasks: TaskRow[]
  today: string
  starred: boolean
}

export interface ClientPeekData extends WithTasks {
  kind: 'client'
  id: string
  name: string
  phone: string | null
  email: string | null
  aNumber: string | null
  dateOfBirth: string | null
  address: string | null
  cases: { id: string; status: string; caseType: string }[]
  eb3: { id: string; stage: Eb3Stage }[]
  notes: NoteRow[]
  legacyNotes: string | null
  isAdmin: boolean
}

export interface CasePeekData extends WithTasks {
  kind: 'case'
  id: string
  name: string
  clientId: string | null
  status: string
  caseType: string
  forms: { id: string; formType: string; receipt: string | null }[]
  notes: NoteRow[]
  legacyNotes: string | null
  isAdmin: boolean
}

export interface Eb3PeekData extends WithTasks {
  kind: 'eb3'
  id: string
  name: string
  clientId: string | null
  stage: Eb3Stage
  path: Eb3Path
  category: Eb3Category
  employer: string | null
  priorityDate: string | null
  events: Eb3Event[]
}

export interface LeadPeekData {
  kind: 'lead'
  id: string
  name: string
  email: string | null
  signedUp: string | null
  journeyStage: string | null
  score: number
  status: LeadStatus
  lastActive: string | null
  hiddenAt: string | null
  starred: boolean
}

export type PeekData = ClientPeekData | CasePeekData | Eb3PeekData | LeadPeekData
```

`src/lib/peek/load.ts`:

```ts
import { createClient } from '@/lib/supabase/server'
import { getClient } from '@/actions/clients'
import { getCase } from '@/actions/cases'
import { getEb3Case, getEb3CasesForClient } from '@/actions/eb3'
import { getLead, getLeadHiddenAt } from '@/actions/leads'
import { getIsFavorite } from '@/actions/views'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { listTasksFor } from '@/lib/tasks/tasks-db'
import { listNotes } from '@/lib/notes/notes-db'
import { todayInTexas } from '@/lib/tasks/dates'
import { caseTypeLabel, personName } from '@/lib/search/format'
import type { Peek } from './param'
import type { CasePeekData, ClientPeekData, Eb3PeekData, LeadPeekData, PeekData } from './types'

// The panel reads through the same functions as the detail pages, so RLS and
// their checks apply unchanged. Missing, hidden or failing → null ("isn't
// available"); a failing task/note list alone shows empty, as on the pages.

type Db = Awaited<ReturnType<typeof createClient>>

function soft<T>(label: string, promise: Promise<T>, fallback: T): Promise<T> {
  return promise.catch((error: unknown) => {
    console.error(`[peek] ${label} failed`, error)
    return fallback
  })
}

function addressOf(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null
  const a = raw as Record<string, string | undefined>
  const text = [a.street, a.city, a.state, a.zip].filter(Boolean).join(', ')
  return text || null
}

async function loadClient(db: Db, id: string): Promise<ClientPeekData | null> {
  const client = await getClient(id).catch(() => null)
  if (!client) return null
  const [cases, eb3, tasks, notes, isAdmin, starred] = await Promise.all([
    db
      .from('cases')
      .select('id, status, case_type')
      .or(`primary_client_id.eq.${id},secondary_client_id.eq.${id}`)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) throw error
        return (data ?? []) as { id: string; status: string; case_type: string | null }[]
      }),
    getEb3CasesForClient(id),
    soft('tasks', listTasksFor(db, { kind: 'client', id }), []),
    soft('notes', listNotes(db, { kind: 'client', id }), []),
    isCurrentUserAdmin(),
    getIsFavorite('client', id),
  ])
  return {
    kind: 'client',
    id,
    name: personName(client),
    phone: client.phone ?? null,
    email: client.email ?? null,
    aNumber: client.a_number ?? null,
    dateOfBirth: client.date_of_birth ?? null,
    address: addressOf(client.address),
    cases: cases.map((c) => ({ id: c.id, status: c.status, caseType: caseTypeLabel(c.case_type) })),
    eb3: eb3.map((e) => ({ id: e.id, stage: e.stage })),
    tasks,
    notes,
    legacyNotes: client.notes ?? null,
    today: todayInTexas(new Date()),
    isAdmin,
    starred,
  }
}

async function loadCase(db: Db, id: string): Promise<CasePeekData | null> {
  const c = await getCase(id).catch(() => null)
  if (!c) return null
  const [tasks, notes, isAdmin, starred] = await Promise.all([
    soft('tasks', listTasksFor(db, { kind: 'case', id }), []),
    soft('notes', listNotes(db, { kind: 'case', id }), []),
    isCurrentUserAdmin(),
    getIsFavorite('case', id),
  ])
  const forms = ((c.case_forms ?? []) as { id: string; form_type: string; receipt_number: string | null }[]).map((f) => ({
    id: f.id,
    formType: f.form_type,
    receipt: f.receipt_number,
  }))
  return {
    kind: 'case',
    id,
    name: personName(c.primary_client),
    clientId: c.primary_client?.id ?? null,
    status: c.status,
    caseType: caseTypeLabel(c.case_type),
    forms,
    tasks,
    notes,
    legacyNotes: c.notes ?? null,
    today: todayInTexas(new Date()),
    isAdmin,
    starred,
  }
}

async function loadEb3(db: Db, id: string): Promise<Eb3PeekData | null> {
  const eb3 = await getEb3Case(id)
  if (!eb3) return null
  const [tasks, starred] = await Promise.all([
    soft('tasks', listTasksFor(db, { kind: 'eb3', id }), []),
    getIsFavorite('eb3', id),
  ])
  const events = [...eb3.events].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 5)
  return {
    kind: 'eb3',
    id,
    name: personName(eb3.client),
    clientId: eb3.client?.id ?? eb3.client_id ?? null,
    stage: eb3.stage,
    path: eb3.path,
    category: eb3.visa_category,
    employer: eb3.employer_name,
    priorityDate: eb3.priority_date,
    events,
    tasks,
    today: todayInTexas(new Date()),
    starred,
  }
}

async function loadLead(id: string): Promise<LeadPeekData | null> {
  const lead = await getLead(id)
  if (!lead) return null
  const [hiddenAt, starred] = await Promise.all([getLeadHiddenAt(id), getIsFavorite('lead', id)])
  return {
    kind: 'lead',
    id,
    name: lead.full_name || lead.email || 'Unnamed',
    email: lead.email,
    signedUp: lead.account_created_at ?? lead.created_at ?? null,
    journeyStage: lead.journey_stage,
    score: lead.effective_score,
    status: lead.effective_status,
    lastActive: lead.last_activity_date,
    hiddenAt,
    starred,
  }
}

export async function loadPeek(peek: Peek): Promise<PeekData | null> {
  try {
    if (peek.kind === 'lead') return await loadLead(peek.id)
    const db = await createClient()
    if (peek.kind === 'client') return await loadClient(db, peek.id)
    if (peek.kind === 'case') return await loadCase(db, peek.id)
    return await loadEb3(db, peek.id)
  } catch (error) {
    console.error(`[peek] ${peek.kind} failed`, error)
    return null
  }
}
```

(`ClientBrief` must carry `id` for `eb3.client?.id`; if it does not, keep `eb3.client_id`, which `Eb3CaseRow` has, and ledger it.)

`src/components/peek/ClientPeek.tsx`:

```tsx
import Link from 'next/link'
import CaseStatusChip from '@/components/cases/CaseStatusChip'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { ClientFieldCell } from '@/components/inline/cells'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { RecordVisit } from '@/components/search/RecordVisit'
import { formatDate } from '@/lib/utils'
import type { ClientPeekData } from '@/lib/peek/types'
import { PeekHeader } from './PeekHeader'
import { PeekFields, PeekSection } from './parts'

export function ClientPeek({ data }: { data: ClientPeekData }) {
  return (
    <>
      <RecordVisit kind="client" id={data.id} label={data.name} />
      <PeekHeader
        title={data.name}
        sub={data.aNumber ? `A# ${data.aNumber}` : null}
        href={`/clients/${data.id}`}
        favorite={{ kind: 'client', target: data.id, initial: data.starred }}
      />
      <div className="space-y-5 p-4">
        <PeekFields
          rows={[
            ['Phone', <ClientFieldCell key="phone" id={data.id} field="phone" value={data.phone} />],
            ['Email', <ClientFieldCell key="email" id={data.id} field="email" value={data.email} />],
            ['A-Number', <ClientFieldCell key="a_number" id={data.id} field="a_number" value={data.aNumber} />],
            ['Date of birth', data.dateOfBirth ? formatDate(data.dateOfBirth) : '—'],
            ['Address', data.address ?? '—'],
          ]}
        />
        <PeekSection title="Cases">
          {data.cases.length === 0 ? (
            <p className="text-sm text-fg-tertiary">No cases yet.</p>
          ) : (
            <ul className="space-y-1">
              {data.cases.map((c) => (
                <li key={c.id}>
                  <Link href={`/cases/${c.id}`} className="flex items-center gap-2 text-sm hover:underline">
                    {c.caseType} <CaseStatusChip status={c.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </PeekSection>
        {data.eb3.length > 0 && (
          <PeekSection title="EB-3">
            <ul className="space-y-1">
              {data.eb3.map((e) => (
                <li key={e.id}>
                  <Link href={`/eb3/${e.id}`} className="flex items-center gap-2 text-sm hover:underline">
                    EB-3 case <Eb3StageChip stage={e.stage} />
                  </Link>
                </li>
              ))}
            </ul>
          </PeekSection>
        )}
        <TasksPanel tasks={data.tasks} link={{ kind: 'client', id: data.id }} today={data.today} />
        <NotesPanel record={{ kind: 'client', id: data.id }} notes={data.notes} legacy={data.legacyNotes} isAdmin={data.isAdmin} />
      </div>
    </>
  )
}
```

`src/components/peek/CasePeek.tsx`:

```tsx
import Link from 'next/link'
import { CaseStatusCell, ReceiptCell } from '@/components/inline/cells'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { RecordVisit } from '@/components/search/RecordVisit'
import type { CasePeekData } from '@/lib/peek/types'
import { PeekHeader } from './PeekHeader'
import { PeekFields } from './parts'

export function CasePeek({ data }: { data: CasePeekData }) {
  return (
    <>
      <RecordVisit kind="case" id={data.id} label={data.name} />
      <PeekHeader
        title={data.name}
        sub={data.caseType}
        href={`/cases/${data.id}`}
        favorite={{ kind: 'case', target: data.id, initial: data.starred }}
      />
      <div className="space-y-5 p-4">
        <PeekFields
          rows={[
            ['Status', <CaseStatusCell key="status" id={data.id} status={data.status} />],
            ['Receipt #', <ReceiptCell key="receipt" caseId={data.id} forms={data.forms} />],
            [
              'Client',
              data.clientId ? (
                <Link key="client" href={`/clients/${data.clientId}`} className="hover:underline">
                  {data.name}
                </Link>
              ) : (
                '—'
              ),
            ],
          ]}
        />
        <TasksPanel tasks={data.tasks} link={{ kind: 'case', id: data.id }} today={data.today} />
        <NotesPanel record={{ kind: 'case', id: data.id }} notes={data.notes} legacy={data.legacyNotes} isAdmin={data.isAdmin} />
      </div>
    </>
  )
}
```

`src/components/peek/Eb3Peek.tsx`:

```tsx
import Link from 'next/link'
import { Eb3FieldCell, Eb3StageCell } from '@/components/inline/cells'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { RecordVisit } from '@/components/search/RecordVisit'
import { CATEGORY_LABELS, PATH_LABELS, STAGE_LABELS } from '@/lib/eb3/stages'
import { formatDate } from '@/lib/utils'
import type { Eb3Event } from '@/lib/eb3/types'
import type { Eb3PeekData } from '@/lib/peek/types'
import { PeekHeader } from './PeekHeader'
import { PeekFields, PeekSection } from './parts'

function eventText(event: Eb3Event): string {
  if (event.kind === 'stage_change') {
    const from = event.from_stage ? STAGE_LABELS[event.from_stage] : 'Start'
    const to = event.to_stage ? STAGE_LABELS[event.to_stage] : '—'
    return `${from} → ${to}`
  }
  return event.body ?? ''
}

export function Eb3Peek({ data }: { data: Eb3PeekData }) {
  return (
    <>
      <RecordVisit kind="eb3" id={data.id} label={data.name} />
      <PeekHeader
        title={data.name}
        sub={`${PATH_LABELS[data.path]} · ${CATEGORY_LABELS[data.category]}`}
        href={`/eb3/${data.id}`}
        favorite={{ kind: 'eb3', target: data.id, initial: data.starred }}
      />
      <div className="space-y-5 p-4">
        <PeekFields
          rows={[
            ['Stage', <Eb3StageCell key="stage" id={data.id} stage={data.stage} path={data.path} />],
            ['Employer', <Eb3FieldCell key="employer" id={data.id} field="employer_name" value={data.employer} />],
            ['Priority date', <Eb3FieldCell key="pd" id={data.id} field="priority_date" value={data.priorityDate} />],
            [
              'Client',
              data.clientId ? (
                <Link key="client" href={`/clients/${data.clientId}`} className="hover:underline">
                  {data.name}
                </Link>
              ) : (
                '—'
              ),
            ],
          ]}
        />
        <PeekSection title="Recent activity">
          {data.events.length === 0 ? (
            <p className="text-sm text-fg-tertiary">No activity yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {data.events.map((event) => (
                <li key={event.id} className="text-sm">
                  <span className="mr-2 text-xs text-fg-tertiary">{formatDate(event.created_at.slice(0, 10))}</span>
                  <span className="whitespace-pre-wrap text-fg-secondary">{eventText(event)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href={`/eb3/${data.id}`} className="text-xs text-brand hover:underline">
            See all
          </Link>
        </PeekSection>
        <TasksPanel tasks={data.tasks} link={{ kind: 'eb3', id: data.id }} today={data.today} />
      </div>
    </>
  )
}
```

`src/components/peek/LeadPeek.tsx`:

```tsx
import LeadStatusBadge from '@/components/leads/LeadStatusBadge'
import { RecordVisit } from '@/components/search/RecordVisit'
import { formatDate } from '@/lib/utils'
import type { LeadPeekData } from '@/lib/peek/types'
import { PeekHeader } from './PeekHeader'
import { PeekFields } from './parts'

const day = (iso: string | null) => (iso ? formatDate(iso.slice(0, 10)) : '—')

export function LeadPeek({ data }: { data: LeadPeekData }) {
  return (
    <>
      <RecordVisit kind="lead" id={data.id} label={data.name} />
      <PeekHeader
        title={data.name}
        sub={data.email}
        href={`/leads/${data.id}`}
        favorite={{ kind: 'lead', target: data.id, initial: data.starred }}
      >
        <LeadStatusBadge status={data.status} />
      </PeekHeader>
      <div className="space-y-5 p-4">
        <PeekFields
          rows={[
            ['Signed up', day(data.signedUp)],
            ['Journey', data.journeyStage ?? '—'],
            ['Score', String(data.score)],
            ['Last active', day(data.lastActive)],
            ['Hidden', data.hiddenAt ? `Since ${day(data.hiddenAt)}` : 'No'],
          ]}
        />
      </div>
    </>
  )
}
```

`src/components/peek/PeekPanel.tsx`:

```tsx
import type { PeekData } from '@/lib/peek/types'
import { CasePeek } from './CasePeek'
import { ClientPeek } from './ClientPeek'
import { Eb3Peek } from './Eb3Peek'
import { LeadPeek } from './LeadPeek'
import { PeekSheet } from './PeekSheet'
import { PeekUnavailable } from './PeekUnavailable'

/** What a list page renders when its address has a valid `peek`. */
export function PeekPanel({ data }: { data: PeekData | null }) {
  return (
    <PeekSheet>
      {data === null ? (
        <PeekUnavailable />
      ) : data.kind === 'client' ? (
        <ClientPeek data={data} />
      ) : data.kind === 'case' ? (
        <CasePeek data={data} />
      ) : data.kind === 'eb3' ? (
        <Eb3Peek data={data} />
      ) : (
        <LeadPeek data={data} />
      )}
    </PeekSheet>
  )
}
```

- [ ] **Step 4: Run them to see them pass, then type-check**

Run: `pnpm exec jest __tests__/lib/peek __tests__/components/peek`
Expected: PASS.
Run: `pnpm exec tsc --noEmit`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add src/lib/peek src/components/peek __tests__/lib/peek/load.test.ts __tests__/components/peek/peek-bodies.test.tsx
git commit -m "feat(internal_app): side panel content for clients, cases, EB-3 and leads

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Wire the lists, the Kanban and the detail pages

**Files:**
- Modify: `src/app/(app)/clients/page.tsx`, `src/app/(app)/cases/page.tsx`, `src/app/(app)/eb3/page.tsx`, `src/app/(app)/leads/page.tsx`, `src/components/eb3/Eb3Kanban.tsx`, `src/app/(app)/clients/[id]/page.tsx`, `src/app/(app)/cases/[id]/page.tsx`, `src/app/(app)/eb3/[id]/page.tsx`, `src/app/(app)/leads/[userId]/page.tsx`

**Interfaces:**
- Consumes: `parsePeek` (Task 1); `loadPeek`, `PeekPanel` (Task 7); `PeekLink` and `NameCell` `peek` prop (Task 6); `RecordVisit` (Task 5).
- Produces: nothing new. Server pages; covered by `tsc`, `next build` and the Task 10 browser pass.

- [ ] **Step 1: Clients list**

Add imports:

```tsx
import { parsePeek } from '@/lib/peek/param'
import { loadPeek } from '@/lib/peek/load'
import { PeekPanel } from '@/components/peek/PeekPanel'
```

Change the props type to `searchParams: Promise<{ q?: string; peek?: string | string[] }>`, and load the panel in the same `Promise.all`:

```tsx
  const params = await searchParams
  const peek = parsePeek(params.peek)
  const [clients, saved, isAdmin, peekData] = await Promise.all([
    getClients(params.q),
    getSavedViewState('clients', params),
    isCurrentUserAdmin(),
    peek ? loadPeek(peek) : Promise.resolve(null),
  ])
```

Give the row's `NameCell` `peek={{ kind: 'client', id: client.id }}`, and render `{peek && <PeekPanel key={`${peek.kind}:${peek.id}`} data={peekData} />}` as the last child of the page's outermost element.

- [ ] **Step 2: Cases list**

Same imports. Props type `searchParams: Promise<{ status?: string; peek?: string | string[] }>`. Add `const peek = parsePeek(params.peek)` after `const params = await searchParams`, add `peek ? loadPeek(peek) : Promise.resolve(null)` as the last entry of the page's existing `Promise.all` (destructure it as `peekData`; if the page has no `Promise.all`, wrap its existing awaits in one). `NameCell` gets `peek={{ kind: 'case', id: c.id }}`. Render `{peek && <PeekPanel key={`${peek.kind}:${peek.id}`} data={peekData} />}` last.

- [ ] **Step 3: EB-3 list and Kanban**

`src/app/(app)/eb3/page.tsx`: same imports; after `const raw = await searchParams` add `const peek = parsePeek(raw.peek)`; append `peek ? loadPeek(peek) : Promise.resolve(null)` to the `Promise.all` as `peekData`; table `NameCell` gets `peek={{ kind: 'eb3', id: row.id }}`; render the `PeekPanel` last (both views).

`src/components/eb3/Eb3Kanban.tsx`: add `import { PeekLink } from '@/components/peek/PeekLink'` and replace the card's `<Link href={`/eb3/${card.id}`} draggable={false} className="…">` … `</Link>` with:

```tsx
                    <PeekLink
                      href={`/eb3/${card.id}`}
                      peek={{ kind: 'eb3', id: card.id }}
                      draggable={false}
                      className="block truncate text-sm font-medium text-fg hover:underline"
                    >
                      {card.name}
                    </PeekLink>
```

Remove the `next/link` import if nothing else in the file uses it.

- [ ] **Step 4: Leads list**

Same imports; add `peek?: string | string[]` to the props type; `const peek = parsePeek(params.peek)`; load `peekData` alongside the page's existing reads (same `Promise.all` rule as Step 2); `NameCell` gets `peek={{ kind: 'lead', id: lead.user_id }}`; render the `PeekPanel` last.

- [ ] **Step 5: Detail pages remember the visit**

Add `import { RecordVisit } from '@/components/search/RecordVisit'` and render one `RecordVisit` as the first child of each page's returned fragment:

- `clients/[id]`: `<RecordVisit kind="client" id={id} label={`${client.last_name}, ${client.first_name}`} />`
- `cases/[id]`: `<RecordVisit kind="case" id={id} label={primaryClient ? `${primaryClient.last_name}, ${primaryClient.first_name}` : 'Case'} />` (use the page's existing primary-client variable)
- `eb3/[id]`: `<RecordVisit kind="eb3" id={eb3.id} label={clientName(eb3.client)} />`
- `leads/[userId]`: `<RecordVisit kind="lead" id={userId} label={lead.full_name || lead.email || 'Unnamed'} />`

- [ ] **Step 6: Type check, tests, lint**

Run: `pnpm exec tsc --noEmit` — Expected: no output.
Run: `pnpm exec jest` — Expected: all suites pass.
Run: `pnpm exec eslint` — Expected: at most 77 problems.

- [ ] **Step 7: Commit**

```bash
git add "src/app/(app)/clients" "src/app/(app)/cases" "src/app/(app)/eb3" "src/app/(app)/leads" src/components/eb3/Eb3Kanban.tsx
git commit -m "feat(internal_app): open records in the side panel from every list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Gates and build

**Files:** none changed unless a gate fails.

- [ ] **Step 1: Gates, one at a time**

Run: `pnpm exec tsc --noEmit` — Expected: no output.
Run: `pnpm exec jest` — Expected: all suites pass.
Run: `pnpm exec eslint` — Expected: at most 77 problems.
Run: `pnpm exec next build` — Expected: build succeeds.

A failing gate is fixed in the task that owns the code (new commit, `fix(internal_app): …`) with a ledger ruling.

---

### Task 10: Browser pass and ROADMAP

**Files:**
- Modify: `docs/ROADMAP.md` (repo root)

- [ ] **Step 1: Browser pass (dev server `internal_app`, admin signed in, viewport 1280x800)**

1. `/clients?q=doe` → click "doe, john": the panel opens, the address is `/clients?q=doe&peek=client%3A…`, the list stays filtered behind it.
2. In the panel change the phone to `713-555-0100`, Enter; the list row shows it; change it back to empty.
3. Reload: the panel is still open. Browser Back: the panel closes, `q=doe` stays. Esc and ✕ close it too.
4. Cmd+click the name: a full page opens in a new tab (check with `tabs_context`; close that tab).
5. `/eb3?view=table` → the EB-3 panel shows stage/employer/PD cells and Recent activity; `/eb3` (Kanban) → clicking the card opens the same panel.
6. `/leads` → a lead's panel is read only.
7. `/clients?peek=client:00000000-0000-4000-8000-000000000000` → "This record isn't available." over the list.
8. Cmd+K: empty state shows Recent (doe, john) and Go to/Create; type `doe` → Clients and EB-3 groups; `A123456038` → the client; `trac` → USCIS Tracker; `New task` → Dashboard with the cursor in "Add a task…"; Cmd+Enter on a hit opens its panel.
9. In "Add a task…" type `/`: a slash appears, the menu does not open.
10. `read_console_messages` with `onlyErrors` → only dev noise.

Reset the viewport with preset "desktop". No test data is created except the phone edit, which Step 2 reverts; confirm with a read-only `select phone from clients where id = '499601d3-c93c-4990-aaac-bf377e8cfece'` (expected `null`).

- [ ] **Step 2: Tick the ROADMAP**

In `docs/ROADMAP.md` replace:

```markdown
- [ ] Internal App Part 5/5: side panel + Cmd+K
```

with:

```markdown
- [x] Internal App Part 5/5: side panel + Cmd+K — records open in a side panel over Clients/Cases/EB-3/Leads (quick edit, tasks, notes), Cmd+K search/go to/create/recent; no migration; shipped 2026-12-05 (specs/2026-12-05-internal-app-side-panel-cmdk-design.md)
```

- [ ] **Step 3: Commit**

```bash
git add ../../docs/ROADMAP.md
git commit -m "docs: tick internal app side panel + Cmd+K (part 5) in ROADMAP

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
