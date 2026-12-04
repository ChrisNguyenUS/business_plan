# Internal App Part 3b: Bulk Select + Bulk Actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tick several rows on the Cases, Clients, EB-3, Jobs and Leads lists and act on them at once (change status/stage, delete or request deletion, hide/unhide leads, export CSV), skipping rows that cannot be done with a reason.

**Architecture:** Tables stay server components. A client `SelectionProvider` wraps each table (via `BulkTable`), a checkbox column is added to `DataTable`, and a sticky `BulkBar` runs new bulk server actions in `src/actions/bulk.ts`. Those actions validate once, then call the existing per-row code for each id in order (`runEach`), so RLS and the existing rules decide every row. CSV is built in the browser from plain-text rows the page passes down.

**Tech Stack:** Next.js 16.4.5 App Router, React 19, Tailwind 4, Radix (`radix-ui`), Lucide, Supabase, Jest 29 (jsdom) + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-internal-app-bulk-select-design.md`

## Global Constraints

- All commands run from `apps/internal_app`. Gates are run separately, never chained with `&&`: `pnpm exec tsc --noEmit`, `pnpm exec jest`, `pnpm exec eslint`, `pnpm exec next build`.
- ESLint must stay at the 81-problem baseline: no new `any`, no setState inside an effect (a lint error here).
- No database migration. No new dependency. Never run `shadcn init`.
- UI copy is English.
- Server actions files (`'use server'`) export only async functions; shared types and constants live in `src/lib/bulk/`.
- At most 200 ids per bulk call (`BULK_LIMIT`). Rows run one at a time, in table order.
- Partial success: a failing row is skipped with its reason, never aborts the batch.
- Admin-only actions (delete, hide/unhide) are hidden from staff and re-checked on the server with `getCurrentAdminId`; RLS stays the real gate.
- Deletion emails stay one per row (existing `submitRequest` / `closePendingFor`).
- Before editing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` (AGENTS.md).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `claude/internal-app-bulk-select` in the root checkout.

## Review Focus

1. A row deleted, hidden or filtered away while it is selected: it must leave the selection without an effect (derived in render), and the bar must count only rows on screen. Pinned in Task 2 ("forgets rows that are no longer on screen").
2. Staff calling an admin-only bulk action directly (bypassing the hidden button): refused before any database call. Pinned in Task 3.
3. CSV cells that start with `=`, `+`, `-`, `@` (formula injection) and cells with commas, quotes or line breaks: quoted/prefixed. Pinned in Task 1.
4. A thrown error (network) from the action: the bar shows "Could not finish. Refresh to see what changed." and keeps the selection. Pinned in Task 4.
5. A row skipped by the server: it stays selected and its human label (not its id) appears with the reason. Pinned in Task 4.

---

### Task 1: Bulk core library (ids, runner, CSV, types)

**Files:**
- Create: `src/lib/bulk/types.ts`, `src/lib/bulk/ids.ts`, `src/lib/bulk/run.ts`, `src/lib/bulk/csv.ts`
- Test: `__tests__/lib/bulk/ids.test.ts`, `__tests__/lib/bulk/run.test.ts`, `__tests__/lib/bulk/csv.test.ts`

**Interfaces:**
- Consumes: `isUuid(value: unknown): value is string` from `@/lib/jobs/validation`; `Result<T>` from `@/lib/jobs/types`; `EntityType` from `@/lib/deletion/requests`; `ViewPage` from `@/lib/views/query`.
- Produces:
  - `BULK_LIMIT = 200`; `parseIds(input: unknown): Result<string[]>`
  - `interface BulkSkip { id: string; reason: string }`, `interface BulkOutcome { done: string[]; skipped: BulkSkip[] }`
  - `runEach(ids: readonly string[], fn: (id: string) => Promise<Result<unknown>>): Promise<BulkOutcome>`
  - `describeOutcome(verb: string, outcome: BulkOutcome): string`
  - `toCsv(columns: readonly string[], rows: readonly (readonly string[])[]): string`, `csvFileName(page: string, today: Date): string`, `csvDate(value: string | null | undefined): string`
  - `DELETE_KINDS`, `DeleteKind = 'case' | 'client' | 'eb3'`, `BulkRow { id; label; csv: string[] }`, `BulkConfig` (below)

- [ ] **Step 1: Write the failing tests**

`__tests__/lib/bulk/ids.test.ts`:

```ts
import { BULK_LIMIT, parseIds } from '@/lib/bulk/ids'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

it('keeps uuids in order and drops duplicates', () => {
  expect(parseIds([id(2), id(1), id(2)])).toEqual({ ok: true, value: [id(2), id(1)] })
})

it('refuses anything that is not a list of uuids', () => {
  for (const bad of [null, 'x', id(1), [id(1), 'nope'], [1]]) {
    expect(parseIds(bad)).toEqual({ ok: false, error: 'Unknown rows.' })
  }
})

it('refuses an empty list and one over the limit', () => {
  expect(parseIds([])).toEqual({ ok: false, error: 'Select at least one row.' })
  const many = Array.from({ length: BULK_LIMIT + 1 }, (_, i) => id(i))
  expect(parseIds(many)).toEqual({ ok: false, error: `Select at most ${BULK_LIMIT} rows at a time.` })
  expect(parseIds(many.slice(1)).ok).toBe(true)
})
```

`__tests__/lib/bulk/run.test.ts`:

```ts
import { describeOutcome, runEach } from '@/lib/bulk/run'

it('runs every row in order and skips the ones that fail, with their reason', async () => {
  const seen: string[] = []
  const outcome = await runEach(['a', 'b', 'c', 'd', 'e'], async (id) => {
    seen.push(id)
    if (id === 'b') return { ok: false, error: 'blocked' }
    if (id === 'c') throw new Error('boom')
    if (id === 'd') throw 'odd'
    return { ok: true, value: null }
  })
  expect(seen).toEqual(['a', 'b', 'c', 'd', 'e'])
  expect(outcome).toEqual({
    done: ['a', 'e'],
    skipped: [
      { id: 'b', reason: 'blocked' },
      { id: 'c', reason: 'boom' },
      { id: 'd', reason: 'Something went wrong.' },
    ],
  })
})

it('runs one row at a time', async () => {
  let running = 0
  let most = 0
  await runEach(['a', 'b', 'c'], async () => {
    running++
    most = Math.max(most, running)
    await Promise.resolve()
    running--
    return { ok: true, value: null }
  })
  expect(most).toBe(1)
})

it('says what happened in one line', () => {
  expect(describeOutcome('Deleted', { done: ['a', 'b'], skipped: [] })).toBe('Deleted 2')
  expect(describeOutcome('Deleted', { done: [], skipped: [{ id: 'a', reason: 'x' }] })).toBe('Deleted 0 · Skipped 1')
})
```

`__tests__/lib/bulk/csv.test.ts`:

```ts
import { csvDate, csvFileName, toCsv } from '@/lib/bulk/csv'

it('starts with a BOM and ends every line with CRLF', () => {
  expect(toCsv(['Name', 'ID'], [['An', '1']])).toBe('﻿Name,ID\r\nAn,1\r\n')
})

it('quotes commas, quotes and line breaks', () => {
  expect(toCsv(['a'], [['Nguyen, An'], ['say "hi"'], ['two\nlines']])).toBe(
    '﻿a\r\n"Nguyen, An"\r\n"say ""hi"""\r\n"two\nlines"\r\n'
  )
})

it('keeps a spreadsheet from running a cell as a formula', () => {
  expect(toCsv(['a'], [['=SUM(A1)'], ['+1 555'], ['-2'], ['@x'], ['=1,2']])).toBe(
    "﻿a\r\n'=SUM(A1)\r\n'+1 555\r\n'-2\r\n'@x\r\n\"'=1,2\"\r\n"
  )
})

it('keeps Vietnamese text as it is', () => {
  expect(toCsv(['Tên'], [['Nguyễn Văn Ánh']])).toBe('﻿Tên\r\nNguyễn Văn Ánh\r\n')
})

it('names the file by page and local date', () => {
  expect(csvFileName('cases', new Date(2026, 11, 4, 23, 30))).toBe('cases-2026-12-04.csv')
})

it('turns a timestamp into a date, and nothing into blank', () => {
  expect(csvDate('2026-12-04T10:00:00Z')).toBe('2026-12-04')
  expect(csvDate(null)).toBe('')
  expect(csvDate(undefined)).toBe('')
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec jest __tests__/lib/bulk`
Expected: FAIL — "Cannot find module '@/lib/bulk/ids'" (and run, csv).

- [ ] **Step 3: Write the implementation**

`src/lib/bulk/types.ts`:

```ts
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
```

`src/lib/bulk/ids.ts`:

```ts
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'

export const BULK_LIMIT = 200

/** The ids a bulk action got from the browser: uuids only, no repeats, 1–200. */
export function parseIds(input: unknown): Result<string[]> {
  if (!Array.isArray(input) || !input.every(isUuid)) return { ok: false, error: 'Unknown rows.' }
  const ids = [...new Set(input)]
  if (ids.length === 0) return { ok: false, error: 'Select at least one row.' }
  if (ids.length > BULK_LIMIT) return { ok: false, error: `Select at most ${BULK_LIMIT} rows at a time.` }
  return { ok: true, value: ids }
}
```

`src/lib/bulk/run.ts`:

```ts
import type { Result } from '@/lib/jobs/types'

export interface BulkSkip {
  id: string
  reason: string
}

export interface BulkOutcome {
  done: string[]
  skipped: BulkSkip[]
}

/**
 * Runs fn for each id, one at a time and in order (predictable RLS checks and
 * email volume). A row that fails or throws is skipped with its reason; the
 * rest still run (owner decision 2026-12-04: partial success).
 */
export async function runEach(
  ids: readonly string[],
  fn: (id: string) => Promise<Result<unknown>>
): Promise<BulkOutcome> {
  const outcome: BulkOutcome = { done: [], skipped: [] }
  for (const id of ids) {
    try {
      const result = await fn(id)
      if (result.ok) outcome.done.push(id)
      else outcome.skipped.push({ id, reason: result.error })
    } catch (err) {
      outcome.skipped.push({ id, reason: err instanceof Error ? err.message : 'Something went wrong.' })
    }
  }
  return outcome
}

/** "Deleted 8" or "Deleted 8 · Skipped 2". */
export function describeOutcome(verb: string, outcome: BulkOutcome): string {
  const main = `${verb} ${outcome.done.length}`
  return outcome.skipped.length ? `${main} · Skipped ${outcome.skipped.length}` : main
}
```

`src/lib/bulk/csv.ts`:

```ts
// CSV for Excel and Google Sheets: UTF-8 with a BOM (Excel then reads
// Vietnamese correctly), CRLF line ends, RFC 4180 quoting. A cell starting
// with = + - @ (or tab/CR) gets a leading ' so a spreadsheet shows it as text
// instead of running it as a formula (CSV injection).

const BOM = '﻿'

function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(columns: readonly string[], rows: readonly (readonly string[])[]): string {
  return BOM + [columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** "cases-2026-12-04.csv", by the viewer's local date. */
export function csvFileName(page: string, today: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${page}-${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}.csv`
}

/** The date part of a timestamp or date column; blank when missing. */
export function csvDate(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : ''
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/lib/bulk`
Expected: PASS — 3 suites, 12 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/bulk __tests__/lib/bulk
git commit -m "feat(internal_app): bulk ids, runner and CSV helpers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Row selection (checkbox column + selection context)

**Files:**
- Create: `src/components/bulk/selection.tsx`
- Modify: `src/components/ui/checkbox.tsx` (indeterminate shows a dash), `src/components/ui/data-table.tsx` (`selectable` flag, `DataSelectCell`, selected-row tint)
- Test: `__tests__/components/bulk/selection.test.tsx`

**Interfaces:**
- Consumes: `Checkbox` from `@/components/ui/checkbox`.
- Produces:
  - `SelectionProvider({ ids: readonly string[]; children })`
  - `useSelection(): { ids: readonly string[]; selected: ReadonlySet<string>; toggle(id: string): void; setAll(on: boolean): void; replace(ids: Iterable<string>): void }`
  - `RowCheckbox({ id, label })`, `SelectAllCheckbox()`
  - `DataTable` prop `selectable?: boolean`; `DataSelectCell({ id: string; label: string })`

- [ ] **Step 1: Write the failing test**

`__tests__/components/bulk/selection.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { User } from 'lucide-react'
import { SelectionProvider, useSelection } from '@/components/bulk/selection'
import { DataRow, DataSelectCell, DataTable } from '@/components/ui/data-table'

function Picked() {
  const { selected } = useSelection()
  return <p data-testid="picked">{[...selected].join(',')}</p>
}

function Table({ ids }: { ids: string[] }) {
  return (
    <SelectionProvider ids={ids}>
      <DataTable selectable columns={[{ key: 'name', label: 'Name', icon: User }]}>
        {ids.map((id) => (
          <DataRow key={id}>
            <DataSelectCell id={id} label={`Row ${id}`} />
          </DataRow>
        ))}
      </DataTable>
      <Picked />
    </SelectionProvider>
  )
}

const box = (name: string) => screen.getByRole('checkbox', { name })
const picked = () => screen.getByTestId('picked').textContent

it('ticks one row and shows the header as partly selected', () => {
  render(<Table ids={['a', 'b']} />)
  fireEvent.click(box('Select Row a'))
  expect(picked()).toBe('a')
  expect(box('Select Row a')).toHaveAttribute('aria-checked', 'true')
  expect(box('Select all rows')).toHaveAttribute('aria-checked', 'mixed')
})

it('select all ticks every row on screen, then clears them', () => {
  render(<Table ids={['a', 'b']} />)
  fireEvent.click(box('Select Row a'))
  fireEvent.click(box('Select all rows'))
  expect(picked()).toBe('a,b')
  expect(box('Select all rows')).toHaveAttribute('aria-checked', 'true')
  fireEvent.click(box('Select all rows'))
  expect(picked()).toBe('')
  expect(box('Select all rows')).toHaveAttribute('aria-checked', 'false')
})

it('forgets rows that are no longer on screen', () => {
  const { rerender } = render(<Table ids={['a', 'b']} />)
  fireEvent.click(box('Select all rows'))
  rerender(<Table ids={['b']} />)
  expect(picked()).toBe('b')
  expect(box('Select all rows')).toHaveAttribute('aria-checked', 'true')
})

it('adds no checkbox column unless the table is selectable', () => {
  render(
    <DataTable columns={[{ key: 'name', label: 'Name', icon: User }]}>
      <DataRow />
    </DataTable>
  )
  expect(screen.queryByRole('checkbox')).toBeNull()
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/components/bulk/selection.test.tsx`
Expected: FAIL — "Cannot find module '@/components/bulk/selection'".

- [ ] **Step 3: Write the implementation**

`src/components/bulk/selection.tsx`:

```tsx
'use client'

import { createContext, useContext, useMemo, useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'

interface SelectionValue {
  /** The rows on screen, in table order. */
  ids: readonly string[]
  selected: ReadonlySet<string>
  toggle(id: string): void
  setAll(on: boolean): void
  replace(ids: Iterable<string>): void
}

const SelectionContext = createContext<SelectionValue | null>(null)

export function useSelection(): SelectionValue {
  const value = useContext(SelectionContext)
  if (!value) throw new Error('useSelection needs a SelectionProvider')
  return value
}

/**
 * Which rows of one table are ticked. What counts is derived in render from
 * the rows on screen, so a deleted, hidden or filtered-away row drops out
 * without an effect.
 */
export function SelectionProvider({ ids, children }: { ids: readonly string[]; children: React.ReactNode }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const value = useMemo<SelectionValue>(() => {
    const selected = new Set(ids.filter((id) => picked.has(id)))
    return {
      ids,
      selected,
      toggle: (id) =>
        setPicked((prev) => {
          const next = new Set(prev)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        }),
      setAll: (on) => setPicked(on ? new Set(ids) : new Set()),
      replace: (keep) => setPicked(new Set(keep)),
    }
  }, [ids, picked])
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>
}

export function RowCheckbox({ id, label }: { id: string; label: string }) {
  const { selected, toggle } = useSelection()
  return <Checkbox checked={selected.has(id)} onCheckedChange={() => toggle(id)} aria-label={`Select ${label}`} />
}

export function SelectAllCheckbox() {
  const { ids, selected, setAll } = useSelection()
  const state = selected.size === 0 ? false : selected.size === ids.length ? true : 'indeterminate'
  return <Checkbox checked={state} onCheckedChange={() => setAll(state !== true)} aria-label="Select all rows" />
}
```

`src/components/ui/checkbox.tsx` — add the `group/checkbox` class first in the Root `cn(` string, import `MinusIcon`, and replace the Indicator's child:

```tsx
import { CheckIcon, MinusIcon } from "lucide-react"
```

```tsx
      className={cn(
        "group/checkbox peer relative flex size-4 shrink-0 ...rest of the existing classes unchanged...",
        className
      )}
```

```tsx
        <CheckIcon className="group-data-[state=indeterminate]/checkbox:hidden" />
        <MinusIcon className="hidden group-data-[state=indeterminate]/checkbox:block" />
```

`src/components/ui/data-table.tsx`:
- Add `import { RowCheckbox, SelectAllCheckbox } from '@/components/bulk/selection'`.
- Change the comment line "Sorting, selection and inline edit are Part 3 of the redesign." to "Pass `selectable` (inside a SelectionProvider) for a checkbox column; sorting and inline edit come later."
- Add `selectable?: boolean` to `DataTable`'s props, and before `{columns.map(` in the header row:

```tsx
            {selectable && (
              <TableHead className="h-8 w-8 border-r border-b border-line-light px-2">
                <SelectAllCheckbox />
              </TableHead>
            )}
```

- Give `DataRow` the selected tint:

```tsx
export function DataRow({ className, ...props }: React.ComponentProps<typeof TableRow>) {
  return (
    <TableRow
      className={cn(
        'border-0 hover:bg-hover [&:has([data-slot=checkbox][data-state=checked])]:bg-muted',
        className
      )}
      {...props}
    />
  )
}
```

- Add after `DataCell`:

```tsx
/** The checkbox cell of a selectable table; label names the row for screen readers. */
export function DataSelectCell({ id, label }: { id: string; label: string }) {
  return (
    <TableCell className="h-8 w-8 border-r border-b border-line-light px-2 py-0">
      <RowCheckbox id={id} label={label} />
    </TableCell>
  )
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/components/bulk/selection.test.tsx __tests__/components/ui/list-primitives.test.tsx`
Expected: PASS — selection 4/4, list-primitives unchanged and green.

- [ ] **Step 5: Commit**

```bash
git add src/components/bulk/selection.tsx src/components/ui/checkbox.tsx src/components/ui/data-table.tsx __tests__/components/bulk/selection.test.tsx
git commit -m "feat(internal_app): checkbox column and row selection for list tables

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Bulk server actions

**Files:**
- Create: `src/actions/bulk.ts`
- Test: `__tests__/actions/bulk.test.ts`

**Interfaces:**
- Consumes: `parseIds`, `runEach`, `BulkOutcome`, `DELETE_KINDS`, `DeleteKind` (Task 1); `deleteCaseRow`, `deleteClientRow`, `hideLeadRow` (`@/lib/deletion/perform`); `closePendingFor`, `deletionDeps`, `submitRequest` (`@/lib/deletion/flow`); `parseDeletionRequest`, `entityHref` (`@/lib/deletion/requests`); `setStage`, `deleteEb3Case` (`@/lib/eb3/eb3-db`); `isEb3Stage` (`@/lib/eb3/stages`); `CASE_STATUSES`, `CaseStatus` (`@/types`); `getCurrentAdminId` (`@/lib/auth/is-admin`).
- Produces (all `Promise<Result<BulkOutcome>>`):
  - `bulkSetCaseStatus(ids: unknown, status: unknown)`
  - `bulkSetEb3Stage(ids: unknown, stage: unknown)`
  - `bulkDelete(kind: unknown, ids: unknown)`
  - `bulkRequestDeletion(kind: unknown, ids: unknown, reason: unknown)`
  - `bulkSetLeadHidden(ids: unknown, hidden: unknown)`

- [ ] **Step 1: Write the failing test**

`__tests__/actions/bulk.test.ts`:

```ts
import {
  bulkDelete,
  bulkRequestDeletion,
  bulkSetCaseStatus,
  bulkSetEb3Stage,
  bulkSetLeadHidden,
} from '@/actions/bulk'
import { createClient } from '@/lib/supabase/server'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import { revalidatePath } from 'next/cache'
import { fakeSupabase, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/auth/is-admin', () => ({ getCurrentAdminId: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/jobs/mailer', () => ({ sendWithResend: jest.fn(async () => ({ ok: true, value: { id: null } })) }))

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const ADMIN = '33333333-3333-4333-8333-333333333333'

const mentions = (op: Op, id: string) => JSON.stringify([op.calls, op.payload]).includes(id)
function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}
const revalidated = (path: string) => (revalidatePath as jest.Mock).mock.calls.filter(([p]) => p === path).length

beforeEach(() => {
  jest.clearAllMocks()
  ;(getCurrentAdminId as jest.Mock).mockResolvedValue(ADMIN)
})

it('refuses bad input before touching the database', async () => {
  expect(await bulkSetCaseStatus(['nope'], 'approved')).toEqual({ ok: false, error: 'Unknown rows.' })
  expect(await bulkSetCaseStatus([A], 'lost')).toEqual({ ok: false, error: 'Unknown status.' })
  expect(await bulkSetEb3Stage([A], 'moon')).toEqual({ ok: false, error: 'Unknown stage.' })
  expect(await bulkDelete('job', [A])).toEqual({ ok: false, error: 'Unknown item type.' })
  expect(await bulkSetLeadHidden([A], 'yes')).toEqual({ ok: false, error: 'Unknown choice.' })
  expect(await bulkRequestDeletion('case', [A], '   ')).toEqual({ ok: false, error: 'Say why this should be deleted.' })
  expect(await bulkRequestDeletion('eb3', [A], 'Duplicate')).toEqual({ ok: false, error: 'Unknown item type.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('keeps staff out of admin-only actions without writing anything', async () => {
  ;(getCurrentAdminId as jest.Mock).mockResolvedValue(null)
  expect(await bulkDelete('client', [A])).toEqual({ ok: false, error: 'Only an admin can do this.' })
  expect(await bulkSetLeadHidden([A], true)).toEqual({ ok: false, error: 'Only an admin can do this.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('updates the cases it can and reports the rest', async () => {
  const fake = useDb((op) => ({ data: mentions(op, A) ? [{ id: A }] : [] }))
  expect(await bulkSetCaseStatus([A, B], 'approved')).toEqual({
    ok: true,
    value: { done: [A], skipped: [{ id: B, reason: 'Case not found or not editable.' }] },
  })
  expect(fake.ops.every((op) => op.action === 'update' && mentions(op, 'approved'))).toBe(true)
  expect(revalidated('/cases')).toBe(1)
  expect(revalidatePath).toHaveBeenCalledWith(`/cases/${A}`)
  expect(revalidatePath).not.toHaveBeenCalledWith(`/cases/${B}`)
})

it('moves EB-3 cases to a stage, skipping one whose path does not have it', async () => {
  useDb((op) => {
    if (op.action === 'select') return { data: { path: mentions(op, A) ? 'us_aos' : 'vn_consular', stage: 'i140_filed' } }
    return { data: [{ id: A }] }
  })
  const result = await bulkSetEb3Stage([A, B], 'i485_filed')
  expect(result.ok && result.value.done).toEqual([A])
  expect(result.ok && result.value.skipped.map((s) => s.id)).toEqual([B])
  expect(revalidated('/eb3')).toBe(1)
})

it('deletes the clients it can and skips one that still has a case', async () => {
  const fake = useDb((op) => {
    if (op.table === 'cases' && mentions(op, B)) return { count: 1 }
    if (op.table === 'clients' && op.action === 'delete') return { data: [{ source_lead_id: null }] }
    return { data: [], count: 0 }
  })
  expect(await bulkDelete('client', [A, B])).toEqual({
    ok: true,
    value: { done: [A], skipped: [{ id: B, reason: 'This client still has 1 case. Delete it first.' }] },
  })
  const deleted = fake.ops.filter((op) => op.table === 'clients' && op.action === 'delete')
  expect(deleted).toHaveLength(1)
  expect(mentions(deleted[0], A)).toBe(true)
  expect(fake.ops.some((op) => op.table === 'deletion_requests' && mentions(op, A))).toBe(true)
  expect(revalidated('/clients')).toBe(1)
  expect(revalidatePath).toHaveBeenCalledWith('/deletion-requests')
})

it('deletes EB-3 cases and refreshes their client page', async () => {
  const fake = useDb(() => ({ data: [{ client_id: 'c1' }] }))
  expect(await bulkDelete('eb3', [A])).toEqual({ ok: true, value: { done: [A], skipped: [] } })
  expect(fake.ops.some((op) => op.table === 'deletion_requests')).toBe(false)
  expect(revalidatePath).toHaveBeenCalledWith('/clients/c1')
  expect(revalidatePath).toHaveBeenCalledWith(`/eb3/${A}`)
})

it('files one request per row with the shared reason, skipping one already pending', async () => {
  const fake = useDb((op) => {
    if (op.table === 'cases') return { data: { id: A, primary_client: { first_name: 'An', last_name: 'Nguyen' } } }
    if (op.table === 'deletion_requests' && mentions(op, B)) return { error: { message: 'dup', code: '23505' } }
    return {
      data: {
        id: 'r1', entity_type: 'case', entity_id: A, entity_label: 'MOS-11111111 (An Nguyen)', reason: 'Duplicate',
        status: 'pending', requested_by: null, decided_by: null, decided_at: null, decision_note: null,
        created_at: '2026-12-04T00:00:00Z',
      },
    }
  })
  expect(await bulkRequestDeletion('case', [A, B], '  Duplicate  ')).toEqual({
    ok: true,
    value: { done: [A], skipped: [{ id: B, reason: 'A request for this is already pending.' }] },
  })
  const inserts = fake.ops.filter((op) => op.table === 'deletion_requests' && op.action === 'insert')
  expect(inserts.map((op) => (op.payload as { reason: string }).reason)).toEqual(['Duplicate', 'Duplicate'])
  expect(revalidatePath).toHaveBeenCalledWith('/deletion-requests')
  expect(revalidatePath).toHaveBeenCalledWith(`/cases/${A}`)
})

it('hides leads, counting one already hidden as done', async () => {
  useDb((op) =>
    op.table === 'hidden_leads' && mentions(op, B) ? { error: { message: 'dup', code: '23505' } } : { data: [] }
  )
  expect(await bulkSetLeadHidden([A, B], true)).toEqual({ ok: true, value: { done: [A, B], skipped: [] } })
  expect(revalidated('/leads')).toBe(1)
})

it('unhides leads', async () => {
  const fake = useDb(() => ({ data: [] }))
  expect(await bulkSetLeadHidden([A], false)).toEqual({ ok: true, value: { done: [A], skipped: [] } })
  expect(fake.ops.map((op) => [op.table, op.action])).toEqual([['hidden_leads', 'delete']])
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/actions/bulk.test.ts`
Expected: FAIL — "Cannot find module '@/actions/bulk'".

- [ ] **Step 3: Write the implementation**

`src/actions/bulk.ts`:

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import type { Result } from '@/lib/jobs/types'
import { CASE_STATUSES, type CaseStatus } from '@/types'
import * as eb3 from '@/lib/eb3/eb3-db'
import { isEb3Stage } from '@/lib/eb3/stages'
import { deleteCaseRow, deleteClientRow, hideLeadRow } from '@/lib/deletion/perform'
import { closePendingFor, deletionDeps, submitRequest } from '@/lib/deletion/flow'
import { entityHref, parseDeletionRequest } from '@/lib/deletion/requests'
import { parseIds } from '@/lib/bulk/ids'
import { runEach, type BulkOutcome } from '@/lib/bulk/run'
import { DELETE_KINDS, type DeleteKind } from '@/lib/bulk/types'

// Bulk versions of the one-row actions: the same per-row code and the same
// RLS decide every row. A row that fails is skipped with its reason; the rest
// still run (owner decision 2026-12-04).

const ADMIN_ONLY = 'Only an admin can do this.'

function refresh(paths: Iterable<string>) {
  for (const path of new Set(paths)) revalidatePath(path)
}

export async function bulkSetCaseStatus(ids: unknown, status: unknown): Promise<Result<BulkOutcome>> {
  const parsed = parseIds(ids)
  if (!parsed.ok) return parsed
  if (!(CASE_STATUSES as readonly unknown[]).includes(status)) return { ok: false, error: 'Unknown status.' }
  const supabase = await createClient()
  const outcome = await runEach(parsed.value, async (id) => {
    const { data, error } = await supabase
      .from('cases')
      .update({ status: status as CaseStatus })
      .eq('id', id)
      .select('id')
    if (error) return { ok: false, error: error.message }
    // RLS filters a refused update to zero rows instead of raising.
    if (!data || data.length === 0) return { ok: false, error: 'Case not found or not editable.' }
    return { ok: true, value: null }
  })
  refresh(['/cases', ...outcome.done.map((id) => `/cases/${id}`)])
  return { ok: true, value: outcome }
}

export async function bulkSetEb3Stage(ids: unknown, stage: unknown): Promise<Result<BulkOutcome>> {
  const parsed = parseIds(ids)
  if (!parsed.ok) return parsed
  if (!isEb3Stage(stage)) return { ok: false, error: 'Unknown stage.' }
  const supabase = await createClient()
  const outcome = await runEach(parsed.value, (id) => eb3.setStage(supabase, id, stage))
  refresh(['/eb3', ...outcome.done.map((id) => `/eb3/${id}`)])
  return { ok: true, value: outcome }
}

/** Admin only. Never redirects, unlike the one-row delete buttons. */
export async function bulkDelete(kind: unknown, ids: unknown): Promise<Result<BulkOutcome>> {
  if (!(DELETE_KINDS as readonly unknown[]).includes(kind)) return { ok: false, error: 'Unknown item type.' }
  const type = kind as DeleteKind
  const parsed = parseIds(ids)
  if (!parsed.ok) return parsed
  const adminId = await getCurrentAdminId()
  if (!adminId) return { ok: false, error: ADMIN_ONLY }

  const supabase = await createClient()
  const paths: string[] = []
  const outcome = await runEach(parsed.value, async (id) => {
    if (type === 'eb3') {
      const result = await eb3.deleteEb3Case(supabase, id)
      if (result.ok) paths.push('/eb3', `/eb3/${id}`, `/clients/${result.value.clientId}`)
      return result
    }
    const result = type === 'case' ? await deleteCaseRow(supabase, id) : await deleteClientRow(supabase, id)
    if (!result.ok) return result
    paths.push(...result.value)
    await closePendingFor(deletionDeps(supabase), type, id, adminId)
    return result
  })
  if (type !== 'eb3' && outcome.done.length > 0) paths.push('/deletion-requests')
  refresh([type === 'eb3' ? '/eb3' : `/${type}s`, ...paths])
  return { ok: true, value: outcome }
}

/** Staff: one request per row, one reason for the whole batch. */
export async function bulkRequestDeletion(kind: unknown, ids: unknown, reason: unknown): Promise<Result<BulkOutcome>> {
  const parsed = parseIds(ids)
  if (!parsed.ok) return parsed
  const checked = parseDeletionRequest({ entityType: kind, entityId: parsed.value[0], reason })
  if (!checked.ok) return checked
  const { entityType, reason: cleanReason } = checked.value

  const deps = deletionDeps(await createClient())
  const outcome = await runEach(parsed.value, (id) =>
    submitRequest(deps, { entityType, entityId: id, reason: cleanReason })
  )
  refresh(['/deletion-requests', ...outcome.done.map((id) => entityHref(entityType, id))])
  return { ok: true, value: outcome }
}

/** Admin only. Hiding closes any pending staff request, as the one-row button does. */
export async function bulkSetLeadHidden(ids: unknown, hidden: unknown): Promise<Result<BulkOutcome>> {
  const parsed = parseIds(ids)
  if (!parsed.ok) return parsed
  if (typeof hidden !== 'boolean') return { ok: false, error: 'Unknown choice.' }
  const adminId = await getCurrentAdminId()
  if (!adminId) return { ok: false, error: ADMIN_ONLY }

  const supabase = await createClient()
  const outcome = await runEach(parsed.value, async (id) => {
    if (hidden) {
      const result = await hideLeadRow(supabase, id)
      if (!result.ok) return result
      await closePendingFor(deletionDeps(supabase), 'lead', id, adminId)
      return result
    }
    const { error } = await supabase.from('hidden_leads').delete().eq('user_id', id)
    return error ? { ok: false, error: error.message } : { ok: true, value: null }
  })
  refresh([
    '/leads',
    ...(hidden && outcome.done.length > 0 ? ['/deletion-requests'] : []),
    ...outcome.done.map((id) => `/leads/${id}`),
  ])
  return { ok: true, value: outcome }
}
```

Note: `bulkDelete('client', …)` refreshes `/clients` (from `` `/${type}s` ``) and `deleteClientRow` also returns `/clients`; `refresh` de-duplicates, so the list path is revalidated once.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/actions/bulk.test.ts`
Expected: PASS — 9 tests.

- [ ] **Step 5: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: no output (exit 0).

- [ ] **Step 6: Commit**

```bash
git add src/actions/bulk.ts __tests__/actions/bulk.test.ts
git commit -m "feat(internal_app): bulk status, stage, delete, deletion-request and hide actions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Bulk bar (actions, dialogs, results, CSV download)

**Files:**
- Create: `src/components/bulk/BulkBar.tsx`, `src/components/bulk/BulkTable.tsx`
- Test: `__tests__/components/bulk/bulk-bar.test.tsx`

**Interfaces:**
- Consumes: `useSelection`, `SelectionProvider` (Task 2); `DataTable`, `DataRow`, `DataSelectCell` (Task 2); the five actions (Task 3); `describeOutcome`, `BulkOutcome`, `toCsv`, `csvFileName`, `BulkRow`, `BulkConfig` (Task 1); `Dialog`, `DialogContent` (`@/components/ui/dialog`); `DropdownMenu*` (`@/components/ui/dropdown-menu`).
- Produces: `BulkTable({ rows: BulkRow[]; config: BulkConfig; children })` — wraps a `DataTable selectable` and renders the bar under it. `BulkBar({ rows, config })`.

- [ ] **Step 1: Write the failing test**

`__tests__/components/bulk/bulk-bar.test.tsx`:

```tsx
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { User } from 'lucide-react'
import { BulkTable } from '@/components/bulk/BulkTable'
import { DataRow, DataSelectCell, DataTable } from '@/components/ui/data-table'
import { bulkDelete, bulkRequestDeletion, bulkSetCaseStatus, bulkSetLeadHidden } from '@/actions/bulk'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'

const refresh = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh }), unstable_rethrow: () => {} }))
jest.mock('@/actions/bulk', () => ({
  bulkSetCaseStatus: jest.fn(),
  bulkSetEb3Stage: jest.fn(),
  bulkDelete: jest.fn(),
  bulkRequestDeletion: jest.fn(),
  bulkSetLeadHidden: jest.fn(),
}))

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => jest.clearAllMocks())

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const rows: BulkRow[] = [
  { id: A, label: 'Nguyen, An', csv: ['Nguyen, An', A] },
  { id: B, label: 'Tran, Binh', csv: ['Tran, Binh', B] },
]
const config = (over: Partial<BulkConfig> = {}): BulkConfig => ({
  page: 'cases',
  noun: ['case', 'cases'],
  csvColumns: ['Client', 'ID'],
  ...over,
})
function setup(c: BulkConfig = config()) {
  return render(
    <BulkTable rows={rows} config={c}>
      <DataTable selectable columns={[{ key: 'client', label: 'Client', icon: User }]}>
        {rows.map((row) => (
          <DataRow key={row.id}>
            <DataSelectCell id={row.id} label={row.label} />
          </DataRow>
        ))}
      </DataTable>
    </BulkTable>
  )
}
const tick = (label: string) => fireEvent.click(screen.getByRole('checkbox', { name: `Select ${label}` }))
const button = (name: string) => screen.getByRole('button', { name })
const ok = (done: string[], skipped: { id: string; reason: string }[] = []) => ({ ok: true, value: { done, skipped } })

it('shows the bar only while rows are selected', () => {
  setup()
  expect(screen.queryByRole('toolbar')).toBeNull()
  tick('Nguyen, An')
  expect(screen.getByRole('toolbar')).toHaveTextContent('1 selected')
  fireEvent.click(button('Clear selection'))
  expect(screen.queryByRole('toolbar')).toBeNull()
})

it('offers admins Delete and staff Request deletion', () => {
  const { unmount } = setup(config({ remove: { mode: 'delete', kind: 'case' } }))
  tick('Nguyen, An')
  expect(button('Delete')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Request deletion' })).toBeNull()
  unmount()
  setup(config({ remove: { mode: 'request', kind: 'case' } }))
  tick('Nguyen, An')
  expect(button('Request deletion')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
})

it('changes the status, keeps skipped rows selected and names them', async () => {
  ;(bulkSetCaseStatus as jest.Mock).mockResolvedValue(ok([A], [{ id: B, reason: 'Case not found or not editable.' }]))
  setup(config({ status: { kind: 'case', label: 'Change status', options: [{ value: 'approved', label: 'Approved' }] } }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all rows' }))
  fireEvent.keyDown(button('Change status'), { key: 'Enter' })
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Approved' })))
  expect(bulkSetCaseStatus).toHaveBeenCalledWith([A, B], 'approved')
  expect(await screen.findByRole('status')).toHaveTextContent('Updated 1 · Skipped 1')
  expect(screen.getByText('Tran, Binh: Case not found or not editable.')).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Select Tran, Binh' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('checkbox', { name: 'Select Nguyen, An' })).toHaveAttribute('aria-checked', 'false')
  expect(refresh).toHaveBeenCalled()
})

it('asks before deleting, then deletes', async () => {
  ;(bulkDelete as jest.Mock).mockResolvedValue(ok([A]))
  setup(config({ remove: { mode: 'delete', kind: 'case' } }))
  tick('Nguyen, An')
  fireEvent.click(button('Delete'))
  const dialog = screen.getByRole('dialog', { name: 'Delete 1 case?' })
  expect(bulkDelete).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' })))
  expect(bulkDelete).toHaveBeenCalledWith('case', [A])
  expect(await screen.findByRole('status')).toHaveTextContent('Deleted 1')
})

it('sends one reason for every selected row', async () => {
  ;(bulkRequestDeletion as jest.Mock).mockResolvedValue(ok([A, B]))
  setup(config({ remove: { mode: 'request', kind: 'case' } }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all rows' }))
  fireEvent.click(button('Request deletion'))
  const dialog = screen.getByRole('dialog', { name: 'Request deletion of 2 cases' })
  expect(within(dialog).getByRole('button', { name: 'Send request' })).toBeDisabled()
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Reason' }), { target: { value: ' Duplicate ' } })
  await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Send request' })))
  expect(bulkRequestDeletion).toHaveBeenCalledWith('case', [A, B], 'Duplicate')
})

it('shows the refusal when the action says no', async () => {
  ;(bulkSetLeadHidden as jest.Mock).mockResolvedValue({ ok: false, error: 'Only an admin can do this.' })
  setup(config({ page: 'leads', noun: ['lead', 'leads'], hide: true }))
  tick('Nguyen, An')
  await act(async () => fireEvent.click(button('Hide')))
  expect(bulkSetLeadHidden).toHaveBeenCalledWith([A], true)
  expect(await screen.findByRole('alert')).toHaveTextContent('Only an admin can do this.')
})

it('keeps the selection and says so when the call fails', async () => {
  ;(bulkSetLeadHidden as jest.Mock).mockRejectedValue(new Error('offline'))
  setup(config({ page: 'leads', noun: ['lead', 'leads'], hide: false }))
  tick('Nguyen, An')
  await act(async () => fireEvent.click(button('Unhide')))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not finish. Refresh to see what changed.')
  expect(screen.getByRole('checkbox', { name: 'Select Nguyen, An' })).toHaveAttribute('aria-checked', 'true')
})

it('exports only the selected rows, in table order', async () => {
  const names: string[] = []
  const blobs: Blob[] = []
  URL.createObjectURL = jest.fn((blob: Blob) => {
    blobs.push(blob)
    return 'blob:csv'
  })
  URL.revokeObjectURL = jest.fn()
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download)
  })
  setup()
  tick('Tran, Binh')
  fireEvent.click(button('Export CSV'))
  expect(names[0]).toMatch(/^cases-\d{4}-\d{2}-\d{2}\.csv$/)
  const text = await new Promise<string>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.readAsText(blobs[0])
  })
  expect(text).toBe(`﻿Client,ID\r\n"Tran, Binh",${B}\r\n`)
  click.mockRestore()
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/components/bulk/bulk-bar.test.tsx`
Expected: FAIL — "Cannot find module '@/components/bulk/BulkTable'".

- [ ] **Step 3: Write the implementation**

`src/components/bulk/BulkTable.tsx`:

```tsx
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
```

`src/components/bulk/BulkBar.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow, useRouter } from 'next/navigation'
import { ChevronDown, CircleDot, Download, Eye, EyeOff, Trash2, X } from 'lucide-react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { bulkDelete, bulkRequestDeletion, bulkSetCaseStatus, bulkSetEb3Stage, bulkSetLeadHidden } from '@/actions/bulk'
import type { Result } from '@/lib/jobs/types'
import { describeOutcome, type BulkOutcome } from '@/lib/bulk/run'
import { csvFileName, toCsv } from '@/lib/bulk/csv'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { useSelection } from './selection'

const FAILED = 'Could not finish. Refresh to see what changed.'

interface Report {
  message: string
  error: boolean
  skipped: { id: string; label: string; reason: string }[]
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** Sticky bar under a selectable table: what to do with the ticked rows. */
export function BulkBar({ rows, config }: { rows: readonly BulkRow[]; config: BulkConfig }) {
  const { selected, setAll, replace } = useSelection()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [report, setReport] = useState<Report | null>(null)
  const [dialog, setDialog] = useState<'delete' | 'request' | null>(null)

  const chosen = rows.filter((row) => selected.has(row.id))
  const ids = chosen.map((row) => row.id)
  const noun = ids.length === 1 ? config.noun[0] : config.noun[1]
  const { status, remove, hide } = config
  if (ids.length === 0 && !report) return null

  function run(verb: string, call: () => Promise<Result<BulkOutcome>>) {
    setReport(null)
    startTransition(async () => {
      try {
        const result = await call()
        if (!result.ok) {
          setReport({ message: result.error, error: true, skipped: [] })
          return
        }
        const labels = new Map(rows.map((row) => [row.id, row.label]))
        replace(result.value.skipped.map((skip) => skip.id))
        setReport({
          message: describeOutcome(verb, result.value),
          error: false,
          skipped: result.value.skipped.map((skip) => ({ ...skip, label: labels.get(skip.id) ?? skip.id })),
        })
        router.refresh()
      } catch (err) {
        unstable_rethrow(err)
        setReport({ message: FAILED, error: true, skipped: [] })
      }
    })
  }

  return (
    <div className="pointer-events-none sticky bottom-4 z-20 flex justify-center px-4">
      <div
        role="toolbar"
        aria-label="Bulk actions"
        className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-line bg-popover px-2 py-1 text-sm shadow-lg"
      >
        {ids.length > 0 && (
          <>
            <span className="px-1 font-medium tabular-nums">{ids.length} selected</span>
            {status && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="xs" disabled={pending} aria-label={status.label}>
                    <CircleDot aria-hidden />
                    <span className="hidden sm:inline">{status.label}</span>
                    <ChevronDown aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="center">
                  {status.options.map((option) => (
                    <DropdownMenuItem
                      key={option.value}
                      onSelect={() =>
                        run('Updated', () =>
                          status.kind === 'case'
                            ? bulkSetCaseStatus(ids, option.value)
                            : bulkSetEb3Stage(ids, option.value)
                        )
                      }
                    >
                      {option.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {hide !== undefined && (
              <Button
                variant="ghost"
                size="xs"
                disabled={pending}
                aria-label={hide ? 'Hide' : 'Unhide'}
                onClick={() => run(hide ? 'Hidden' : 'Restored', () => bulkSetLeadHidden(ids, hide))}
              >
                {hide ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                <span className="hidden sm:inline">{hide ? 'Hide' : 'Unhide'}</span>
              </Button>
            )}
            {remove && (
              <Button
                variant="ghost"
                size="xs"
                disabled={pending}
                aria-label={remove.mode === 'delete' ? 'Delete' : 'Request deletion'}
                onClick={() => setDialog(remove.mode === 'delete' ? 'delete' : 'request')}
              >
                <Trash2 aria-hidden />
                <span className="hidden sm:inline">{remove.mode === 'delete' ? 'Delete' : 'Request deletion'}</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="xs"
              disabled={pending}
              aria-label="Export CSV"
              onClick={() =>
                download(csvFileName(config.page, new Date()), toCsv(config.csvColumns, chosen.map((row) => row.csv)))
              }
            >
              <Download aria-hidden />
              <span className="hidden sm:inline">Export CSV</span>
            </Button>
          </>
        )}
        {report && (
          <span
            role={report.error ? 'alert' : 'status'}
            className={cn('px-1 text-xs', report.error ? 'text-red-600' : 'text-fg-secondary')}
          >
            {report.message}
          </span>
        )}
        {report && report.skipped.length > 0 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-fg-secondary">Why skipped</summary>
            <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto">
              {report.skipped.map((skip) => (
                <li key={skip.id}>
                  {skip.label}: {skip.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Clear selection"
          onClick={() => {
            setAll(false)
            setReport(null)
          }}
        >
          <X aria-hidden />
        </Button>
      </div>

      {remove?.mode === 'delete' && (
        <Dialog open={dialog === 'delete'} onOpenChange={(open) => !open && setDialog(null)}>
          <DialogContent title={`Delete ${ids.length} ${noun}?`}>
            <p className="mb-3 text-fg-secondary">This can&apos;t be undone.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => {
                  setDialog(null)
                  run('Deleted', () => bulkDelete(remove.kind, ids))
                }}
              >
                Delete
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {remove?.mode === 'request' && (
        <Dialog open={dialog === 'request'} onOpenChange={(open) => !open && setDialog(null)}>
          <DialogContent title={`Request deletion of ${ids.length} ${noun}`}>
            {/* Mounted only while open, so every opening starts blank (no effect needed). */}
            <ReasonForm
              hint={remove.kind === 'lead' ? 'An admin’s approval hides these leads; nothing is deleted.' : null}
              onCancel={() => setDialog(null)}
              onSend={(reason) => {
                setDialog(null)
                run('Requested deletion for', () => bulkRequestDeletion(remove.kind, ids, reason))
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

function ReasonForm({
  hint,
  onSend,
  onCancel,
}: {
  hint: string | null
  onSend: (reason: string) => void
  onCancel: () => void
}) {
  const [reason, setReason] = useState('')
  const clean = reason.trim()
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (clean) onSend(clean)
      }}
    >
      {hint && <p className="text-xs text-fg-secondary">{hint}</p>}
      <label className="block space-y-1">
        <span className="text-xs text-fg-secondary">Reason</span>
        <textarea
          autoFocus
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="w-full rounded-md border border-line bg-background px-2 py-1 text-sm text-fg outline-none focus:border-line-strong"
        />
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!clean}>
          Send request
        </Button>
      </div>
    </form>
  )
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/components/bulk`
Expected: PASS — bulk-bar 8/8, selection 4/4.

- [ ] **Step 5: Type check and lint the new files**

Run: `pnpm exec tsc --noEmit`
Expected: no output.

Run: `pnpm exec eslint src/components/bulk src/lib/bulk src/actions/bulk.ts`
Expected: no problems.

- [ ] **Step 6: Commit**

```bash
git add src/components/bulk/BulkBar.tsx src/components/bulk/BulkTable.tsx __tests__/components/bulk/bulk-bar.test.tsx
git commit -m "feat(internal_app): bulk action bar with confirm, results and CSV export

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Wire Cases and Clients

**Files:**
- Modify: `src/app/(app)/cases/page.tsx`, `src/app/(app)/clients/page.tsx`

**Interfaces:**
- Consumes: `BulkTable` (Task 4); `DataSelectCell` (Task 2); `BulkRow`, `BulkConfig`, `csvDate` (Task 1); `isCurrentUserAdmin` (`@/lib/auth/is-admin`); `normalizeQuery` (`@/lib/views/query`).
- Produces: nothing new.

These are server pages with no unit tests of their own; Task 7's browser pass and `next build` cover them. Keep every existing cell; only add the checkbox cell, the wrapper and the row data. No new `any`: type the rows locally.

- [ ] **Step 1: Cases page**

Imports to add (and add `DataSelectCell` to the existing data-table import):

```tsx
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { normalizeQuery } from '@/lib/views/query'
import { csvDate } from '@/lib/bulk/csv'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { BulkTable } from '@/components/bulk/BulkTable'
import { CASE_STATUSES, CASE_STATUS_TITLES, type CaseStatus } from '@/types'
```

Above the component, add:

```tsx
interface CaseListItem {
  id: string
  case_type: string | null
  status: CaseStatus
  created_at: string | null
  primary_client: { first_name: string; last_name: string } | null
  case_forms: { form_type: string; receipt_number: string | null }[] | null
}

const caseLabel = (c: CaseListItem) =>
  c.primary_client ? `${c.primary_client.last_name}, ${c.primary_client.first_name}` : 'Unknown'

function caseBulkRows(cases: CaseListItem[]): BulkRow[] {
  return cases.map((c) => {
    const forms = c.case_forms ?? []
    return {
      id: c.id,
      label: caseLabel(c),
      csv: [
        caseLabel(c),
        c.case_type ?? '',
        forms.map((f) => f.form_type.toUpperCase()).join(' '),
        CASE_STATUS_TITLES[c.status] ?? c.status,
        forms.map((f) => f.receipt_number).filter(Boolean).join(' '),
        csvDate(c.created_at),
        c.id,
      ],
    }
  })
}
```

Replace the `Promise.all` line and add the config:

```tsx
  const [cases, saved, isAdmin] = await Promise.all([
    getCases({ status }),
    getSavedViewState('cases', params),
    isCurrentUserAdmin(),
  ])
  const bulk: BulkConfig = {
    page: 'cases',
    noun: ['case', 'cases'],
    status: {
      kind: 'case',
      label: 'Change status',
      options: CASE_STATUSES.map((value) => ({ value, label: CASE_STATUS_TITLES[value] })),
    },
    remove: isAdmin ? { mode: 'delete', kind: 'case' } : { mode: 'request', kind: 'case' },
    csvColumns: ['Client', 'Case type', 'Forms', 'Status', 'Receipt #', 'Created', 'ID'],
  }
```

Wrap the table and add the first cell:

```tsx
          <BulkTable key={normalizeQuery('cases', params)} rows={caseBulkRows(cases as CaseListItem[])} config={bulk}>
            <DataTable selectable columns={COLUMNS} footer={`${cases.length} case${cases.length !== 1 ? 's' : ''}`}>
              {cases.map((c: any) => {
                ...existing body unchanged, except the row now starts with:
                <DataRow key={c.id}>
                  <DataSelectCell id={c.id} label={caseLabel(c)} />
                  ...existing cells...
              })}
            </DataTable>
          </BulkTable>
```

If `cases as CaseListItem[]` fails to type check because `getCases` returns a typed array that does not overlap, use `cases as unknown as CaseListItem[]` and ledger a ruling.

- [ ] **Step 2: Clients page**

Imports to add (and `DataSelectCell` to the data-table import):

```tsx
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { normalizeQuery } from '@/lib/views/query'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { BulkTable } from '@/components/bulk/BulkTable'
```

Above the component:

```tsx
interface ClientListItem {
  id: string
  first_name: string
  middle_name: string | null
  last_name: string
  phone: string | null
  email: string | null
  a_number: string | null
  services_used: string[] | null
}

const clientLabel = (c: ClientListItem) => `${c.last_name}, ${c.first_name}`

function clientBulkRows(clients: ClientListItem[]): BulkRow[] {
  return clients.map((c) => ({
    id: c.id,
    label: clientLabel(c),
    csv: [
      c.last_name,
      c.first_name,
      c.middle_name ?? '',
      c.phone ?? '',
      c.email ?? '',
      c.a_number ?? '',
      (c.services_used ?? []).join(' '),
      c.id,
    ],
  }))
}
```

Replace the `Promise.all` and add the config:

```tsx
  const [clients, saved, isAdmin] = await Promise.all([
    getClients(params.q),
    getSavedViewState('clients', params),
    isCurrentUserAdmin(),
  ])
  const bulk: BulkConfig = {
    page: 'clients',
    noun: ['client', 'clients'],
    remove: isAdmin ? { mode: 'delete', kind: 'client' } : { mode: 'request', kind: 'client' },
    csvColumns: ['Last name', 'First name', 'Middle name', 'Phone', 'Email', 'A-Number', 'Services', 'ID'],
  }
```

Wrap: `<BulkTable key={normalizeQuery('clients', params)} rows={clientBulkRows(clients as ClientListItem[])} config={bulk}>` around `<DataTable selectable …>`, and add `<DataSelectCell id={client.id} label={`${client.last_name}, ${client.first_name}`} />` as the first child of each `DataRow`.

- [ ] **Step 3: Type check and run the suite**

Run: `pnpm exec tsc --noEmit`
Expected: no output.

Run: `pnpm exec jest`
Expected: all suites pass.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(app)/cases/page.tsx" "src/app/(app)/clients/page.tsx"
git commit -m "feat(internal_app): bulk select on Cases and Clients

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Wire EB-3, Jobs and Leads

**Files:**
- Modify: `src/app/(app)/eb3/page.tsx`, `src/app/(app)/jobs/page.tsx`, `src/app/(app)/leads/page.tsx`

**Interfaces:**
- Consumes: same as Task 5.
- Produces: nothing new.

- [ ] **Step 1: EB-3 page (table view only; the Kanban branch is untouched)**

Imports to add (and `DataSelectCell` to the data-table import):

```tsx
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { normalizeQuery } from '@/lib/views/query'
import { csvDate } from '@/lib/bulk/csv'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { BulkTable } from '@/components/bulk/BulkTable'
```

Replace the `Promise.all`:

```tsx
  const [cases, bulletin, saved, isAdmin] = await Promise.all([
    getEb3Cases(),
    getLatestBulletin(),
    getSavedViewState('eb3', raw),
    isCurrentUserAdmin(),
  ])
```

After `shown` is computed, add:

```tsx
  const bulkRows: BulkRow[] = shown.map((row) => {
    const due = balanceDue(row.fee_total, [{ amount: row.paid }])
    return {
      id: row.id,
      label: clientName(row.client),
      csv: [
        clientName(row.client),
        STAGE_LABELS[row.stage],
        PATH_SHORT[row.path],
        row.employer_name ?? '',
        csvDate(row.priority_date),
        due === null ? '' : String(due),
        csvDate(row.updated_at),
        row.id,
      ],
    }
  })
  const bulk: BulkConfig = {
    page: 'eb3',
    noun: ['EB-3 case', 'EB-3 cases'],
    status: {
      kind: 'eb3',
      label: 'Change stage',
      options: EB3_STAGES.map((value) => ({ value, label: STAGE_LABELS[value] })),
    },
    remove: isAdmin ? { mode: 'delete', kind: 'eb3' } : undefined,
    csvColumns: ['Client', 'Stage', 'Path', 'Employer', 'Priority date', 'Balance', 'Updated', 'ID'],
  }
```

In the table branch: `<BulkTable key={normalizeQuery('eb3', raw)} rows={bulkRows} config={bulk}>` around `<DataTable selectable …>`, and `<DataSelectCell id={row.id} label={clientName(row.client)} />` first in each `DataRow`.

- [ ] **Step 2: Jobs page (CSV only)**

Imports to add (and `DataSelectCell`):

```tsx
import { normalizeQuery } from '@/lib/views/query'
import { csvDate } from '@/lib/bulk/csv'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { BulkTable } from '@/components/bulk/BulkTable'
```

After the `Promise.all`:

```tsx
  const jobClient = (job: (typeof jobs)[number]) =>
    job.client ? `${job.client.last_name}, ${job.client.first_name}` : ''
  const bulkRows: BulkRow[] = jobs.map((job) => ({
    id: job.id,
    label: job.description || 'Untitled job',
    csv: [
      jobClient(job),
      job.description,
      SERVICE_LABELS[job.service_type],
      String(job.fee),
      job.status,
      csvDate(job.deadline),
      job.id,
    ],
  }))
  const bulk: BulkConfig = {
    page: 'jobs',
    noun: ['job', 'jobs'],
    csvColumns: ['Client', 'Description', 'Service', 'Fee', 'Status', 'Deadline', 'ID'],
  }
```

Wrap: `<BulkTable key={normalizeQuery('jobs', raw)} rows={bulkRows} config={bulk}>` around `<DataTable selectable …>`; first cell `<DataSelectCell id={job.id} label={job.description || 'Untitled job'} />`.

- [ ] **Step 3: Leads page**

Imports to add (and `DataSelectCell`):

```tsx
import { normalizeQuery } from '@/lib/views/query'
import { csvDate } from '@/lib/bulk/csv'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { BulkTable } from '@/components/bulk/BulkTable'
```

After `totalPages`:

```tsx
  const leadLabel = (lead: (typeof leads)[number]) => lead.full_name || lead.email || 'Unnamed lead'
  const bulkRows: BulkRow[] = leads.map((lead) => ({
    id: lead.user_id,
    label: leadLabel(lead),
    csv: [
      lead.full_name ?? '',
      lead.email ?? '',
      String(lead.effective_score),
      STATUS_LABELS[lead.effective_status] ?? lead.effective_status,
      lead.journey_stage ? lead.journey_stage.replace(/_/g, ' ') : '',
      String(lead.current_streak ?? 0),
      csvDate(lead.last_activity_date),
      csvDate(lead.interview_date),
      lead.user_id,
    ],
  }))
  const bulk: BulkConfig = {
    page: 'leads',
    noun: ['lead', 'leads'],
    hide: isAdmin ? !showHidden : undefined,
    remove: isAdmin ? undefined : { mode: 'request', kind: 'lead' },
    csvColumns: ['Name', 'Email', 'Score', 'Status', 'Stage', 'Streak', 'Last active', 'Interview', 'ID'],
  }
```

Wrap: `<BulkTable key={`${normalizeQuery('leads', params)}|${page}`} rows={bulkRows} config={bulk}>` around `<DataTable selectable …>` (the footer with paging stays inside `DataTable`), and `<DataSelectCell id={lead.user_id} label={leadLabel(lead)} />` first in each `DataRow`.

- [ ] **Step 4: Type check and run the suite**

Run: `pnpm exec tsc --noEmit`
Expected: no output.

Run: `pnpm exec jest`
Expected: all suites pass.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(app)/eb3/page.tsx" "src/app/(app)/jobs/page.tsx" "src/app/(app)/leads/page.tsx"
git commit -m "feat(internal_app): bulk select on EB-3, Jobs and Leads

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Gates, browser pass, ROADMAP

**Files:**
- Modify: `docs/ROADMAP.md` (repo root, line 144)

**Interfaces:**
- Consumes: everything above.
- Produces: nothing.

- [ ] **Step 1: Gates, one at a time**

Run: `pnpm exec tsc --noEmit` — Expected: no output.
Run: `pnpm exec jest` — Expected: all suites pass (≈463 + 33 new).
Run: `pnpm exec eslint` — Expected: 81 problems (baseline, none new).
Run: `pnpm exec next build` — Expected: build succeeds.

- [ ] **Step 2: Browser pass (dev server `internal_app`, port 3300; the owner signs in as admin)**

`preview_start {name: "internal_app"}`. In the pane:
1. `/cases`: tick two cases → bar shows "2 selected"; Change status → pick the status they already have (harmless) → "Updated 2".
2. `/clients`: tick a client that has a case → Delete → confirm → "Deleted 0 · Skipped 1", reason "This client still has … Delete it first." shown, row still ticked. Do not delete a real client without a case.
3. `/leads`: tick one lead → Hide → "Hidden 1"; switch to Hidden view → tick it → Unhide → "Restored 1".
4. `/eb3`: tick one case → Change stage → its current stage → "Updated 1".
5. `/jobs`: tick one → Export CSV → download starts (stub `URL.createObjectURL` is not needed in a real browser).
6. Header checkbox: select all, partial (dash), clear; filters change clears selection.
7. `read_console_messages` with `onlyErrors: true` → none.

- [ ] **Step 3: Tick the ROADMAP**

In `docs/ROADMAP.md`, replace:

```markdown
  - [ ] Part 3b: bulk select + bulk actions
```

with:

```markdown
  - [x] Part 3b: bulk select + bulk actions (status/stage, delete or request deletion, hide/unhide leads, CSV) — shipped 2026-12-04, no migration (specs/2026-12-04-internal-app-bulk-select-design.md)
```

- [ ] **Step 4: Commit**

```bash
git add ../../docs/ROADMAP.md
git commit -m "docs: tick internal app bulk select (part 3b) in ROADMAP

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
