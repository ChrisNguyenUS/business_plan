# Internal App EB-3 Section (Part 2/5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff and admins track every EB-3 client in `apps/internal_app`: list table + Kanban by stage, a record page with editable fields, people, payments and a Timeline, and a "current / waiting" badge from the latest Visa Bulletin.

**Architecture:** One migration (021) adds `eb3_cases`, `eb3_events`, `eb3_dependents` and `payments.eb3_case_id`; a trigger writes the Timeline row on every stage change. Code follows the Jobs layout: pure rules in `src/lib/eb3/*` (stages, priority date, balance, validation, list helpers), Supabase access in `src/lib/eb3/eb3-db.ts` (takes a client, unit-tested with `fakeSupabase`), a thin `'use server'` boundary in `src/actions/eb3.ts`, and Part 1 layout primitives for pages.

**Tech Stack:** Next.js 16.4.5 App Router, React 19, Tailwind 4, shadcn/Radix (`src/components/ui`), Lucide, Supabase (PostgREST + RLS), Jest 29 + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-03-internal-app-eb3-design.md`

## Global Constraints

- Touch only `apps/internal_app/` (plus `docs/`). Read the website's `visa_bulletins` / `visa_bulletin_cutoffs`; never write them, never edit `apps/website/`.
- No new npm dependencies (no drag-and-drop library, no toast library). Never run `shadcn init`.
- UI copy in English, like every existing internal app page (spec §3 amended 2026-12-03). Stage labels are the single list in `src/lib/eb3/stages.ts`.
- Never name the EB-3 partner anywhere (code, copy, comments, placeholders, commits).
- Every policy `TO authenticated` and gated by `(select public.is_staff_or_admin())` or `(select public.is_admin())`; anon gets nothing. `authenticated` ≠ staff (N400 end-users share the project).
- Dates are `YYYY-MM-DD` strings end to end; show them with `formatDate` (string split, no timezone shift). Timestamps shown in `America/Chicago`.
- `setState` inside `useEffect` is a lint ERROR here; set state in event handlers.
- Run the gates one by one, never chained with `&&`, from `apps/internal_app`: `pnpm exec tsc --noEmit`, `pnpm exec jest`, `pnpm exec eslint` (≤ 81 problems, the current baseline), `pnpm exec next build`.
- Work on branch `claude/internal-app-eb3` in the root checkout (owner preference: no worktree). Commit per task. Never push or merge without the owner's yes.
- Migration 021 is applied by the owner (SQL editor) or through MCP only with the owner's yes.

## Review Focus

1. A Kanban card dropped on its own column, on a column of the other path, or a link dragged onto a column → nothing is saved (Task 9 tests).
2. Money typed the Vietnamese way (`1.500`) or with `$`/commas → refused or parsed exactly, never silently $1.50 (Task 4 tests).
3. A case whose client row is hidden or missing (`client: null`) → shows "Unknown client", search still works, no crash (Task 6 tests).
4. A bulletin with no row for the case's category (e.g. `EB3` skilled not loaded) or for Vietnam → "No bulletin", not "Current" (Task 2 tests).
5. Double-clicking Add note / Log payment → button disabled while saving, one row (Task 11 / Task 12 tests).

---

## File map

| File | Responsibility |
|---|---|
| `supabase/migrations/021_eb3_cases.sql` | Tables, CHECKs, triggers, RLS |
| `src/lib/eb3/stages.ts` | Stage/path/category keys, labels, rules, chip tone |
| `src/lib/eb3/priority-date.ts` | Bulletin comparison + one-line description |
| `src/lib/eb3/balance.ts` | Paid total, balance due |
| `src/lib/eb3/validation.ts` | Form parsing for every write |
| `src/lib/eb3/types.ts` | Row types |
| `src/lib/eb3/eb3-db.ts` | All Supabase reads/writes for EB-3 |
| `src/lib/eb3/list.ts` | URL params, search, Kanban grouping, days in stage |
| `src/lib/eb3/fields.ts` | Field definitions for the two editable field cards |
| `src/actions/eb3.ts` | `'use server'` boundary |
| `src/components/eb3/*` | Chips, Kanban, menus, Timeline, note form, field card, people, payments, new-case form |
| `src/app/(app)/eb3/page.tsx`, `new/page.tsx`, `[id]/page.tsx` | Pages |
| modified: `nav-config.ts`, `delete-guard.ts`, `deletion/perform.ts`, `clients/[id]/page.tsx` | Wiring |

Test files live under `__tests__/lib/eb3/` and `__tests__/components/eb3/`.

---

### Task 0: Branch

- [ ] **Step 1: Create the branch from main**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git switch -c claude/internal-app-eb3
```
Expected: `Switched to a new branch 'claude/internal-app-eb3'`.

---

### Task 1: Stage rules

**Files:**
- Create: `apps/internal_app/src/lib/eb3/stages.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/stages.test.ts`

**Interfaces:**
- Produces: `SHARED_STAGES`, `VN_STAGES`, `US_STAGES`, `SIDE_STAGES`, `EB3_STAGES`, `type Eb3Stage`, `EB3_PATHS`, `type Eb3Path` (`'vn_consular' | 'us_aos'`), `EB3_CATEGORIES`, `type Eb3Category` (`'EB3_OW' | 'EB3'`), `STAGE_LABELS`, `PATH_LABELS`, `PATH_SHORT`, `CATEGORY_LABELS`, `isEb3Stage(v)`, `isEb3Path(v)`, `isEb3Category(v)`, `stagesForPath(path): Eb3Stage[]`, `isStageAllowed(path, stage): boolean`, `canChangePath(stage): boolean`, `kanbanStages(path, showSide): Eb3Stage[]`, `stageTone(stage): ChipTone`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/eb3/stages.test.ts
import {
  EB3_STAGES,
  STAGE_LABELS,
  canChangePath,
  isEb3Category,
  isEb3Path,
  isEb3Stage,
  isStageAllowed,
  kanbanStages,
  stageTone,
  stagesForPath,
} from '@/lib/eb3/stages'

describe('stagesForPath', () => {
  it('gives the consular path the shared stages, its own four, then the side stages', () => {
    expect(stagesForPath('vn_consular')).toEqual([
      'screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd',
      'nvc', 'consular_interview', 'visa_issued', 'entered_us',
      'on_hold', 'cancelled',
    ])
  })

  it('gives the adjustment path its own three instead', () => {
    const stages = stagesForPath('us_aos')
    expect(stages).toContain('green_card')
    expect(stages).not.toContain('nvc')
    expect(stages).toHaveLength(13)
  })
})

describe('isStageAllowed', () => {
  it.each([
    ['vn_consular', 'i485_filed', false],
    ['us_aos', 'consular_interview', false],
    ['us_aos', 'screening', true],
    ['us_aos', 'cancelled', true],
    ['vn_consular', 'entered_us', true],
  ] as const)('%s → %s is %s', (path, stage, allowed) => {
    expect(isStageAllowed(path, stage)).toBe(allowed)
  })
})

describe('canChangePath', () => {
  it('allows a path change only before the branches split', () => {
    expect(canChangePath('waiting_pd')).toBe(true)
    expect(canChangePath('on_hold')).toBe(true)
    expect(canChangePath('nvc')).toBe(false)
    expect(canChangePath('green_card')).toBe(false)
  })
})

describe('kanbanStages', () => {
  it('hides On hold and Cancelled unless asked', () => {
    expect(kanbanStages('vn_consular', false)).not.toContain('on_hold')
    expect(kanbanStages('vn_consular', true).slice(-2)).toEqual(['on_hold', 'cancelled'])
  })
})

describe('labels and guards', () => {
  it('labels every stage, each label once', () => {
    const labels = EB3_STAGES.map((s) => STAGE_LABELS[s])
    expect(labels.every(Boolean)).toBe(true)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('rejects unknown keys', () => {
    expect(isEb3Stage('screening')).toBe(true)
    expect(isEb3Stage('bogus')).toBe(false)
    expect(isEb3Stage(null)).toBe(false)
    expect(isEb3Path('us_aos')).toBe(true)
    expect(isEb3Path('US')).toBe(false)
    expect(isEb3Category('EB3_OW')).toBe(true)
    expect(isEb3Category('EB2')).toBe(false)
  })

  it('colours the end states', () => {
    expect(stageTone('cancelled')).toBe('red')
    expect(stageTone('on_hold')).toBe('amber')
    expect(stageTone('green_card')).toBe('green')
    expect(stageTone('screening')).toBe('gray')
    expect(stageTone('nvc')).toBe('blue')
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/stages.test.ts`
Expected: FAIL, `Cannot find module '@/lib/eb3/stages'`.

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/eb3/stages.ts
import type { ChipTone } from '@/lib/ui/chip-tones'

// Owner 2026-12-03: unskilled EB-3 starts once an employer is ready, so there
// is no PWD / recruitment stage. migration 021 repeats these keys in CHECKs;
// __tests__/lib/eb3/migration.test.ts keeps the two lists equal.
export const SHARED_STAGES = [
  'screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd',
] as const
export const VN_STAGES = ['nvc', 'consular_interview', 'visa_issued', 'entered_us'] as const
export const US_STAGES = ['i485_filed', 'biometrics_interview', 'green_card'] as const
export const SIDE_STAGES = ['on_hold', 'cancelled'] as const
export const EB3_STAGES = [...SHARED_STAGES, ...VN_STAGES, ...US_STAGES, ...SIDE_STAGES] as const
export type Eb3Stage = (typeof EB3_STAGES)[number]

export const EB3_PATHS = ['vn_consular', 'us_aos'] as const
export type Eb3Path = (typeof EB3_PATHS)[number]

/** Same codes as visa_bulletin_cutoffs.category on the website. */
export const EB3_CATEGORIES = ['EB3_OW', 'EB3'] as const
export type Eb3Category = (typeof EB3_CATEGORIES)[number]

export const STAGE_LABELS: Record<Eb3Stage, string> = {
  screening: 'Screening',
  contract: 'Contract signed',
  employer_match: 'Employer matched',
  perm_filed: 'PERM filed',
  perm_approved: 'PERM approved',
  i140_filed: 'I-140 filed',
  i140_approved: 'I-140 approved',
  waiting_pd: 'Waiting for priority date',
  nvc: 'NVC',
  consular_interview: 'Consular interview',
  visa_issued: 'Visa issued',
  entered_us: 'Entered the US',
  i485_filed: 'I-485 filed',
  biometrics_interview: 'Biometrics / interview',
  green_card: 'Green card',
  on_hold: 'On hold',
  cancelled: 'Cancelled',
}

export const PATH_LABELS: Record<Eb3Path, string> = {
  vn_consular: 'Consular processing (Vietnam)',
  us_aos: 'Adjustment of status (US)',
}
export const PATH_SHORT: Record<Eb3Path, string> = { vn_consular: 'VN', us_aos: 'US' }

export const CATEGORY_LABELS: Record<Eb3Category, string> = {
  EB3_OW: 'EB-3 Other Workers',
  EB3: 'EB-3 Skilled',
}

const has = (list: readonly string[], value: unknown) => typeof value === 'string' && list.includes(value)

export function isEb3Stage(value: unknown): value is Eb3Stage {
  return has(EB3_STAGES, value)
}
export function isEb3Path(value: unknown): value is Eb3Path {
  return has(EB3_PATHS, value)
}
export function isEb3Category(value: unknown): value is Eb3Category {
  return has(EB3_CATEGORIES, value)
}

/** Every stage a case on this path may be in, in board order. */
export function stagesForPath(path: Eb3Path): Eb3Stage[] {
  const branch = path === 'vn_consular' ? VN_STAGES : US_STAGES
  return [...SHARED_STAGES, ...branch, ...SIDE_STAGES]
}

export function isStageAllowed(path: Eb3Path, stage: Eb3Stage): boolean {
  return stagesForPath(path).includes(stage)
}

/** The path can change only while the case is not yet inside one branch. */
export function canChangePath(stage: Eb3Stage): boolean {
  return has(SHARED_STAGES, stage) || has(SIDE_STAGES, stage)
}

/** Kanban columns: the path's stages, On hold / Cancelled only when shown. */
export function kanbanStages(path: Eb3Path, showSide: boolean): Eb3Stage[] {
  return stagesForPath(path).filter((stage) => showSide || !has(SIDE_STAGES, stage))
}

const TONES: Partial<Record<Eb3Stage, ChipTone>> = {
  perm_approved: 'teal',
  i140_approved: 'teal',
  waiting_pd: 'sky',
  visa_issued: 'green',
  entered_us: 'green',
  green_card: 'green',
  on_hold: 'amber',
  cancelled: 'red',
}

export function stageTone(stage: Eb3Stage): ChipTone {
  return TONES[stage] ?? (has(SHARED_STAGES, stage) ? 'gray' : 'blue')
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/stages.test.ts`
Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/eb3/stages.ts apps/internal_app/__tests__/lib/eb3/stages.test.ts
git commit -m "feat(internal_app): EB-3 stage rules

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Priority date and balance

**Files:**
- Create: `apps/internal_app/src/lib/eb3/priority-date.ts`, `apps/internal_app/src/lib/eb3/balance.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/priority-date.test.ts`, `apps/internal_app/__tests__/lib/eb3/balance.test.ts`

**Interfaces:**
- Consumes: `Eb3Path`, `Eb3Category` (Task 1); `formatDate` from `@/lib/utils`.
- Produces: `type Chart = 'final_action' | 'dates_for_filing'`, `EB3_COUNTRY = 'VN'`, `interface Cutoff { chart; category; country; kind: 'date' | 'current' | 'unavailable'; cutoff_date: string | null }`, `interface BulletinSnapshot { month: string; uscisEmploymentChart: Chart | null; cutoffs: Cutoff[] }`, `type PdResult`, `chartForPath(path, uscisChart): Chart`, `checkPriorityDate({ priorityDate, path, category, bulletin }): PdResult`, `describePd(result, priorityDate): string`; `totalPaid(payments: { amount: number }[]): number`, `balanceDue(feeTotal: number | null, payments): number | null`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/internal_app/__tests__/lib/eb3/priority-date.test.ts
import {
  checkPriorityDate,
  describePd,
  type BulletinSnapshot,
  type Chart,
  type Cutoff,
} from '@/lib/eb3/priority-date'

function bulletin(cells: Partial<Cutoff>[], uscis: Chart | null = 'dates_for_filing'): BulletinSnapshot {
  return {
    month: '2026-12-01',
    uscisEmploymentChart: uscis,
    cutoffs: cells.map((c) => ({
      chart: 'final_action',
      category: 'EB3_OW',
      country: 'VN',
      kind: 'date',
      cutoff_date: '2023-01-01',
      ...c,
    })),
  }
}

const check = (priorityDate: string | null, b: BulletinSnapshot | null, path: 'vn_consular' | 'us_aos' = 'vn_consular', category: 'EB3_OW' | 'EB3' = 'EB3_OW') =>
  checkPriorityDate({ priorityDate, path, category, bulletin: b })

describe('checkPriorityDate', () => {
  it('needs a priority date first', () => {
    expect(check(null, bulletin([{}]))).toEqual({ status: 'no_pd' })
  })

  it('says so when there is no bulletin', () => {
    expect(check('2022-01-01', null)).toEqual({ status: 'no_bulletin' })
  })

  it('does not guess when the category has no row (e.g. skilled EB-3 not loaded)', () => {
    expect(check('2022-01-01', bulletin([{}]), 'vn_consular', 'EB3')).toEqual({ status: 'no_bulletin' })
  })

  it('reads Vietnam only', () => {
    expect(check('2022-01-01', bulletin([{ country: 'CN' }]))).toEqual({ status: 'no_bulletin' })
  })

  it('is current when the priority date is earlier than the cutoff', () => {
    expect(check('2022-12-31', bulletin([{}]))).toMatchObject({ status: 'current', cutoffDate: '2023-01-01' })
  })

  it('is still waiting on the cutoff date itself', () => {
    expect(check('2023-01-01', bulletin([{}]))).toMatchObject({ status: 'waiting' })
  })

  it('is waiting after the cutoff and carries the cutoff', () => {
    expect(check('2024-03-15', bulletin([{}]))).toEqual({
      status: 'waiting',
      chart: 'final_action',
      bulletinMonth: '2026-12-01',
      cutoffDate: '2023-01-01',
    })
  })

  it('follows a Current or Unavailable cell', () => {
    expect(check('2030-01-01', bulletin([{ kind: 'current', cutoff_date: null }]))).toMatchObject({ status: 'current' })
    expect(check('2000-01-01', bulletin([{ kind: 'unavailable', cutoff_date: null }]))).toMatchObject({ status: 'unavailable' })
  })

  it('uses Final Action for consular cases and the USCIS chart for adjustment cases', () => {
    const b = bulletin([
      { chart: 'final_action', cutoff_date: '2020-01-01' },
      { chart: 'dates_for_filing', cutoff_date: '2024-01-01' },
    ])
    expect(check('2022-06-01', b, 'vn_consular')).toMatchObject({ status: 'waiting', chart: 'final_action' })
    expect(check('2022-06-01', b, 'us_aos')).toMatchObject({ status: 'current', chart: 'dates_for_filing' })
  })

  it('falls back to Final Action when the bulletin names no USCIS chart', () => {
    const b = bulletin([{ chart: 'final_action', cutoff_date: '2020-01-01' }], null)
    expect(check('2022-06-01', b, 'us_aos')).toMatchObject({ status: 'waiting', chart: 'final_action' })
  })
})

describe('describePd', () => {
  it('spells out the comparison', () => {
    const result = check('2024-03-15', bulletin([{}]))
    expect(describePd(result, '2024-03-15')).toBe(
      'Priority date 03/15/2024 · Final Action, December 2026: 01/01/2023 · Waiting'
    )
  })

  it('handles a Current cell, no date, and no bulletin', () => {
    const current = check('2024-03-15', bulletin([{ kind: 'current', cutoff_date: null }]))
    expect(describePd(current, '2024-03-15')).toBe('Priority date 03/15/2024 · Final Action, December 2026: Current')
    expect(describePd({ status: 'no_pd' }, null)).toBe('No priority date yet. Add it under Dates and numbers.')
    expect(describePd({ status: 'no_bulletin' }, '2024-03-15')).toBe(
      'Priority date 03/15/2024 · No Visa Bulletin data for this category yet.'
    )
  })
})
```

```ts
// apps/internal_app/__tests__/lib/eb3/balance.test.ts
import { balanceDue, totalPaid } from '@/lib/eb3/balance'

describe('balanceDue', () => {
  it('is null until a fee is entered', () => {
    expect(balanceDue(null, [{ amount: 100 }])).toBeNull()
  })

  it('subtracts every payment, to the cent', () => {
    expect(balanceDue(5000, [{ amount: 1500 }, { amount: 1000.1 }])).toBe(2499.9)
    expect(balanceDue(0.3, [{ amount: 0.1 }, { amount: 0.2 }])).toBe(0)
  })

  it('goes negative when the client overpaid', () => {
    expect(balanceDue(1000, [{ amount: 1100 }])).toBe(-100)
  })
})

describe('totalPaid', () => {
  it('sums to the cent and is 0 with no payments', () => {
    expect(totalPaid([])).toBe(0)
    expect(totalPaid([{ amount: 0.1 }, { amount: 0.2 }])).toBe(0.3)
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/priority-date.test.ts __tests__/lib/eb3/balance.test.ts`
Expected: FAIL, both modules not found.

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/eb3/priority-date.ts
import { formatDate } from '@/lib/utils'
import type { Eb3Category, Eb3Path } from './stages'

export type Chart = 'final_action' | 'dates_for_filing'

/** EB-3 clients are born in Vietnam; the bulletin row is per country of birth. */
export const EB3_COUNTRY = 'VN'

export interface Cutoff {
  chart: Chart
  category: string
  country: string
  kind: 'date' | 'current' | 'unavailable'
  cutoff_date: string | null
}

export interface BulletinSnapshot {
  /** First day of the bulletin month, YYYY-MM-01. */
  month: string
  uscisEmploymentChart: Chart | null
  cutoffs: Cutoff[]
}

export type PdResult =
  | { status: 'no_pd' }
  | { status: 'no_bulletin' }
  | {
      status: 'current' | 'waiting' | 'unavailable'
      chart: Chart
      bulletinMonth: string
      cutoffDate: string | null
    }

/** Consular cases go by Final Action; adjustment cases by the chart USCIS names that month. */
export function chartForPath(path: Eb3Path, uscisEmploymentChart: Chart | null): Chart {
  if (path === 'us_aos' && uscisEmploymentChart) return uscisEmploymentChart
  return 'final_action'
}

export function checkPriorityDate({
  priorityDate,
  path,
  category,
  bulletin,
}: {
  priorityDate: string | null
  path: Eb3Path
  category: Eb3Category
  bulletin: BulletinSnapshot | null
}): PdResult {
  if (!priorityDate) return { status: 'no_pd' }
  if (!bulletin) return { status: 'no_bulletin' }
  const chart = chartForPath(path, bulletin.uscisEmploymentChart)
  const cell = bulletin.cutoffs.find(
    (c) => c.chart === chart && c.category === category && c.country === EB3_COUNTRY
  )
  if (!cell) return { status: 'no_bulletin' }
  const base = { chart, bulletinMonth: bulletin.month, cutoffDate: cell.cutoff_date }
  if (cell.kind === 'current') return { status: 'current', ...base }
  if (cell.kind === 'unavailable') return { status: 'unavailable', ...base }
  // The bulletin's rule: a priority date EARLIER than the listed date is current.
  // YYYY-MM-DD strings compare correctly as text.
  const isCurrent = cell.cutoff_date !== null && priorityDate < cell.cutoff_date
  return { status: isCurrent ? 'current' : 'waiting', ...base }
}

const CHART_LABELS: Record<Chart, string> = {
  final_action: 'Final Action',
  dates_for_filing: 'Dates for Filing',
}
const STATUS_WORDS = { current: 'Current', waiting: 'Waiting', unavailable: 'Unavailable' } as const
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function monthName(month: string): string {
  const [year, m] = month.split('-')
  return `${MONTHS[Number(m) - 1]} ${year}`
}

/** One line for the record page, e.g. "Priority date 03/15/2024 · Final Action, December 2026: 01/01/2023 · Waiting". */
export function describePd(result: PdResult, priorityDate: string | null): string {
  if (result.status === 'no_pd') return 'No priority date yet. Add it under Dates and numbers.'
  const pd = `Priority date ${formatDate(priorityDate)}`
  if (result.status === 'no_bulletin') return `${pd} · No Visa Bulletin data for this category yet.`
  const where = `${CHART_LABELS[result.chart]}, ${monthName(result.bulletinMonth)}`
  if (result.cutoffDate === null) return `${pd} · ${where}: ${STATUS_WORDS[result.status]}`
  return `${pd} · ${where}: ${formatDate(result.cutoffDate)} · ${STATUS_WORDS[result.status]}`
}
```

```ts
// apps/internal_app/src/lib/eb3/balance.ts
const cents = (n: number) => Math.round(n * 100) / 100

export function totalPaid(payments: { amount: number }[]): number {
  return cents(payments.reduce((sum, p) => sum + p.amount, 0))
}

/** Fee minus payments; null while no fee is entered; negative when overpaid. */
export function balanceDue(feeTotal: number | null, payments: { amount: number }[]): number | null {
  if (feeTotal === null) return null
  return cents(feeTotal - totalPaid(payments))
}
```

- [ ] **Step 4: Run them to see them pass**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/priority-date.test.ts __tests__/lib/eb3/balance.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/eb3/priority-date.ts apps/internal_app/src/lib/eb3/balance.ts apps/internal_app/__tests__/lib/eb3/priority-date.test.ts apps/internal_app/__tests__/lib/eb3/balance.test.ts
git commit -m "feat(internal_app): EB-3 priority date check and balance

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Migration 021

**Files:**
- Create: `apps/internal_app/supabase/migrations/021_eb3_cases.sql`
- Test: `apps/internal_app/__tests__/lib/eb3/migration.test.ts`

**Interfaces:**
- Consumes: `EB3_STAGES`, `VN_STAGES`, `US_STAGES` (Task 1).
- Produces: tables `public.eb3_cases`, `public.eb3_events`, `public.eb3_dependents`; column `public.payments.eb3_case_id`; FK names `eb3_cases_client_id_fkey`, `eb3_events_author_id_fkey`, `payments_eb3_case_id_fkey` (used as PostgREST embed hints in Task 5).

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/eb3/migration.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EB3_STAGES, US_STAGES, VN_STAGES } from '@/lib/eb3/stages'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/021_eb3_cases.sql'), 'utf8')

function quotedList(re: RegExp): string[] {
  const match = re.exec(sql)
  if (!match) throw new Error(`not found in 021: ${re}`)
  return match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

describe('migration 021 matches stages.ts', () => {
  it('knows exactly the stages of stages.ts, in order', () => {
    expect(quotedList(/eb3_cases_stage_known CHECK \(stage IN \(([^)]*)\)\)/)).toEqual([...EB3_STAGES])
  })

  it('ties the consular stages to the consular path', () => {
    expect(quotedList(/\(stage NOT IN \(([^)]*)\) OR path = 'vn_consular'\)/)).toEqual([...VN_STAGES])
  })

  it('ties the adjustment stages to the adjustment path', () => {
    expect(quotedList(/\(stage NOT IN \(([^)]*)\) OR path = 'us_aos'\)/)).toEqual([...US_STAGES])
  })
})

describe('migration 021 access rules', () => {
  const policies = sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []

  it('has the eleven policies of spec §1.7, each for signed-in staff or admins only', () => {
    expect(policies).toHaveLength(11)
    for (const policy of policies) {
      expect(policy).toMatch(/TO authenticated/)
      expect(policy).toMatch(/public\.is_(staff_or_admin|admin)\(\)/)
    }
  })

  it('gives anon nothing and never lets anyone edit the timeline', () => {
    expect(sql).toContain('REVOKE ALL ON TABLE public.eb3_cases, public.eb3_events, public.eb3_dependents FROM anon, PUBLIC;')
    expect(sql).not.toMatch(/ON public\.eb3_events\s+FOR UPDATE/)
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/migration.test.ts`
Expected: FAIL, `ENOENT … 021_eb3_cases.sql`.

- [ ] **Step 3: Write the migration**

```sql
-- 021_eb3_cases.sql
--
-- EB-3 section (internal app redesign, part 2/5). Spec:
-- docs/superpowers/specs/2026-12-03-internal-app-eb3-design.md
--
--   staff + admin  eb3_cases       SELECT / INSERT / UPDATE
--                  eb3_events      SELECT / INSERT (history: nobody UPDATEs)
--                  eb3_dependents  SELECT / INSERT / UPDATE / DELETE
--   admin          DELETE eb3_cases, eb3_events
--   anyone else    nothing. N400 end-users are `authenticated` too, so every
--                  policy calls is_staff_or_admin() (lesson of 009).
--
-- Stage keys mirror src/lib/eb3/stages.ts; __tests__/lib/eb3/migration.test.ts
-- keeps them equal. A trigger writes the Timeline row of every stage change, so
-- a stage can never change without its history line.
-- payments: policies of 016 unchanged (staff log as themselves, admin edits).

BEGIN;

CREATE TABLE public.eb3_cases (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id         uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  stage             text NOT NULL DEFAULT 'screening',
  path              text NOT NULL DEFAULT 'vn_consular' CHECK (path IN ('vn_consular', 'us_aos')),
  visa_category     text NOT NULL DEFAULT 'EB3_OW' CHECK (visa_category IN ('EB3_OW', 'EB3')),
  priority_date     date,
  perm_filed_on     date,
  perm_approved_on  date,
  i140_receipt      text CHECK (i140_receipt IS NULL OR char_length(i140_receipt) <= 40),
  i140_filed_on     date,
  i140_approved_on  date,
  i485_receipt      text CHECK (i485_receipt IS NULL OR char_length(i485_receipt) <= 40),
  nvc_case_number   text CHECK (nvc_case_number IS NULL OR char_length(nvc_case_number) <= 40),
  employer_name     text CHECK (employer_name IS NULL OR char_length(employer_name) <= 200),
  employer_state    text CHECK (employer_state IS NULL OR char_length(employer_state) <= 60),
  job_title         text CHECK (job_title IS NULL OR char_length(job_title) <= 200),
  wage_amount       numeric(10,2) CHECK (wage_amount IS NULL OR wage_amount >= 0),
  wage_unit         text CHECK (wage_unit IS NULL OR wage_unit IN ('hour', 'year')),
  fee_total         numeric(10,2) CHECK (fee_total IS NULL OR fee_total >= 0),
  stage_changed_at  timestamptz NOT NULL DEFAULT now(),
  created_by        uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eb3_cases_stage_known CHECK (stage IN ('screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd', 'nvc', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card', 'on_hold', 'cancelled')),
  CONSTRAINT eb3_cases_stage_on_path CHECK (
    (stage NOT IN ('nvc', 'consular_interview', 'visa_issued', 'entered_us') OR path = 'vn_consular')
    AND (stage NOT IN ('i485_filed', 'biometrics_interview', 'green_card') OR path = 'us_aos')
  )
);

CREATE INDEX eb3_cases_client_id_idx  ON public.eb3_cases (client_id);
CREATE INDEX eb3_cases_stage_idx      ON public.eb3_cases (stage);
CREATE INDEX eb3_cases_created_by_idx ON public.eb3_cases (created_by);

CREATE TABLE public.eb3_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id     uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('stage_change', 'note')),
  from_stage      text,
  to_stage        text,
  body            text CHECK (body IS NULL OR char_length(body) <= 5000),
  -- For the future client tracking page: only rows marked here are shown.
  client_visible  boolean NOT NULL DEFAULT false,
  author_id       uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eb3_events_shape CHECK (
    (kind = 'stage_change' AND to_stage IS NOT NULL AND body IS NULL)
    OR (kind = 'note' AND from_stage IS NULL AND to_stage IS NULL AND char_length(btrim(body)) > 0)
  )
);

CREATE INDEX eb3_events_case_created_idx ON public.eb3_events (eb3_case_id, created_at DESC);
CREATE INDEX eb3_events_author_id_idx    ON public.eb3_events (author_id);

CREATE TABLE public.eb3_dependents (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id    uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  full_name      text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 200),
  relation       text NOT NULL CHECK (relation IN ('spouse', 'child')),
  date_of_birth  date,
  client_id      uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX eb3_dependents_case_idx      ON public.eb3_dependents (eb3_case_id);
CREATE INDEX eb3_dependents_client_id_idx ON public.eb3_dependents (client_id);

-- Payments stay on record when an EB-3 case is deleted.
ALTER TABLE public.payments
  ADD COLUMN eb3_case_id uuid CONSTRAINT payments_eb3_case_id_fkey REFERENCES public.eb3_cases(id) ON DELETE SET NULL;
CREATE INDEX payments_eb3_case_id_idx ON public.payments (eb3_case_id);

-- ── triggers ─────────────────────────────────────────────────────────────
CREATE FUNCTION public.eb3_cases_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    NEW.stage_changed_at := now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_cases_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_cases_touch
  BEFORE UPDATE ON public.eb3_cases
  FOR EACH ROW EXECUTE FUNCTION public.eb3_cases_touch();

-- SECURITY INVOKER: the caller is staff/admin, whose eb3_events INSERT policy
-- lets the row through; author_id defaults to auth.uid().
CREATE FUNCTION public.eb3_cases_log_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.eb3_events (eb3_case_id, kind, from_stage, to_stage)
    VALUES (NEW.id, 'stage_change', CASE WHEN TG_OP = 'UPDATE' THEN OLD.stage END, NEW.stage);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_cases_log_stage() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_cases_log_stage
  AFTER INSERT OR UPDATE OF stage ON public.eb3_cases
  FOR EACH ROW EXECUTE FUNCTION public.eb3_cases_log_stage();

-- ── access ───────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_cases      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eb3_events     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eb3_dependents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.eb3_cases, public.eb3_events, public.eb3_dependents FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_cases, public.eb3_dependents TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.eb3_events TO authenticated;

CREATE POLICY "eb3_cases staff read" ON public.eb3_cases
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_cases staff insert" ON public.eb3_cases
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_cases staff update" ON public.eb3_cases
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_cases admin delete" ON public.eb3_cases
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

CREATE POLICY "eb3_events staff read" ON public.eb3_events
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_events staff insert" ON public.eb3_events
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_events admin delete" ON public.eb3_events
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

CREATE POLICY "eb3_dependents staff read" ON public.eb3_dependents
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_dependents staff insert" ON public.eb3_dependents
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_dependents staff update" ON public.eb3_dependents
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_dependents staff delete" ON public.eb3_dependents
  FOR DELETE TO authenticated USING ((SELECT public.is_staff_or_admin()));

COMMIT;
```

- [ ] **Step 4: Run the test to see it pass**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/migration.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/021_eb3_cases.sql apps/internal_app/__tests__/lib/eb3/migration.test.ts
git commit -m "feat(internal_app): migration 021 for EB-3 cases, timeline and people

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Form validation

**Files:**
- Create: `apps/internal_app/src/lib/eb3/validation.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/validation.test.ts`

**Interfaces:**
- Consumes: `isUuid`, `parseFee`, `parseDeadline`, `type FieldReader` from `@/lib/jobs/validation`; `Result` from `@/lib/jobs/types`; `isValidReceiptNumber` from `@/lib/utils`; `isEb3Path`, `isEb3Category`, `Eb3Path`, `Eb3Category` (Task 1).
- Produces: `PAYMENT_METHODS`, `type PaymentMethod`, `type FieldGroup = 'dates' | 'employer' | 'fees'`, `isFieldGroup(v)`, `type FieldPatch = Record<string, string | number | null>`, `parseFieldGroup(group, form): Result<FieldPatch>`, `parseNewEb3Case(form): Result<NewEb3CaseInput>`, `parseNote(form): Result<NoteInput>`, `parseDependent(form): Result<DependentInput>`, `parsePayment(form): Result<PaymentInput>`, and the four input interfaces.

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/eb3/validation.test.ts
import {
  isFieldGroup,
  parseDependent,
  parseFieldGroup,
  parseNewEb3Case,
  parseNote,
  parsePayment,
} from '@/lib/eb3/validation'

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null })
const CLIENT = '9c3d87fc-eeac-4f05-bafa-cda522c33549'

describe('parseFieldGroup', () => {
  it('turns blank date fields into nulls', () => {
    const result = parseFieldGroup('dates', form({ priority_date: '2024-03-15' }))
    expect(result).toEqual({
      ok: true,
      value: {
        priority_date: '2024-03-15',
        perm_filed_on: null,
        perm_approved_on: null,
        i140_receipt: null,
        i140_filed_on: null,
        i140_approved_on: null,
        i485_receipt: null,
        nvc_case_number: null,
      },
    })
  })

  it('names the bad date', () => {
    expect(parseFieldGroup('dates', form({ perm_filed_on: '2026-02-30' }))).toEqual({
      ok: false,
      error: 'PERM filed must be a real date.',
    })
  })

  it('normalises receipt numbers and refuses malformed ones', () => {
    const ok = parseFieldGroup('dates', form({ i140_receipt: ' ioe 0912345678 ' }))
    expect(ok.ok && ok.value.i140_receipt).toBe('IOE0912345678')
    expect(parseFieldGroup('dates', form({ i485_receipt: 'IOE123' }))).toEqual({
      ok: false,
      error: 'I-485 receipt must look like IOE0912345678 (3 letters, 10 digits).',
    })
  })

  it('needs a unit when a wage is given', () => {
    expect(parseFieldGroup('employer', form({ wage_amount: '17.50' }))).toEqual({
      ok: false,
      error: 'Choose per hour or per year for the wage.',
    })
    const ok = parseFieldGroup('employer', form({ employer_name: ' Acme Poultry ', wage_amount: '$17.50', wage_unit: 'hour' }))
    expect(ok).toEqual({
      ok: true,
      value: { employer_name: 'Acme Poultry', employer_state: null, job_title: null, wage_amount: 17.5, wage_unit: 'hour' },
    })
  })

  it('refuses money typed the Vietnamese way instead of reading it as $1.50', () => {
    expect(parseFieldGroup('fees', form({ fee_total: '1.500' }))).toEqual({
      ok: false,
      error: 'Total fee must be a dollar amount like 1500 or 1,500.50 (at most $99,999,999.99).',
    })
    expect(parseFieldGroup('fees', form({ fee_total: '12,500' }))).toEqual({ ok: true, value: { fee_total: 12500 } })
    expect(parseFieldGroup('fees', form({ fee_total: '' }))).toEqual({ ok: true, value: { fee_total: null } })
  })

  it('knows its groups', () => {
    expect(isFieldGroup('fees')).toBe(true)
    expect(isFieldGroup('stage')).toBe(false)
  })
})

describe('parseNewEb3Case', () => {
  it('needs a real client, path and category', () => {
    expect(parseNewEb3Case(form({ client_id: 'x', path: 'vn_consular', visa_category: 'EB3_OW' }))).toEqual({ ok: false, error: 'Choose a client.' })
    expect(parseNewEb3Case(form({ client_id: CLIENT, path: 'nope', visa_category: 'EB3_OW' }))).toEqual({ ok: false, error: 'Choose a path.' })
    expect(parseNewEb3Case(form({ client_id: CLIENT, path: 'us_aos', visa_category: 'EB2' }))).toEqual({ ok: false, error: 'Choose an EB-3 category.' })
    expect(parseNewEb3Case(form({ client_id: CLIENT, path: 'us_aos', visa_category: 'EB3' }))).toEqual({
      ok: true,
      value: { clientId: CLIENT, path: 'us_aos', visaCategory: 'EB3' },
    })
  })
})

describe('parseNote', () => {
  it('refuses an empty note and reads the client checkbox', () => {
    expect(parseNote(form({ body: '   ' }))).toEqual({ ok: false, error: 'Write a note first.' })
    expect(parseNote(form({ body: ' Passport received ', client_visible: 'on' }))).toEqual({
      ok: true,
      value: { body: 'Passport received', clientVisible: true },
    })
    expect(parseNote(form({ body: 'x' }))).toEqual({ ok: true, value: { body: 'x', clientVisible: false } })
  })
})

describe('parseDependent', () => {
  it('needs a name and a known relation', () => {
    expect(parseDependent(form({ full_name: '', relation: 'child' }))).toEqual({ ok: false, error: 'Enter a name.' })
    expect(parseDependent(form({ full_name: 'Bao', relation: 'cousin' }))).toEqual({ ok: false, error: 'Choose spouse or child.' })
    expect(parseDependent(form({ full_name: ' Bao ', relation: 'child', date_of_birth: '2015-06-01' }))).toEqual({
      ok: true,
      value: { fullName: 'Bao', relation: 'child', dateOfBirth: '2015-06-01' },
    })
  })
})

describe('parsePayment', () => {
  const good = { amount: '1,500', payment_date: '2026-12-01', method: 'zelle', milestone_label: 'Deposit' }

  it('accepts a normal payment', () => {
    expect(parsePayment(form(good))).toEqual({
      ok: true,
      value: { amount: 1500, paymentDate: '2026-12-01', method: 'zelle', milestoneLabel: 'Deposit' },
    })
  })

  it('refuses zero, a missing date and an unknown method', () => {
    expect(parsePayment(form({ ...good, amount: '0' }))).toEqual({ ok: false, error: 'Amount must be more than $0.' })
    expect(parsePayment(form({ ...good, amount: '' }))).toEqual({ ok: false, error: 'Amount must be more than $0.' })
    expect(parsePayment(form({ ...good, payment_date: '' }))).toEqual({ ok: false, error: 'Enter the payment date.' })
    expect(parsePayment(form({ ...good, method: 'venmo' }))).toEqual({ ok: false, error: 'Choose how the client paid.' })
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/validation.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/eb3/validation.ts
import { isValidReceiptNumber } from '@/lib/utils'
import { isUuid, parseDeadline, parseFee, type FieldReader } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { isEb3Category, isEb3Path, type Eb3Category, type Eb3Path } from './stages'

export const MAX_NOTE_LENGTH = 5000
export const PAYMENT_METHODS = ['cash', 'check', 'card', 'zelle'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const FIELD_GROUPS = ['dates', 'employer', 'fees'] as const
export type FieldGroup = (typeof FIELD_GROUPS)[number]
export type FieldPatch = Record<string, string | number | null>

export interface NewEb3CaseInput {
  clientId: string
  path: Eb3Path
  visaCategory: Eb3Category
}
export interface NoteInput {
  body: string
  clientVisible: boolean
}
export interface DependentInput {
  fullName: string
  relation: 'spouse' | 'child'
  dateOfBirth: string | null
}
export interface PaymentInput {
  amount: number
  paymentDate: string
  method: PaymentMethod
  milestoneLabel: string | null
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const text = (form: FieldReader, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

export function isFieldGroup(value: unknown): value is FieldGroup {
  return typeof value === 'string' && (FIELD_GROUPS as readonly string[]).includes(value)
}

/** Blank → null. Reuses the Jobs fee rules, so "1.500" is refused, not $1.50. */
function parseMoney(raw: string, label: string): Result<number | null> {
  if (raw.trim() === '') return { ok: true, value: null }
  const parsed = parseFee(raw)
  if (parsed.ok) return parsed
  return fail(`${label} must be a dollar amount like 1500 or 1,500.50 (at most $99,999,999.99).`)
}

function parseDate(raw: string, label: string): Result<string | null> {
  const parsed = parseDeadline(raw)
  return parsed.ok ? parsed : fail(`${label} must be a real date.`)
}

function parseText(raw: string, label: string, max: number): Result<string | null> {
  const value = raw.trim()
  if (value === '') return { ok: true, value: null }
  if (value.length > max) return fail(`${label} is too long (at most ${max} characters).`)
  return { ok: true, value }
}

function parseReceipt(raw: string, label: string): Result<string | null> {
  const value = raw.replace(/\s+/g, '').toUpperCase()
  if (value === '') return { ok: true, value: null }
  if (!isValidReceiptNumber(value)) return fail(`${label} must look like IOE0912345678 (3 letters, 10 digits).`)
  return { ok: true, value }
}

function parseWageUnit(raw: string): Result<string | null> {
  const value = raw.trim()
  if (value === '') return { ok: true, value: null }
  if (value === 'hour' || value === 'year') return { ok: true, value }
  return fail('Wage unit must be per hour or per year.')
}

function collect(entries: Array<[string, Result<string | number | null>]>): Result<FieldPatch> {
  const patch: FieldPatch = {}
  for (const [key, result] of entries) {
    if (!result.ok) return result
    patch[key] = result.value
  }
  return { ok: true, value: patch }
}

/** One card of the record page; every field of the group is written, blanks as null. */
export function parseFieldGroup(group: FieldGroup, form: FieldReader): Result<FieldPatch> {
  if (group === 'dates') {
    return collect([
      ['priority_date', parseDate(text(form, 'priority_date'), 'Priority date')],
      ['perm_filed_on', parseDate(text(form, 'perm_filed_on'), 'PERM filed')],
      ['perm_approved_on', parseDate(text(form, 'perm_approved_on'), 'PERM approved')],
      ['i140_receipt', parseReceipt(text(form, 'i140_receipt'), 'I-140 receipt')],
      ['i140_filed_on', parseDate(text(form, 'i140_filed_on'), 'I-140 filed')],
      ['i140_approved_on', parseDate(text(form, 'i140_approved_on'), 'I-140 approved')],
      ['i485_receipt', parseReceipt(text(form, 'i485_receipt'), 'I-485 receipt')],
      ['nvc_case_number', parseText(text(form, 'nvc_case_number'), 'NVC case number', 40)],
    ])
  }
  if (group === 'employer') {
    const result = collect([
      ['employer_name', parseText(text(form, 'employer_name'), 'Company', 200)],
      ['employer_state', parseText(text(form, 'employer_state'), 'State', 60)],
      ['job_title', parseText(text(form, 'job_title'), 'Position', 200)],
      ['wage_amount', parseMoney(text(form, 'wage_amount'), 'Wage')],
      ['wage_unit', parseWageUnit(text(form, 'wage_unit'))],
    ])
    if (result.ok && result.value.wage_amount !== null && result.value.wage_unit === null) {
      return fail('Choose per hour or per year for the wage.')
    }
    return result
  }
  return collect([['fee_total', parseMoney(text(form, 'fee_total'), 'Total fee')]])
}

export function parseNewEb3Case(form: FieldReader): Result<NewEb3CaseInput> {
  const clientId = text(form, 'client_id')
  if (!isUuid(clientId)) return fail('Choose a client.')
  const path = text(form, 'path')
  if (!isEb3Path(path)) return fail('Choose a path.')
  const visaCategory = text(form, 'visa_category')
  if (!isEb3Category(visaCategory)) return fail('Choose an EB-3 category.')
  return { ok: true, value: { clientId, path, visaCategory } }
}

export function parseNote(form: FieldReader): Result<NoteInput> {
  const body = text(form, 'body').trim()
  if (body === '') return fail('Write a note first.')
  if (body.length > MAX_NOTE_LENGTH) return fail(`The note is too long (at most ${MAX_NOTE_LENGTH} characters).`)
  return { ok: true, value: { body, clientVisible: text(form, 'client_visible') === 'on' } }
}

export function parseDependent(form: FieldReader): Result<DependentInput> {
  const fullName = text(form, 'full_name').trim()
  if (fullName === '') return fail('Enter a name.')
  if (fullName.length > 200) return fail('The name is too long (at most 200 characters).')
  const relation = text(form, 'relation')
  if (relation !== 'spouse' && relation !== 'child') return fail('Choose spouse or child.')
  const dateOfBirth = parseDate(text(form, 'date_of_birth'), 'Date of birth')
  if (!dateOfBirth.ok) return dateOfBirth
  return { ok: true, value: { fullName, relation, dateOfBirth: dateOfBirth.value } }
}

export function parsePayment(form: FieldReader): Result<PaymentInput> {
  const amount = parseMoney(text(form, 'amount'), 'Amount')
  if (!amount.ok) return amount
  if (amount.value === null || amount.value <= 0) return fail('Amount must be more than $0.')
  const paymentDate = parseDate(text(form, 'payment_date'), 'Payment date')
  if (!paymentDate.ok) return paymentDate
  if (paymentDate.value === null) return fail('Enter the payment date.')
  const method = text(form, 'method')
  if (!(PAYMENT_METHODS as readonly string[]).includes(method)) return fail('Choose how the client paid.')
  const milestoneLabel = parseText(text(form, 'milestone_label'), 'Note', 200)
  if (!milestoneLabel.ok) return milestoneLabel
  return {
    ok: true,
    value: {
      amount: amount.value,
      paymentDate: paymentDate.value,
      method: method as PaymentMethod,
      milestoneLabel: milestoneLabel.value,
    },
  }
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/validation.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/eb3/validation.ts apps/internal_app/__tests__/lib/eb3/validation.test.ts
git commit -m "feat(internal_app): EB-3 form validation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Types, database layer and server actions

**Files:**
- Create: `apps/internal_app/src/lib/eb3/types.ts`, `apps/internal_app/src/lib/eb3/eb3-db.ts`, `apps/internal_app/src/actions/eb3.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/eb3-db.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 2, 4; `fakeSupabase`, `has` from `__tests__/lib/deletion/fake-supabase.ts`; `ClientBrief`, `Result` from `@/lib/jobs/types`; `isUuid` from `@/lib/jobs/validation`.
- Produces (types): `Eb3CaseRow`, `Eb3ListRow` (`+ client: ClientBrief | null; paid: number`), `Eb3Event` (`author_name: string | null`), `Eb3Dependent`, `Eb3Payment`, `Eb3Detail`, `Eb3CaseBrief { id; stage }`.
- Produces (db, all take `db: Db` first): `listEb3Cases`, `listEb3CasesForClient(db, clientId)`, `findEb3Case(db, id)`, `latestBulletin(db)`, `insertEb3Case(db, input): Result<{ id }>`, `setStage(db, id, stage): Result<null>`, `setPath(db, id, path): Result<null>`, `updateFields(db, id, patch): Result<null>`, `insertNote(db, caseId, note)`, `insertDependent(db, caseId, d)`, `updateDependent(db, dependentId, d)`, `deleteDependent(db, dependentId)`, `insertPayment(db, caseId, p)`, `deletePayment(db, paymentId)`, `deleteEb3Case(db, id): Result<{ clientId: string }>`.
- Produces (actions): `getEb3Cases()`, `getEb3Case(id)`, `getLatestBulletin()`, `getEb3CasesForClient(clientId)`, `createEb3Case(formData): Result<{ id }>`, `changeEb3Stage(id, stage: string): Result<null>`, `changeEb3Path(id, path: string): Result<null>`, `updateEb3Fields(id, group: string, formData): Result<null>`, `addEb3Note(id, formData)`, `saveEb3Dependent(caseId, formData)`, `removeEb3Dependent(caseId, dependentId)`, `logEb3Payment(caseId, formData)`, `removeEb3Payment(caseId, paymentId)`, `removeEb3Case(id)` (redirects to `/eb3` on success).

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/eb3/eb3-db.test.ts
import {
  deleteEb3Case,
  findEb3Case,
  insertPayment,
  latestBulletin,
  listEb3Cases,
  setPath,
  setStage,
} from '@/lib/eb3/eb3-db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

const ID = '11111111-1111-4111-8111-111111111111'

describe('listEb3Cases', () => {
  it('turns numeric strings into numbers and sums payments', async () => {
    const { client } = fakeSupabase(() => ({
      data: [{ id: ID, stage: 'screening', fee_total: '5000.00', wage_amount: null, client: null, payments: [{ amount: '1500.00' }, { amount: '0.10' }] }],
    }))
    const [row] = await listEb3Cases(client)
    expect(row.fee_total).toBe(5000)
    expect(row.paid).toBe(1500.1)
    expect(row.client).toBeNull()
    expect('payments' in row).toBe(false)
  })

  it('throws on a database error instead of showing an empty list', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'boom' } }))
    await expect(listEb3Cases(client)).rejects.toEqual({ message: 'boom' })
  })
})

describe('findEb3Case', () => {
  it('is null for a missing or hidden row', async () => {
    const { client } = fakeSupabase(() => ({ data: null }))
    expect(await findEb3Case(client, ID)).toBeNull()
  })

  it('puts the newest timeline row first and names its author', async () => {
    const { client } = fakeSupabase(() => ({
      data: {
        id: ID,
        stage: 'contract',
        fee_total: null,
        client: { id: 'c1', first_name: 'An', last_name: 'Nguyen' },
        events: [
          { id: 'e1', kind: 'stage_change', created_at: '2026-12-01T10:00:00+00:00', author: { full_name: 'Linh' } },
          { id: 'e2', kind: 'note', body: 'hi', created_at: '2026-12-02T10:00:00+00:00', author: null },
        ],
        dependents: [
          { id: 'd2', full_name: 'Bao', relation: 'child' },
          { id: 'd1', full_name: 'Mai', relation: 'spouse' },
        ],
        payments: [
          { id: 'p1', amount: '100', payment_date: '2026-11-01' },
          { id: 'p2', amount: '200', payment_date: '2026-12-01' },
        ],
      },
    }))
    const detail = await findEb3Case(client, ID)
    expect(detail?.events.map((e) => [e.id, e.author_name])).toEqual([['e2', null], ['e1', 'Linh']])
    expect(detail?.dependents.map((d) => d.id)).toEqual(['d1', 'd2'])
    expect(detail?.payments.map((p) => [p.id, p.amount])).toEqual([['p2', 200], ['p1', 100]])
  })
})

describe('latestBulletin', () => {
  it('keeps Vietnam EB-3 cells of the newest published bulletin', async () => {
    const { client, ops } = fakeSupabase(() => ({
      data: {
        month: '2026-12-01',
        uscis_employment_chart: 'final_action',
        cutoffs: [
          { chart: 'final_action', category: 'EB3_OW', country: 'VN', kind: 'date', cutoff_date: '2023-01-01' },
          { chart: 'final_action', category: 'EB3_OW', country: 'CN', kind: 'date', cutoff_date: '2021-01-01' },
          { chart: 'final_action', category: 'EB2', country: 'VN', kind: 'current', cutoff_date: null },
        ],
      },
    }))
    const b = await latestBulletin(client)
    expect(b?.cutoffs).toHaveLength(1)
    expect(has(ops[0], 'eq', 'status', 'published')).toBe(true)
  })

  it('returns null on an error so the page still renders', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'relation does not exist' } }))
    expect(await latestBulletin(client)).toBeNull()
  })
})

describe('setStage', () => {
  const reading = (row: object | null, updated: unknown[] = [{ id: ID }]) =>
    fakeSupabase((op) => (op.action === 'select' ? { data: row } : { data: updated }))

  it('refuses a stage of the other path and never writes', async () => {
    const { client, ops } = reading({ path: 'vn_consular', stage: 'waiting_pd' })
    expect(await setStage(client, ID, 'i485_filed')).toEqual({
      ok: false,
      error: 'I-485 filed is not a stage on this case\'s path.',
    })
    expect(ops.some((o) => o.action === 'update')).toBe(false)
  })

  it('does nothing when the stage is unchanged', async () => {
    const { client, ops } = reading({ path: 'vn_consular', stage: 'nvc' })
    expect(await setStage(client, ID, 'nvc')).toEqual({ ok: true, value: null })
    expect(ops.some((o) => o.action === 'update')).toBe(false)
  })

  it('writes only the stage (the trigger writes the timeline)', async () => {
    const { client, ops } = reading({ path: 'vn_consular', stage: 'screening' })
    expect(await setStage(client, ID, 'contract')).toEqual({ ok: true, value: null })
    const update = ops.find((o) => o.action === 'update')
    expect(update?.payload).toEqual({ stage: 'contract' })
    expect(ops.some((o) => o.table === 'eb3_events')).toBe(false)
  })

  it('reports a refused update', async () => {
    const { client } = reading({ path: 'vn_consular', stage: 'screening' }, [])
    expect(await setStage(client, ID, 'contract')).toEqual({ ok: false, error: 'EB-3 case not found or not editable.' })
  })

  it('reports a missing case', async () => {
    const { client } = reading(null)
    expect(await setStage(client, ID, 'contract')).toEqual({ ok: false, error: 'EB-3 case not found.' })
  })
})

describe('setPath', () => {
  it('refuses once the case is inside a branch', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: { path: 'vn_consular', stage: 'nvc' } }))
    expect(await setPath(client, ID, 'us_aos')).toEqual({
      ok: false,
      error: 'Move the case back to a shared stage (before NVC or I-485) to change its path.',
    })
    expect(ops.some((o) => o.action === 'update')).toBe(false)
  })

  it('changes the path while shared', async () => {
    const { client, ops } = fakeSupabase((op) =>
      op.action === 'select' ? { data: { path: 'vn_consular', stage: 'waiting_pd' } } : { data: [{ id: ID }] }
    )
    expect(await setPath(client, ID, 'us_aos')).toEqual({ ok: true, value: null })
    expect(ops.find((o) => o.action === 'update')?.payload).toEqual({ path: 'us_aos' })
  })
})

describe('insertPayment', () => {
  it('links the payment to the EB-3 case', async () => {
    const { client, ops } = fakeSupabase(() => ({}))
    await insertPayment(client, ID, { amount: 1500, paymentDate: '2026-12-01', method: 'zelle', milestoneLabel: null })
    expect(ops[0].table).toBe('payments')
    expect(ops[0].payload).toEqual({
      eb3_case_id: ID,
      amount: 1500,
      payment_date: '2026-12-01',
      method: 'zelle',
      milestone_label: null,
    })
  })
})

describe('deleteEb3Case', () => {
  it('fails readably when nothing was deleted (missing, or staff refused by RLS)', async () => {
    const { client } = fakeSupabase(() => ({ data: [] }))
    expect(await deleteEb3Case(client, ID)).toEqual({ ok: false, error: 'EB-3 case not found or not deletable.' })
  })

  it('returns the client id for revalidation', async () => {
    const { client } = fakeSupabase(() => ({ data: [{ client_id: 'c1' }] }))
    expect(await deleteEb3Case(client, ID)).toEqual({ ok: true, value: { clientId: 'c1' } })
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/eb3-db.test.ts`
Expected: FAIL, module `@/lib/eb3/eb3-db` not found.

- [ ] **Step 3: Write the types**

```ts
// apps/internal_app/src/lib/eb3/types.ts
import type { ClientBrief } from '@/lib/jobs/types'
import type { Eb3Category, Eb3Path, Eb3Stage } from './stages'
import type { PaymentMethod } from './validation'

export interface Eb3CaseRow {
  id: string
  client_id: string
  stage: Eb3Stage
  path: Eb3Path
  visa_category: Eb3Category
  priority_date: string | null
  perm_filed_on: string | null
  perm_approved_on: string | null
  i140_receipt: string | null
  i140_filed_on: string | null
  i140_approved_on: string | null
  i485_receipt: string | null
  nvc_case_number: string | null
  employer_name: string | null
  employer_state: string | null
  job_title: string | null
  wage_amount: number | null
  wage_unit: 'hour' | 'year' | null
  fee_total: number | null
  stage_changed_at: string
  created_at: string
  updated_at: string
}

export interface Eb3ListRow extends Eb3CaseRow {
  client: ClientBrief | null
  paid: number
}

export interface Eb3Event {
  id: string
  kind: 'stage_change' | 'note'
  from_stage: Eb3Stage | null
  to_stage: Eb3Stage | null
  body: string | null
  client_visible: boolean
  created_at: string
  author_name: string | null
}

export interface Eb3Dependent {
  id: string
  full_name: string
  relation: 'spouse' | 'child'
  date_of_birth: string | null
  client_id: string | null
}

export interface Eb3Payment {
  id: string
  amount: number
  payment_date: string
  method: PaymentMethod
  milestone_label: string | null
}

export interface Eb3Detail extends Eb3CaseRow {
  client: ClientBrief | null
  events: Eb3Event[]
  dependents: Eb3Dependent[]
  payments: Eb3Payment[]
}

export interface Eb3CaseBrief {
  id: string
  stage: Eb3Stage
}
```

- [ ] **Step 4: Write the database layer**

```ts
// apps/internal_app/src/lib/eb3/eb3-db.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ClientBrief, Result } from '@/lib/jobs/types'
import { totalPaid } from './balance'
import { EB3_COUNTRY, type BulletinSnapshot, type Chart, type Cutoff } from './priority-date'
import { STAGE_LABELS, canChangePath, isStageAllowed, type Eb3Path, type Eb3Stage } from './stages'
import type { DependentInput, FieldPatch, NewEb3CaseInput, NoteInput, PaymentInput } from './validation'
import type {
  Eb3CaseBrief,
  Eb3CaseRow,
  Eb3Dependent,
  Eb3Detail,
  Eb3Event,
  Eb3ListRow,
  Eb3Payment,
} from './types'

// All EB-3 reads and writes. Access is decided by RLS (migration 021):
// staff + admin read/write, only admins delete cases.

export type Db = Pick<SupabaseClient, 'from'>
type Raw = Record<string, unknown>

export const EB3_LIST_LIMIT = 500

const CASE_KEYS = [
  'id', 'client_id', 'stage', 'path', 'visa_category', 'priority_date', 'perm_filed_on', 'perm_approved_on',
  'i140_receipt', 'i140_filed_on', 'i140_approved_on', 'i485_receipt', 'nvc_case_number', 'employer_name',
  'employer_state', 'job_title', 'wage_amount', 'wage_unit', 'fee_total', 'stage_changed_at', 'created_at', 'updated_at',
] as const
const CASE_COLUMNS = CASE_KEYS.join(', ')
// FK hints: eb3_dependents also points at clients, so name the edge.
const CLIENT_EMBED = 'client:clients!eb3_cases_client_id_fkey(id, first_name, last_name)'

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value))
const newestFirst = (a: { created_at: string }, b: { created_at: string }) => b.created_at.localeCompare(a.created_at)

function toCaseRow(raw: Raw): Eb3CaseRow {
  const row = Object.fromEntries(CASE_KEYS.map((key) => [key, raw[key] ?? null])) as unknown as Eb3CaseRow
  return { ...row, wage_amount: num(raw.wage_amount), fee_total: num(raw.fee_total) }
}

/** Most recently touched first. Throws: an RLS-empty list and an error must not look alike. */
export async function listEb3Cases(db: Db): Promise<Eb3ListRow[]> {
  const { data, error } = await db
    .from('eb3_cases')
    .select(`${CASE_COLUMNS}, ${CLIENT_EMBED}, payments!payments_eb3_case_id_fkey(amount)`)
    .order('updated_at', { ascending: false })
    .limit(EB3_LIST_LIMIT)
  if (error) throw error
  return ((data ?? []) as Raw[]).map((raw) => ({
    ...toCaseRow(raw),
    client: (raw.client as ClientBrief | null) ?? null,
    paid: totalPaid(((raw.payments as { amount: unknown }[] | null) ?? []).map((p) => ({ amount: Number(p.amount) }))),
  }))
}

export async function listEb3CasesForClient(db: Db, clientId: string): Promise<Eb3CaseBrief[]> {
  const { data, error } = await db
    .from('eb3_cases')
    .select('id, stage')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Eb3CaseBrief[]
}

/** One case with its timeline, people and payments; null when missing or hidden. */
export async function findEb3Case(db: Db, id: string): Promise<Eb3Detail | null> {
  const { data, error } = await db
    .from('eb3_cases')
    .select(
      `${CASE_COLUMNS}, ${CLIENT_EMBED}, ` +
        'events:eb3_events(id, kind, from_stage, to_stage, body, client_visible, created_at, author:profiles!eb3_events_author_id_fkey(full_name)), ' +
        'dependents:eb3_dependents(id, full_name, relation, date_of_birth, client_id), ' +
        'payments:payments!payments_eb3_case_id_fkey(id, amount, payment_date, method, milestone_label)'
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const raw = data as Raw

  const events: Eb3Event[] = ((raw.events as Raw[] | null) ?? [])
    .map((e) => ({
      id: e.id as string,
      kind: e.kind as Eb3Event['kind'],
      from_stage: (e.from_stage as Eb3Stage | null) ?? null,
      to_stage: (e.to_stage as Eb3Stage | null) ?? null,
      body: (e.body as string | null) ?? null,
      client_visible: Boolean(e.client_visible),
      created_at: e.created_at as string,
      author_name: (e.author as { full_name: string | null } | null)?.full_name ?? null,
    }))
    .sort(newestFirst)

  const dependents = (((raw.dependents as Eb3Dependent[] | null) ?? []) as Eb3Dependent[])
    .map((d) => ({ ...d, date_of_birth: d.date_of_birth ?? null, client_id: d.client_id ?? null }))
    .sort((a, b) =>
      a.relation === b.relation ? a.full_name.localeCompare(b.full_name) : a.relation === 'spouse' ? -1 : 1
    )

  const payments: Eb3Payment[] = ((raw.payments as Raw[] | null) ?? [])
    .map((p) => ({
      id: p.id as string,
      amount: Number(p.amount),
      payment_date: p.payment_date as string,
      method: p.method as Eb3Payment['method'],
      milestone_label: (p.milestone_label as string | null) ?? null,
    }))
    .sort((a, b) => b.payment_date.localeCompare(a.payment_date))

  return { ...toCaseRow(raw), client: (raw.client as ClientBrief | null) ?? null, events, dependents, payments }
}

/** Newest published bulletin, Vietnam EB-3 cells only. null on any problem (spec §5). */
export async function latestBulletin(db: Db): Promise<BulletinSnapshot | null> {
  const { data, error } = await db
    .from('visa_bulletins')
    .select('month, uscis_employment_chart, cutoffs:visa_bulletin_cutoffs(chart, category, country, kind, cutoff_date)')
    .eq('status', 'published')
    .order('month', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data) return null
  const raw = data as Raw
  return {
    month: raw.month as string,
    uscisEmploymentChart: (raw.uscis_employment_chart as Chart | null) ?? null,
    cutoffs: ((raw.cutoffs as Cutoff[] | null) ?? []).filter(
      (c) => c.country === EB3_COUNTRY && (c.category === 'EB3_OW' || c.category === 'EB3')
    ),
  }
}

export async function insertEb3Case(db: Db, input: NewEb3CaseInput): Promise<Result<{ id: string }>> {
  const { data, error } = await db
    .from('eb3_cases')
    .insert({ client_id: input.clientId, path: input.path, visa_category: input.visaCategory })
    .select('id')
    .single()
  if (error) return fail(error.message)
  return { ok: true, value: { id: (data as { id: string }).id } }
}

async function readPathAndStage(db: Db, id: string): Promise<Result<{ path: Eb3Path; stage: Eb3Stage }>> {
  const { data, error } = await db.from('eb3_cases').select('path, stage').eq('id', id).maybeSingle()
  if (error) return fail(error.message)
  if (!data) return fail('EB-3 case not found.')
  return { ok: true, value: data as { path: Eb3Path; stage: Eb3Stage } }
}

/** RLS turns a refused update into zero rows, so count them. */
export async function updateFields(db: Db, id: string, patch: FieldPatch): Promise<Result<null>> {
  const { data, error } = await db.from('eb3_cases').update(patch).eq('id', id).select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('EB-3 case not found or not editable.')
  return { ok: true, value: null }
}

/** The path is read from the database, never trusted from the browser. */
export async function setStage(db: Db, id: string, stage: Eb3Stage): Promise<Result<null>> {
  const current = await readPathAndStage(db, id)
  if (!current.ok) return current
  if (!isStageAllowed(current.value.path, stage)) {
    return fail(`${STAGE_LABELS[stage]} is not a stage on this case's path.`)
  }
  if (current.value.stage === stage) return { ok: true, value: null }
  return updateFields(db, id, { stage })
}

export async function setPath(db: Db, id: string, path: Eb3Path): Promise<Result<null>> {
  const current = await readPathAndStage(db, id)
  if (!current.ok) return current
  if (current.value.path === path) return { ok: true, value: null }
  if (!canChangePath(current.value.stage)) {
    return fail('Move the case back to a shared stage (before NVC or I-485) to change its path.')
  }
  return updateFields(db, id, { path })
}

export async function insertNote(db: Db, caseId: string, note: NoteInput): Promise<Result<null>> {
  const { error } = await db
    .from('eb3_events')
    .insert({ eb3_case_id: caseId, kind: 'note', body: note.body, client_visible: note.clientVisible })
  return error ? fail(error.message) : { ok: true, value: null }
}

const dependentRow = (d: DependentInput) => ({
  full_name: d.fullName,
  relation: d.relation,
  date_of_birth: d.dateOfBirth,
})

export async function insertDependent(db: Db, caseId: string, d: DependentInput): Promise<Result<null>> {
  const { error } = await db.from('eb3_dependents').insert({ eb3_case_id: caseId, ...dependentRow(d) })
  return error ? fail(error.message) : { ok: true, value: null }
}

export async function updateDependent(db: Db, dependentId: string, d: DependentInput): Promise<Result<null>> {
  const { data, error } = await db.from('eb3_dependents').update(dependentRow(d)).eq('id', dependentId).select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Person not found.')
  return { ok: true, value: null }
}

export async function deleteDependent(db: Db, dependentId: string): Promise<Result<null>> {
  const { data, error } = await db.from('eb3_dependents').delete().eq('id', dependentId).select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Person not found.')
  return { ok: true, value: null }
}

/** logged_by defaults to auth.uid(); the 016 policy requires exactly that. */
export async function insertPayment(db: Db, caseId: string, p: PaymentInput): Promise<Result<null>> {
  const { error } = await db.from('payments').insert({
    eb3_case_id: caseId,
    amount: p.amount,
    payment_date: p.paymentDate,
    method: p.method,
    milestone_label: p.milestoneLabel,
  })
  return error ? fail(error.message) : { ok: true, value: null }
}

export async function deletePayment(db: Db, paymentId: string): Promise<Result<null>> {
  const { data, error } = await db.from('payments').delete().eq('id', paymentId).select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Payment not found, or only an admin can delete it.')
  return { ok: true, value: null }
}

/** Timeline and people go with the case (cascade); payments stay with eb3_case_id = null. */
export async function deleteEb3Case(db: Db, id: string): Promise<Result<{ clientId: string }>> {
  const { data, error } = await db.from('eb3_cases').delete().eq('id', id).select('client_id')
  if (error) return fail(error.message)
  const rows = (data ?? []) as { client_id: string }[]
  if (rows.length === 0) return fail('EB-3 case not found or not deletable.')
  return { ok: true, value: { clientId: rows[0].client_id } }
}
```

- [ ] **Step 5: Run the test to see it pass**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/eb3-db.test.ts`
Expected: PASS.

- [ ] **Step 6: Write the server actions**

```ts
// apps/internal_app/src/actions/eb3.ts
'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as db from '@/lib/eb3/eb3-db'
import { isEb3Path, isEb3Stage } from '@/lib/eb3/stages'
import {
  isFieldGroup,
  parseDependent,
  parseFieldGroup,
  parseNewEb3Case,
  parseNote,
  parsePayment,
} from '@/lib/eb3/validation'

// Thin Next.js boundary over src/lib/eb3/eb3-db.ts: validate, call, revalidate.
// Access is decided by RLS (migration 021).

const UNKNOWN: { ok: false; error: string } = { ok: false, error: 'Unknown EB-3 case.' }

function refresh(id?: string) {
  revalidatePath('/eb3')
  if (id) revalidatePath(`/eb3/${id}`)
}

async function after<T>(id: string, result: Result<T>): Promise<Result<T>> {
  if (result.ok) refresh(id)
  return result
}

export async function getEb3Cases() {
  return db.listEb3Cases(await createClient())
}

export async function getEb3Case(id: string) {
  if (!isUuid(id)) return null
  return db.findEb3Case(await createClient(), id)
}

export async function getLatestBulletin() {
  return db.latestBulletin(await createClient())
}

export async function getEb3CasesForClient(clientId: string) {
  if (!isUuid(clientId)) return []
  return db.listEb3CasesForClient(await createClient(), clientId)
}

export async function createEb3Case(formData: FormData): Promise<Result<{ id: string }>> {
  const parsed = parseNewEb3Case(formData)
  if (!parsed.ok) return parsed
  const result = await db.insertEb3Case(await createClient(), parsed.value)
  if (result.ok) {
    refresh()
    revalidatePath(`/clients/${parsed.value.clientId}`)
  }
  return result
}

export async function changeEb3Stage(id: string, stage: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  if (!isEb3Stage(stage)) return { ok: false, error: 'Unknown stage.' }
  return after(id, await db.setStage(await createClient(), id, stage))
}

export async function changeEb3Path(id: string, path: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  if (!isEb3Path(path)) return { ok: false, error: 'Unknown path.' }
  return after(id, await db.setPath(await createClient(), id, path))
}

export async function updateEb3Fields(id: string, group: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  if (!isFieldGroup(group)) return { ok: false, error: 'Unknown section.' }
  const parsed = parseFieldGroup(group, formData)
  if (!parsed.ok) return parsed
  return after(id, await db.updateFields(await createClient(), id, parsed.value))
}

export async function addEb3Note(id: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  const parsed = parseNote(formData)
  if (!parsed.ok) return parsed
  return after(id, await db.insertNote(await createClient(), id, parsed.value))
}

/** A posted dependent_id means edit, none means add. */
export async function saveEb3Dependent(caseId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId)) return UNKNOWN
  const parsed = parseDependent(formData)
  if (!parsed.ok) return parsed
  const dependentId = formData.get('dependent_id')
  const supabase = await createClient()
  if (typeof dependentId === 'string' && dependentId !== '') {
    if (!isUuid(dependentId)) return { ok: false, error: 'Unknown person.' }
    return after(caseId, await db.updateDependent(supabase, dependentId, parsed.value))
  }
  return after(caseId, await db.insertDependent(supabase, caseId, parsed.value))
}

export async function removeEb3Dependent(caseId: string, dependentId: string): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(dependentId)) return UNKNOWN
  return after(caseId, await db.deleteDependent(await createClient(), dependentId))
}

export async function logEb3Payment(caseId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId)) return UNKNOWN
  const parsed = parsePayment(formData)
  if (!parsed.ok) return parsed
  return after(caseId, await db.insertPayment(await createClient(), caseId, parsed.value))
}

export async function removeEb3Payment(caseId: string, paymentId: string): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(paymentId)) return UNKNOWN
  return after(caseId, await db.deletePayment(await createClient(), paymentId))
}

/** Admin only (RLS). On success it redirects to /eb3 and never returns. */
export async function removeEb3Case(id: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  const result = await db.deleteEb3Case(await createClient(), id)
  if (!result.ok) return result
  refresh(id)
  revalidatePath(`/clients/${result.value.clientId}`)
  redirect('/eb3')
}
```

- [ ] **Step 7: Type-check**

Run: `cd apps/internal_app && pnpm exec tsc --noEmit`
Expected: exit 0, no output.

- [ ] **Step 8: Commit**

```bash
git add apps/internal_app/src/lib/eb3/types.ts apps/internal_app/src/lib/eb3/eb3-db.ts apps/internal_app/src/actions/eb3.ts apps/internal_app/__tests__/lib/eb3/eb3-db.test.ts
git commit -m "feat(internal_app): EB-3 database layer and server actions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: List helpers

**Files:**
- Create: `apps/internal_app/src/lib/eb3/list.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/list.test.ts`

**Interfaces:**
- Consumes: `Eb3ListRow` (Task 5), stage helpers (Task 1).
- Produces: `interface ListParams { view: 'table' | 'kanban'; q: string; stage: Eb3Stage | null; branch: 'vn' | 'us'; showSide: boolean }`, `parseListParams(raw: Record<string, string | undefined>): ListParams`, `listHref(params, patch: Partial<ListParams>): string`, `clientName(client: ClientBrief | null): string`, `filterCases<T>(rows, { q, stage }): T[]`, `kanbanCases<T>(rows, branch, showSide): T[]`, `branchPath(branch): Eb3Path`, `daysInStage(stageChangedAt: string, now?: number): number`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/eb3/list.test.ts
import {
  clientName,
  daysInStage,
  filterCases,
  kanbanCases,
  listHref,
  parseListParams,
} from '@/lib/eb3/list'

const row = (over: object) => ({
  stage: 'screening' as const,
  path: 'vn_consular' as const,
  client: { id: 'c', first_name: 'Văn An', last_name: 'Nguyễn' },
  ...over,
})

describe('parseListParams', () => {
  it('defaults to the table, the VN board and hidden side stages', () => {
    expect(parseListParams({})).toEqual({ view: 'table', q: '', stage: null, branch: 'vn', showSide: false })
  })

  it('ignores junk', () => {
    expect(parseListParams({ view: 'grid', stage: 'bogus', branch: 'mx', side: 'yes' })).toEqual({
      view: 'table', q: '', stage: null, branch: 'vn', showSide: false,
    })
    expect(parseListParams({ view: 'kanban', q: ' an ', stage: 'nvc', branch: 'us', side: '1' })).toEqual({
      view: 'kanban', q: 'an', stage: 'nvc', branch: 'us', showSide: true,
    })
  })
})

describe('listHref', () => {
  it('leaves defaults out of the URL', () => {
    const base = parseListParams({})
    expect(listHref(base, {})).toBe('/eb3')
    expect(listHref(base, { view: 'kanban', branch: 'us' })).toBe('/eb3?view=kanban&branch=us')
    expect(listHref({ ...base, q: 'an' }, { stage: 'nvc' })).toBe('/eb3?q=an&stage=nvc')
  })
})

describe('clientName', () => {
  it('reads Last, First and survives a hidden client', () => {
    expect(clientName({ id: 'c', first_name: 'An', last_name: 'Nguyen' })).toBe('Nguyen, An')
    expect(clientName(null)).toBe('Unknown client')
  })
})

describe('filterCases', () => {
  const rows = [row({}), row({ stage: 'nvc', client: { id: 'd', first_name: 'Bình', last_name: 'Trần' } }), row({ client: null })]

  it('matches every word, without accents, in any order', () => {
    expect(filterCases(rows, { q: 'an nguyen', stage: null })).toHaveLength(1)
    expect(filterCases(rows, { q: 'TRAN binh', stage: null })).toHaveLength(1)
  })

  it('keeps a case without a visible client out of name searches but in the full list', () => {
    expect(filterCases(rows, { q: 'unknown', stage: null })).toHaveLength(1)
    expect(filterCases(rows, { q: '', stage: null })).toHaveLength(3)
  })

  it('filters by stage', () => {
    expect(filterCases(rows, { q: '', stage: 'nvc' })).toHaveLength(1)
  })
})

describe('kanbanCases', () => {
  it('shows one path, and side stages only when asked', () => {
    const rows = [row({}), row({ path: 'us_aos' }), row({ stage: 'on_hold' })]
    expect(kanbanCases(rows, 'vn', false)).toHaveLength(1)
    expect(kanbanCases(rows, 'vn', true)).toHaveLength(2)
    expect(kanbanCases(rows, 'us', true)).toHaveLength(1)
  })
})

describe('daysInStage', () => {
  it('counts whole days and never goes negative', () => {
    const now = Date.parse('2026-12-03T12:00:00Z')
    expect(daysInStage('2026-12-01T13:00:00Z', now)).toBe(1)
    expect(daysInStage('2026-12-03T11:00:00Z', now)).toBe(0)
    expect(daysInStage('2026-12-04T00:00:00Z', now)).toBe(0)
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/list.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/eb3/list.ts
import type { ClientBrief } from '@/lib/jobs/types'
import { SIDE_STAGES, isEb3Stage, type Eb3Path, type Eb3Stage } from './stages'

export interface ListParams {
  view: 'table' | 'kanban'
  q: string
  stage: Eb3Stage | null
  branch: 'vn' | 'us'
  showSide: boolean
}

const DEFAULTS: ListParams = { view: 'table', q: '', stage: null, branch: 'vn', showSide: false }

/** The /eb3 URL is the only state of the list page; anything unknown falls back to the default. */
export function parseListParams(raw: Record<string, string | undefined>): ListParams {
  return {
    view: raw.view === 'kanban' ? 'kanban' : 'table',
    q: (raw.q ?? '').trim(),
    stage: isEb3Stage(raw.stage) ? raw.stage : null,
    branch: raw.branch === 'us' ? 'us' : 'vn',
    showSide: raw.side === '1',
  }
}

export function listHref(params: ListParams, patch: Partial<ListParams>): string {
  const next = { ...params, ...patch }
  const search = new URLSearchParams()
  if (next.view !== DEFAULTS.view) search.set('view', next.view)
  if (next.q) search.set('q', next.q)
  if (next.stage) search.set('stage', next.stage)
  if (next.branch !== DEFAULTS.branch) search.set('branch', next.branch)
  if (next.showSide) search.set('side', '1')
  const query = search.toString()
  return query ? `/eb3?${query}` : '/eb3'
}

export function clientName(client: ClientBrief | null): string {
  return client ? `${client.last_name}, ${client.first_name}` : 'Unknown client'
}

/** Lower case without Vietnamese accents, so "nguyen" finds "Nguyễn". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
}

export function filterCases<T extends { stage: Eb3Stage; client: ClientBrief | null }>(
  rows: T[],
  { q, stage }: { q: string; stage: Eb3Stage | null }
): T[] {
  const words = fold(q).split(/\s+/).filter(Boolean)
  return rows.filter((row) => {
    if (stage && row.stage !== stage) return false
    if (words.length === 0) return true
    const name = fold(clientName(row.client))
    return words.every((word) => name.includes(word))
  })
}

export function branchPath(branch: 'vn' | 'us'): Eb3Path {
  return branch === 'us' ? 'us_aos' : 'vn_consular'
}

export function kanbanCases<T extends { stage: Eb3Stage; path: Eb3Path }>(
  rows: T[],
  branch: 'vn' | 'us',
  showSide: boolean
): T[] {
  const path = branchPath(branch)
  return rows.filter(
    (row) => row.path === path && (showSide || !(SIDE_STAGES as readonly string[]).includes(row.stage))
  )
}

const DAY_MS = 86_400_000

/** Whole days since the last stage change; `now` defaults to the clock (kept out of render bodies). */
export function daysInStage(stageChangedAt: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((now - Date.parse(stageChangedAt)) / DAY_MS))
}
```

Note: "unknown" matches the `Unknown client` label of a hidden client, which is what the test pins.

- [ ] **Step 4: Run it to see it pass**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/eb3/list.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/eb3/list.ts apps/internal_app/__tests__/lib/eb3/list.test.ts
git commit -m "feat(internal_app): EB-3 list params, search and board grouping

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Chips, sidebar entry, client page link, delete guard

**Files:**
- Create: `apps/internal_app/src/components/eb3/Eb3StageChip.tsx`, `apps/internal_app/src/components/eb3/PdBadge.tsx`
- Modify: `apps/internal_app/src/components/layout/nav-config.ts`, `apps/internal_app/src/lib/clients/delete-guard.ts`, `apps/internal_app/src/lib/deletion/perform.ts` (`deleteClientRow`), `apps/internal_app/src/app/(app)/clients/[id]/page.tsx`
- Test: `apps/internal_app/__tests__/components/eb3/chips.test.tsx`, modify `__tests__/components/layout/nav-config.test.ts`, `__tests__/lib/clients/delete-guard.test.ts`, `__tests__/lib/deletion/perform.test.ts`

**Interfaces:**
- Consumes: `STAGE_LABELS`, `stageTone` (Task 1); `PdResult` (Task 2); `getEb3CasesForClient` (Task 5).
- Produces: `<Eb3StageChip stage />`, `<PdBadge result />`; `clientDeleteBlocker({ cases, jobs, eb3Cases? })`.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/internal_app/__tests__/components/eb3/chips.test.tsx
import { render, screen } from '@testing-library/react'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { PdBadge } from '@/components/eb3/PdBadge'

it('labels a stage', () => {
  render(<Eb3StageChip stage="waiting_pd" />)
  expect(screen.getByText('Waiting for priority date')).toBeInTheDocument()
})

it.each([
  [{ status: 'no_pd' } as const, 'No PD'],
  [{ status: 'no_bulletin' } as const, 'No bulletin'],
  [{ status: 'current', chart: 'final_action', bulletinMonth: '2026-12-01', cutoffDate: null } as const, 'Current'],
  [{ status: 'waiting', chart: 'final_action', bulletinMonth: '2026-12-01', cutoffDate: '2023-01-01' } as const, 'Waiting'],
  [{ status: 'unavailable', chart: 'final_action', bulletinMonth: '2026-12-01', cutoffDate: null } as const, 'Unavailable'],
])('badges %o as %s', (result, label) => {
  render(<PdBadge result={result} />)
  expect(screen.getByText(label)).toBeInTheDocument()
})
```

In `__tests__/components/layout/nav-config.test.ts`, change the admin order test's expected list to insert `'/eb3'` after `'/clients'`, and add:

```ts
  it('shows EB-3 to staff too', () => {
    expect(hrefs(buildNav({ isAdmin: false, pendingDeletions: 0 }))).toContain('/eb3')
  })
```
(put it inside `describe('buildNav', …)`).

In `__tests__/lib/clients/delete-guard.test.ts` add inside the describe:

```ts
  it('counts EB-3 cases and lists three kinds readably', () => {
    expect(clientDeleteBlocker({ cases: 0, jobs: 0, eb3Cases: 1 })).toBe(
      'This client still has 1 EB-3 case. Delete it first.',
    )
    expect(clientDeleteBlocker({ cases: 1, jobs: 1, eb3Cases: 2 })).toBe(
      'This client still has 1 case, 1 job and 2 EB-3 cases. Delete them first.',
    )
  })
```

In `__tests__/lib/deletion/perform.test.ts`, inside `describe('deleteClientRow', …)` add:

```ts
  it('refuses while an EB-3 case remains and never deletes', async () => {
    const { client, ops } = fakeSupabase((op) => (op.table === 'eb3_cases' ? { count: 1 } : { count: 0 }))
    expect(await deleteClientRow(client, ID)).toEqual({
      ok: false,
      error: 'This client still has 1 EB-3 case. Delete it first.',
    })
    expect(ops.some((o) => o.action === 'delete' || o.action === 'update')).toBe(false)
  })
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/eb3/chips.test.tsx __tests__/components/layout/nav-config.test.ts __tests__/lib/clients/delete-guard.test.ts __tests__/lib/deletion/perform.test.ts`
Expected: FAIL: chips module not found; nav order lacks `/eb3`; delete-guard returns null for `eb3Cases: 1`; perform deletes despite the EB-3 case.

- [ ] **Step 3: Implement the chips**

```tsx
// apps/internal_app/src/components/eb3/Eb3StageChip.tsx
import { Chip } from '@/components/ui/chip'
import { STAGE_LABELS, stageTone, type Eb3Stage } from '@/lib/eb3/stages'

export function Eb3StageChip({ stage }: { stage: Eb3Stage }) {
  return <Chip tone={stageTone(stage)}>{STAGE_LABELS[stage]}</Chip>
}
```

```tsx
// apps/internal_app/src/components/eb3/PdBadge.tsx
import { Chip } from '@/components/ui/chip'
import type { ChipTone } from '@/lib/ui/chip-tones'
import type { PdResult } from '@/lib/eb3/priority-date'

const LOOK: Record<PdResult['status'], [ChipTone, string]> = {
  current: ['green', 'Current'],
  waiting: ['amber', 'Waiting'],
  unavailable: ['red', 'Unavailable'],
  no_pd: ['gray', 'No PD'],
  no_bulletin: ['gray', 'No bulletin'],
}

/** Priority date against the latest Visa Bulletin. */
export function PdBadge({ result }: { result: PdResult }) {
  const [tone, label] = LOOK[result.status]
  return (
    <Chip tone={tone} dot>
      {label}
    </Chip>
  )
}
```

- [ ] **Step 4: Add the sidebar entry**

In `apps/internal_app/src/components/layout/nav-config.ts` add `Plane` to the `lucide-react` import list (alphabetical, after `LayoutDashboard`), and in the `Records` group change the items to:

```ts
    items: [
      { href: '/cases', label: 'Cases', icon: FolderOpen },
      { href: '/clients', label: 'Clients', icon: Users },
      { href: '/eb3', label: 'EB-3', icon: Plane },
      { href: '/jobs', label: 'Jobs', icon: BriefcaseBusiness, adminOnly: true },
    ],
```

- [ ] **Step 5: Extend the delete guard and its query**

Replace the body of `apps/internal_app/src/lib/clients/delete-guard.ts` after its doc comment with:

```ts
export function clientDeleteBlocker(counts: { cases: number; jobs: number; eb3Cases?: number }): string | null {
  const eb3 = counts.eb3Cases ?? 0
  const parts: string[] = []
  if (counts.cases > 0) parts.push(`${counts.cases} ${counts.cases === 1 ? 'case' : 'cases'}`)
  if (counts.jobs > 0) parts.push(`${counts.jobs} ${counts.jobs === 1 ? 'job' : 'jobs'}`)
  if (eb3 > 0) parts.push(`${eb3} EB-3 ${eb3 === 1 ? 'case' : 'cases'}`)
  if (parts.length === 0) return null
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  const single = counts.cases + counts.jobs + eb3 === 1
  return `This client still has ${list}. Delete ${single ? 'it' : 'them'} first.`
}
```
and add `eb3_cases (021, ON DELETE RESTRICT)` to the doc comment's list of tables that point at clients.

In `apps/internal_app/src/lib/deletion/perform.ts`, `deleteClientRow`, replace the count block with:

```ts
  const [cases, jobs, eb3Cases] = await Promise.all([
    supabase
      .from('cases')
      .select('id', { count: 'exact', head: true })
      .or(`primary_client_id.eq.${id},secondary_client_id.eq.${id}`),
    supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('client_id', id),
    supabase.from('eb3_cases').select('id', { count: 'exact', head: true }).eq('client_id', id),
  ])
  if (cases.error) return { ok: false, error: cases.error.message }
  if (jobs.error) return { ok: false, error: jobs.error.message }
  if (eb3Cases.error) return { ok: false, error: eb3Cases.error.message }
  const blocker = clientDeleteBlocker({
    cases: cases.count ?? 0,
    jobs: jobs.count ?? 0,
    eb3Cases: eb3Cases.count ?? 0,
  })
  if (blocker) return { ok: false, error: blocker }
```
and update its doc comment to `/** Blocked while the client has cases, jobs or EB-3 cases (owner decision 2026-10-20, 021). */`.

- [ ] **Step 6: Show EB-3 cases on the client page**

In `apps/internal_app/src/app/(app)/clients/[id]/page.tsx`:
- add imports: `import { getEb3CasesForClient } from '@/actions/eb3'` and `import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'`;
- change the `Promise.all` to

```ts
  const [isAdmin, pendingRequest, eb3Cases] = await Promise.all([
    isCurrentUserAdmin(),
    getPendingRequestFor('client', id),
    getEb3CasesForClient(id),
  ])
```
- directly before the line `      {/* Header */}` insert:

```tsx
      {eb3Cases.length > 0 && (
        <div className="rounded-lg border border-line bg-background px-4 py-3">
          <p className="mb-1.5 text-xs text-fg-tertiary">EB-3</p>
          <ul className="space-y-1">
            {eb3Cases.map((eb3) => (
              <li key={eb3.id}>
                <Link
                  href={`/eb3/${eb3.id}`}
                  className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
                >
                  EB-3 case <Eb3StageChip stage={eb3.stage} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
```

- [ ] **Step 7: Run the tests to see them pass, then type-check**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/eb3/chips.test.tsx __tests__/components/layout/nav-config.test.ts __tests__/lib/clients/delete-guard.test.ts __tests__/lib/deletion/perform.test.ts`
Expected: PASS (old and new tests).

Run: `cd apps/internal_app && pnpm exec tsc --noEmit`
Expected: exit 0.

- [ ] **Step 8: Commit**

```bash
git add apps/internal_app/src/components/eb3 apps/internal_app/src/components/layout/nav-config.ts apps/internal_app/src/lib/clients/delete-guard.ts apps/internal_app/src/lib/deletion/perform.ts "apps/internal_app/src/app/(app)/clients/[id]/page.tsx" apps/internal_app/__tests__/components/eb3/chips.test.tsx apps/internal_app/__tests__/components/layout/nav-config.test.ts apps/internal_app/__tests__/lib/clients/delete-guard.test.ts apps/internal_app/__tests__/lib/deletion/perform.test.ts
git commit -m "feat(internal_app): EB-3 sidebar entry, chips, client link and delete guard

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: List page (table view)

**Files:**
- Create: `apps/internal_app/src/app/(app)/eb3/page.tsx`
- Test: none new (pure parts tested in Tasks 2, 6, 7; the page is checked by `tsc`, `next build` and the browser pass in Task 14).

**Interfaces:**
- Consumes: `getEb3Cases`, `getLatestBulletin` (Task 5); `parseListParams`, `listHref`, `filterCases`, `kanbanCases`, `clientName`, `daysInStage`, `branchPath` (Task 6); `checkPriorityDate` (Task 2); `balanceDue` (Task 2); chips (Task 7); `Eb3Kanban`, `KanbanCard` (Task 9 — this task renders a placeholder-free table only; Task 9 adds the Kanban branch to this same file).

- [ ] **Step 1: Write the page**

```tsx
// apps/internal_app/src/app/(app)/eb3/page.tsx
import Link from 'next/link'
import { Banknote, Building2, CalendarClock, Clock, Flag, Plane, Plus, Route, User } from 'lucide-react'
import { getEb3Cases, getLatestBulletin } from '@/actions/eb3'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataTable, type DataColumn } from '@/components/ui/data-table'
import { DateCell, MutedText, NameCell } from '@/components/ui/cells'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { PdBadge } from '@/components/eb3/PdBadge'
import { balanceDue } from '@/lib/eb3/balance'
import { clientName, filterCases, listHref, parseListParams } from '@/lib/eb3/list'
import { checkPriorityDate, type BulletinSnapshot } from '@/lib/eb3/priority-date'
import { EB3_STAGES, PATH_SHORT, STAGE_LABELS } from '@/lib/eb3/stages'
import type { Eb3ListRow } from '@/lib/eb3/types'
import { formatCurrency, formatDate, getInitials } from '@/lib/utils'

export const dynamic = 'force-dynamic'

const COLUMNS: DataColumn[] = [
  { key: 'client', label: 'Client', icon: User, className: 'w-64' },
  { key: 'stage', label: 'Stage', icon: Flag },
  { key: 'path', label: 'Path', icon: Route, className: 'w-16' },
  { key: 'employer', label: 'Employer', icon: Building2 },
  { key: 'pd', label: 'Priority date', icon: CalendarClock },
  { key: 'turn', label: 'Bulletin', icon: Plane },
  { key: 'due', label: 'Balance', icon: Banknote },
  { key: 'updated', label: 'Updated', icon: Clock },
]

const pdOf = (row: Eb3ListRow, bulletin: BulletinSnapshot | null) =>
  checkPriorityDate({ priorityDate: row.priority_date, path: row.path, category: row.visa_category, bulletin })

export default async function Eb3Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = parseListParams(await searchParams)
  const [cases, bulletin] = await Promise.all([getEb3Cases(), getLatestBulletin()])
  const isKanban = params.view === 'kanban'
  const shown = filterCases(cases, { q: params.q, stage: isKanban ? null : params.stage })

  const views = [
    { label: 'Table', href: listHref(params, { view: 'table' }), active: !isKanban },
    { label: 'Kanban', href: listHref(params, { view: 'kanban' }), active: isKanban },
  ]
  const filters = isKanban
    ? [
        {
          label: 'Path',
          options: [
            { label: 'Consular (VN)', href: listHref(params, { branch: 'vn' }), active: params.branch === 'vn' },
            { label: 'Adjustment (US)', href: listHref(params, { branch: 'us' }), active: params.branch === 'us' },
          ],
        },
        {
          label: 'On hold / Cancelled',
          options: [
            { label: 'Hidden', href: listHref(params, { showSide: false }), active: !params.showSide },
            { label: 'Shown', href: listHref(params, { showSide: true }), active: params.showSide },
          ],
        },
      ]
    : [
        {
          label: 'Stage',
          options: [
            { label: 'All stages', href: listHref(params, { stage: null }), active: params.stage === null },
            ...EB3_STAGES.map((stage) => ({
              label: STAGE_LABELS[stage],
              href: listHref(params, { stage }),
              active: params.stage === stage,
            })),
          ],
        },
      ]

  return (
    <>
      <PageHeader
        flush
        icon={Plane}
        title="EB-3"
        actions={
          <Button asChild size="sm">
            <Link href="/eb3/new">
              <Plus aria-hidden />
              New EB-3 case
            </Link>
          </Button>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={views}
          count={shown.length}
          filters={filters}
          search={{
            name: 'q',
            placeholder: 'Search client name…',
            defaultValue: params.q || undefined,
            keep: {
              view: isKanban ? 'kanban' : undefined,
              stage: params.stage ?? undefined,
              branch: params.branch === 'us' ? 'us' : undefined,
              side: params.showSide ? '1' : undefined,
            },
            clearHref: listHref(params, { q: '' }),
          }}
        />
        {cases.length === 0 ? (
          <EmptyState icon={Plane} title="No EB-3 cases yet" action={{ label: 'Create the first one', href: '/eb3/new' }} />
        ) : shown.length === 0 && !isKanban ? (
          <EmptyState icon={Plane} title="No EB-3 cases match" action={{ label: 'Clear filters', href: '/eb3' }} />
        ) : isKanban ? null : (
          <DataTable columns={COLUMNS} footer={`${shown.length} EB-3 case${shown.length !== 1 ? 's' : ''}`}>
            {shown.map((row) => {
              const due = balanceDue(row.fee_total, [{ amount: row.paid }])
              return (
                <DataRow key={row.id}>
                  <DataCell>
                    <NameCell
                      href={`/eb3/${row.id}`}
                      initials={row.client ? getInitials(row.client.first_name, row.client.last_name) : '?'}
                      name={clientName(row.client)}
                    />
                  </DataCell>
                  <DataCell>
                    <Eb3StageChip stage={row.stage} />
                  </DataCell>
                  <DataCell>{PATH_SHORT[row.path]}</DataCell>
                  <DataCell title={row.employer_name ?? undefined}>
                    {row.employer_name ?? <MutedText>—</MutedText>}
                  </DataCell>
                  <DataCell className="tabular-nums">
                    {row.priority_date ? formatDate(row.priority_date) : <MutedText>—</MutedText>}
                  </DataCell>
                  <DataCell>
                    <PdBadge result={pdOf(row, bulletin)} />
                  </DataCell>
                  <DataCell className="tabular-nums">
                    {due === null ? <MutedText>—</MutedText> : formatCurrency(due)}
                  </DataCell>
                  <DataCell>
                    <DateCell value={row.updated_at} />
                  </DataCell>
                </DataRow>
              )
            })}
          </DataTable>
        )}
      </div>
    </>
  )
}
```

- [ ] **Step 2: Type-check**

Run: `cd apps/internal_app && pnpm exec tsc --noEmit`
Expected: exit 0.

- [ ] **Step 3: Commit**

```bash
git add "apps/internal_app/src/app/(app)/eb3/page.tsx"
git commit -m "feat(internal_app): EB-3 list page, table view

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Kanban board

**Files:**
- Create: `apps/internal_app/src/components/eb3/Eb3Kanban.tsx`
- Modify: `apps/internal_app/src/app/(app)/eb3/page.tsx` (render the board)
- Test: `apps/internal_app/__tests__/components/eb3/kanban.test.tsx`

**Interfaces:**
- Consumes: `changeEb3Stage` (Task 5); `isStageAllowed`, `STAGE_LABELS`, `kanbanStages` (Task 1); `PdResult` (Task 2); chips (Task 7); `kanbanCases`, `branchPath`, `daysInStage`, `clientName` (Task 6).
- Produces: `interface KanbanCard { id; name; employer: string | null; stage: Eb3Stage; path: Eb3Path; pd: PdResult; daysInStage: number }`, `<Eb3Kanban cards columns />`, `EB3_DRAG_TYPE = 'application/x-eb3-case'`.

- [ ] **Step 1: Write the failing test**

```tsx
// apps/internal_app/__tests__/components/eb3/kanban.test.tsx
import { fireEvent, render, screen, within } from '@testing-library/react'
import { Eb3Kanban, type KanbanCard } from '@/components/eb3/Eb3Kanban'
import { changeEb3Stage } from '@/actions/eb3'

jest.mock('@/actions/eb3', () => ({ changeEb3Stage: jest.fn() }))
const changeStage = changeEb3Stage as jest.Mock

const card = (over: Partial<KanbanCard> = {}): KanbanCard => ({
  id: 'c1',
  name: 'Nguyen, An',
  employer: 'Acme Poultry',
  stage: 'screening',
  path: 'vn_consular',
  pd: { status: 'no_pd' },
  daysInStage: 3,
  ...over,
})

function transfer() {
  const data: Record<string, string> = {}
  return {
    setData: (type: string, value: string) => {
      data[type] = value
    },
    getData: (type: string) => data[type] ?? '',
    effectAllowed: '',
    dropEffect: '',
  }
}

const column = (label: string) => screen.getByRole('region', { name: label })

function drag(name: string, to: string) {
  const dt = transfer()
  fireEvent.dragStart(screen.getByText(name).closest('li')!, { dataTransfer: dt })
  fireEvent.dragOver(column(to), { dataTransfer: dt })
  fireEvent.drop(column(to), { dataTransfer: dt })
}

beforeEach(() => changeStage.mockReset())

it('draws one column per stage with its cards', () => {
  render(<Eb3Kanban cards={[card()]} columns={['screening', 'contract']} />)
  expect(within(column('Screening')).getByText('Nguyen, An')).toBeInTheDocument()
  expect(within(column('Contract signed')).queryByText('Nguyen, An')).toBeNull()
  expect(screen.getByText('3d')).toBeInTheDocument()
})

it('moves a card and saves the new stage', async () => {
  changeStage.mockResolvedValue({ ok: true, value: null })
  render(<Eb3Kanban cards={[card()]} columns={['screening', 'contract']} />)
  drag('Nguyen, An', 'Contract signed')
  expect(within(column('Contract signed')).getByText('Nguyen, An')).toBeInTheDocument()
  expect(changeStage).toHaveBeenCalledWith('c1', 'contract')
})

it('puts the card back and says why when saving fails', async () => {
  changeStage.mockResolvedValue({ ok: false, error: 'EB-3 case not found or not editable.' })
  render(<Eb3Kanban cards={[card()]} columns={['screening', 'contract']} />)
  drag('Nguyen, An', 'Contract signed')
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not move Nguyen, An: EB-3 case not found or not editable.')
  expect(within(column('Screening')).getByText('Nguyen, An')).toBeInTheDocument()
})

it('ignores a drop on the same column, on a stage of the other path, or of a dragged link', () => {
  render(<Eb3Kanban cards={[card()]} columns={['screening', 'i485_filed']} />)
  drag('Nguyen, An', 'Screening')
  drag('Nguyen, An', 'I-485 filed')
  const link = transfer()
  link.setData('text/plain', 'https://example.com')
  fireEvent.drop(column('I-485 filed'), { dataTransfer: link })
  expect(changeStage).not.toHaveBeenCalled()
  expect(within(column('Screening')).getByText('Nguyen, An')).toBeInTheDocument()
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/eb3/kanban.test.tsx`
Expected: FAIL, module `@/components/eb3/Eb3Kanban` not found.

- [ ] **Step 3: Implement the board**

```tsx
// apps/internal_app/src/components/eb3/Eb3Kanban.tsx
'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { cn } from 'cn'
import { changeEb3Stage } from '@/actions/eb3'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { PdBadge } from '@/components/eb3/PdBadge'
import { STAGE_LABELS, isStageAllowed, type Eb3Path, type Eb3Stage } from '@/lib/eb3/stages'
import type { PdResult } from '@/lib/eb3/priority-date'

export interface KanbanCard {
  id: string
  name: string
  employer: string | null
  stage: Eb3Stage
  path: Eb3Path
  pd: PdResult
  daysInStage: number
}

/** Own MIME type: a dragged link or text carries none, so it is ignored on drop. */
export const EB3_DRAG_TYPE = 'application/x-eb3-case'

/**
 * Columns are stages; dragging a card saves its new stage. Native HTML5 drag
 * events (no library). Touch screens do not fire them, so on a phone a card
 * is just a link to the record page, where the stage is changed (spec §3.2).
 */
export function Eb3Kanban({ cards, columns }: { cards: KanbanCard[]; columns: Eb3Stage[] }) {
  const [moved, setMoved] = useState<Record<string, Eb3Stage>>({})
  const [over, setOver] = useState<Eb3Stage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const stageOf = (card: KanbanCard) => moved[card.id] ?? card.stage

  function drop(stage: Eb3Stage, cardId: string) {
    setOver(null)
    const card = cards.find((c) => c.id === cardId)
    if (!card) return
    const previous = stageOf(card)
    if (previous === stage || !isStageAllowed(card.path, stage)) return
    setError(null)
    setMoved((m) => ({ ...m, [card.id]: stage }))
    startTransition(async () => {
      let message: string | null = null
      try {
        const result = await changeEb3Stage(card.id, stage)
        if (!result.ok) message = result.error
      } catch {
        message = 'Try again.'
      }
      if (message) {
        setMoved((m) => ({ ...m, [card.id]: previous }))
        setError(`Could not move ${card.name}: ${message}`)
      }
    })
  }

  return (
    <div className="flex flex-col">
      {error && (
        <p role="alert" className="border-b border-line bg-danger-soft px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2 overflow-x-auto p-3">
        {columns.map((stage) => {
          const inColumn = cards.filter((card) => stageOf(card) === stage)
          return (
            <section
              key={stage}
              aria-label={STAGE_LABELS[stage]}
              onDragOver={(event) => {
                event.preventDefault()
                setOver(stage)
              }}
              onDragLeave={() => setOver((current) => (current === stage ? null : current))}
              onDrop={(event) => {
                event.preventDefault()
                drop(stage, event.dataTransfer.getData(EB3_DRAG_TYPE))
              }}
              className={cn(
                'flex w-64 shrink-0 flex-col rounded-lg bg-surface-secondary',
                over === stage && 'ring-2 ring-primary/40'
              )}
            >
              <h2 className="flex items-center justify-between px-2 py-1.5">
                <Eb3StageChip stage={stage} />
                <span className="text-xs text-fg-tertiary tabular-nums">{inColumn.length}</span>
              </h2>
              <ul className="flex min-h-12 flex-col gap-1.5 px-1.5 pb-1.5">
                {inColumn.map((card) => (
                  <li
                    key={card.id}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(EB3_DRAG_TYPE, card.id)
                      event.dataTransfer.effectAllowed = 'move'
                    }}
                    className="cursor-grab rounded-md border border-line bg-background p-2 shadow-xs active:cursor-grabbing"
                  >
                    <Link
                      href={`/eb3/${card.id}`}
                      draggable={false}
                      className="block truncate text-sm font-medium text-fg hover:underline"
                    >
                      {card.name}
                    </Link>
                    <p className="truncate text-xs text-fg-tertiary">{card.employer ?? 'No employer yet'}</p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <PdBadge result={card.pd} />
                      <span className="text-xs text-fg-tertiary tabular-nums" title="Days in this stage">
                        {card.daysInStage}d
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/eb3/kanban.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 5: Render the board on the list page**

In `apps/internal_app/src/app/(app)/eb3/page.tsx`:
- extend imports: `import { Eb3Kanban } from '@/components/eb3/Eb3Kanban'`; from `@/lib/eb3/list` also import `branchPath, daysInStage, kanbanCases`; from `@/lib/eb3/stages` also import `kanbanStages`;
- replace `) : isKanban ? null : (` with

```tsx
        ) : isKanban ? (
          <Eb3Kanban
            columns={kanbanStages(branchPath(params.branch), params.showSide)}
            cards={kanbanCases(shown, params.branch, params.showSide).map((row) => ({
              id: row.id,
              name: clientName(row.client),
              employer: row.employer_name,
              stage: row.stage,
              path: row.path,
              pd: pdOf(row, bulletin),
              daysInStage: daysInStage(row.stage_changed_at),
            }))}
          />
        ) : (
```

- [ ] **Step 6: Type-check and lint the two files**

Run: `cd apps/internal_app && pnpm exec tsc --noEmit`
Expected: exit 0.

Run: `cd apps/internal_app && pnpm exec eslint "src/app/(app)/eb3/page.tsx" src/components/eb3/Eb3Kanban.tsx`
Expected: no errors (`react-hooks/purity` must not fire: `Date.now()` lives in `daysInStage`'s default argument, not in the page body).

- [ ] **Step 7: Commit**

```bash
git add apps/internal_app/src/components/eb3/Eb3Kanban.tsx "apps/internal_app/src/app/(app)/eb3/page.tsx" apps/internal_app/__tests__/components/eb3/kanban.test.tsx
git commit -m "feat(internal_app): EB-3 Kanban board with drag to change stage

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: New EB-3 case

**Files:**
- Create: `apps/internal_app/src/components/eb3/NewEb3CaseForm.tsx`, `apps/internal_app/src/app/(app)/eb3/new/page.tsx`
- Test: `apps/internal_app/__tests__/components/eb3/new-case-form.test.tsx`

**Interfaces:**
- Consumes: `createEb3Case`, `getEb3CasesForClient` (Task 5); `getClientBrief` from `@/actions/jobs` (reads `clients`, allowed for staff); `ClientLookup` (`value`, `onChange(id, name)`, `initialName`); `PATH_LABELS`, `CATEGORY_LABELS`, `EB3_PATHS`, `EB3_CATEGORIES` (Task 1).
- Produces: `<NewEb3CaseForm initialClient hasOpenCase />`.

- [ ] **Step 1: Write the failing test**

```tsx
// apps/internal_app/__tests__/components/eb3/new-case-form.test.tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NewEb3CaseForm } from '@/components/eb3/NewEb3CaseForm'
import { createEb3Case, getEb3CasesForClient } from '@/actions/eb3'

const push = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('@/actions/eb3', () => ({ createEb3Case: jest.fn(), getEb3CasesForClient: jest.fn() }))
jest.mock('@/components/clients/ClientLookup', () => ({
  __esModule: true,
  default: ({ onChange }: { onChange: (id: string, name: string) => void }) => (
    <button type="button" onClick={() => onChange('9c3d87fc-eeac-4f05-bafa-cda522c33549', 'Nguyen, An')}>
      pick client
    </button>
  ),
}))

const create = createEb3Case as jest.Mock
const forClient = getEb3CasesForClient as jest.Mock

beforeEach(() => {
  push.mockReset()
  create.mockReset()
  forClient.mockReset()
})

it('warns when the client already has an open EB-3 case', async () => {
  forClient.mockResolvedValue([{ id: 'x', stage: 'nvc' }])
  render(<NewEb3CaseForm initialClient={null} hasOpenCase={false} />)
  fireEvent.click(screen.getByText('pick client'))
  expect(await screen.findByText(/already has an EB-3 case/)).toBeInTheDocument()
})

it('does not warn about a cancelled case', async () => {
  forClient.mockResolvedValue([{ id: 'x', stage: 'cancelled' }])
  render(<NewEb3CaseForm initialClient={null} hasOpenCase={false} />)
  fireEvent.click(screen.getByText('pick client'))
  await waitFor(() => expect(forClient).toHaveBeenCalled())
  expect(screen.queryByText(/already has an EB-3 case/)).toBeNull()
})

it('creates the case and opens it', async () => {
  forClient.mockResolvedValue([])
  create.mockResolvedValue({ ok: true, value: { id: 'new-id' } })
  render(<NewEb3CaseForm initialClient={null} hasOpenCase={false} />)
  fireEvent.click(screen.getByText('pick client'))
  fireEvent.change(screen.getByLabelText('Path'), { target: { value: 'us_aos' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create EB-3 case' }))
  await waitFor(() => expect(push).toHaveBeenCalledWith('/eb3/new-id'))
  const sent = create.mock.calls[0][0] as FormData
  expect(sent.get('client_id')).toBe('9c3d87fc-eeac-4f05-bafa-cda522c33549')
  expect(sent.get('path')).toBe('us_aos')
  expect(sent.get('visa_category')).toBe('EB3_OW')
})

it('shows the server error', async () => {
  create.mockResolvedValue({ ok: false, error: 'Choose a client.' })
  render(<NewEb3CaseForm initialClient={null} hasOpenCase={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Create EB-3 case' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose a client.')
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/eb3/new-case-form.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement the form and the page**

```tsx
// apps/internal_app/src/components/eb3/NewEb3CaseForm.tsx
'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { TriangleAlert } from 'lucide-react'
import ClientLookup from '@/components/clients/ClientLookup'
import { Button } from '@/components/ui/button'
import { createEb3Case, getEb3CasesForClient } from '@/actions/eb3'
import { CATEGORY_LABELS, EB3_CATEGORIES, EB3_PATHS, PATH_LABELS } from '@/lib/eb3/stages'
import type { ClientBrief } from '@/lib/jobs/types'

const SELECT =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

/** New cases always start at Screening; everything else is filled in on the record page. */
export function NewEb3CaseForm({
  initialClient,
  hasOpenCase,
}: {
  initialClient: ClientBrief | null
  hasOpenCase: boolean
}) {
  const router = useRouter()
  const [clientId, setClientId] = useState(initialClient?.id ?? '')
  const [openCase, setOpenCase] = useState(hasOpenCase)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function pickClient(id: string) {
    setClientId(id)
    setOpenCase(false)
    startTransition(async () => {
      try {
        const existing = await getEb3CasesForClient(id)
        setOpenCase(existing.some((c) => c.stage !== 'cancelled'))
      } catch {
        // The warning is a courtesy; creating still works.
      }
    })
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    data.set('client_id', clientId)
    setError(null)
    startTransition(async () => {
      try {
        const result = await createEb3Case(data)
        if (result.ok) router.push(`/eb3/${result.value.id}`)
        else setError(result.error)
      } catch {
        setError('Could not create the case. Try again.')
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-line bg-background p-6">
      <ClientLookup
        value={clientId}
        onChange={(id) => pickClient(id)}
        initialName={initialClient ? `${initialClient.last_name}, ${initialClient.first_name}` : ''}
        title="Client"
      />
      {openCase && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          This client already has an EB-3 case that is not cancelled. Create another only if you mean to.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="eb3-path" className="text-sm text-fg-secondary">Path</label>
          <select id="eb3-path" name="path" defaultValue="vn_consular" className={SELECT}>
            {EB3_PATHS.map((path) => (
              <option key={path} value={path}>{PATH_LABELS[path]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="eb3-category" className="text-sm text-fg-secondary">Category</label>
          <select id="eb3-category" name="visa_category" defaultValue="EB3_OW" className={SELECT}>
            {EB3_CATEGORIES.map((category) => (
              <option key={category} value={category}>{CATEGORY_LABELS[category]}</option>
            ))}
          </select>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? 'Creating…' : 'Create EB-3 case'}
        </Button>
      </div>
    </form>
  )
}
```

```tsx
// apps/internal_app/src/app/(app)/eb3/new/page.tsx
import { Plane } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { NewEb3CaseForm } from '@/components/eb3/NewEb3CaseForm'
import { getClientBrief } from '@/actions/jobs'
import { getEb3CasesForClient } from '@/actions/eb3'

export const dynamic = 'force-dynamic'

export default async function NewEb3CasePage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string }>
}) {
  const { clientId } = await searchParams
  const client = clientId ? await getClientBrief(clientId) : null
  const existing = client ? await getEb3CasesForClient(client.id) : []

  return (
    <>
      <PageHeader icon={Plane} title="New EB-3 case" breadcrumb={[{ label: 'EB-3', href: '/eb3' }]} />
      <div className="max-w-xl">
        <NewEb3CaseForm
          initialClient={client}
          hasOpenCase={existing.some((c) => c.stage !== 'cancelled')}
        />
      </div>
    </>
  )
}
```

- [ ] **Step 4: Run it to see it pass, then type-check**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/eb3/new-case-form.test.tsx`
Expected: PASS (4 tests).

Run: `cd apps/internal_app && pnpm exec tsc --noEmit`
Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/components/eb3/NewEb3CaseForm.tsx "apps/internal_app/src/app/(app)/eb3/new/page.tsx" apps/internal_app/__tests__/components/eb3/new-case-form.test.tsx
git commit -m "feat(internal_app): create an EB-3 case

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Record page — header, stage and case menus, Timeline

**Files:**
- Create: `apps/internal_app/src/components/eb3/Eb3StageMenu.tsx`, `apps/internal_app/src/components/eb3/Eb3CaseMenu.tsx`, `apps/internal_app/src/components/eb3/Eb3Timeline.tsx`, `apps/internal_app/src/components/eb3/Eb3NoteForm.tsx`, `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`
- Test: `apps/internal_app/__tests__/components/eb3/menus.test.tsx`, `apps/internal_app/__tests__/components/eb3/timeline.test.tsx`

**Interfaces:**
- Consumes: `changeEb3Stage`, `changeEb3Path`, `removeEb3Case`, `addEb3Note`, `getEb3Case`, `getLatestBulletin` (Task 5); `isCurrentUserAdmin` (`@/lib/auth/is-admin`); stage helpers (Task 1); `checkPriorityDate`, `describePd` (Task 2); chips (Task 7); `clientName` (Task 6); `Eb3Event`, `Eb3Detail` (Task 5).
- Produces: `<Eb3StageMenu caseId path stage />`, `<Eb3CaseMenu caseId path stage isAdmin />`, `<Eb3Timeline caseId events />`, `<Eb3NoteForm caseId />`, `formatEventTime(iso): string` (exported from `Eb3Timeline.tsx`), `APP_TIME_ZONE = 'America/Chicago'`.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/internal_app/__tests__/components/eb3/menus.test.tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { Eb3StageMenu } from '@/components/eb3/Eb3StageMenu'
import { Eb3CaseMenu } from '@/components/eb3/Eb3CaseMenu'
import { changeEb3Path, changeEb3Stage } from '@/actions/eb3'

jest.mock('@/actions/eb3', () => ({
  changeEb3Stage: jest.fn(),
  changeEb3Path: jest.fn(),
  removeEb3Case: jest.fn(),
}))

// Radix menus measure their trigger; jsdom has no ResizeObserver.
beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

const open = (name: RegExp) => fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'Enter' })
const items = () => screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())

it('offers only the stages of the case path', () => {
  render(<Eb3StageMenu caseId="c1" path="vn_consular" stage="waiting_pd" />)
  open(/change stage/i)
  expect(items()).toContain('NVC')
  expect(items()).not.toContain('I-485 filed')
  expect(items()).toHaveLength(14)
})

it('saves the picked stage', () => {
  ;(changeEb3Stage as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<Eb3StageMenu caseId="c1" path="vn_consular" stage="waiting_pd" />)
  open(/change stage/i)
  fireEvent.click(screen.getByRole('menuitem', { name: 'NVC' }))
  expect(changeEb3Stage).toHaveBeenCalledWith('c1', 'nvc')
})

it('shows Delete case to admins only', () => {
  const { unmount } = render(<Eb3CaseMenu caseId="c1" path="vn_consular" stage="screening" isAdmin={false} />)
  open(/more actions/i)
  expect(screen.queryByRole('menuitem', { name: 'Delete case' })).toBeNull()
  unmount()
  render(<Eb3CaseMenu caseId="c1" path="vn_consular" stage="screening" isAdmin />)
  open(/more actions/i)
  expect(screen.getByRole('menuitem', { name: 'Delete case' })).toBeInTheDocument()
})

it('locks the path change once the case is inside a branch', () => {
  render(<Eb3CaseMenu caseId="c1" path="vn_consular" stage="nvc" isAdmin={false} />)
  open(/more actions/i)
  const move = screen.getByRole('menuitem', { name: /Move to Adjustment/ })
  expect(move).toHaveAttribute('aria-disabled', 'true')
  fireEvent.click(move)
  expect(changeEb3Path).not.toHaveBeenCalled()
  expect(screen.getByText('Only before NVC or I-485')).toBeInTheDocument()
})
```

```tsx
// apps/internal_app/__tests__/components/eb3/timeline.test.tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Eb3Timeline, formatEventTime } from '@/components/eb3/Eb3Timeline'
import { addEb3Note } from '@/actions/eb3'
import type { Eb3Event } from '@/lib/eb3/types'

jest.mock('@/actions/eb3', () => ({ addEb3Note: jest.fn() }))
const addNote = addEb3Note as jest.Mock

const event = (over: Partial<Eb3Event>): Eb3Event => ({
  id: 'e',
  kind: 'stage_change',
  from_stage: null,
  to_stage: 'screening',
  body: null,
  client_visible: false,
  created_at: '2026-12-01T18:30:00Z',
  author_name: 'Linh',
  ...over,
})

beforeEach(() => addNote.mockReset())

it('reads stage changes, notes and the client flag, in the given order', () => {
  render(
    <Eb3Timeline
      caseId="c1"
      events={[
        event({ id: 'e3', kind: 'note', to_stage: null, body: 'Passport received', client_visible: true, author_name: null }),
        event({ id: 'e2', from_stage: 'screening', to_stage: 'contract' }),
        event({ id: 'e1' }),
      ]}
    />
  )
  const rows = screen.getAllByRole('listitem').map((li) => li.textContent)
  expect(rows[0]).toContain('Passport received')
  expect(rows[0]).toContain('Someone')
  expect(rows[0]).toContain('Visible to client')
  expect(rows[1]).toContain('Screening → Contract signed')
  expect(rows[2]).toContain('Opened at Screening')
})

it('shows times in Texas time', () => {
  // Newer ICU puts a narrow no-break space before AM/PM; compare plain spaces.
  expect(formatEventTime('2026-12-01T18:30:00Z').replace(/\s/g, ' ')).toBe('Dec 1, 2026, 12:30 PM')
})

it('saves a note, clears the box and blocks a double submit', async () => {
  let finish: (v: unknown) => void = () => {}
  addNote.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  render(<Eb3Timeline caseId="c1" events={[]} />)
  fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Called the client' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
  expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
  finish({ ok: true, value: null })
  await waitFor(() => expect(screen.getByLabelText('Note')).toHaveValue(''))
  expect(addNote).toHaveBeenCalledTimes(1)
})

it('keeps the text and shows the error when saving fails', async () => {
  addNote.mockResolvedValue({ ok: false, error: 'Write a note first.' })
  render(<Eb3Timeline caseId="c1" events={[]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Write a note first.')
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/eb3/menus.test.tsx __tests__/components/eb3/timeline.test.tsx`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement the menus**

```tsx
// apps/internal_app/src/components/eb3/Eb3StageMenu.tsx
'use client'

import { useState, useTransition } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { changeEb3Stage } from '@/actions/eb3'
import { STAGE_LABELS, stagesForPath, type Eb3Path, type Eb3Stage } from '@/lib/eb3/stages'

export function Eb3StageMenu({ caseId, path, stage }: { caseId: string; path: Eb3Path; stage: Eb3Stage }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function pick(next: Eb3Stage) {
    if (next === stage) return
    setError(null)
    startTransition(async () => {
      try {
        const result = await changeEb3Stage(caseId, next)
        if (!result.ok) setError(result.error)
      } catch {
        setError('Could not change the stage. Try again.')
      }
    })
  }

  return (
    <div className="relative">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={pending}>
            {pending ? 'Saving…' : 'Change stage'}
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          {stagesForPath(path).map((option) => (
            <DropdownMenuItem key={option} onSelect={() => pick(option)}>
              <Check className={option === stage ? 'text-primary' : 'invisible'} aria-hidden />
              {STAGE_LABELS[option]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {error && (
        <p role="alert" className="absolute top-full right-0 z-50 mt-1 w-64 rounded-md border border-line bg-background px-2 py-1 text-right text-xs text-red-600 shadow-md">
          {error}
        </p>
      )}
    </div>
  )
}
```

```tsx
// apps/internal_app/src/components/eb3/Eb3CaseMenu.tsx
'use client'

import { useState, useTransition } from 'react'
import { Ellipsis } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { changeEb3Path, removeEb3Case } from '@/actions/eb3'
import { PATH_LABELS, canChangePath, type Eb3Path, type Eb3Stage } from '@/lib/eb3/stages'

export function Eb3CaseMenu({
  caseId,
  path,
  stage,
  isAdmin,
}: {
  caseId: string
  path: Eb3Path
  stage: Eb3Stage
  isAdmin: boolean
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const other: Eb3Path = path === 'vn_consular' ? 'us_aos' : 'vn_consular'
  const movable = canChangePath(stage)

  function changePath() {
    if (!movable || !window.confirm(`Move this case to ${PATH_LABELS[other]}?`)) return
    setError(null)
    startTransition(async () => {
      try {
        const result = await changeEb3Path(caseId, other)
        if (!result.ok) setError(result.error)
      } catch {
        setError('Could not change the path. Try again.')
      }
    })
  }

  function remove() {
    if (
      !window.confirm(
        'Permanently delete this EB-3 case, its timeline and its people? Payments stay on record. This cannot be undone.'
      )
    ) {
      return
    }
    setError(null)
    startTransition(async () => {
      // On success the action redirects to /eb3 and never returns.
      const result = await removeEb3Case(caseId)
      if (!result.ok) setError(result.error)
    })
  }

  return (
    <div className="relative">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="More actions" disabled={pending}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-60">
          <DropdownMenuItem disabled={!movable} onSelect={changePath}>
            Move to {PATH_LABELS[other]}
          </DropdownMenuItem>
          {!movable && (
            <DropdownMenuLabel className="text-xs font-normal text-fg-tertiary">Only before NVC or I-485</DropdownMenuLabel>
          )}
          {isAdmin && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={remove} className="text-destructive focus:text-destructive">
                Delete case
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {error && (
        <p role="alert" className="absolute top-full right-0 z-50 mt-1 w-64 rounded-md border border-line bg-background px-2 py-1 text-right text-xs text-red-600 shadow-md">
          {error}
        </p>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Implement the Timeline and the note form**

```tsx
// apps/internal_app/src/components/eb3/Eb3NoteForm.tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { addEb3Note } from '@/actions/eb3'

export function Eb3NoteForm({ caseId }: { caseId: string }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setError(null)
    startTransition(async () => {
      try {
        const result = await addEb3Note(caseId, data)
        if (result.ok) form.reset()
        else setError(result.error)
      } catch {
        setError('Could not save the note. Try again.')
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor={`eb3-note-${caseId}`} className="sr-only">Note</label>
      <textarea
        id={`eb3-note-${caseId}`}
        name="body"
        rows={2}
        placeholder="Add a note…"
        className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-fg-tertiary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-xs text-fg-secondary">
          <input type="checkbox" name="client_visible" className="size-3.5 accent-primary" />
          Visible to client
        </label>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? 'Saving…' : 'Add note'}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </form>
  )
}
```

```tsx
// apps/internal_app/src/components/eb3/Eb3Timeline.tsx
import { Eb3NoteForm } from '@/components/eb3/Eb3NoteForm'
import { STAGE_LABELS } from '@/lib/eb3/stages'
import type { Eb3Event } from '@/lib/eb3/types'

/** The office is in Texas; the server renders in UTC, so name the zone. */
export const APP_TIME_ZONE = 'America/Chicago'

export function formatEventTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    timeZone: APP_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/** Newest first (the database layer sorts). Stage lines are written by the 021 trigger. */
export function Eb3Timeline({ caseId, events }: { caseId: string; events: Eb3Event[] }) {
  return (
    <section aria-label="Timeline" className="rounded-lg border border-line bg-background">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-medium text-fg">Timeline</h2>
      <div className="border-b border-line p-3">
        <Eb3NoteForm caseId={caseId} />
      </div>
      {events.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-fg-tertiary">Nothing yet.</p>
      ) : (
        <ol className="divide-y divide-line-light">
          {events.map((event) => (
            <li key={event.id} className="px-4 py-2.5 text-sm">
              {event.kind === 'stage_change' ? (
                <p className="text-fg">
                  {event.from_stage ? `${STAGE_LABELS[event.from_stage]} → ` : 'Opened at '}
                  {event.to_stage ? STAGE_LABELS[event.to_stage] : ''}
                </p>
              ) : (
                <p className="whitespace-pre-wrap text-fg">{event.body}</p>
              )}
              <p className="mt-0.5 text-xs text-fg-tertiary">
                {event.author_name ?? 'Someone'} ·{' '}
                <time dateTime={event.created_at}>{formatEventTime(event.created_at)}</time>
                {event.client_visible && (
                  <>
                    {' · '}
                    <span className="text-primary">Visible to client</span>
                  </>
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
```

- [ ] **Step 5: Write the record page (field cards come in Task 12)**

```tsx
// apps/internal_app/src/app/(app)/eb3/[id]/page.tsx
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Plane } from 'lucide-react'
import { getEb3Case, getLatestBulletin } from '@/actions/eb3'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { PageHeader } from '@/components/layout/PageHeader'
import { Eb3CaseMenu } from '@/components/eb3/Eb3CaseMenu'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { Eb3StageMenu } from '@/components/eb3/Eb3StageMenu'
import { Eb3Timeline } from '@/components/eb3/Eb3Timeline'
import { PdBadge } from '@/components/eb3/PdBadge'
import { clientName } from '@/lib/eb3/list'
import { checkPriorityDate, describePd } from '@/lib/eb3/priority-date'
import { CATEGORY_LABELS, PATH_LABELS } from '@/lib/eb3/stages'

export const dynamic = 'force-dynamic'

export default async function Eb3CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [eb3, bulletin, isAdmin] = await Promise.all([getEb3Case(id), getLatestBulletin(), isCurrentUserAdmin()])
  // A malformed id, a missing row and an RLS-hidden row are the same thing here.
  if (!eb3) notFound()

  const pd = checkPriorityDate({
    priorityDate: eb3.priority_date,
    path: eb3.path,
    category: eb3.visa_category,
    bulletin,
  })

  return (
    <>
      <PageHeader
        icon={Plane}
        title={clientName(eb3.client)}
        breadcrumb={[{ label: 'EB-3', href: '/eb3' }]}
        actions={
          <>
            <Eb3StageMenu caseId={eb3.id} path={eb3.path} stage={eb3.stage} />
            <Eb3CaseMenu caseId={eb3.id} path={eb3.path} stage={eb3.stage} isAdmin={isAdmin} />
          </>
        }
      />
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-fg-secondary">
          <Eb3StageChip stage={eb3.stage} />
          <span>
            {PATH_LABELS[eb3.path]} · {CATEGORY_LABELS[eb3.visa_category]}
          </span>
          {eb3.client && (
            <Link href={`/clients/${eb3.client.id}`} className="text-primary hover:underline">
              Client profile
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-background px-4 py-3 text-sm">
          <PdBadge result={pd} />
          <span className="text-fg-secondary">{describePd(pd, eb3.priority_date)}</span>
        </div>

        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-4" data-slot="eb3-sections" />
          <Eb3Timeline caseId={eb3.id} events={eb3.events} />
        </div>
      </div>
    </>
  )
}
```

- [ ] **Step 6: Run the tests to see them pass, then type-check**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/eb3/menus.test.tsx __tests__/components/eb3/timeline.test.tsx`
Expected: PASS (8 tests). If Radix does not open on `keyDown`, use `fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })` instead and ledger the ruling.

Run: `cd apps/internal_app && pnpm exec tsc --noEmit`
Expected: exit 0.

- [ ] **Step 7: Commit**

```bash
git add apps/internal_app/src/components/eb3/Eb3StageMenu.tsx apps/internal_app/src/components/eb3/Eb3CaseMenu.tsx apps/internal_app/src/components/eb3/Eb3Timeline.tsx apps/internal_app/src/components/eb3/Eb3NoteForm.tsx "apps/internal_app/src/app/(app)/eb3/[id]/page.tsx" apps/internal_app/__tests__/components/eb3/menus.test.tsx apps/internal_app/__tests__/components/eb3/timeline.test.tsx
git commit -m "feat(internal_app): EB-3 record page with stage menu and timeline

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Record page — field cards, people, payments

**Files:**
- Create: `apps/internal_app/src/lib/eb3/fields.ts`, `apps/internal_app/src/components/eb3/Eb3FieldCard.tsx`, `apps/internal_app/src/components/eb3/Eb3Dependents.tsx`, `apps/internal_app/src/components/eb3/Eb3Payments.tsx`
- Modify: `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`
- Test: `apps/internal_app/__tests__/components/eb3/sections.test.tsx`

**Interfaces:**
- Consumes: `updateEb3Fields`, `saveEb3Dependent`, `removeEb3Dependent`, `logEb3Payment`, `removeEb3Payment` (Task 5); `balanceDue`, `totalPaid` (Task 2); `PAYMENT_METHODS` (Task 4); `Eb3CaseRow`, `Eb3Dependent`, `Eb3Payment` (Task 5); `formatDate`, `formatCurrency`; `Input`, `Button`.
- Produces: `type Eb3FieldName`, `interface FieldDef`, `DATES_FIELDS`, `EMPLOYER_FIELDS`; `<Eb3FieldCard caseId group title note? fields values />`, `<Eb3Dependents caseId dependents />`, `<Eb3Payments caseId feeTotal payments isAdmin />`.

- [ ] **Step 1: Write the failing test**

```tsx
// apps/internal_app/__tests__/components/eb3/sections.test.tsx
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Eb3FieldCard } from '@/components/eb3/Eb3FieldCard'
import { Eb3Dependents } from '@/components/eb3/Eb3Dependents'
import { Eb3Payments } from '@/components/eb3/Eb3Payments'
import { DATES_FIELDS } from '@/lib/eb3/fields'
import {
  logEb3Payment,
  removeEb3Dependent,
  removeEb3Payment,
  saveEb3Dependent,
  updateEb3Fields,
} from '@/actions/eb3'

jest.mock('@/actions/eb3', () => ({
  updateEb3Fields: jest.fn(),
  saveEb3Dependent: jest.fn(),
  removeEb3Dependent: jest.fn(),
  logEb3Payment: jest.fn(),
  removeEb3Payment: jest.fn(),
}))

const values = {
  priority_date: '2024-03-15', perm_filed_on: null, perm_approved_on: null, i140_receipt: null,
  i140_filed_on: null, i140_approved_on: null, i485_receipt: null, nvc_case_number: null,
  employer_name: null, employer_state: null, job_title: null, wage_amount: null, wage_unit: null,
}

beforeEach(() => jest.clearAllMocks())

describe('Eb3FieldCard', () => {
  it('shows dates as MM/DD/YYYY and blanks as a dash', () => {
    render(<Eb3FieldCard caseId="c1" group="dates" title="Dates and numbers" fields={DATES_FIELDS} values={values} />)
    expect(screen.getByText('03/15/2024')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
  })

  it('saves its group and closes; stays open on an error', async () => {
    ;(updateEb3Fields as jest.Mock).mockResolvedValueOnce({ ok: false, error: 'PERM filed must be a real date.' })
    render(<Eb3FieldCard caseId="c1" group="dates" title="Dates and numbers" fields={DATES_FIELDS} values={values} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('PERM filed must be a real date.')
    ;(updateEb3Fields as jest.Mock).mockResolvedValueOnce({ ok: true, value: null })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument())
    expect((updateEb3Fields as jest.Mock).mock.calls[1].slice(0, 2)).toEqual(['c1', 'dates'])
  })
})

describe('Eb3Dependents', () => {
  const people = [{ id: 'd1', full_name: 'Mai', relation: 'spouse' as const, date_of_birth: '1990-01-02', client_id: null }]

  it('adds a person', async () => {
    ;(saveEb3Dependent as jest.Mock).mockResolvedValue({ ok: true, value: null })
    render(<Eb3Dependents caseId="c1" dependents={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add person' }))
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Bao' } })
    fireEvent.change(screen.getByLabelText('Relation'), { target: { value: 'child' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saveEb3Dependent).toHaveBeenCalled())
    const sent = (saveEb3Dependent as jest.Mock).mock.calls[0][1] as FormData
    expect([sent.get('full_name'), sent.get('relation'), sent.get('dependent_id')]).toEqual(['Bao', 'child', null])
  })

  it('removes a person after confirming', () => {
    ;(removeEb3Dependent as jest.Mock).mockResolvedValue({ ok: true, value: null })
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    render(<Eb3Dependents caseId="c1" dependents={people} />)
    expect(screen.getByText('Spouse · 01/02/1990')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Mai' }))
    expect(removeEb3Dependent).toHaveBeenCalledWith('c1', 'd1')
  })
})

describe('Eb3Payments', () => {
  const payments = [{ id: 'p1', amount: 1500, payment_date: '2026-12-01', method: 'zelle' as const, milestone_label: 'Deposit' }]

  it('shows the balance, or asks for the fee first', () => {
    const { rerender } = render(<Eb3Payments caseId="c1" feeTotal={5000} payments={payments} isAdmin={false} />)
    expect(within(screen.getByTestId('eb3-balance')).getByText('$3,500.00')).toBeInTheDocument()
    rerender(<Eb3Payments caseId="c1" feeTotal={null} payments={payments} isAdmin={false} />)
    expect(screen.getByText('Add the total fee to see the balance.')).toBeInTheDocument()
    rerender(<Eb3Payments caseId="c1" feeTotal={1000} payments={payments} isAdmin={false} />)
    expect(screen.getByText('Overpaid $500.00')).toBeInTheDocument()
  })

  it('lets only admins delete a payment', () => {
    const { rerender } = render(<Eb3Payments caseId="c1" feeTotal={5000} payments={payments} isAdmin={false} />)
    expect(screen.queryByRole('button', { name: /Delete payment/ })).toBeNull()
    rerender(<Eb3Payments caseId="c1" feeTotal={5000} payments={payments} isAdmin />)
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    ;(removeEb3Payment as jest.Mock).mockResolvedValue({ ok: true, value: null })
    fireEvent.click(screen.getByRole('button', { name: 'Delete payment of $1,500.00' }))
    expect(removeEb3Payment).toHaveBeenCalledWith('c1', 'p1')
  })

  it('logs a payment once, even on a double click', async () => {
    let finish: (v: unknown) => void = () => {}
    ;(logEb3Payment as jest.Mock).mockReturnValue(new Promise((resolve) => (finish = resolve)))
    render(<Eb3Payments caseId="c1" feeTotal={5000} payments={[]} isAdmin={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Log payment' }))
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '500' } })
    fireEvent.change(screen.getByLabelText('Date paid'), { target: { value: '2026-12-02' } })
    const save = screen.getByRole('button', { name: 'Save payment' })
    fireEvent.click(save)
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Saving…' }))
    finish({ ok: true, value: null })
    await waitFor(() => expect(screen.queryByLabelText('Amount')).toBeNull())
    expect(logEb3Payment).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/eb3/sections.test.tsx`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement field definitions and the field card**

```ts
// apps/internal_app/src/lib/eb3/fields.ts
export type Eb3FieldName =
  | 'priority_date' | 'perm_filed_on' | 'perm_approved_on' | 'i140_receipt' | 'i140_filed_on'
  | 'i140_approved_on' | 'i485_receipt' | 'nvc_case_number'
  | 'employer_name' | 'employer_state' | 'job_title' | 'wage_amount' | 'wage_unit'

export interface FieldDef {
  name: Eb3FieldName
  label: string
  kind: 'date' | 'text' | 'money' | 'wage_unit'
}

/** Names match the form fields parseFieldGroup('dates') reads. */
export const DATES_FIELDS: FieldDef[] = [
  { name: 'priority_date', label: 'Priority date', kind: 'date' },
  { name: 'perm_filed_on', label: 'PERM filed', kind: 'date' },
  { name: 'perm_approved_on', label: 'PERM approved', kind: 'date' },
  { name: 'i140_receipt', label: 'I-140 receipt', kind: 'text' },
  { name: 'i140_filed_on', label: 'I-140 filed', kind: 'date' },
  { name: 'i140_approved_on', label: 'I-140 approved', kind: 'date' },
  { name: 'i485_receipt', label: 'I-485 receipt', kind: 'text' },
  { name: 'nvc_case_number', label: 'NVC case number', kind: 'text' },
]

/** Names match the form fields parseFieldGroup('employer') reads. */
export const EMPLOYER_FIELDS: FieldDef[] = [
  { name: 'employer_name', label: 'Company', kind: 'text' },
  { name: 'employer_state', label: 'State', kind: 'text' },
  { name: 'job_title', label: 'Position', kind: 'text' },
  { name: 'wage_amount', label: 'Wage', kind: 'money' },
  { name: 'wage_unit', label: 'Wage unit', kind: 'wage_unit' },
]
```

```tsx
// apps/internal_app/src/components/eb3/Eb3FieldCard.tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { updateEb3Fields } from '@/actions/eb3'
import type { Eb3FieldName, FieldDef } from '@/lib/eb3/fields'
import type { Eb3CaseRow } from '@/lib/eb3/types'
import { formatCurrency, formatDate } from '@/lib/utils'

const SELECT =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function show(def: FieldDef, value: string | number | null): React.ReactNode {
  if (value === null || value === '') return <span className="text-fg-tertiary">—</span>
  if (def.kind === 'date') return formatDate(String(value))
  if (def.kind === 'money') return formatCurrency(Number(value))
  if (def.kind === 'wage_unit') return value === 'hour' ? 'per hour' : 'per year'
  return String(value)
}

/** One section of the record page: read view, or a form that saves the whole group. */
export function Eb3FieldCard({
  caseId,
  group,
  title,
  note,
  fields,
  values,
}: {
  caseId: string
  group: 'dates' | 'employer'
  title: string
  note?: string
  fields: FieldDef[]
  values: Pick<Eb3CaseRow, Eb3FieldName>
}) {
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await updateEb3Fields(caseId, group, data)
        if (result.ok) setEditing(false)
        else setError(result.error)
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  return (
    <section aria-label={title} className="rounded-lg border border-line bg-background">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <div>
          <h2 className="text-sm font-medium text-fg">{title}</h2>
          {note && <p className="text-xs text-fg-tertiary">{note}</p>}
        </div>
        {!editing && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            Edit
          </Button>
        )}
      </div>
      {editing ? (
        <form onSubmit={submit} className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((def) => {
              const id = `${group}-${def.name}`
              const value = values[def.name]
              return (
                <div key={def.name} className="space-y-1">
                  <label htmlFor={id} className="text-xs text-fg-secondary">{def.label}</label>
                  {def.kind === 'wage_unit' ? (
                    <select id={id} name={def.name} defaultValue={value === null ? '' : String(value)} className={SELECT}>
                      <option value="">—</option>
                      <option value="hour">per hour</option>
                      <option value="year">per year</option>
                    </select>
                  ) : (
                    <Input
                      id={id}
                      name={def.name}
                      type={def.kind === 'date' ? 'date' : 'text'}
                      inputMode={def.kind === 'money' ? 'decimal' : undefined}
                      defaultValue={value === null ? '' : String(value)}
                    />
                  )}
                </div>
              )
            })}
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </form>
      ) : (
        <dl className="grid gap-x-6 gap-y-2 p-4 text-sm sm:grid-cols-2">
          {fields.map((def) => (
            <div key={def.name} className="flex justify-between gap-3 sm:block">
              <dt className="text-xs text-fg-tertiary">{def.label}</dt>
              <dd className="text-fg">{show(def, values[def.name])}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
```

- [ ] **Step 4: Implement people and payments**

```tsx
// apps/internal_app/src/components/eb3/Eb3Dependents.tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { removeEb3Dependent, saveEb3Dependent } from '@/actions/eb3'
import type { Eb3Dependent } from '@/lib/eb3/types'
import { formatDate } from '@/lib/utils'

const RELATION_LABELS = { spouse: 'Spouse', child: 'Child' } as const
const SELECT =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

export function Eb3Dependents({ caseId, dependents }: { caseId: string; dependents: Eb3Dependent[] }) {
  const [editing, setEditing] = useState<string | null>(null) // dependent id, 'new', or null
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await saveEb3Dependent(caseId, data)
        if (result.ok) setEditing(null)
        else setError(result.error)
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  function remove(person: Eb3Dependent) {
    if (!window.confirm(`Remove ${person.full_name} from this case?`)) return
    setError(null)
    startTransition(async () => {
      try {
        const result = await removeEb3Dependent(caseId, person.id)
        if (!result.ok) setError(result.error)
      } catch {
        setError('Could not remove. Try again.')
      }
    })
  }

  const form = (person?: Eb3Dependent) => (
    <form onSubmit={save} className="space-y-3 p-4">
      {person && <input type="hidden" name="dependent_id" value={person.id} />}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor="dep-name" className="text-xs text-fg-secondary">Full name</label>
          <Input id="dep-name" name="full_name" defaultValue={person?.full_name ?? ''} />
        </div>
        <div className="space-y-1">
          <label htmlFor="dep-relation" className="text-xs text-fg-secondary">Relation</label>
          <select id="dep-relation" name="relation" defaultValue={person?.relation ?? 'spouse'} className={SELECT}>
            <option value="spouse">Spouse</option>
            <option value="child">Child</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="dep-dob" className="text-xs text-fg-secondary">Date of birth</label>
          <Input id="dep-dob" name="date_of_birth" type="date" defaultValue={person?.date_of_birth ?? ''} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  )

  return (
    <section aria-label="People coming along" className="rounded-lg border border-line bg-background">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">People coming along</h2>
        {editing === null && (
          <Button variant="ghost" size="sm" onClick={() => setEditing('new')}>
            Add person
          </Button>
        )}
      </div>
      {error && <p role="alert" className="px-4 pt-3 text-sm text-red-600">{error}</p>}
      {editing === 'new' && form()}
      {dependents.length === 0 && editing !== 'new' ? (
        <p className="px-4 py-4 text-sm text-fg-tertiary">No spouse or children on this case.</p>
      ) : (
        <ul className="divide-y divide-line-light">
          {dependents.map((person) =>
            editing === person.id ? (
              <li key={person.id}>{form(person)}</li>
            ) : (
              <li key={person.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                <div>
                  <p className="text-fg">{person.full_name}</p>
                  <p className="text-xs text-fg-tertiary">
                    {RELATION_LABELS[person.relation]}
                    {person.date_of_birth ? ` · ${formatDate(person.date_of_birth)}` : ''}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="xs" onClick={() => setEditing(person.id)} aria-label={`Edit ${person.full_name}`}>
                    Edit
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => remove(person)} disabled={pending} aria-label={`Remove ${person.full_name}`}>
                    Remove
                  </Button>
                </div>
              </li>
            )
          )}
        </ul>
      )}
    </section>
  )
}
```

```tsx
// apps/internal_app/src/components/eb3/Eb3Payments.tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { logEb3Payment, removeEb3Payment, updateEb3Fields } from '@/actions/eb3'
import { balanceDue, totalPaid } from '@/lib/eb3/balance'
import type { Eb3Payment } from '@/lib/eb3/types'
import { PAYMENT_METHODS } from '@/lib/eb3/validation'
import { formatCurrency, formatDate } from '@/lib/utils'

const METHOD_LABELS = { cash: 'Cash', check: 'Check', card: 'Card', zelle: 'Zelle' } as const
const SELECT =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

/** Staff log payments; only admins delete one (policy of 016). To correct, delete and log again. */
export function Eb3Payments({
  caseId,
  feeTotal,
  payments,
  isAdmin,
}: {
  caseId: string
  feeTotal: number | null
  payments: Eb3Payment[]
  isAdmin: boolean
}) {
  const [mode, setMode] = useState<'idle' | 'fee' | 'log'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const due = balanceDue(feeTotal, payments)

  function run(task: () => Promise<{ ok: boolean; error?: string }>, onOk: () => void) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await task()
        if (result.ok) onOk()
        else setError(result.error ?? 'Could not save. Try again.')
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  function saveFee(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    run(() => updateEb3Fields(caseId, 'fees', data), () => setMode('idle'))
  }

  function logPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    run(() => logEb3Payment(caseId, data), () => setMode('idle'))
  }

  function remove(payment: Eb3Payment) {
    if (!window.confirm(`Delete the payment of ${formatCurrency(payment.amount)}? This cannot be undone.`)) return
    run(() => removeEb3Payment(caseId, payment.id), () => {})
  }

  return (
    <section aria-label="Fees and payments" className="rounded-lg border border-line bg-background">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">Fees and payments</h2>
        {mode === 'idle' && (
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => setMode('fee')}>
              Edit fee
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setMode('log')}>
              Log payment
            </Button>
          </div>
        )}
      </div>

      <dl className="grid grid-cols-3 gap-3 p-4 text-sm">
        <div>
          <dt className="text-xs text-fg-tertiary">Total fee</dt>
          <dd className="text-fg tabular-nums">{feeTotal === null ? '—' : formatCurrency(feeTotal)}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-tertiary">Paid</dt>
          <dd className="text-fg tabular-nums">{formatCurrency(totalPaid(payments))}</dd>
        </div>
        <div data-testid="eb3-balance">
          <dt className="text-xs text-fg-tertiary">Balance</dt>
          <dd className="text-fg tabular-nums">
            {due === null
              ? <span className="text-fg-tertiary">Add the total fee to see the balance.</span>
              : due < 0
                ? `Overpaid ${formatCurrency(-due)}`
                : formatCurrency(due)}
          </dd>
        </div>
      </dl>

      {error && <p role="alert" className="px-4 pb-3 text-sm text-red-600">{error}</p>}

      {mode === 'fee' && (
        <form onSubmit={saveFee} className="flex items-end gap-2 border-t border-line p-4">
          <div className="flex-1 space-y-1">
            <label htmlFor="eb3-fee" className="text-xs text-fg-secondary">Total fee</label>
            <Input id="eb3-fee" name="fee_total" inputMode="decimal" defaultValue={feeTotal ?? ''} />
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setMode('idle')} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? 'Saving…' : 'Save fee'}
          </Button>
        </form>
      )}

      {mode === 'log' && (
        <form onSubmit={logPayment} className="space-y-3 border-t border-line p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="eb3-pay-amount" className="text-xs text-fg-secondary">Amount</label>
              <Input id="eb3-pay-amount" name="amount" inputMode="decimal" />
            </div>
            <div className="space-y-1">
              <label htmlFor="eb3-pay-date" className="text-xs text-fg-secondary">Date paid</label>
              <Input id="eb3-pay-date" name="payment_date" type="date" />
            </div>
            <div className="space-y-1">
              <label htmlFor="eb3-pay-method" className="text-xs text-fg-secondary">Method</label>
              <select id="eb3-pay-method" name="method" defaultValue="zelle" className={SELECT}>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>{METHOD_LABELS[method]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="eb3-pay-label" className="text-xs text-fg-secondary">For (optional)</label>
              <Input id="eb3-pay-label" name="milestone_label" placeholder="Deposit, PERM filing…" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setMode('idle')} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? 'Saving…' : 'Save payment'}
            </Button>
          </div>
        </form>
      )}

      {payments.length > 0 && (
        <ul className="divide-y divide-line-light border-t border-line">
          {payments.map((payment) => (
            <li key={payment.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
              <div>
                <p className="text-fg tabular-nums">{formatCurrency(payment.amount)}</p>
                <p className="text-xs text-fg-tertiary">
                  {formatDate(payment.payment_date)} · {METHOD_LABELS[payment.method]}
                  {payment.milestone_label ? ` · ${payment.milestone_label}` : ''}
                </p>
              </div>
              {isAdmin && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => remove(payment)}
                  disabled={pending}
                  aria-label={`Delete payment of ${formatCurrency(payment.amount)}`}
                >
                  Delete
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
```

- [ ] **Step 5: Put the sections on the record page**

In `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`:
- add imports:

```ts
import { Eb3Dependents } from '@/components/eb3/Eb3Dependents'
import { Eb3FieldCard } from '@/components/eb3/Eb3FieldCard'
import { Eb3Payments } from '@/components/eb3/Eb3Payments'
import { DATES_FIELDS, EMPLOYER_FIELDS } from '@/lib/eb3/fields'
```
- replace `<div className="space-y-4" data-slot="eb3-sections" />` with

```tsx
          <div className="space-y-4">
            <Eb3FieldCard caseId={eb3.id} group="dates" title="Dates and numbers" fields={DATES_FIELDS} values={eb3} />
            <Eb3FieldCard
              caseId={eb3.id}
              group="employer"
              title="Employer and job"
              note="The client will be able to see this."
              fields={EMPLOYER_FIELDS}
              values={eb3}
            />
            <Eb3Dependents caseId={eb3.id} dependents={eb3.dependents} />
            <Eb3Payments caseId={eb3.id} feeTotal={eb3.fee_total} payments={eb3.payments} isAdmin={isAdmin} />
          </div>
```

- [ ] **Step 6: Run the test to see it pass, then type-check**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/eb3/sections.test.tsx`
Expected: PASS (7 tests).

Run: `cd apps/internal_app && pnpm exec tsc --noEmit`
Expected: exit 0.

- [ ] **Step 7: Commit**

```bash
git add apps/internal_app/src/lib/eb3/fields.ts apps/internal_app/src/components/eb3/Eb3FieldCard.tsx apps/internal_app/src/components/eb3/Eb3Dependents.tsx apps/internal_app/src/components/eb3/Eb3Payments.tsx "apps/internal_app/src/app/(app)/eb3/[id]/page.tsx" apps/internal_app/__tests__/components/eb3/sections.test.tsx
git commit -m "feat(internal_app): EB-3 record sections for dates, employer, people and payments

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: Apply migration 021 and verify access (OWNER GATE)

This task changes the production database. Stop and ask the owner before Step 2.

- [ ] **Step 1: Check what is on prod first (read-only)**

Through the Supabase MCP `execute_sql` (or the owner in the SQL editor):

```sql
SELECT
  (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'eb3_%') AS eb3_tables,
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'eb3_case_id') AS payments_col,
  (SELECT count(*) FROM public.visa_bulletins WHERE status = 'published') AS published_bulletins,
  (SELECT count(*) FROM pg_proc WHERE proname IN ('is_staff_or_admin', 'is_admin')) AS role_helpers;
```
Expected: `eb3_tables 0, payments_col 0, published_bulletins ≥ 1, role_helpers 2`. If `published_bulletins` is 0 the badge will read "No bulletin" everywhere; tell the owner, it does not block.

- [ ] **Step 2: Apply 021 (owner's yes required)**

Either MCP `apply_migration` with name `021_eb3_cases` and the file body (only if the owner says yes), or copy it for the SQL editor:

```bash
LC_ALL=en_US.UTF-8 pbcopy < "apps/internal_app/supabase/migrations/021_eb3_cases.sql"
```
Expected: owner reports "Success. No rows returned".

- [ ] **Step 3: Run the 4-role matrix (leaves nothing behind: it ends by raising)**

```sql
DO $$
DECLARE
  r text := '';
  n int;
  cid uuid;
  admin_id uuid := (SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1);
  staff_id uuid := (SELECT id FROM public.profiles WHERE role = 'staff' LIMIT 1);
  enduser_id uuid := (SELECT id FROM public.profiles WHERE role NOT IN ('admin', 'staff') LIMIT 1);
  some_client uuid := (SELECT id FROM public.clients LIMIT 1);
BEGIN
  -- staff
  PERFORM set_config('request.jwt.claims', json_build_object('sub', staff_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.eb3_cases (client_id) VALUES (some_client) RETURNING id INTO cid;
  r := r || 'staff insert ok; ';
  SELECT count(*) INTO n FROM public.eb3_events WHERE eb3_case_id = cid;
  r := r || format('events after insert %s; ', n);
  UPDATE public.eb3_cases SET stage = 'contract' WHERE id = cid;
  SELECT count(*) INTO n FROM public.eb3_events WHERE eb3_case_id = cid;
  r := r || format('events after stage change %s; ', n);
  BEGIN
    UPDATE public.eb3_cases SET stage = 'i485_filed' WHERE id = cid;
    r := r || 'WRONG wrong-path stage accepted; ';
  EXCEPTION WHEN check_violation THEN r := r || 'wrong-path stage refused; ';
  END;
  BEGIN
    UPDATE public.eb3_events SET client_visible = true WHERE eb3_case_id = cid;
    r := r || 'WRONG staff edited timeline; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'timeline edit refused; ';
  END;
  INSERT INTO public.payments (eb3_case_id, amount, payment_date, method) VALUES (cid, 1, current_date, 'cash');
  r := r || 'staff payment ok; ';
  DELETE FROM public.eb3_cases WHERE id = cid;
  GET DIAGNOSTICS n = ROW_COUNT;
  r := r || format('staff delete rows %s; ', n);
  -- N400 end-user
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', enduser_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.eb3_cases;
  r := r || format('end-user sees %s cases; ', n);
  BEGIN
    INSERT INTO public.eb3_cases (client_id) VALUES (some_client);
    r := r || 'WRONG end-user inserted; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'end-user insert refused; ';
  END;
  -- anon
  RESET ROLE;
  SET LOCAL ROLE anon;
  BEGIN
    SELECT count(*) INTO n FROM public.eb3_dependents;
    r := r || 'WRONG anon read; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'anon read refused; ';
  END;
  -- admin
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  DELETE FROM public.eb3_cases WHERE id = cid;
  GET DIAGNOSTICS n = ROW_COUNT;
  r := r || format('admin delete rows %s; ', n);
  SELECT count(*) INTO n FROM public.eb3_events WHERE eb3_case_id = cid;
  r := r || format('events left %s; ', n);
  SELECT count(*) INTO n FROM public.payments WHERE eb3_case_id IS NULL AND amount = 1 AND payment_date = current_date;
  r := r || format('payments kept %s', n);
  RESET ROLE;
  RAISE EXCEPTION 'MATRIX: %', r;
END $$;
```
Expected: the statement fails on purpose with
`MATRIX: staff insert ok; events after insert 1; events after stage change 2; wrong-path stage refused; timeline edit refused; staff payment ok; staff delete rows 0; end-user sees 0 cases; end-user insert refused; anon read refused; admin delete rows 1; events left 0; payments kept ≥1`.
Any `WRONG` → stop, fix the migration in a new migration file, report to the owner.

- [ ] **Step 4: Advisors**

Run MCP `get_advisors` (security, then performance). Expected: no new ERROR/WARN naming `eb3_` objects (unindexed FK or RLS warnings would name them).

- [ ] **Step 5: Ledger the result** (no commit: nothing in the repo changed).

---

### Task 14: Gates, browser pass, ROADMAP

**Files:**
- Modify: `docs/ROADMAP.md` (tick Part 2), `docs/superpowers/specs/2026-12-03-internal-app-eb3-design.md` (§3 language line, if not yet amended)

- [ ] **Step 1: Run every gate, one at a time**

Run: `cd apps/internal_app && pnpm exec tsc --noEmit` → Expected: exit 0.
Run: `cd apps/internal_app && pnpm exec jest` → Expected: all suites pass (previous count + the new EB-3 tests).
Run: `cd apps/internal_app && pnpm exec eslint` → Expected: ≤ 81 problems, none in `src/**/eb3*` or `src/components/eb3/*`.
Run: `cd apps/internal_app && pnpm exec next build` → Expected: success; routes `/eb3`, `/eb3/new`, `/eb3/[id]` listed as dynamic.

- [ ] **Step 2: Browser pass (owner signed in, after Task 13)**

Start the dev server with preview_start (`internal_app` in `.claude/launch.json`), sign-in by the owner. Check, with screenshots:
1. Sidebar shows EB-3 under Records.
2. `/eb3` empty state → New EB-3 case → pick a test client → Create → lands on the record page, Timeline shows "Opened at Screening".
3. Change stage via the menu → chip and Timeline update.
4. Kanban (`?view=kanban`): drag the card to another column → stays after reload; switch to the US path board.
5. Move to Adjustment while at Screening works; at NVC the item is disabled.
6. Edit Dates (priority date) → bulletin line shows Current/Waiting with month and chart.
7. Employer card, add a person, edit fee, log a payment → balance correct.
8. Add a note with "Visible to client".
9. 375px width: record page stacks; Kanban scrolls sideways.
10. Delete the test case as admin → back on `/eb3`; the test payment is still in `payments` (`eb3_case_id` null) — delete it with MCP `execute_sql` only if the owner says so.

- [ ] **Step 3: Tick the ROADMAP and commit**

In `docs/ROADMAP.md`, in the "Internal App UI refresh (Twenty style, 5 phần)" subsection, change the Part 2 line's `[ ]` to `[x]` and append ` — shipped <date>, migration 021`.

```bash
git add docs/ROADMAP.md
git commit -m "docs: tick internal app EB-3 section (part 2/5) in ROADMAP

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 4: Final whole-branch review, then ask the owner about merge/push** (superpowers:finishing-a-development-branch). Never push without the owner's yes.
