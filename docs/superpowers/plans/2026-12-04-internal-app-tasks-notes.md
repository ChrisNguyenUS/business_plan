# Internal App Part 4: Tasks + Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Personal tasks with due dates on Cases, Clients, EB-3 cases and the Dashboard, a bell reminder on the due day, and a dated notes timeline on Cases and Clients.

**Architecture:** Migration 024 adds `tasks` (owner-only) and `record_notes` (staff read/write, admin delete) with nullable real FKs, plus a `SECURITY DEFINER` function `notify_due_tasks()` that the app layout calls on each load. Pure rules (`lib/tasks`, `lib/notes`) validate and group; a db layer shapes Supabase calls and counts rows; `'use server'` actions return `Result`; client panels (`TasksPanel`, `MyTasks`, `NotesPanel`) render on the detail pages and the Dashboard.

**Tech Stack:** Next.js 16.4.5 App Router, React 19, Tailwind 4, Radix (`radix-ui`), Lucide, Supabase (Postgres + RLS), Jest 29 (jsdom) + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-internal-app-tasks-notes-design.md`

## Global Constraints

- All commands run from `apps/internal_app` unless a step says otherwise. Gates run separately, never chained with `&&`: `pnpm exec tsc --noEmit`, `pnpm exec jest`, `pnpm exec eslint`, `pnpm exec next build`.
- ESLint stays at or under the 79-problem baseline: no new `any`, no unused imports, no setState inside an effect.
- One migration: `supabase/migrations/024_tasks_notes.sql`. The owner runs it in the Supabase SQL editor; never apply it with the MCP tool. New tables: `REVOKE ALL … FROM anon, PUBLIC, authenticated` first, then grant back only what the policies use. `SECURITY DEFINER` functions: `SET search_path = ''` and `REVOKE ALL ON FUNCTION … FROM PUBLIC, anon`.
- "Today" is the Texas day: `America/Chicago`, in SQL and in TypeScript.
- Tasks are personal: every read/write is limited to `owner_id = auth.uid()`; admins do not see other people's tasks.
- No new dependency. Never run `shadcn init`. UI copy is English.
- `'use server'` files export only async functions; rules, types and formatting live in `src/lib/tasks/` and `src/lib/notes/`.
- Before editing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` (AGENTS.md).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `claude/internal-app-tasks-notes` in the root checkout.

## Review Focus

1. A task due "today" must count as today in Texas, not UTC: at 8 pm Central on Dec 4 (02:00 UTC Dec 5) a task due Dec 5 is "Upcoming", not "Today". Pinned in Task 2 (`todayInTexas` evening case).
2. Moving a task's due date later must re-arm the reminder; finishing a task must stop it. Pinned in Task 1 (function body checks `notified_on < due_on` and `done_at IS NULL`).
3. A staff member must never see, edit or tick another person's task, and a signed-in N400 client must get nothing from either table or the function. Pinned in Task 1 (policies all carry `owner_id = (SELECT auth.uid())` / `is_staff_or_admin()`) and checked live in Task 10's 4-role matrix.
4. Ticking done then the save failing must put the box back and say why; a deleted task must come back if the delete fails. Pinned in Task 6.
5. New FKs from `tasks`/`record_notes` to `cases`, `clients`, `eb3_cases` must not make existing embeds ambiguous (PostgREST). Tables have a uuid primary key, so they are not join tables; checked in Task 10 by loading the existing list and detail pages.

---

### Task 1: Migration 024

**Files:**
- Create: `supabase/migrations/024_tasks_notes.sql`
- Test: `__tests__/lib/tasks/migration.test.ts`

**Interfaces:**
- Consumes: existing `public.is_staff_or_admin()`, `public.is_admin()`, `public.profiles`, `public.cases`, `public.clients`, `public.eb3_cases`, `public.notifications (staff_id, type, message, entity_id)`.
- Produces: tables `public.tasks`, `public.record_notes`; function `public.notify_due_tasks() RETURNS integer`; FK names `tasks_case_id_fkey`, `tasks_client_id_fkey`, `tasks_eb3_case_id_fkey`, `record_notes_author_id_fkey` (used by embeds in Task 4).

- [ ] **Step 1: Write the failing test**

`__tests__/lib/tasks/migration.test.ts`:

```ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/024_tasks_notes.sql'), 'utf8')
const policies = sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []
const fn = /CREATE FUNCTION public\.notify_due_tasks\(\)[\s\S]*?\$\$;/.exec(sql)?.[0] ?? ''

describe('migration 024', () => {
  it('takes every default right back before granting', () => {
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.tasks, public\.record_notes FROM anon, PUBLIC, authenticated;/)
    expect(sql).not.toMatch(/GRANT ALL/i)
    expect(sql).not.toMatch(/TRUNCATE/i)
  })

  it('lets only title, due date and done be edited on a task, and never a note', () => {
    expect(sql).toMatch(/GRANT UPDATE \(title, due_on, done_at\) ON TABLE public\.tasks TO authenticated;/)
    expect(sql).not.toMatch(/GRANT[^;]*UPDATE[^;]*public\.record_notes/)
    expect(policies.some((p) => /ON public\.record_notes\s+FOR UPDATE/.test(p))).toBe(false)
  })

  it('links a task to at most one record and a note to exactly one', () => {
    expect(sql).toMatch(/CONSTRAINT tasks_one_record CHECK \(num_nonnulls\(case_id, client_id, eb3_case_id\) <= 1\)/)
    expect(sql).toMatch(/CONSTRAINT record_notes_one_record CHECK \(num_nonnulls\(case_id, client_id\) = 1\)/)
  })

  it('keeps tasks to their owner and notes to staff, deletes to admins', () => {
    const taskPolicies = policies.filter((p) => /ON public\.tasks/.test(p))
    expect(taskPolicies).toHaveLength(4)
    for (const p of taskPolicies) {
      expect(p).toMatch(/TO authenticated/)
      expect(p).toMatch(/public\.is_staff_or_admin\(\)/)
      expect(p).toMatch(/owner_id = \(SELECT auth\.uid\(\)\)/)
    }
    const notePolicies = policies.filter((p) => /ON public\.record_notes/.test(p))
    expect(notePolicies).toHaveLength(3)
    for (const p of notePolicies) expect(p).toMatch(/public\.is_staff_or_admin\(\)/)
    expect(notePolicies.find((p) => /FOR DELETE/.test(p))).toMatch(/public\.is_admin\(\)/)
    expect(notePolicies.find((p) => /FOR INSERT/.test(p))).toMatch(/author_id = \(SELECT auth\.uid\(\)\)/)
  })

  it('reminds only the caller, only open tasks due by today in Texas, once per due date', () => {
    expect(fn).toMatch(/SECURITY DEFINER/)
    expect(fn).toMatch(/SET search_path = ''/)
    expect(fn).toMatch(/IF NOT \(SELECT public\.is_staff_or_admin\(\)\) THEN\s+RETURN 0;/)
    expect(fn).toMatch(/AT TIME ZONE 'America\/Chicago'/)
    expect(fn).toMatch(/t\.owner_id = \(SELECT auth\.uid\(\)\)/)
    expect(fn).toMatch(/t\.done_at IS NULL/)
    expect(fn).toMatch(/t\.due_on <= today/)
    expect(fn).toMatch(/t\.notified_on IS NULL OR t\.notified_on < t\.due_on/)
    expect(fn).toMatch(/'task_due'/)
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.notify_due_tasks\(\) FROM PUBLIC, anon;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.notify_due_tasks\(\) TO authenticated;/)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/lib/tasks/migration.test.ts`
Expected: FAIL — "ENOENT: no such file or directory … 024_tasks_notes.sql".

- [ ] **Step 3: Write the migration**

`supabase/migrations/024_tasks_notes.sql`:

```sql
-- 024_tasks_notes.sql
--
-- Part 4 of the internal app redesign (spec 2026-12-04-internal-app-tasks-notes-design.md):
--   tasks        : personal to-dos, optionally on one Case / Client / EB-3 case; only the owner sees them
--   record_notes : dated notes on a Case or Client (EB-3 notes stay in eb3_events)
--   notify_due_tasks() : called by the app layout; one bell row per task per due date
--
-- Supabase default privileges give `authenticated` ALL on new tables, and N400
-- end-users are `authenticated` too, so every right is revoked first and only
-- what the policies use is granted back.

BEGIN;

CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CONSTRAINT tasks_title_length CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  due_on date,
  done_at timestamptz,
  case_id uuid CONSTRAINT tasks_case_id_fkey REFERENCES public.cases(id) ON DELETE CASCADE,
  client_id uuid CONSTRAINT tasks_client_id_fkey REFERENCES public.clients(id) ON DELETE CASCADE,
  eb3_case_id uuid CONSTRAINT tasks_eb3_case_id_fkey REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  notified_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tasks_one_record CHECK (num_nonnulls(case_id, client_id, eb3_case_id) <= 1)
);
CREATE INDEX tasks_owner_open_idx ON public.tasks (owner_id, done_at, due_on);
CREATE INDEX tasks_case_id_idx ON public.tasks (case_id);
CREATE INDEX tasks_client_id_idx ON public.tasks (client_id);
CREATE INDEX tasks_eb3_case_id_idx ON public.tasks (eb3_case_id);

CREATE TABLE public.record_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid DEFAULT auth.uid() CONSTRAINT record_notes_author_id_fkey REFERENCES public.profiles(id) ON DELETE SET NULL,
  body text NOT NULL CONSTRAINT record_notes_body_length CHECK (char_length(btrim(body)) BETWEEN 1 AND 5000),
  case_id uuid REFERENCES public.cases(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.clients(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT record_notes_one_record CHECK (num_nonnulls(case_id, client_id) = 1)
);
CREATE INDEX record_notes_case_idx ON public.record_notes (case_id, created_at);
CREATE INDEX record_notes_client_idx ON public.record_notes (client_id, created_at);
CREATE INDEX record_notes_author_idx ON public.record_notes (author_id);

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.record_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tasks, public.record_notes FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.tasks TO authenticated;
GRANT UPDATE (title, due_on, done_at) ON TABLE public.tasks TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.record_notes TO authenticated;

CREATE POLICY "tasks own read" ON public.tasks
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND owner_id = (SELECT auth.uid()));
CREATE POLICY "tasks own insert" ON public.tasks
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND owner_id = (SELECT auth.uid()));
CREATE POLICY "tasks own update" ON public.tasks
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND owner_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND owner_id = (SELECT auth.uid()));
CREATE POLICY "tasks own delete" ON public.tasks
  FOR DELETE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND owner_id = (SELECT auth.uid()));

CREATE POLICY "record_notes staff read" ON public.record_notes
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "record_notes staff insert" ON public.record_notes
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND author_id = (SELECT auth.uid()));
CREATE POLICY "record_notes admin delete" ON public.record_notes
  FOR DELETE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND (SELECT public.is_admin()));

-- SECURITY DEFINER: staff may not insert into notifications directly (016).
-- Touches only the caller's own open tasks; returns how many reminders it made.
CREATE FUNCTION public.notify_due_tasks()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/Chicago')::date;
  created integer;
BEGIN
  IF NOT (SELECT public.is_staff_or_admin()) THEN
    RETURN 0;
  END IF;
  WITH due AS (
    UPDATE public.tasks t
    SET notified_on = today
    WHERE t.owner_id = (SELECT auth.uid())
      AND t.done_at IS NULL
      AND t.due_on IS NOT NULL
      AND t.due_on <= today
      AND (t.notified_on IS NULL OR t.notified_on < t.due_on)
    RETURNING t.id, t.title
  )
  INSERT INTO public.notifications (staff_id, type, message, entity_id)
  SELECT (SELECT auth.uid()), 'task_due', 'Task due: ' || due.title, due.id
  FROM due;
  GET DIAGNOSTICS created = ROW_COUNT;
  RETURN created;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_due_tasks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_due_tasks() TO authenticated;

COMMIT;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/lib/tasks/migration.test.ts`
Expected: PASS — 5 tests.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/024_tasks_notes.sql __tests__/lib/tasks/migration.test.ts
git commit -m "feat(internal_app): migration 024 for personal tasks and record notes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Task and note rules

**Files:**
- Create: `src/lib/tasks/types.ts`, `src/lib/tasks/validation.ts`, `src/lib/tasks/dates.ts`, `src/lib/notes/types.ts`, `src/lib/notes/validation.ts`
- Test: `__tests__/lib/tasks/validation.test.ts`, `__tests__/lib/tasks/dates.test.ts`, `__tests__/lib/notes/validation.test.ts`

**Interfaces:**
- Consumes: `parseDeadline(raw: string): Result<string | null>`, `isUuid(v: unknown): v is string` (`@/lib/jobs/validation`); `Result<T>` (`@/lib/jobs/types`).
- Produces:
  - `src/lib/tasks/types.ts`: `TASK_LINK_KINDS = ['case','client','eb3'] as const`, `TaskLinkKind`, `interface TaskLink { kind: TaskLinkKind; id: string }`, `interface TaskRecord extends TaskLink { label: string }`, `interface TaskRow { id: string; title: string; due_on: string | null; done_at: string | null; record: TaskRecord | null }`, `LINK_COLUMN: Record<TaskLinkKind, 'case_id' | 'client_id' | 'eb3_case_id'>`, `recordHref(link: TaskLink): string`, `TASK_FIELDS = ['title','due_on'] as const`, `TaskField`.
  - `src/lib/tasks/validation.ts`: `parseTaskTitle(raw: unknown): Result<string>`, `parseDueOn(raw: unknown): Result<string | null>`, `parseTaskLink(raw: unknown): Result<TaskLink | null>`, `isTaskField(v: unknown): v is TaskField`.
  - `src/lib/tasks/dates.ts`: `todayInTexas(now: Date): string`, `addDays(day: string, n: number): string`, `dueTone(due: string | null, today: string): 'overdue' | 'today' | null`, `sortTasks<T extends Dated>(tasks: T[]): T[]`, `groupTasks<T extends Dated>(tasks: T[], today: string): TaskGroups<T>`, `type Dated = { due_on: string | null; done_at: string | null }`, `interface TaskGroups<T> { overdue: T[]; today: T[]; upcoming: T[]; noDate: T[] }`.
  - `src/lib/notes/types.ts`: `NOTE_RECORD_KINDS = ['case','client'] as const`, `NoteRecordKind`, `interface NoteRecord { kind: NoteRecordKind; id: string }`, `interface NoteRow { id: string; body: string; created_at: string; author_name: string | null }`, `NOTE_COLUMN: Record<NoteRecordKind, 'case_id' | 'client_id'>`, `formatNoteTime(iso: string): string`.
  - `src/lib/notes/validation.ts`: `parseNoteBody(raw: unknown): Result<string>`, `parseNoteRecord(raw: unknown): Result<NoteRecord>`.

- [ ] **Step 1: Write the failing tests**

`__tests__/lib/tasks/validation.test.ts`:

```ts
import { isTaskField, parseDueOn, parseTaskLink, parseTaskTitle } from '@/lib/tasks/validation'
import { recordHref } from '@/lib/tasks/types'

const ID = '11111111-1111-4111-8111-111111111111'

it('trims the title and limits it to 200 characters', () => {
  expect(parseTaskTitle('  Call client  ')).toEqual({ ok: true, value: 'Call client' })
  expect(parseTaskTitle('   ')).toEqual({ ok: false, error: 'Title is required.' })
  expect(parseTaskTitle(42)).toEqual({ ok: false, error: 'Title is required.' })
  expect(parseTaskTitle('x'.repeat(201))).toEqual({ ok: false, error: 'Title is too long (at most 200 characters).' })
  expect(parseTaskTitle('ạ'.repeat(200))).toEqual({ ok: true, value: 'ạ'.repeat(200) })
})

it('accepts a blank or real due date', () => {
  expect(parseDueOn('')).toEqual({ ok: true, value: null })
  expect(parseDueOn(null)).toEqual({ ok: true, value: null })
  expect(parseDueOn('2026-12-05')).toEqual({ ok: true, value: '2026-12-05' })
  expect(parseDueOn('2026-02-30')).toEqual({ ok: false, error: 'Due date must be a real date (YYYY-MM-DD).' })
})

it('accepts no link or one known record', () => {
  expect(parseTaskLink(null)).toEqual({ ok: true, value: null })
  expect(parseTaskLink(undefined)).toEqual({ ok: true, value: null })
  expect(parseTaskLink({ kind: 'eb3', id: ID })).toEqual({ ok: true, value: { kind: 'eb3', id: ID } })
  expect(parseTaskLink({ kind: 'lead', id: ID })).toEqual({ ok: false, error: 'Unknown record.' })
  expect(parseTaskLink({ kind: 'case', id: 'x' })).toEqual({ ok: false, error: 'Unknown record.' })
})

it('knows the editable fields and record pages', () => {
  expect(isTaskField('title')).toBe(true)
  expect(isTaskField('owner_id')).toBe(false)
  expect(recordHref({ kind: 'case', id: ID })).toBe(`/cases/${ID}`)
  expect(recordHref({ kind: 'client', id: ID })).toBe(`/clients/${ID}`)
  expect(recordHref({ kind: 'eb3', id: ID })).toBe(`/eb3/${ID}`)
})
```

`__tests__/lib/tasks/dates.test.ts`:

```ts
import { addDays, dueTone, groupTasks, sortTasks, todayInTexas } from '@/lib/tasks/dates'

it('uses the Texas day, not the UTC day', () => {
  // 8 pm Central on Dec 4 is already Dec 5 in UTC.
  expect(todayInTexas(new Date('2026-12-05T02:00:00Z'))).toBe('2026-12-04')
  expect(todayInTexas(new Date('2026-12-05T06:30:00Z'))).toBe('2026-12-05')
  // Summer (CDT, UTC-5).
  expect(todayInTexas(new Date('2026-07-01T04:59:00Z'))).toBe('2026-06-30')
})

it('adds days across months and years', () => {
  expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
})

it('tints overdue and today', () => {
  expect(dueTone('2026-12-03', '2026-12-04')).toBe('overdue')
  expect(dueTone('2026-12-04', '2026-12-04')).toBe('today')
  expect(dueTone('2026-12-05', '2026-12-04')).toBeNull()
  expect(dueTone(null, '2026-12-04')).toBeNull()
})

const t = (id: string, due_on: string | null, done_at: string | null = null) => ({ id, due_on, done_at })

it('groups open tasks into overdue, today, the next 7 days and no date', () => {
  const tasks = [
    t('late', '2026-12-03'),
    t('now', '2026-12-04'),
    t('soon', '2026-12-11'),
    t('far', '2026-12-12'),
    t('none', null),
    t('finished', '2026-12-01', '2026-12-02T10:00:00Z'),
  ]
  const groups = groupTasks(tasks, '2026-12-04')
  expect(groups.overdue.map((x) => x.id)).toEqual(['late'])
  expect(groups.today.map((x) => x.id)).toEqual(['now'])
  expect(groups.upcoming.map((x) => x.id)).toEqual(['soon'])
  expect(groups.noDate.map((x) => x.id)).toEqual(['none'])
})

it('sorts open by due date (no date last), then done', () => {
  const sorted = sortTasks([t('none', null), t('done', '2026-12-01', 'x'), t('b', '2026-12-09'), t('a', '2026-12-02')])
  expect(sorted.map((x) => x.id)).toEqual(['a', 'b', 'none', 'done'])
})
```

`__tests__/lib/notes/validation.test.ts`:

```ts
import { parseNoteBody, parseNoteRecord } from '@/lib/notes/validation'
import { formatNoteTime } from '@/lib/notes/types'

const ID = '11111111-1111-4111-8111-111111111111'

it('trims the note and limits it to 5000 characters', () => {
  expect(parseNoteBody('  Called, left voicemail \n')).toEqual({ ok: true, value: 'Called, left voicemail' })
  expect(parseNoteBody('  ')).toEqual({ ok: false, error: 'Write something first.' })
  expect(parseNoteBody(undefined)).toEqual({ ok: false, error: 'Write something first.' })
  expect(parseNoteBody('x'.repeat(5001))).toEqual({ ok: false, error: 'Note is too long (at most 5000 characters).' })
})

it('accepts a case or client only', () => {
  expect(parseNoteRecord({ kind: 'client', id: ID })).toEqual({ ok: true, value: { kind: 'client', id: ID } })
  expect(parseNoteRecord({ kind: 'eb3', id: ID })).toEqual({ ok: false, error: 'Unknown record.' })
  expect(parseNoteRecord(null)).toEqual({ ok: false, error: 'Unknown record.' })
})

it('shows note times in Texas time', () => {
  expect(formatNoteTime('2026-12-05T02:05:00Z')).toBe('Dec 4, 2026, 8:05 PM')
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec jest __tests__/lib/tasks/validation.test.ts __tests__/lib/tasks/dates.test.ts __tests__/lib/notes`
Expected: FAIL — "Cannot find module '@/lib/tasks/validation'" (and the others).

- [ ] **Step 3: Write the implementation**

`src/lib/tasks/types.ts`:

```ts
// Shapes shared by the task db layer, actions and panels. Pure.

export const TASK_LINK_KINDS = ['case', 'client', 'eb3'] as const
export type TaskLinkKind = (typeof TASK_LINK_KINDS)[number]

export interface TaskLink {
  kind: TaskLinkKind
  id: string
}

export interface TaskRecord extends TaskLink {
  label: string
}

export interface TaskRow {
  id: string
  title: string
  due_on: string | null
  done_at: string | null
  record: TaskRecord | null
}

export const LINK_COLUMN: Record<TaskLinkKind, 'case_id' | 'client_id' | 'eb3_case_id'> = {
  case: 'case_id',
  client: 'client_id',
  eb3: 'eb3_case_id',
}

const LINK_PATH: Record<TaskLinkKind, string> = { case: '/cases', client: '/clients', eb3: '/eb3' }

export function recordHref(link: TaskLink): string {
  return `${LINK_PATH[link.kind]}/${link.id}`
}

export const TASK_FIELDS = ['title', 'due_on'] as const
export type TaskField = (typeof TASK_FIELDS)[number]
```

`src/lib/tasks/validation.ts`:

```ts
import { isUuid, parseDeadline } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { TASK_FIELDS, TASK_LINK_KINDS, type TaskField, type TaskLink } from './types'

// Checked in the browser for an instant message and again in the actions.

export function parseTaskTitle(raw: unknown): Result<string> {
  const title = typeof raw === 'string' ? raw.trim() : ''
  if (title === '') return { ok: false, error: 'Title is required.' }
  // Code points, like Postgres char_length.
  if ([...title].length > 200) return { ok: false, error: 'Title is too long (at most 200 characters).' }
  return { ok: true, value: title }
}

export function parseDueOn(raw: unknown): Result<string | null> {
  const parsed = parseDeadline(typeof raw === 'string' ? raw : '')
  return parsed.ok ? parsed : { ok: false, error: 'Due date must be a real date (YYYY-MM-DD).' }
}

export function parseTaskLink(raw: unknown): Result<TaskLink | null> {
  if (raw === null || raw === undefined) return { ok: true, value: null }
  const link = raw as { kind?: unknown; id?: unknown }
  if (
    typeof link !== 'object' ||
    !(TASK_LINK_KINDS as readonly unknown[]).includes(link.kind) ||
    !isUuid(link.id)
  ) {
    return { ok: false, error: 'Unknown record.' }
  }
  return { ok: true, value: { kind: link.kind as TaskLink['kind'], id: link.id } }
}

export function isTaskField(value: unknown): value is TaskField {
  return typeof value === 'string' && (TASK_FIELDS as readonly string[]).includes(value)
}
```

`src/lib/tasks/dates.ts`:

```ts
// The office is in Texas: "today" is the Central-time day, never the UTC one.

export const TASK_TIME_ZONE = 'America/Chicago'

export type Dated = { due_on: string | null; done_at: string | null }

export interface TaskGroups<T> {
  overdue: T[]
  today: T[]
  upcoming: T[]
  noDate: T[]
}

/** YYYY-MM-DD of `now` in Texas (en-CA formats dates as YYYY-MM-DD). */
export function todayInTexas(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TASK_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

export function dueTone(due: string | null, today: string): 'overdue' | 'today' | null {
  if (!due) return null
  if (due < today) return 'overdue'
  return due === today ? 'today' : null
}

/** Open first by due date (no date last), then done. Stable for equal keys. */
export function sortTasks<T extends Dated>(tasks: T[]): T[] {
  const key = (task: T) => `${task.done_at ? 1 : 0}|${task.due_on ?? '9999-99-99'}`
  return [...tasks].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
}

/** Open tasks only; "upcoming" is the next 7 days. Later dates are not listed. */
export function groupTasks<T extends Dated>(tasks: T[], today: string): TaskGroups<T> {
  const week = addDays(today, 7)
  const groups: TaskGroups<T> = { overdue: [], today: [], upcoming: [], noDate: [] }
  for (const task of sortTasks(tasks)) {
    if (task.done_at) continue
    if (!task.due_on) groups.noDate.push(task)
    else if (task.due_on < today) groups.overdue.push(task)
    else if (task.due_on === today) groups.today.push(task)
    else if (task.due_on <= week) groups.upcoming.push(task)
  }
  return groups
}
```

`src/lib/notes/types.ts`:

```ts
// Shapes shared by the note db layer, actions and panel. Pure.

export const NOTE_RECORD_KINDS = ['case', 'client'] as const
export type NoteRecordKind = (typeof NOTE_RECORD_KINDS)[number]

export interface NoteRecord {
  kind: NoteRecordKind
  id: string
}

export interface NoteRow {
  id: string
  body: string
  created_at: string
  author_name: string | null
}

export const NOTE_COLUMN: Record<NoteRecordKind, 'case_id' | 'client_id'> = { case: 'case_id', client: 'client_id' }

/** Absolute Texas time, like the EB-3 timeline (a relative time would differ between server and browser). */
export function formatNoteTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}
```

`src/lib/notes/validation.ts`:

```ts
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { NOTE_RECORD_KINDS, type NoteRecord } from './types'

export function parseNoteBody(raw: unknown): Result<string> {
  const body = typeof raw === 'string' ? raw.trim() : ''
  if (body === '') return { ok: false, error: 'Write something first.' }
  if ([...body].length > 5000) return { ok: false, error: 'Note is too long (at most 5000 characters).' }
  return { ok: true, value: body }
}

export function parseNoteRecord(raw: unknown): Result<NoteRecord> {
  const record = raw as { kind?: unknown; id?: unknown } | null
  if (
    !record ||
    typeof record !== 'object' ||
    !(NOTE_RECORD_KINDS as readonly unknown[]).includes(record.kind) ||
    !isUuid(record.id)
  ) {
    return { ok: false, error: 'Unknown record.' }
  }
  return { ok: true, value: { kind: record.kind as NoteRecord['kind'], id: record.id } }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/lib/tasks/validation.test.ts __tests__/lib/tasks/dates.test.ts __tests__/lib/notes`
Expected: PASS — validation 4, dates 5, notes 3.

If `formatNoteTime` prints a narrow no-break space before "PM" (newer ICU), change the test to compare `formatNoteTime(...).replace(/\s/g, ' ')` with the same string and ledger a ruling.

- [ ] **Step 5: Commit**

```bash
git add src/lib/tasks src/lib/notes __tests__/lib/tasks/validation.test.ts __tests__/lib/tasks/dates.test.ts __tests__/lib/notes
git commit -m "feat(internal_app): rules, Texas dates and grouping for tasks and notes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Task and note data layer

**Files:**
- Create: `src/lib/tasks/tasks-db.ts`, `src/lib/notes/notes-db.ts`, `src/lib/tasks/reminders.ts`
- Modify: `__tests__/lib/deletion/fake-supabase.ts` (record `lte` calls too)
- Test: `__tests__/lib/tasks/tasks-db.test.ts`, `__tests__/lib/notes/notes-db.test.ts`, `__tests__/lib/tasks/reminders.test.ts`

**Interfaces:**
- Consumes: Task 2 types (`TaskLink`, `TaskRow`, `LINK_COLUMN`, `NoteRecord`, `NoteRow`, `NOTE_COLUMN`); `Result` (`@/lib/jobs/types`).
- Produces:
  - `tasks-db.ts`: `type Db = Pick<SupabaseClient, 'from'>`, `NOT_EDITABLE = 'Task not found or not editable.'`, `listMyOpenTasks(db): Promise<TaskRow[]>`, `listTasksFor(db, link: TaskLink): Promise<TaskRow[]>`, `countDueTasks(db, today: string): Promise<number>`, `insertTask(db, input: { title: string; due_on: string | null; link: TaskLink | null }): Promise<Result<{ id: string }>>`, `updateTaskFields(db, id, patch: { title?: string; due_on?: string | null; done_at?: string | null }): Promise<Result<null>>`, `removeTask(db, id): Promise<Result<null>>`, `taskIdsLinks(db, ids: string[]): Promise<Map<string, TaskLink | null>>`. List functions throw on a database error.
  - `notes-db.ts`: `NOT_DELETABLE = 'Note not found or not deletable.'`, `listNotes(db, record: NoteRecord): Promise<NoteRow[]>` (throws on error), `insertNote(db, record, body: string): Promise<Result<null>>`, `removeNote(db, id): Promise<Result<null>>`.
  - `reminders.ts`: `runDueReminders(db: Pick<SupabaseClient, 'rpc'>): Promise<number>` (never throws).

- [ ] **Step 1: Let the fake record `lte`**

In `__tests__/lib/deletion/fake-supabase.ts`, change the recorded method list:

```ts
      for (const m of ['select', 'eq', 'or', 'in', 'is', 'not', 'lte', 'order', 'limit', 'maybeSingle', 'single']) {
```

- [ ] **Step 2: Write the failing tests**

`__tests__/lib/tasks/tasks-db.test.ts`:

```ts
import {
  NOT_EDITABLE,
  countDueTasks,
  insertTask,
  listMyOpenTasks,
  listTasksFor,
  removeTask,
  taskIdsLinks,
  updateTaskFields,
} from '@/lib/tasks/tasks-db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

const A = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'

it('lists my open tasks with a label for the linked record', async () => {
  const fake = fakeSupabase(() => ({
    data: [
      {
        id: A, title: 'Call', due_on: '2026-12-04', done_at: null, case_id: C, client_id: null, eb3_case_id: null,
        case: { id: C, primary_client: { first_name: 'John', last_name: 'Doe' } }, client: null, eb3: null,
      },
      { id: C, title: 'Mail', due_on: null, done_at: null, case_id: null, client_id: null, eb3_case_id: null, case: null, client: null, eb3: null },
    ],
  }))
  const rows = await listMyOpenTasks(fake.client)
  expect(fake.ops[0].table).toBe('tasks')
  expect(has(fake.ops[0], 'is', 'done_at', null)).toBe(true)
  expect(rows).toEqual([
    { id: A, title: 'Call', due_on: '2026-12-04', done_at: null, record: { kind: 'case', id: C, label: 'Doe, John' } },
    { id: C, title: 'Mail', due_on: null, done_at: null, record: null },
  ])
})

it('labels client and EB-3 links', async () => {
  const fake = fakeSupabase(() => ({
    data: [
      { id: A, title: 'x', due_on: null, done_at: null, case_id: null, client_id: C, eb3_case_id: null,
        case: null, client: { id: C, first_name: 'An', last_name: 'Le' }, eb3: null },
      { id: C, title: 'y', due_on: null, done_at: null, case_id: null, client_id: null, eb3_case_id: A,
        case: null, client: null, eb3: { id: A, client: { first_name: 'Bo', last_name: 'Vu' } } },
    ],
  }))
  const rows = await listMyOpenTasks(fake.client)
  expect(rows[0].record).toEqual({ kind: 'client', id: C, label: 'Le, An' })
  expect(rows[1].record).toEqual({ kind: 'eb3', id: A, label: 'Vu, Bo (EB-3)' })
})

it('lists every task of mine on one record, done included', async () => {
  const fake = fakeSupabase(() => ({ data: [] }))
  await listTasksFor(fake.client, { kind: 'eb3', id: A })
  expect(has(fake.ops[0], 'eq', 'eb3_case_id', A)).toBe(true)
  expect(has(fake.ops[0], 'is', 'done_at', null)).toBe(false)
})

it('throws when the list cannot be read', async () => {
  const fake = fakeSupabase(() => ({ error: { message: 'boom' } }))
  await expect(listMyOpenTasks(fake.client)).rejects.toThrow('boom')
})

it('counts my open tasks due by today', async () => {
  const fake = fakeSupabase(() => ({ count: 3 }))
  expect(await countDueTasks(fake.client, '2026-12-04')).toBe(3)
  expect(has(fake.ops[0], 'lte', 'due_on', '2026-12-04')).toBe(true)
  expect(has(fake.ops[0], 'is', 'done_at', null)).toBe(true)
})

it('inserts a task on its record column', async () => {
  const fake = fakeSupabase(() => ({ data: { id: A } }))
  expect(await insertTask(fake.client, { title: 'Call', due_on: null, link: { kind: 'client', id: C } })).toEqual({
    ok: true,
    value: { id: A },
  })
  expect(fake.ops[0].payload).toEqual({ title: 'Call', due_on: null, client_id: C })
})

it('reports zero updated or deleted rows as a refusal', async () => {
  const none = fakeSupabase(() => ({ data: [] }))
  expect(await updateTaskFields(none.client, A, { title: 'x' })).toEqual({ ok: false, error: NOT_EDITABLE })
  expect(await removeTask(none.client, A)).toEqual({ ok: false, error: NOT_EDITABLE })
  const one = fakeSupabase(() => ({ data: [{ id: A }] }))
  expect(await updateTaskFields(one.client, A, { done_at: null })).toEqual({ ok: true, value: null })
  expect(one.ops[0].payload).toEqual({ done_at: null })
  expect(has(one.ops[0], 'eq', 'id', A)).toBe(true)
})

it('maps task ids to their record links for the bell', async () => {
  const fake = fakeSupabase(() => ({
    data: [
      { id: A, case_id: null, client_id: C, eb3_case_id: null },
      { id: C, case_id: null, client_id: null, eb3_case_id: null },
    ],
  }))
  const links = await taskIdsLinks(fake.client, [A, C])
  expect(links.get(A)).toEqual({ kind: 'client', id: C })
  expect(links.get(C)).toBeNull()
  expect(await taskIdsLinks(fakeSupabase().client, [])).toEqual(new Map())
})
```

`__tests__/lib/notes/notes-db.test.ts`:

```ts
import { NOT_DELETABLE, insertNote, listNotes, removeNote } from '@/lib/notes/notes-db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

const A = '11111111-1111-4111-8111-111111111111'

it('lists notes of a record, newest first, with the author name', async () => {
  const fake = fakeSupabase(() => ({
    data: [{ id: A, body: 'Hi', created_at: '2026-12-04T10:00:00Z', author: { full_name: 'Chris' } }],
  }))
  expect(await listNotes(fake.client, { kind: 'case', id: A })).toEqual([
    { id: A, body: 'Hi', created_at: '2026-12-04T10:00:00Z', author_name: 'Chris' },
  ])
  expect(fake.ops[0].table).toBe('record_notes')
  expect(has(fake.ops[0], 'eq', 'case_id', A)).toBe(true)
  expect(has(fake.ops[0], 'order', 'created_at', { ascending: false })).toBe(true)
})

it('inserts on the record column and counts the row', async () => {
  const ok = fakeSupabase(() => ({ data: [{ id: A }] }))
  expect(await insertNote(ok.client, { kind: 'client', id: A }, 'Hi')).toEqual({ ok: true, value: null })
  expect(ok.ops[0].payload).toEqual({ client_id: A, body: 'Hi' })
  const refused = fakeSupabase(() => ({ data: [] }))
  expect(await insertNote(refused.client, { kind: 'client', id: A }, 'Hi')).toEqual({
    ok: false,
    error: 'Could not save the note.',
  })
})

it('reports a refused delete', async () => {
  expect(await removeNote(fakeSupabase(() => ({ data: [] })).client, A)).toEqual({ ok: false, error: NOT_DELETABLE })
})
```

`__tests__/lib/tasks/reminders.test.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import { runDueReminders } from '@/lib/tasks/reminders'

const db = (rpc: jest.Mock) => ({ rpc }) as unknown as Pick<SupabaseClient, 'rpc'>

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => jest.restoreAllMocks())

it('returns how many reminders were created', async () => {
  const rpc = jest.fn(async () => ({ data: 2, error: null }))
  expect(await runDueReminders(db(rpc))).toBe(2)
  expect(rpc).toHaveBeenCalledWith('notify_due_tasks')
})

it('never throws: a failure logs and returns 0', async () => {
  expect(await runDueReminders(db(jest.fn(async () => ({ data: null, error: { message: 'no' } }))))).toBe(0)
  expect(await runDueReminders(db(jest.fn(async () => Promise.reject(new Error('down')))))).toBe(0)
  expect(console.error).toHaveBeenCalledTimes(2)
})
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `pnpm exec jest __tests__/lib/tasks/tasks-db.test.ts __tests__/lib/notes/notes-db.test.ts __tests__/lib/tasks/reminders.test.ts`
Expected: FAIL — "Cannot find module '@/lib/tasks/tasks-db'" (and the others).

- [ ] **Step 4: Write the implementation**

`src/lib/tasks/tasks-db.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import { LINK_COLUMN, type TaskLink, type TaskRecord, type TaskRow } from './types'

// Supabase access for tasks. RLS (024) limits every call to the caller's own
// tasks; a refused write comes back as zero rows and is reported as such.

export type Db = Pick<SupabaseClient, 'from'>

export const NOT_EDITABLE = 'Task not found or not editable.'

const TASK_SELECT =
  'id, title, due_on, done_at, case_id, client_id, eb3_case_id, ' +
  'case:cases!tasks_case_id_fkey(id, primary_client:clients!cases_primary_client_id_fkey(first_name, last_name)), ' +
  'client:clients!tasks_client_id_fkey(id, first_name, last_name), ' +
  'eb3:eb3_cases!tasks_eb3_case_id_fkey(id, client:clients!eb3_cases_client_id_fkey(first_name, last_name))'

type Name = { first_name: string | null; last_name: string | null } | null
type RawTask = {
  id: string
  title: string
  due_on: string | null
  done_at: string | null
  case_id: string | null
  client_id: string | null
  eb3_case_id: string | null
  case: { id: string; primary_client: Name } | null
  client: ({ id: string } & NonNullable<Name>) | null
  eb3: { id: string; client: Name } | null
}

const nameOf = (n: Name) => (n ? [n.last_name, n.first_name].filter(Boolean).join(', ') : '')

function recordOf(raw: RawTask): TaskRecord | null {
  if (raw.case_id) return { kind: 'case', id: raw.case_id, label: nameOf(raw.case?.primary_client ?? null) || 'Case' }
  if (raw.client_id) return { kind: 'client', id: raw.client_id, label: nameOf(raw.client) || 'Client' }
  if (raw.eb3_case_id) {
    const name = nameOf(raw.eb3?.client ?? null)
    return { kind: 'eb3', id: raw.eb3_case_id, label: name ? `${name} (EB-3)` : 'EB-3 case' }
  }
  return null
}

function toRow(raw: RawTask): TaskRow {
  return { id: raw.id, title: raw.title, due_on: raw.due_on, done_at: raw.done_at, record: recordOf(raw) }
}

function linkOf(raw: { case_id: string | null; client_id: string | null; eb3_case_id: string | null }): TaskLink | null {
  if (raw.case_id) return { kind: 'case', id: raw.case_id }
  if (raw.client_id) return { kind: 'client', id: raw.client_id }
  if (raw.eb3_case_id) return { kind: 'eb3', id: raw.eb3_case_id }
  return null
}

export async function listMyOpenTasks(db: Db): Promise<TaskRow[]> {
  const { data, error } = await db
    .from('tasks')
    .select(TASK_SELECT)
    .is('done_at', null)
    .order('due_on', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })
    .limit(500)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as RawTask[]).map(toRow)
}

export async function listTasksFor(db: Db, link: TaskLink): Promise<TaskRow[]> {
  const { data, error } = await db
    .from('tasks')
    .select(TASK_SELECT)
    .eq(LINK_COLUMN[link.kind], link.id)
    .order('due_on', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })
    .limit(200)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as RawTask[]).map(toRow)
}

/** Open tasks due today or earlier: the red count on the Dashboard nav item. */
export async function countDueTasks(db: Db, today: string): Promise<number> {
  const { count, error } = await db
    .from('tasks')
    .select('id', { count: 'exact', head: true })
    .is('done_at', null)
    .lte('due_on', today)
  if (error) throw new Error(error.message)
  return count ?? 0
}

export async function insertTask(
  db: Db,
  input: { title: string; due_on: string | null; link: TaskLink | null }
): Promise<Result<{ id: string }>> {
  const row: Record<string, string | null> = { title: input.title, due_on: input.due_on }
  if (input.link) row[LINK_COLUMN[input.link.kind]] = input.link.id
  const { data, error } = await db.from('tasks').insert(row).select('id').single()
  if (error || !data) return { ok: false, error: 'Could not add the task.' }
  return { ok: true, value: { id: (data as { id: string }).id } }
}

export async function updateTaskFields(
  db: Db,
  id: string,
  patch: { title?: string; due_on?: string | null; done_at?: string | null }
): Promise<Result<null>> {
  const { data, error } = await db.from('tasks').update(patch).eq('id', id).select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: NOT_EDITABLE }
  return { ok: true, value: null }
}

export async function removeTask(db: Db, id: string): Promise<Result<null>> {
  const { data, error } = await db.from('tasks').delete().eq('id', id).select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: NOT_EDITABLE }
  return { ok: true, value: null }
}

/** For bell rows: which record each (still existing, own) task points at. */
export async function taskIdsLinks(db: Db, ids: string[]): Promise<Map<string, TaskLink | null>> {
  const links = new Map<string, TaskLink | null>()
  if (ids.length === 0) return links
  const { data, error } = await db.from('tasks').select('id, case_id, client_id, eb3_case_id').in('id', ids)
  if (error) throw new Error(error.message)
  for (const raw of (data ?? []) as { id: string; case_id: string | null; client_id: string | null; eb3_case_id: string | null }[]) {
    links.set(raw.id, linkOf(raw))
  }
  return links
}
```

`src/lib/notes/notes-db.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import { NOTE_COLUMN, type NoteRecord, type NoteRow } from './types'

// Supabase access for Case/Client notes. RLS (024): staff read and add,
// admins delete, nobody edits.

export type Db = Pick<SupabaseClient, 'from'>

export const NOT_DELETABLE = 'Note not found or not deletable.'

export async function listNotes(db: Db, record: NoteRecord): Promise<NoteRow[]> {
  const { data, error } = await db
    .from('record_notes')
    .select('id, body, created_at, author:profiles!record_notes_author_id_fkey(full_name)')
    .eq(NOTE_COLUMN[record.kind], record.id)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as { id: string; body: string; created_at: string; author: { full_name: string | null } | null }[]).map(
    (raw) => ({ id: raw.id, body: raw.body, created_at: raw.created_at, author_name: raw.author?.full_name ?? null })
  )
}

export async function insertNote(db: Db, record: NoteRecord, body: string): Promise<Result<null>> {
  const { data, error } = await db
    .from('record_notes')
    .insert({ [NOTE_COLUMN[record.kind]]: record.id, body })
    .select('id')
  if (error || !data || data.length === 0) return { ok: false, error: 'Could not save the note.' }
  return { ok: true, value: null }
}

export async function removeNote(db: Db, id: string): Promise<Result<null>> {
  const { data, error } = await db.from('record_notes').delete().eq('id', id).select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: NOT_DELETABLE }
  return { ok: true, value: null }
}
```

`src/lib/tasks/reminders.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Turns the caller's tasks due by today into bell rows (024 notify_due_tasks).
 * Runs on every app layout load; a failure only costs this load's reminders.
 */
export async function runDueReminders(db: Pick<SupabaseClient, 'rpc'>): Promise<number> {
  try {
    const { data, error } = await db.rpc('notify_due_tasks')
    if (error) {
      console.error('[tasks] due reminders failed', error.message)
      return 0
    }
    return typeof data === 'number' ? data : 0
  } catch (error) {
    console.error('[tasks] due reminders failed', error)
    return 0
  }
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/lib/tasks __tests__/lib/notes __tests__/lib/deletion`
Expected: PASS — including the existing deletion suites (the fake change is additive).

- [ ] **Step 6: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: no output.

- [ ] **Step 7: Commit**

```bash
git add src/lib/tasks src/lib/notes __tests__/lib/tasks __tests__/lib/notes __tests__/lib/deletion/fake-supabase.ts
git commit -m "feat(internal_app): data layer and due reminders for tasks and notes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Task and note server actions

**Files:**
- Create: `src/actions/tasks.ts`, `src/actions/notes.ts`
- Test: `__tests__/actions/tasks.test.ts`, `__tests__/actions/notes.test.ts`

**Interfaces:**
- Consumes: Task 2 parsers; Task 3 db functions; `getCurrentAdminId(): Promise<string | null>` (`@/lib/auth/is-admin`); `isUuid`.
- Produces (all revalidate `('/', 'layout')` on success, like `actions/views.ts`, so the sidebar count refreshes):
  - `addTask(input: unknown): Promise<Result<{ id: string }>>` — `input = { title, due_on, link }`
  - `updateTask(id: unknown, field: unknown, value: unknown): Promise<Result<{ value: string | null }>>`
  - `setTaskDone(id: unknown, done: unknown): Promise<Result<null>>`
  - `deleteTask(id: unknown): Promise<Result<null>>`
  - `addNote(record: unknown, body: unknown): Promise<Result<null>>`
  - `deleteNote(id: unknown): Promise<Result<null>>`

- [ ] **Step 1: Write the failing tests**

`__tests__/actions/tasks.test.ts`:

```ts
import { addTask, deleteTask, setTaskDone, updateTask } from '@/actions/tasks'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { fakeSupabase, has, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'

function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}

beforeEach(() => jest.clearAllMocks())

it('refuses bad input before touching the database', async () => {
  expect(await addTask({ title: ' ', due_on: '', link: null })).toEqual({ ok: false, error: 'Title is required.' })
  expect(await addTask({ title: 'x', due_on: '2026-13-01', link: null })).toEqual({
    ok: false,
    error: 'Due date must be a real date (YYYY-MM-DD).',
  })
  expect(await addTask({ title: 'x', due_on: '', link: { kind: 'lead', id: A } })).toEqual({ ok: false, error: 'Unknown record.' })
  expect(await addTask(null)).toEqual({ ok: false, error: 'Title is required.' })
  expect(await updateTask('x', 'title', 'y')).toEqual({ ok: false, error: 'Unknown task.' })
  expect(await updateTask(A, 'owner_id', 'y')).toEqual({ ok: false, error: 'Unknown field.' })
  expect(await setTaskDone(A, 'yes')).toEqual({ ok: false, error: 'Unknown choice.' })
  expect(await deleteTask('x')).toEqual({ ok: false, error: 'Unknown task.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('adds a task linked to its record and refreshes the layout', async () => {
  const fake = useDb(() => ({ data: { id: A } }))
  expect(await addTask({ title: ' Call ', due_on: '2026-12-05', link: { kind: 'case', id: C } })).toEqual({
    ok: true,
    value: { id: A },
  })
  expect(fake.ops[0].payload).toEqual({ title: 'Call', due_on: '2026-12-05', case_id: C })
  expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
})

it('saves an edited title or due date and returns the saved value', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await updateTask(A, 'title', '  New ')).toEqual({ ok: true, value: { value: 'New' } })
  expect(fake.ops[0].payload).toEqual({ title: 'New' })
  expect(await updateTask(A, 'due_on', '')).toEqual({ ok: true, value: { value: null } })
  expect(fake.ops[1].payload).toEqual({ due_on: null })
})

it('ticks done with a timestamp and untick clears it', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await setTaskDone(A, true)).toEqual({ ok: true, value: null })
  expect(typeof (fake.ops[0].payload as { done_at: string }).done_at).toBe('string')
  expect(await setTaskDone(A, false)).toEqual({ ok: true, value: null })
  expect(fake.ops[1].payload).toEqual({ done_at: null })
  expect(has(fake.ops[1], 'eq', 'id', A)).toBe(true)
})

it('reports someone else\'s task (zero rows) and refreshes nothing', async () => {
  useDb(() => ({ data: [] }))
  expect(await deleteTask(A)).toEqual({ ok: false, error: 'Task not found or not editable.' })
  expect(revalidatePath).not.toHaveBeenCalled()
})
```

`__tests__/actions/notes.test.ts`:

```ts
import { addNote, deleteNote } from '@/actions/notes'
import { createClient } from '@/lib/supabase/server'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import { revalidatePath } from 'next/cache'
import { fakeSupabase, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/auth/is-admin', () => ({ getCurrentAdminId: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'

function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}

beforeEach(() => jest.clearAllMocks())

it('refuses an empty note or unknown record before touching the database', async () => {
  expect(await addNote({ kind: 'client', id: A }, '  ')).toEqual({ ok: false, error: 'Write something first.' })
  expect(await addNote({ kind: 'eb3', id: A }, 'Hi')).toEqual({ ok: false, error: 'Unknown record.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('adds a note and refreshes', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await addNote({ kind: 'case', id: A }, ' Called ')).toEqual({ ok: true, value: null })
  expect(fake.ops[0].payload).toEqual({ case_id: A, body: 'Called' })
  expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
})

it('lets only an admin delete a note', async () => {
  ;(getCurrentAdminId as jest.Mock).mockResolvedValue(null)
  expect(await deleteNote(A)).toEqual({ ok: false, error: 'Only an admin can delete notes.' })
  expect(createClient).not.toHaveBeenCalled()

  ;(getCurrentAdminId as jest.Mock).mockResolvedValue(A)
  useDb(() => ({ data: [] }))
  expect(await deleteNote(A)).toEqual({ ok: false, error: 'Note not found or not deletable.' })
  useDb(() => ({ data: [{ id: A }] }))
  expect(await deleteNote(A)).toEqual({ ok: true, value: null })
  expect(await deleteNote('x')).toEqual({ ok: false, error: 'Unknown note.' })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec jest __tests__/actions/tasks.test.ts __tests__/actions/notes.test.ts`
Expected: FAIL — "Cannot find module '@/actions/tasks'" (and notes).

- [ ] **Step 3: Write the implementation**

`src/actions/tasks.ts`:

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { insertTask, removeTask, updateTaskFields } from '@/lib/tasks/tasks-db'
import { isTaskField, parseDueOn, parseTaskLink, parseTaskTitle } from '@/lib/tasks/validation'

// Thin boundary: validate, call, refresh. RLS (024) keeps each person to their
// own tasks; the whole layout is refreshed so the sidebar due count follows.

const UNKNOWN_TASK = { ok: false, error: 'Unknown task.' } as const

function after<T>(result: Result<T>): Result<T> {
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

export async function addTask(input: unknown): Promise<Result<{ id: string }>> {
  const raw = (input ?? {}) as { title?: unknown; due_on?: unknown; link?: unknown }
  const title = parseTaskTitle(raw.title)
  if (!title.ok) return title
  const due = parseDueOn(raw.due_on)
  if (!due.ok) return due
  const link = parseTaskLink(raw.link)
  if (!link.ok) return link
  return after(await insertTask(await createClient(), { title: title.value, due_on: due.value, link: link.value }))
}

export async function updateTask(id: unknown, field: unknown, value: unknown): Promise<Result<{ value: string | null }>> {
  if (!isUuid(id)) return UNKNOWN_TASK
  if (!isTaskField(field)) return { ok: false, error: 'Unknown field.' }
  const parsed = field === 'title' ? parseTaskTitle(value) : parseDueOn(value)
  if (!parsed.ok) return parsed
  const result = await updateTaskFields(await createClient(), id, { [field]: parsed.value })
  if (!result.ok) return result
  revalidatePath('/', 'layout')
  return { ok: true, value: { value: parsed.value } }
}

export async function setTaskDone(id: unknown, done: unknown): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN_TASK
  if (typeof done !== 'boolean') return { ok: false, error: 'Unknown choice.' }
  return after(await updateTaskFields(await createClient(), id, { done_at: done ? new Date().toISOString() : null }))
}

export async function deleteTask(id: unknown): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN_TASK
  return after(await removeTask(await createClient(), id))
}
```

`src/actions/notes.ts`:

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { insertNote, removeNote } from '@/lib/notes/notes-db'
import { parseNoteBody, parseNoteRecord } from '@/lib/notes/validation'

// Case/Client notes. RLS (024): staff add, admins delete; checked here first
// so staff get a clear message instead of a refused delete.

function after<T>(result: Result<T>): Result<T> {
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

export async function addNote(record: unknown, body: unknown): Promise<Result<null>> {
  const target = parseNoteRecord(record)
  if (!target.ok) return target
  const text = parseNoteBody(body)
  if (!text.ok) return text
  return after(await insertNote(await createClient(), target.value, text.value))
}

export async function deleteNote(id: unknown): Promise<Result<null>> {
  if (!isUuid(id)) return { ok: false, error: 'Unknown note.' }
  if (!(await getCurrentAdminId())) return { ok: false, error: 'Only an admin can delete notes.' }
  return after(await removeNote(await createClient(), id))
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/actions/tasks.test.ts __tests__/actions/notes.test.ts`
Expected: PASS — tasks 5, notes 3.

- [ ] **Step 5: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/actions/tasks.ts src/actions/notes.ts __tests__/actions/tasks.test.ts __tests__/actions/notes.test.ts
git commit -m "feat(internal_app): server actions for tasks and notes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Task row and add row

**Files:**
- Create: `src/components/tasks/TaskItem.tsx`, `src/components/tasks/AddTaskRow.tsx`
- Test: `__tests__/components/tasks/task-item.test.tsx`, `__tests__/components/tasks/add-task-row.test.tsx`

**Interfaces:**
- Consumes: `InlineText` (`@/components/inline/InlineText`), `SaveWarning` (`@/components/inline/save-warning`), `Checkbox` (`@/components/ui/checkbox`), `Dialog`, `DialogContent` (`@/components/ui/dialog`), `Button`, `Input`; Task 2 (`TaskRow`, `TaskLink`, `recordHref`, `dueTone`, `parseTaskTitle`, `parseDueOn`); Task 4 actions; `formatDate` (`@/lib/utils`).
- Produces:
  - `TaskItem({ task: TaskRow; today: string; showRecord?: boolean })` — checkbox name `Done: <title>`, delete button name `Delete task <title>`. Callers key it by `taskKey(task)`.
  - `taskKey(task: TaskRow): string` (exported from `TaskItem.tsx`).
  - `AddTaskRow({ link: TaskLink | null })` — inputs named `New task` and `Due date`, button `Add`.

- [ ] **Step 1: Write the failing tests**

`__tests__/components/tasks/task-item.test.tsx`:

```tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { TaskItem } from '@/components/tasks/TaskItem'
import { deleteTask, setTaskDone } from '@/actions/tasks'
import type { TaskRow } from '@/lib/tasks/types'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/tasks', () => ({
  setTaskDone: jest.fn(),
  deleteTask: jest.fn(),
  updateTask: jest.fn(async (_id: string, _f: string, value: string | null) => ({ ok: true, value: { value } })),
}))

const ID = '11111111-1111-4111-8111-111111111111'
const CASE = '22222222-2222-4222-8222-222222222222'
const task = (over: Partial<TaskRow> = {}): TaskRow => ({
  id: ID,
  title: 'Call client',
  due_on: '2026-12-03',
  done_at: null,
  record: { kind: 'case', id: CASE, label: 'Doe, John' },
  ...over,
})

beforeEach(() => jest.clearAllMocks())

it('ticks done at once and keeps it when saved', async () => {
  ;(setTaskDone as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<TaskItem task={task()} today="2026-12-04" />)
  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: 'Done: Call client' })))
  expect(setTaskDone).toHaveBeenCalledWith(ID, true)
  expect(screen.getByRole('checkbox', { name: 'Done: Call client' })).toBeChecked()
})

it('puts the box back and says why when ticking fails', async () => {
  ;(setTaskDone as jest.Mock).mockResolvedValue({ ok: false, error: 'Task not found or not editable.' })
  render(<TaskItem task={task()} today="2026-12-04" />)
  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: 'Done: Call client' })))
  expect(screen.getByRole('checkbox', { name: 'Done: Call client' })).not.toBeChecked()
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved: Task not found or not editable.')
})

it('marks an overdue date and links the record when asked', () => {
  render(<TaskItem task={task()} today="2026-12-04" showRecord />)
  expect(screen.getByRole('button', { name: 'Edit Due date' })).toHaveTextContent('12/03/2026')
  expect(screen.getByRole('button', { name: 'Edit Due date' }).querySelector('[data-tone="overdue"]')).not.toBeNull()
  expect(screen.getByRole('link', { name: 'Doe, John' })).toHaveAttribute('href', `/cases/${CASE}`)
})

it('deletes after confirming, and comes back if the delete fails', async () => {
  ;(deleteTask as jest.Mock).mockResolvedValue({ ok: false, error: 'Task not found or not editable.' })
  render(<TaskItem task={task()} today="2026-12-04" />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete task Call client' }))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Delete' })))
  expect(deleteTask).toHaveBeenCalledWith(ID)
  expect(screen.getByRole('checkbox', { name: 'Done: Call client' })).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved: Task not found or not editable.')
})
```

`__tests__/components/tasks/add-task-row.test.tsx`:

```tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { AddTaskRow } from '@/components/tasks/AddTaskRow'
import { addTask } from '@/actions/tasks'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/tasks', () => ({ addTask: jest.fn() }))

const CLIENT = '33333333-3333-4333-8333-333333333333'

beforeEach(() => jest.clearAllMocks())

it('adds a task on the record and clears the row', async () => {
  ;(addTask as jest.Mock).mockResolvedValue({ ok: true, value: { id: 'x' } })
  render(<AddTaskRow link={{ kind: 'client', id: CLIENT }} />)
  fireEvent.change(screen.getByRole('textbox', { name: 'New task' }), { target: { value: 'Get I-94' } })
  fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-12-10' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add' })))
  expect(addTask).toHaveBeenCalledWith({ title: 'Get I-94', due_on: '2026-12-10', link: { kind: 'client', id: CLIENT } })
  expect(screen.getByRole('textbox', { name: 'New task' })).toHaveValue('')
})

it('says what is wrong without calling the server', async () => {
  render(<AddTaskRow link={null} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add' })))
  expect(addTask).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('Title is required.')
})

it('keeps the text and shows the server refusal', async () => {
  ;(addTask as jest.Mock).mockResolvedValue({ ok: false, error: 'Could not add the task.' })
  render(<AddTaskRow link={null} />)
  fireEvent.change(screen.getByRole('textbox', { name: 'New task' }), { target: { value: 'Call' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add' })))
  expect(screen.getByRole('textbox', { name: 'New task' })).toHaveValue('Call')
  expect(screen.getByRole('alert')).toHaveTextContent('Could not add the task.')
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec jest __tests__/components/tasks`
Expected: FAIL — "Cannot find module '@/components/tasks/TaskItem'" (and AddTaskRow).

- [ ] **Step 3: Write the implementation**

`src/components/tasks/TaskItem.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { X } from 'lucide-react'
import { cn } from 'cn'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { InlineText } from '@/components/inline/InlineText'
import { SaveWarning } from '@/components/inline/save-warning'
import { deleteTask, setTaskDone, updateTask } from '@/actions/tasks'
import { dueTone } from '@/lib/tasks/dates'
import { recordHref, type TaskRow } from '@/lib/tasks/types'
import { parseDueOn, parseTaskTitle } from '@/lib/tasks/validation'
import { formatDate } from '@/lib/utils'

const FAILED = 'Could not save. Try again.'
const TONE_CLASS = { overdue: 'text-red-600', today: 'text-amber-600' } as const

/** Remount a row whenever the server sends a different version of it. */
export function taskKey(task: TaskRow): string {
  return `${task.id}|${task.title}|${task.due_on ?? ''}|${task.done_at ?? ''}`
}

/** One task: tick done (shown at once, put back if refused), edit title/date in place, delete after a confirm. */
export function TaskItem({ task, today, showRecord = false }: { task: TaskRow; today: string; showRecord?: boolean }) {
  const [done, setDone] = useState(task.done_at !== null)
  const [gone, setGone] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function run(apply: () => void, undo: () => void, call: () => Promise<{ ok: boolean; error?: string }>) {
    apply()
    setFailed(null)
    startTransition(async () => {
      try {
        const result = await call()
        if (!result.ok) throw new Error(result.error)
      } catch (err) {
        unstable_rethrow(err)
        undo()
        setFailed(err instanceof Error && err.message ? err.message : FAILED)
      }
    })
  }

  if (gone) return null

  const tone = done ? null : dueTone(task.due_on, today)
  return (
    <li className="flex items-start gap-2 py-1.5">
      <Checkbox
        className="mt-1"
        checked={done}
        disabled={pending}
        aria-label={`Done: ${task.title}`}
        onCheckedChange={(value) => {
          const next = value === true
          run(() => setDone(next), () => setDone(!next), () => setTaskDone(task.id, next))
        }}
      />
      <div className="min-w-0 flex-1">
        <div className={cn('text-sm', done && 'text-fg-tertiary line-through')}>
          <InlineText
            label="Title"
            value={task.title}
            validate={(raw) => parseTaskTitle(raw)}
            onSave={(next) => updateTask(task.id, 'title', next ?? '')}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-fg-tertiary">
          <span className="w-24">
            <InlineText
              label="Due date"
              type="date"
              value={task.due_on}
              validate={(raw) => parseDueOn(raw)}
              onSave={(next) => updateTask(task.id, 'due_on', next ?? '')}
              render={(value) => (
                <span data-tone={tone ?? undefined} className={tone ? TONE_CLASS[tone] : undefined}>
                  {formatDate(value)}
                </span>
              )}
            />
          </span>
          {showRecord && task.record && (
            <Link href={recordHref(task.record)} className="truncate text-primary hover:underline">
              {task.record.label}
            </Link>
          )}
        </div>
      </div>
      {failed && <SaveWarning reason={failed} />}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={`Delete task ${task.title}`}
        disabled={pending}
        onClick={() => setConfirming(true)}
      >
        <X aria-hidden />
      </Button>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent title="Delete this task?">
          <p className="mb-3 text-fg-secondary">“{task.title}” will be removed. This can&apos;t be undone.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setConfirming(false)
                run(() => setGone(true), () => setGone(false), () => deleteTask(task.id))
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </li>
  )
}
```

`src/components/tasks/AddTaskRow.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { addTask } from '@/actions/tasks'
import type { TaskLink } from '@/lib/tasks/types'
import { parseDueOn, parseTaskTitle } from '@/lib/tasks/validation'

/** Title + optional date; Enter or Add saves. The new task appears when the page refreshes. */
export function AddTaskRow({ link }: { link: TaskLink | null }) {
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsedTitle = parseTaskTitle(title)
    if (!parsedTitle.ok) return setError(parsedTitle.error)
    const parsedDue = parseDueOn(due)
    if (!parsedDue.ok) return setError(parsedDue.error)
    setError(null)
    startTransition(async () => {
      try {
        const result = await addTask({ title: parsedTitle.value, due_on: parsedDue.value ?? '', link })
        if (!result.ok) return setError(result.error)
        setTitle('')
        setDue('')
      } catch (err) {
        unstable_rethrow(err)
        setError('Could not add the task. Try again.')
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-1">
      <div className="flex items-center gap-1.5">
        <Input
          aria-label="New task"
          placeholder="Add a task…"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="h-7 flex-1 text-sm"
        />
        <Input
          aria-label="Due date"
          type="date"
          value={due}
          onChange={(event) => setDue(event.target.value)}
          className="h-7 w-32 text-xs"
        />
        <Button type="submit" size="xs" disabled={pending}>
          Add
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </form>
  )
}
```

The add test expects `due_on: '2026-12-10'`; `parsedDue.value ?? ''` sends `''` for no date, which `parseDueOn` turns back into null on the server.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/components/tasks`
Expected: PASS — task-item 4, add-task-row 3.

If Radix `Checkbox` does not toggle on `fireEvent.click` in jsdom, keep the test and ledger a ruling; do not switch to a native checkbox without one.

- [ ] **Step 5: Lint**

Run: `pnpm exec eslint src/components/tasks __tests__/components/tasks`
Expected: no problems.

- [ ] **Step 6: Commit**

```bash
git add src/components/tasks __tests__/components/tasks
git commit -m "feat(internal_app): task row and add-task row

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Tasks panel, My tasks and Notes panel

**Files:**
- Create: `src/components/tasks/TasksPanel.tsx`, `src/components/tasks/MyTasks.tsx`, `src/components/notes/NotesPanel.tsx`
- Test: `__tests__/components/tasks/tasks-panel.test.tsx`, `__tests__/components/tasks/my-tasks.test.tsx`, `__tests__/components/notes/notes-panel.test.tsx`

**Interfaces:**
- Consumes: Task 5 (`TaskItem`, `taskKey`, `AddTaskRow`); Task 2 (`sortTasks`, `groupTasks`, `TaskRow`, `TaskLink`, `NoteRow`, `NoteRecord`, `formatNoteTime`, `parseNoteBody`); Task 4 (`addNote`, `deleteNote`); `Button`, `Dialog`, `DialogContent`.
- Produces:
  - `TasksPanel({ tasks: TaskRow[]; link: TaskLink; today: string })` — section named "Tasks"; toggle `Show done (N)` / `Hide done`.
  - `MyTasks({ tasks: TaskRow[]; today: string })` — section named "My tasks"; headings Overdue / Today / Upcoming / No date; 10 per group then `+N more`; `No open tasks` when empty.
  - `NotesPanel({ record: NoteRecord; notes: NoteRow[]; legacy: string | null; isAdmin: boolean })` — section named "Notes".

- [ ] **Step 1: Write the failing tests**

`__tests__/components/tasks/tasks-panel.test.tsx`:

```tsx
import { fireEvent, render, screen, within } from '@testing-library/react'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import type { TaskRow } from '@/lib/tasks/types'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/tasks', () => ({ addTask: jest.fn(), setTaskDone: jest.fn(), deleteTask: jest.fn(), updateTask: jest.fn() }))

const CASE = '22222222-2222-4222-8222-222222222222'
const row = (id: string, title: string, due_on: string | null, done_at: string | null = null): TaskRow => ({
  id, title, due_on, done_at, record: { kind: 'case', id: CASE, label: 'Doe, John' },
})

it('lists open tasks by date and hides done ones behind a toggle', () => {
  render(
    <TasksPanel
      link={{ kind: 'case', id: CASE }}
      today="2026-12-04"
      tasks={[row('1', 'Later', '2026-12-20'), row('2', 'Sooner', '2026-12-05'), row('3', 'Finished', null, '2026-12-01T00:00:00Z')]}
    />
  )
  const panel = screen.getByRole('region', { name: 'Tasks' })
  const titles = within(panel).getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))
  expect(titles).toEqual(['Done: Sooner', 'Done: Later'])
  fireEvent.click(within(panel).getByRole('button', { name: 'Show done (1)' }))
  expect(within(panel).getByRole('checkbox', { name: 'Done: Finished' })).toBeChecked()
  expect(within(panel).getByRole('button', { name: 'Hide done' })).toBeInTheDocument()
})

it('says so when there is nothing to do', () => {
  render(<TasksPanel link={{ kind: 'case', id: CASE }} today="2026-12-04" tasks={[]} />)
  expect(screen.getByText('No open tasks on this record.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Show done/ })).toBeNull()
})
```

`__tests__/components/tasks/my-tasks.test.tsx`:

```tsx
import { render, screen, within } from '@testing-library/react'
import { MyTasks } from '@/components/tasks/MyTasks'
import type { TaskRow } from '@/lib/tasks/types'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/tasks', () => ({ addTask: jest.fn(), setTaskDone: jest.fn(), deleteTask: jest.fn(), updateTask: jest.fn() }))

const row = (id: string, due_on: string | null): TaskRow => ({ id, title: `Task ${id}`, due_on, done_at: null, record: null })

it('groups my open tasks by when they are due', () => {
  render(<MyTasks today="2026-12-04" tasks={[row('a', '2026-12-01'), row('b', '2026-12-04'), row('c', '2026-12-06'), row('d', null)]} />)
  const panel = screen.getByRole('region', { name: 'My tasks' })
  for (const [heading, title] of [['Overdue', 'Task a'], ['Today', 'Task b'], ['Upcoming', 'Task c'], ['No date', 'Task d']]) {
    const group = within(panel).getByRole('group', { name: heading })
    expect(within(group).getByRole('checkbox', { name: `Done: ${title}` })).toBeInTheDocument()
  }
})

it('shows ten per group and counts the rest', () => {
  const many = Array.from({ length: 12 }, (_, i) => row(String(i), '2026-12-01'))
  render(<MyTasks today="2026-12-04" tasks={many} />)
  const group = screen.getByRole('group', { name: 'Overdue' })
  expect(within(group).getAllByRole('checkbox')).toHaveLength(10)
  expect(within(group).getByText('+2 more')).toBeInTheDocument()
})

it('says when there is nothing open', () => {
  render(<MyTasks today="2026-12-04" tasks={[]} />)
  expect(screen.getByText('No open tasks')).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'New task' })).toBeInTheDocument()
})
```

`__tests__/components/notes/notes-panel.test.tsx`:

```tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { addNote, deleteNote } from '@/actions/notes'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/notes', () => ({ addNote: jest.fn(), deleteNote: jest.fn() }))

const CLIENT = '33333333-3333-4333-8333-333333333333'
const NOTE = '44444444-4444-4444-8444-444444444444'
const notes = [{ id: NOTE, body: 'Line one\nLine two', created_at: '2026-12-05T02:05:00Z', author_name: 'Chris' }]

beforeEach(() => jest.clearAllMocks())

it('adds a note and clears the box', async () => {
  ;(addNote as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<NotesPanel record={{ kind: 'client', id: CLIENT }} notes={[]} legacy={null} isAdmin={false} />)
  fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'Called' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add note' })))
  expect(addNote).toHaveBeenCalledWith({ kind: 'client', id: CLIENT }, 'Called')
  expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('')
})

it('refuses an empty note without calling the server', async () => {
  render(<NotesPanel record={{ kind: 'client', id: CLIENT }} notes={[]} legacy={null} isAdmin={false} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add note' })))
  expect(addNote).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('Write something first.')
})

it('shows author, Texas time and the earlier notes; only admins may delete', () => {
  const { rerender } = render(
    <NotesPanel record={{ kind: 'client', id: CLIENT }} notes={notes} legacy="Old text" isAdmin={false} />
  )
  expect(screen.getByText(/Chris · Dec 4, 2026/)).toBeInTheDocument()
  expect(screen.getByText('Earlier notes')).toBeInTheDocument()
  expect(screen.getByText('Old text')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Delete note' })).toBeNull()
  rerender(<NotesPanel record={{ kind: 'client', id: CLIENT }} notes={notes} legacy={null} isAdmin />)
  expect(screen.getByRole('button', { name: 'Delete note' })).toBeInTheDocument()
})

it('deletes after confirming and reports a refusal', async () => {
  ;(deleteNote as jest.Mock).mockResolvedValue({ ok: false, error: 'Note not found or not deletable.' })
  render(<NotesPanel record={{ kind: 'client', id: CLIENT }} notes={notes} legacy={null} isAdmin />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete note' }))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Delete' })))
  expect(deleteNote).toHaveBeenCalledWith(NOTE)
  expect(screen.getByRole('alert')).toHaveTextContent('Note not found or not deletable.')
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec jest __tests__/components/tasks/tasks-panel.test.tsx __tests__/components/tasks/my-tasks.test.tsx __tests__/components/notes`
Expected: FAIL — "Cannot find module '@/components/tasks/TasksPanel'" (and the others).

- [ ] **Step 3: Write the implementation**

`src/components/tasks/TasksPanel.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { sortTasks } from '@/lib/tasks/dates'
import type { TaskLink, TaskRow } from '@/lib/tasks/types'
import { AddTaskRow } from './AddTaskRow'
import { TaskItem, taskKey } from './TaskItem'

/** My tasks on one record (RLS returns only mine). Done ones stay folded. */
export function TasksPanel({ tasks, link, today }: { tasks: TaskRow[]; link: TaskLink; today: string }) {
  const [showDone, setShowDone] = useState(false)
  const sorted = sortTasks(tasks)
  const open = sorted.filter((task) => !task.done_at)
  const done = sorted.filter((task) => task.done_at)

  return (
    <section aria-label="Tasks" className="rounded-lg border border-line bg-background">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-medium text-fg">Tasks</h2>
      <div className="px-4 py-2">
        {open.length === 0 ? (
          <p className="py-2 text-sm text-fg-tertiary">No open tasks on this record.</p>
        ) : (
          <ul className="divide-y divide-line-light">
            {open.map((task) => (
              <TaskItem key={taskKey(task)} task={task} today={today} />
            ))}
          </ul>
        )}
        {done.length > 0 && (
          <>
            <Button type="button" variant="ghost" size="xs" className="mt-1" onClick={() => setShowDone((v) => !v)}>
              {showDone ? 'Hide done' : `Show done (${done.length})`}
            </Button>
            {showDone && (
              <ul className="divide-y divide-line-light">
                {done.map((task) => (
                  <TaskItem key={taskKey(task)} task={task} today={today} />
                ))}
              </ul>
            )}
          </>
        )}
        <div className="mt-2 border-t border-line pt-2">
          <AddTaskRow link={link} />
        </div>
      </div>
    </section>
  )
}
```

`src/components/tasks/MyTasks.tsx`:

```tsx
'use client'

import { groupTasks } from '@/lib/tasks/dates'
import type { TaskRow } from '@/lib/tasks/types'
import { AddTaskRow } from './AddTaskRow'
import { TaskItem, taskKey } from './TaskItem'

const LIMIT = 10
const GROUPS = [
  ['overdue', 'Overdue'],
  ['today', 'Today'],
  ['upcoming', 'Upcoming'],
  ['noDate', 'No date'],
] as const

/** Dashboard: every open task of mine, by when it is due. */
export function MyTasks({ tasks, today }: { tasks: TaskRow[]; today: string }) {
  const groups = groupTasks(tasks, today)
  const empty = GROUPS.every(([key]) => groups[key].length === 0)

  return (
    <section aria-label="My tasks" className="rounded-lg border border-line bg-background">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-medium text-fg">My tasks</h2>
      <div className="space-y-3 px-4 py-3">
        {empty && <p className="text-sm text-fg-tertiary">No open tasks</p>}
        {GROUPS.map(([key, label]) => {
          const list = groups[key]
          if (list.length === 0) return null
          return (
            <div key={key} role="group" aria-label={label}>
              <h3 className="text-xs font-medium text-fg-secondary">
                {label} <span className="text-fg-tertiary">({list.length})</span>
              </h3>
              <ul className="divide-y divide-line-light">
                {list.slice(0, LIMIT).map((task) => (
                  <TaskItem key={taskKey(task)} task={task} today={today} showRecord />
                ))}
              </ul>
              {list.length > LIMIT && <p className="text-xs text-fg-tertiary">+{list.length - LIMIT} more</p>}
            </div>
          )
        })}
        <div className="border-t border-line pt-2">
          <AddTaskRow link={null} />
        </div>
      </div>
    </section>
  )
}
```

`src/components/notes/NotesPanel.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { addNote, deleteNote } from '@/actions/notes'
import { formatNoteTime, type NoteRecord, type NoteRow } from '@/lib/notes/types'
import { parseNoteBody } from '@/lib/notes/validation'

/** Dated notes on a Case or Client, newest first; the old single notes text sits at the end. */
export function NotesPanel({
  record,
  notes,
  legacy,
  isAdmin,
}: {
  record: NoteRecord
  notes: NoteRow[]
  legacy: string | null
  isAdmin: boolean
}) {
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function call(action: () => Promise<{ ok: boolean; error?: string }>, onDone?: () => void) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await action()
        if (!result.ok) return setError(result.error ?? 'Could not save. Try again.')
        onDone?.()
      } catch (err) {
        unstable_rethrow(err)
        setError('Could not save. Try again.')
      }
    })
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = parseNoteBody(body)
    if (!parsed.ok) return setError(parsed.error)
    call(() => addNote(record, parsed.value), () => setBody(''))
  }

  return (
    <section aria-label="Notes" className="rounded-lg border border-line bg-background">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-medium text-fg">Notes</h2>
      <form onSubmit={submit} className="space-y-2 border-b border-line p-3">
        <textarea
          aria-label="Note"
          rows={2}
          value={body}
          placeholder="Add a note…"
          onChange={(event) => setBody(event.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-fg-tertiary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <div className="flex items-center justify-between gap-2">
          {error ? (
            <p role="alert" className="text-xs text-red-600">
              {error}
            </p>
          ) : (
            <span />
          )}
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? 'Saving…' : 'Add note'}
          </Button>
        </div>
      </form>
      {notes.length === 0 && !legacy ? (
        <p className="px-4 py-6 text-center text-sm text-fg-tertiary">No notes yet.</p>
      ) : (
        <ol className="divide-y divide-line-light">
          {notes.map((note) => (
            <li key={note.id} className="flex items-start gap-2 px-4 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap text-fg">{note.body}</p>
                <p className="mt-0.5 text-xs text-fg-tertiary">
                  {note.author_name ?? 'Someone'} · <time dateTime={note.created_at}>{formatNoteTime(note.created_at)}</time>
                </p>
              </div>
              {isAdmin && (
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Delete note" onClick={() => setConfirm(note.id)}>
                  <X aria-hidden />
                </Button>
              )}
            </li>
          ))}
          {legacy && (
            <li className="px-4 py-2.5 text-sm">
              <p className="text-xs font-medium text-fg-tertiary">Earlier notes</p>
              <p className="whitespace-pre-wrap text-fg-secondary">{legacy}</p>
            </li>
          )}
        </ol>
      )}
      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent title="Delete this note?">
          <p className="mb-3 text-fg-secondary">This can&apos;t be undone.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                const id = confirm
                setConfirm(null)
                if (id) call(() => deleteNote(id))
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/components/tasks __tests__/components/notes`
Expected: PASS — tasks-panel 2, my-tasks 3, notes-panel 4 (plus Task 5's 7).

- [ ] **Step 5: Lint and type check**

Run: `pnpm exec eslint src/components/tasks src/components/notes __tests__/components/tasks __tests__/components/notes`
Expected: no problems.
Run: `pnpm exec tsc --noEmit`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/components/tasks src/components/notes __tests__/components/tasks __tests__/components/notes
git commit -m "feat(internal_app): tasks panel, My tasks and notes panel

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Sidebar due count and bell links

**Files:**
- Modify: `src/components/layout/nav-config.ts`, `src/components/layout/AppSidebar.tsx`, `src/app/(app)/layout.tsx`, `src/app/(app)/notifications/page.tsx`
- Create: `src/lib/tasks/notification-href.ts`
- Test: `__tests__/components/layout/nav-config.test.ts` (add a case), `__tests__/lib/tasks/notification-href.test.ts`

**Interfaces:**
- Consumes: Task 2 (`todayInTexas`, `recordHref`, `TaskLink`); Task 3 (`countDueTasks`, `taskIdsLinks`, `runDueReminders`).
- Produces: `buildNav({ isAdmin, pendingDeletions, dueTasks = 0 })` (badge on `/dashboard`); `AppSidebarProps.dueTasks: number`; `notificationHref(n: { type: string; entity_id: string | null }, links: Map<string, TaskLink | null>): string | null`.

The notifications page today selects `case:cases(...)`, but the production `notifications` table has no `case_id` (columns: id, created_at, staff_id, type, message, entity_id, read), so the query fails and the page always shows "No notifications yet". This task replaces that select.

- [ ] **Step 1: Write the failing tests**

Add to `__tests__/components/layout/nav-config.test.ts` (inside `describe('buildNav', …)`):

```ts
  it('puts my due task count on Dashboard', () => {
    const nav = buildNav({ isAdmin: false, pendingDeletions: 0, dueTasks: 3 })
    const dashboard = nav.flatMap((g) => g.items).find((i) => i.href === '/dashboard')
    expect(dashboard?.badge).toBe(3)
    const none = buildNav({ isAdmin: false, pendingDeletions: 0, dueTasks: 0 })
    expect(none.flatMap((g) => g.items).find((i) => i.href === '/dashboard')?.badge).toBeUndefined()
  })
```

`__tests__/lib/tasks/notification-href.test.ts`:

```ts
import { notificationHref } from '@/lib/tasks/notification-href'

const T = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'

it('opens the record of a due task, or the Dashboard', () => {
  const links = new Map([[T, { kind: 'client' as const, id: C }]])
  expect(notificationHref({ type: 'task_due', entity_id: T }, links)).toBe(`/clients/${C}`)
  expect(notificationHref({ type: 'task_due', entity_id: C }, links)).toBe('/dashboard')
  expect(notificationHref({ type: 'task_due', entity_id: null }, links)).toBe('/dashboard')
  expect(notificationHref({ type: 'other', entity_id: T }, links)).toBeNull()
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec jest __tests__/components/layout/nav-config.test.ts __tests__/lib/tasks/notification-href.test.ts`
Expected: FAIL — badge undefined (nav) and "Cannot find module '@/lib/tasks/notification-href'".

- [ ] **Step 3: Write the implementation**

`src/lib/tasks/notification-href.ts`:

```ts
import { recordHref, type TaskLink } from './types'

/** Where a bell row leads. task_due rows open the task's record, or the Dashboard when it has none or is gone. */
export function notificationHref(
  n: { type: string; entity_id: string | null },
  links: Map<string, TaskLink | null>
): string | null {
  if (n.type !== 'task_due') return null
  const link = n.entity_id ? links.get(n.entity_id) : null
  return link ? recordHref(link) : '/dashboard'
}
```

`src/components/layout/nav-config.ts` — replace `buildNav`:

```ts
export function buildNav({
  isAdmin,
  pendingDeletions,
  dueTasks = 0,
}: {
  isAdmin: boolean
  pendingDeletions: number
  dueTasks?: number
}): NavGroup[] {
  return NAV.filter((group) => isAdmin || !group.adminOnly)
    .map((group) => ({
      label: group.label,
      items: group.items
        .filter((item) => isAdmin || !item.adminOnly)
        .map((item): NavItem => {
          const entry: NavItem = { href: item.href, label: item.label, icon: item.icon }
          if (item.href === '/deletion-requests' && pendingDeletions > 0) return { ...entry, badge: pendingDeletions }
          if (item.href === '/dashboard' && dueTasks > 0) return { ...entry, badge: dueTasks }
          return entry
        }),
    }))
    .filter((group) => group.items.length > 0)
}
```

`src/components/layout/AppSidebar.tsx` — add `dueTasks: number` to `AppSidebarProps`, take it in the function's props, and pass it on:

```tsx
export default function AppSidebar({ displayName, initials, isAdmin, pendingDeletions, dueTasks, favorites }: AppSidebarProps) {
  const groups = withFavorites(buildNav({ isAdmin, pendingDeletions, dueTasks }), favorites)
```

`src/app/(app)/layout.tsx` — add imports:

```tsx
import { countDueTasks } from '@/lib/tasks/tasks-db'
import { runDueReminders } from '@/lib/tasks/reminders'
import { todayInTexas } from '@/lib/tasks/dates'
```

Replace the `Promise.all` block with:

```tsx
  // Nav extras must never take the whole app down: on error, show none.
  // Due reminders run first so the bell already has today's rows.
  await runDueReminders(supabase)
  const [pendingDeletions, favorites, dueTasks] = await Promise.all([
    isAdmin
      ? getPendingDeletionCount().catch((error: unknown) => {
          console.error('[layout] pending deletion count failed', error)
          return 0
        })
      : 0,
    getFavoriteLinks().catch((error: unknown) => {
      console.error('[layout] favorites failed', error)
      return []
    }),
    countDueTasks(supabase, todayInTexas(new Date())).catch((error: unknown) => {
      console.error('[layout] due task count failed', error)
      return 0
    }),
  ])
```

and pass `dueTasks={dueTasks}` to `<AppSidebar …>`.

`src/app/(app)/notifications/page.tsx` — replace the query and the list item so it uses real columns only:

```tsx
import { taskIdsLinks } from '@/lib/tasks/tasks-db'
import { notificationHref } from '@/lib/tasks/notification-href'
```

```tsx
  const { data: notifications } = await supabase
    .from('notifications')
    .select('id, created_at, type, message, entity_id, read')
    .eq('staff_id', user?.id)
    .order('created_at', { ascending: false })
    .limit(50)

  type Row = { id: string; created_at: string; type: string; message: string; entity_id: string | null; read: boolean }
  const items = (notifications ?? []) as Row[]
  const unreadCount = items.filter((n) => !n.read).length
  const taskIds = items.filter((n) => n.type === 'task_due' && n.entity_id).map((n) => n.entity_id as string)
  const links = await taskIdsLinks(supabase, taskIds).catch(() => new Map())
```

Inside the `items.map`, type the parameter as `(n)` (no `any`), delete the two `{n.case?.id && …}` blocks, and after the inner `</div>` that closes the text column add:

```tsx
                {notificationHref(n, links) && (
                  <Button asChild variant="ghost" size="xs">
                    <Link href={notificationHref(n, links) as string}>Open</Link>
                  </Button>
                )}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/components/layout __tests__/lib/tasks`
Expected: PASS — the existing nav tests unchanged.

- [ ] **Step 5: Type check and lint**

Run: `pnpm exec tsc --noEmit`
Expected: no output.
Run: `pnpm exec eslint src/components/layout "src/app/(app)/layout.tsx" "src/app/(app)/notifications/page.tsx" src/lib/tasks`
Expected: no new problems (the notifications page loses its two `any`).

- [ ] **Step 6: Commit**

```bash
git add src/lib/tasks/notification-href.ts __tests__/lib/tasks/notification-href.test.ts src/components/layout "src/app/(app)/layout.tsx" "src/app/(app)/notifications/page.tsx" __tests__/components/layout/nav-config.test.ts
git commit -m "feat(internal_app): due task count in the sidebar and task links in the bell

The notifications page selected a case relation the production table does
not have, so it always showed nothing; it now reads the real columns.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Detail pages and Dashboard

**Files:**
- Modify: `src/app/(app)/clients/[id]/page.tsx`, `src/app/(app)/cases/[id]/page.tsx`, `src/app/(app)/eb3/[id]/page.tsx`, `src/app/(app)/dashboard/page.tsx`

**Interfaces:**
- Consumes: `TasksPanel`, `MyTasks`, `NotesPanel` (Task 6); `listTasksFor`, `listMyOpenTasks` (Task 3); `listNotes` (Task 3); `todayInTexas` (Task 2).
- Produces: nothing new.

Server pages; covered by `tsc`, `next build` and the Task 10 browser pass. A failed task or note read must not break the page: each read has `.catch` that logs and returns `[]`.

- [ ] **Step 1: Client page**

Add imports:

```tsx
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { listTasksFor } from '@/lib/tasks/tasks-db'
import { listNotes } from '@/lib/notes/notes-db'
import { todayInTexas } from '@/lib/tasks/dates'
```

After the existing `const jobs = …` line add:

```tsx
  const [tasks, notes] = await Promise.all([
    listTasksFor(supabase, { kind: 'client', id }).catch((error: unknown) => {
      console.error('[client] tasks failed', error)
      return []
    }),
    listNotes(supabase, { kind: 'client', id }).catch((error: unknown) => {
      console.error('[client] notes failed', error)
      return []
    }),
  ])
  const today = todayInTexas(new Date())
```

Replace the opening `    <div className="space-y-6 max-w-4xl">` with:

```tsx
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
    <div className="min-w-0 max-w-4xl space-y-6">
```

Replace the page's last lines

```tsx
    </div>
    </>
  )
}
```

with

```tsx
    </div>
      <aside className="space-y-4">
        <TasksPanel tasks={tasks} link={{ kind: 'client', id }} today={today} />
        <NotesPanel record={{ kind: 'client', id }} notes={notes} legacy={client.notes ?? null} isAdmin={isAdmin} />
      </aside>
    </div>
    </>
  )
}
```

Delete the old `{client.notes && ( … )}` block inside the info card (it now shows as "Earlier notes").

- [ ] **Step 2: Case page**

Add the same five imports. After the `Promise.all` that loads `isAdmin`, add:

```tsx
  const [tasks, notes] = await Promise.all([
    listTasksFor(supabase, { kind: 'case', id }).catch((error: unknown) => {
      console.error('[case] tasks failed', error)
      return []
    }),
    listNotes(supabase, { kind: 'case', id }).catch((error: unknown) => {
      console.error('[case] notes failed', error)
      return []
    }),
  ])
  const today = todayInTexas(new Date())
```

If the page has no `supabase` variable, add `const supabase = await createClient()` (import from `@/lib/supabase/server`) above it.

In the right column, directly after `<div className="col-span-12 lg:col-span-4 space-y-8">`, insert:

```tsx
          <TasksPanel tasks={tasks} link={{ kind: 'case', id }} today={today} />
          <NotesPanel record={{ kind: 'case', id }} notes={notes} legacy={c.notes ?? null} isAdmin={isAdmin} />
```

- [ ] **Step 3: EB-3 page**

Add imports:

```tsx
import { createClient } from '@/lib/supabase/server'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { listTasksFor } from '@/lib/tasks/tasks-db'
import { todayInTexas } from '@/lib/tasks/dates'
```

After the `Promise.all` that loads `eb3`, add:

```tsx
  const tasks = await listTasksFor(await createClient(), { kind: 'eb3', id: eb3.id }).catch((error: unknown) => {
    console.error('[eb3] tasks failed', error)
    return []
  })
  const today = todayInTexas(new Date())
```

(place it after the not-found check so `eb3` is non-null). Replace

```tsx
          <Eb3Timeline caseId={eb3.id} events={eb3.events} />
```

with

```tsx
          <div className="space-y-4">
            <TasksPanel tasks={tasks} link={{ kind: 'eb3', id: eb3.id }} today={today} />
            <Eb3Timeline caseId={eb3.id} events={eb3.events} />
          </div>
```

- [ ] **Step 4: Dashboard**

Add imports:

```tsx
import { MyTasks } from '@/components/tasks/MyTasks'
import { listMyOpenTasks } from '@/lib/tasks/tasks-db'
import { todayInTexas } from '@/lib/tasks/dates'
```

After `const crossSellOpportunities = await getCrossSellOpportunities()` add:

```tsx
  const myTasks = await listMyOpenTasks(supabase).catch((error: unknown) => {
    console.error('[dashboard] tasks failed', error)
    return []
  })
  const today = todayInTexas(new Date())
```

Directly after the closing `</div>` of the `{/* Summary Cards Row */}` grid, insert:

```tsx
      <MyTasks tasks={myTasks} today={today} />
```

- [ ] **Step 5: Type check, tests, lint**

Run: `pnpm exec tsc --noEmit` — Expected: no output.
Run: `pnpm exec jest` — Expected: all suites pass.
Run: `pnpm exec eslint` — Expected: at most 79 problems.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(app)/clients/[id]/page.tsx" "src/app/(app)/cases/[id]/page.tsx" "src/app/(app)/eb3/[id]/page.tsx" "src/app/(app)/dashboard/page.tsx"
git commit -m "feat(internal_app): tasks and notes on records, My tasks on the Dashboard

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Gates and build

**Files:** none changed unless a gate fails.

- [ ] **Step 1: Gates, one at a time**

Run: `pnpm exec tsc --noEmit` — Expected: no output.
Run: `pnpm exec jest` — Expected: all suites pass.
Run: `pnpm exec eslint` — Expected: at most 79 problems.
Run: `pnpm exec next build` — Expected: build succeeds.

A failing gate is fixed in the task that owns the code (new commit, `fix(internal_app): …`) with a ledger ruling.

---

### Task 10: Owner migration, prod checks, browser pass, ROADMAP

**Files:**
- Modify: `docs/ROADMAP.md` (repo root)

- [ ] **Step 1: Owner runs 024**

Copy the migration to the clipboard and ask the owner to run it in the Supabase SQL editor (never apply it with the MCP tool):

```bash
LC_ALL=en_US.UTF-8 pbcopy < supabase/migrations/024_tasks_notes.sql
```

Wait for the owner's "done" before the next step.

- [ ] **Step 2: Structure check (read-only `execute_sql`)**

```sql
select table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name in ('tasks', 'record_notes') and grantee in ('anon', 'authenticated')
order by 1, 2;
select proname, prosecdef, proconfig from pg_proc where proname = 'notify_due_tasks';
select has_function_privilege('anon', 'public.notify_due_tasks()', 'execute') as anon_exec;
```

Expected: anon has no rows; authenticated has SELECT, INSERT, DELETE on both and UPDATE on tasks (column-level, so it may not list); `prosecdef = true`, `proconfig = {search_path=""}`; `anon_exec = false`.

- [ ] **Step 3: 4-role matrix (zero residue: every block ends in ROLLBACK)**

Run each block with `execute_sql`, replacing `<ADMIN>` with the admin profile id (`select id from profiles where role = 'admin'`), `<CLIENT_USER>` with any `profiles.role = 'client'` id, and `<CLIENT>` with "doe, john"'s client id `499601d3-c93c-4990-aaac-bf377e8cfece`:

```sql
begin;
select set_config('request.jwt.claims', json_build_object('sub', '<ADMIN>', 'role', 'authenticated')::text, true);
set local role authenticated;
insert into public.tasks (title, due_on, client_id) values ('matrix', (now() at time zone 'America/Chicago')::date, '<CLIENT>');
select count(*) as my_tasks from public.tasks;
select public.notify_due_tasks() as reminders_first, public.notify_due_tasks() as reminders_second;
insert into public.record_notes (client_id, body) values ('<CLIENT>', 'matrix');
select count(*) as notes from public.record_notes;
rollback;
```

Expected: `my_tasks` ≥ 1, `reminders_first` = 1, `reminders_second` = 0, `notes` ≥ 1.

```sql
begin;
select set_config('request.jwt.claims', json_build_object('sub', '<CLIENT_USER>', 'role', 'authenticated')::text, true);
set local role authenticated;
select count(*) as tasks_seen from public.tasks;
select count(*) as notes_seen from public.record_notes;
select public.notify_due_tasks() as reminders;
rollback;
```

Expected: `0, 0, 0`; an insert attempted as this user must fail the policy (try `insert into public.tasks (title) values ('x')` in its own block and expect "new row violates row-level security policy").

```sql
begin;
set local role anon;
select count(*) from public.tasks;
rollback;
```

Expected: "permission denied for table tasks".

If there is no staff (non-admin) profile, say so in the report: the staff-sees-only-own case rests on the policy text test in Task 1 and the admin block above (an admin sees only their own tasks too).

Then run the advisors (`get_advisors` security and performance) and expect no new WARN about `tasks`, `record_notes` or `notify_due_tasks`.

- [ ] **Step 4: Browser pass (dev server `internal_app`, admin signed in, viewport 1280x800)**

1. `/cases`, `/clients`, `/eb3?view=table`, `/clients/<CLIENT>`, `/eb3/<the EB-3 case>` load without errors (no PostgREST ambiguity from the new FKs).
2. `/clients/<CLIENT>`: add task "Browser check" due today → appears in the Tasks panel; reload → Dashboard "Today" lists it with a "doe, john" link; sidebar Dashboard shows a red count; `/notifications` shows "Task due: Browser check" with Open → the client page.
3. Tick it done → moves under "Show done (1)"; untick → back.
4. Add a note "Browser note" → shows with author and time; delete it (admin) → gone.
5. Delete the task.
6. `read_console_messages` `onlyErrors` → only dev noise.
7. Clean up with read-only checks then owner-approved deletes if anything is left: `select count(*) from tasks where title = 'Browser check'`, `select count(*) from record_notes where body = 'Browser note'`, `select count(*) from notifications where type = 'task_due' and message = 'Task due: Browser check'`. The bell row cannot be deleted by staff (016); ask the owner to delete it in the SQL editor if it should not stay.

Reset the viewport with preset "desktop".

- [ ] **Step 5: Tick the ROADMAP**

In `docs/ROADMAP.md` replace:

```markdown
- [ ] Internal App Part 4/5: tasks + notes
```

with:

```markdown
- [x] Internal App Part 4/5: tasks + notes — personal tasks on Case/Client/EB-3 + Dashboard My tasks + bell reminder, Case/Client notes timeline; migration 024; shipped 2026-12-04 (specs/2026-12-04-internal-app-tasks-notes-design.md)
```

- [ ] **Step 6: Commit**

```bash
git add ../../docs/ROADMAP.md
git commit -m "docs: tick internal app tasks + notes (part 4) in ROADMAP

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
