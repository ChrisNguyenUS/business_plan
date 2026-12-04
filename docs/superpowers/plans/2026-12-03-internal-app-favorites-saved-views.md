# Internal App Favorites + Saved Views (Part 3a) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff and admins open their usual work in one click. They can save a list page's filters as a team-wide named view, pin records and views as personal favorites, and reach them from a "Favorites" group in the sidebar.

**Architecture:**
- **Data:** migration 023 adds `saved_views` (shared) and `favorites` (per user), with RLS. All grants are revoked from `authenticated`, then only what the policies use is granted back.
- **Code layers** (same as EB-3):
  - pure rules in `src/lib/views/query.ts`;
  - Supabase access in `src/lib/views/db.ts`, which takes a client and is unit-tested with `fakeSupabase`;
  - a thin `'use server'` boundary in `src/actions/views.ts`;
  - client components for the view menu, the name dialog and the star button.
- **Sidebar:** gets its favorites from `layout.tsx`. Names are read fresh on every load.

**Tech Stack:** Next.js 16.4.5 App Router, React 19, Tailwind 4, shadcn/Radix (`radix-ui` package), Lucide, Supabase (PostgREST + RLS), Jest 29 + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-03-internal-app-favorites-saved-views-design.md`

## Global Constraints

- **Scope:** touch only `apps/internal_app/` (plus `docs/`).
- **Dependencies:** no new npm dependencies. Never run `shadcn init`. The new `src/components/ui/dialog.tsx` is written by hand on top of the `radix-ui` package that `sheet.tsx` already uses.
- **Copy:** UI copy in English.
- **EB-3 partner:** never name it anywhere (code, copy, comments, commits).
- **Policies:** every policy is `TO authenticated` and gated by `(SELECT public.is_staff_or_admin())` or `(SELECT public.is_admin())`. Revoke `authenticated` before granting: Supabase default privileges give it ALL, TRUNCATE included, and N400 end-users share that role.
- **Lint:** `setState` inside `useEffect` is a lint ERROR here. Set state in event handlers, or reset by remounting.
- **Next docs:** before writing Next code, read the relevant page in `apps/internal_app/node_modules/next/dist/docs/` (server actions / `revalidatePath` / `useRouter`).
- **Gates:** run them one by one from `apps/internal_app`, never chained with `&&`:
  - `pnpm exec tsc --noEmit`
  - `pnpm exec jest`
  - `pnpm exec eslint` (≤ 81 problems, the current baseline)
  - `pnpm exec next build`
- **Git:** work on branch `claude/internal-app-favorites-views` in the root checkout (owner preference: no worktree). Commit per task. Never push or merge without the owner's yes.
- **Migration 023:** the owner applies it in the Supabase SQL Editor. The matrix check runs through MCP `execute_sql` as a self-aborting block that leaves zero rows.

## Review Focus

1. **Accented or spaced search values.** A view saved from `/clients?q=Nguyễn Văn` must still match when the browser sends `q=Nguy%E1%BB%85n+V%C4%83n` (Task 2 test).
2. **Names with emoji or accents near the limit.** Postgres `char_length` counts code points; JS `.length` counts UTF-16 units. 60 emoji must be accepted, and 61 refused (Task 3 test).
3. **A favorite whose record is gone or hidden.** Examples: a deleted client, a job seen by staff, a lead with no name and no email. The row disappears or reads "Unnamed lead", and the sidebar still renders (Task 4 tests).
4. **Fast double-click on the star.** The button is disabled while saving. A duplicate insert (23505) counts as success, so the star never flips back on a race (Tasks 3 and 9 tests).
5. **Leftover paging on save.** Saving from `/leads?page=3&status=hot` must store `status=hot` only, so the view opens on page 1 (Task 2 test).

---

### Task 0: Branch

- [ ] **Step 1: Create the branch from main**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git status --short
git switch -c claude/internal-app-favorites-views
```
Expected: `git status` shows only the untracked files that were already there (`.claude/launch.json`, `docs/superpowers/plans/2026-10-18-…`, `handoff-…`, `videos/`), and the switch succeeds.

---

### Task 1: Migration 023

**Files:**
- Create: `apps/internal_app/supabase/migrations/023_favorites_saved_views.sql`
- Test: `apps/internal_app/__tests__/lib/views/migration.test.ts`

**Interfaces:**
- Produces:
  - table `saved_views(id, page, name, query, created_by, created_at)`
  - table `favorites(id, user_id, kind, record_id, view_id, created_at)`
  - page list `cases, clients, eb3, jobs, leads`
  - kind list `client, eb3, case, job, lead, view`

- [ ] **Step 1: Write the failing test**

```ts
// __tests__/lib/views/migration.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/023_favorites_saved_views.sql'), 'utf8')
const policies = sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []

function quotedList(re: RegExp): string[] {
  const match = re.exec(sql)
  if (!match) throw new Error(`not found in 023: ${re}`)
  return match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

describe('migration 023', () => {
  it('knows the five list pages and the six favorite kinds', () => {
    expect(quotedList(/saved_views_page_known CHECK \(page IN \(([^)]*)\)\)/)).toEqual(['cases', 'clients', 'eb3', 'jobs', 'leads'])
    expect(quotedList(/favorites_kind_known CHECK \(kind IN \(([^)]*)\)\)/)).toEqual(['client', 'eb3', 'case', 'job', 'lead', 'view'])
  })

  it('takes every default right back from authenticated before granting', () => {
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.saved_views, public\.favorites FROM anon, PUBLIC, authenticated;/)
    expect(sql).not.toMatch(/GRANT ALL/i)
    expect(sql).not.toMatch(/TRUNCATE/i)
  })

  it('lets only the view name be edited, and favorites never be edited', () => {
    expect(sql).toMatch(/GRANT UPDATE \(name\) ON TABLE public\.saved_views TO authenticated;/)
    expect(sql).not.toMatch(/GRANT[^;]*UPDATE[^;]*public\.favorites/)
    expect(policies.some((p) => /ON public\.favorites\s+FOR UPDATE/.test(p))).toBe(false)
  })

  it('has seven policies, each for signed-in staff or admins only', () => {
    expect(policies).toHaveLength(7)
    for (const p of policies) {
      expect(p).toMatch(/TO authenticated/)
      expect(p).toMatch(/public\.is_staff_or_admin\(\)/)
    }
  })

  it('hides jobs views from staff and pins the owner on writes', () => {
    const views = policies.filter((p) => p.includes('ON public.saved_views'))
    for (const p of views) expect(p).toMatch(/page <> 'jobs' OR \(SELECT public\.is_admin\(\)\)/)
    expect(views.find((p) => /FOR INSERT/.test(p))).toMatch(/created_by = \(SELECT auth\.uid\(\)\)/)
    for (const p of policies.filter((p) => p.includes('ON public.favorites'))) {
      expect(p).toMatch(/user_id = \(SELECT auth\.uid\(\)\)/)
    }
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run (from `apps/internal_app`): `pnpm exec jest __tests__/lib/views/migration.test.ts`
Expected: FAIL with `ENOENT … 023_favorites_saved_views.sql`

- [ ] **Step 3: Write the migration**

```sql
-- 023_favorites_saved_views.sql
--
-- Part 3a of the internal app redesign (spec 2026-12-03-internal-app-favorites-saved-views-design.md):
--   saved_views : named list filters, shared with the whole team (jobs views: admins only)
--   favorites   : per-user pins to a record (client / eb3 / case / job / lead) or a saved view
--
-- favorites.record_id has no FK on purpose: one column points at five tables.
-- A pin to a missing or hidden record is just not shown (src/lib/views/db.ts).
-- Supabase default privileges give `authenticated` ALL on new tables (TRUNCATE
-- included, which ignores RLS), and N400 end-users are `authenticated` too, so
-- every right is revoked first and only what the policies use is granted back.

BEGIN;

CREATE TABLE public.saved_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page text NOT NULL CONSTRAINT saved_views_page_known CHECK (page IN ('cases', 'clients', 'eb3', 'jobs', 'leads')),
  name text NOT NULL CONSTRAINT saved_views_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  query text NOT NULL DEFAULT '' CONSTRAINT saved_views_query_length CHECK (char_length(query) <= 500),
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX saved_views_page_idx ON public.saved_views (page);
CREATE INDEX saved_views_created_by_idx ON public.saved_views (created_by);

CREATE TABLE public.favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CONSTRAINT favorites_kind_known CHECK (kind IN ('client', 'eb3', 'case', 'job', 'lead', 'view')),
  record_id uuid,
  view_id uuid REFERENCES public.saved_views(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT favorites_one_target CHECK ((kind = 'view') = (view_id IS NOT NULL) AND (kind = 'view') = (record_id IS NULL)),
  CONSTRAINT favorites_record_once UNIQUE (user_id, kind, record_id),
  CONSTRAINT favorites_view_once UNIQUE (user_id, view_id)
);
-- user_id lookups use favorites_record_once (it leads with user_id); view_id needs its own for the cascade.
CREATE INDEX favorites_view_id_idx ON public.favorites (view_id);

ALTER TABLE public.saved_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.saved_views, public.favorites FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.saved_views, public.favorites TO authenticated;
GRANT UPDATE (name) ON TABLE public.saved_views TO authenticated;

CREATE POLICY "saved_views staff read" ON public.saved_views
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND (page <> 'jobs' OR (SELECT public.is_admin())));
CREATE POLICY "saved_views staff insert" ON public.saved_views
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND (page <> 'jobs' OR (SELECT public.is_admin()))
    AND created_by = (SELECT auth.uid()));
CREATE POLICY "saved_views owner update" ON public.saved_views
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND (page <> 'jobs' OR (SELECT public.is_admin()))
    AND (created_by = (SELECT auth.uid()) OR (SELECT public.is_admin())))
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND (page <> 'jobs' OR (SELECT public.is_admin()))
    AND (created_by = (SELECT auth.uid()) OR (SELECT public.is_admin())));
CREATE POLICY "saved_views owner delete" ON public.saved_views
  FOR DELETE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND (page <> 'jobs' OR (SELECT public.is_admin()))
    AND (created_by = (SELECT auth.uid()) OR (SELECT public.is_admin())));

CREATE POLICY "favorites own read" ON public.favorites
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND user_id = (SELECT auth.uid()));
CREATE POLICY "favorites own insert" ON public.favorites
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND user_id = (SELECT auth.uid()));
CREATE POLICY "favorites own delete" ON public.favorites
  FOR DELETE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND user_id = (SELECT auth.uid()));

COMMIT;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/lib/views/migration.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/023_favorites_saved_views.sql apps/internal_app/__tests__/lib/views/migration.test.ts
git commit -m "feat(internal_app): migration 023 for saved views and favorites"
```

---

### Task 2: View query rules

**Files:**
- Create: `apps/internal_app/src/lib/views/query.ts`
- Test: `apps/internal_app/__tests__/lib/views/query.test.ts`

**Interfaces:**
- Produces:
  - `VIEW_PAGES: Record<ViewPage, readonly string[]>`
  - `type ViewPage = 'cases' | 'clients' | 'eb3' | 'jobs' | 'leads'`
  - `FAVORITE_KINDS`
  - `type FavoriteKind = 'client' | 'eb3' | 'case' | 'job' | 'lead' | 'view'`
  - `isViewPage(v: unknown): v is ViewPage`
  - `isFavoriteKind(v: unknown): v is FavoriteKind`
  - `type RawSearch = string | URLSearchParams | Record<string, string | string[] | undefined>`
  - `normalizeQuery(page: ViewPage, search: RawSearch): string`
  - `viewHref(page: ViewPage, query: string): string`
  - `matchView<T extends { query: string }>(page: ViewPage, search: RawSearch, views: readonly T[]): T | null`
  - `interface SavedViewRow { id: string; page: ViewPage; name: string; query: string; created_by: string }`
  - `interface SavedViewState { page: ViewPage; search: string; views: { id: string; name: string; href: string }[]; current: { id: string; name: string } | null; canEdit: boolean; isFavorite: boolean }`
  - `savedViewState(page, search, rows: readonly SavedViewRow[], viewer: { id: string; isAdmin: boolean }, favoriteViewIds: readonly string[]): SavedViewState`

- [ ] **Step 1: Write the failing test**

```ts
// __tests__/lib/views/query.test.ts
import {
  isFavoriteKind,
  isViewPage,
  matchView,
  normalizeQuery,
  savedViewState,
  viewHref,
  type SavedViewRow,
} from '@/lib/views/query'

describe('normalizeQuery', () => {
  it('keeps only the page filter keys, sorted, and drops paging', () => {
    expect(normalizeQuery('leads', '?status=hot&page=3&utm=x&q=an')).toBe('q=an&status=hot')
  })

  it('takes the first value of a repeated key and trims it', () => {
    expect(normalizeQuery('jobs', { status: ['  open ', 'done'], service: 'tax' })).toBe('service=tax&status=open')
  })

  it('drops empty values and returns an empty string when nothing is left', () => {
    expect(normalizeQuery('clients', { q: '   ' })).toBe('')
    expect(normalizeQuery('cases', '')).toBe('')
  })

  it('treats an accented search the same whether typed or URL-encoded', () => {
    expect(normalizeQuery('clients', '?q=Nguy%E1%BB%85n+V%C4%83n')).toBe(normalizeQuery('clients', { q: 'Nguyễn Văn' }))
  })
})

it('builds the link of a view', () => {
  expect(viewHref('eb3', '')).toBe('/eb3')
  expect(viewHref('eb3', 'stage=nvc&view=table')).toBe('/eb3?stage=nvc&view=table')
})

it('matches a view whatever the key order of the address', () => {
  const views = [{ id: 'a', query: 'q=an&status=hot' }, { id: 'b', query: '' }]
  expect(matchView('leads', 'status=hot&q=an', views)?.id).toBe('a')
  expect(matchView('leads', '', views)?.id).toBe('b')
  expect(matchView('leads', 'status=cold', views)).toBeNull()
})

it('guards page and kind names', () => {
  expect(isViewPage('eb3')).toBe(true)
  expect(isViewPage('toString')).toBe(false)
  expect(isFavoriteKind('view')).toBe(true)
  expect(isFavoriteKind('profile')).toBe(false)
})

describe('savedViewState', () => {
  const rows: SavedViewRow[] = [
    { id: 'v1', page: 'leads', name: 'Hot leads', query: 'status=hot', created_by: 'u1' },
    { id: 'v2', page: 'leads', name: 'An', query: 'q=an', created_by: 'u2' },
  ]

  it('lists the views and marks the one the address matches', () => {
    const s = savedViewState('leads', { status: 'hot', page: '2' }, rows, { id: 'u1', isAdmin: false }, ['v1'])
    expect(s.search).toBe('status=hot')
    expect(s.views).toEqual([
      { id: 'v1', name: 'Hot leads', href: '/leads?status=hot' },
      { id: 'v2', name: 'An', href: '/leads?q=an' },
    ])
    expect(s.current).toEqual({ id: 'v1', name: 'Hot leads' })
    expect(s.canEdit).toBe(true)
    expect(s.isFavorite).toBe(true)
  })

  it('lets staff edit only their own views, and admins edit any', () => {
    expect(savedViewState('leads', 'q=an', rows, { id: 'u1', isAdmin: false }, []).canEdit).toBe(false)
    expect(savedViewState('leads', 'q=an', rows, { id: 'u1', isAdmin: true }, []).canEdit).toBe(true)
  })

  it('has no current view when nothing matches', () => {
    const s = savedViewState('leads', 'status=cold', rows, { id: 'u1', isAdmin: true }, ['v1'])
    expect(s.current).toBeNull()
    expect(s.canEdit).toBe(false)
    expect(s.isFavorite).toBe(false)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/lib/views/query.test.ts`
Expected: FAIL with `Cannot find module '@/lib/views/query'`

- [ ] **Step 3: Write the implementation**

```ts
// src/lib/views/query.ts
/**
 * Saved views are plain links: a page plus its filter query string. This file
 * decides which URL keys count as a page's filters, so the same filters always
 * give the same stored string, whatever their order or paging.
 * Renaming a page's filter key? Update VIEW_PAGES, or old views stop matching.
 */
export const VIEW_PAGES = {
  cases: ['status'],
  clients: ['q'],
  eb3: ['view', 'q', 'stage', 'branch', 'side'],
  jobs: ['status', 'service'],
  leads: ['q', 'status', 'hidden'],
} as const satisfies Record<string, readonly string[]>

export type ViewPage = keyof typeof VIEW_PAGES

export const FAVORITE_KINDS = ['client', 'eb3', 'case', 'job', 'lead', 'view'] as const
export type FavoriteKind = (typeof FAVORITE_KINDS)[number]

export function isViewPage(value: unknown): value is ViewPage {
  return typeof value === 'string' && Object.hasOwn(VIEW_PAGES, value)
}

export function isFavoriteKind(value: unknown): value is FavoriteKind {
  return typeof value === 'string' && (FAVORITE_KINDS as readonly string[]).includes(value)
}

export type RawSearch = string | URLSearchParams | Record<string, string | string[] | undefined>

function toParams(search: RawSearch): URLSearchParams {
  if (typeof search === 'string') return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  if (search instanceof URLSearchParams) return search
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(search)) {
    for (const one of [value].flat()) if (one !== undefined) params.append(key, one)
  }
  return params
}

/** The page's filters only, first value of each, trimmed, keys sorted: "a=1&b=2". */
export function normalizeQuery(page: ViewPage, search: RawSearch): string {
  const params = toParams(search)
  const out = new URLSearchParams()
  for (const key of [...VIEW_PAGES[page]].sort()) {
    const value = params.get(key)?.trim()
    if (value) out.set(key, value)
  }
  return out.toString()
}

export function viewHref(page: ViewPage, query: string): string {
  return query ? `/${page}?${query}` : `/${page}`
}

export function matchView<T extends { query: string }>(page: ViewPage, search: RawSearch, views: readonly T[]): T | null {
  const query = normalizeQuery(page, search)
  return views.find((view) => view.query === query) ?? null
}

export interface SavedViewRow {
  id: string
  page: ViewPage
  name: string
  query: string
  created_by: string
}

export interface SavedViewState {
  page: ViewPage
  /** The current address, normalized: what "Save current view…" stores. */
  search: string
  views: { id: string; name: string; href: string }[]
  current: { id: string; name: string } | null
  canEdit: boolean
  isFavorite: boolean
}

export function savedViewState(
  page: ViewPage,
  search: RawSearch,
  rows: readonly SavedViewRow[],
  viewer: { id: string; isAdmin: boolean },
  favoriteViewIds: readonly string[]
): SavedViewState {
  const current = matchView(page, search, rows)
  return {
    page,
    search: normalizeQuery(page, search),
    views: rows.map((row) => ({ id: row.id, name: row.name, href: viewHref(page, row.query) })),
    current: current ? { id: current.id, name: current.name } : null,
    canEdit: !!current && (viewer.isAdmin || current.created_by === viewer.id),
    isFavorite: !!current && favoriteViewIds.includes(current.id),
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/lib/views/query.test.ts`
Expected: PASS (11 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/views/query.ts apps/internal_app/__tests__/lib/views/query.test.ts
git commit -m "feat(internal_app): saved view query rules"
```

---

### Task 3: Database layer for views and favorites

**Files:**
- Create: `apps/internal_app/src/lib/views/db.ts`
- Test: `apps/internal_app/__tests__/lib/views/db.test.ts`

**Interfaces:**
- Consumes: from Task 2, `FavoriteKind`, `SavedViewRow`, `ViewPage`. From `@/lib/jobs/types`, `Result<T>`.
- Produces:
  - `type Db = Pick<SupabaseClient, 'from'>`
  - `NAME_ERROR = 'Name must be 1–60 characters.'`
  - `NOT_YOURS = 'View not found or not yours to change.'`
  - `FAVORITE_ERROR = 'Could not update favorites.'`
  - `cleanName(name: string): string | null`
  - `listViews(db, page): Promise<SavedViewRow[]>` (throws on error)
  - `createView(db, { page, name, query }): Promise<Result<{ id: string }>>`
  - `renameView(db, id, name): Promise<Result<null>>`
  - `deleteView(db, id): Promise<Result<null>>`
  - `interface FavoriteRow { id: string; kind: FavoriteKind; record_id: string | null; view_id: string | null; created_at: string }`
  - `listFavorites(db): Promise<FavoriteRow[]>` (throws on error)
  - `addFavorite(db, kind, target): Promise<Result<null>>`
  - `removeFavorite(db, kind, target): Promise<Result<null>>`
  - `isFavorite(db, kind, target): Promise<boolean>`

- [ ] **Step 1: Write the failing test**

```ts
// __tests__/lib/views/db.test.ts
import {
  FAVORITE_ERROR,
  NAME_ERROR,
  NOT_YOURS,
  addFavorite,
  createView,
  deleteView,
  isFavorite,
  listFavorites,
  listViews,
  removeFavorite,
  renameView,
} from '@/lib/views/db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

describe('views', () => {
  it('lists the views of one page by name', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [] }))
    await listViews(client, 'leads')
    expect(ops[0].table).toBe('saved_views')
    expect(has(ops[0], 'eq', 'page', 'leads')).toBe(true)
    expect(has(ops[0], 'order', 'name')).toBe(true)
  })

  it('refuses an empty or 61-character name before calling the database', async () => {
    const { client, ops } = fakeSupabase()
    expect(await createView(client, { page: 'leads', name: '   ', query: '' })).toEqual({ ok: false, error: NAME_ERROR })
    expect(await createView(client, { page: 'leads', name: 'x'.repeat(61), query: '' })).toEqual({ ok: false, error: NAME_ERROR })
    expect(await renameView(client, 'v1', '')).toEqual({ ok: false, error: NAME_ERROR })
    expect(ops).toHaveLength(0)
  })

  it('counts characters, not UTF-16 units: 60 emoji fit', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: { id: 'v1' } }))
    expect(await createView(client, { page: 'leads', name: ' ' + '😀'.repeat(60), query: 'status=hot' })).toEqual({
      ok: true,
      value: { id: 'v1' },
    })
    expect(ops[0].payload).toEqual({ page: 'leads', name: '😀'.repeat(60), query: 'status=hot' })
  })

  it('says so when a rename or delete touches no row', async () => {
    const { client } = fakeSupabase(() => ({ data: [] }))
    expect(await renameView(client, 'v1', 'New')).toEqual({ ok: false, error: NOT_YOURS })
    expect(await deleteView(client, 'v1')).toEqual({ ok: false, error: NOT_YOURS })
  })

  it('renames and deletes when one row is touched', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: 'v1' }] }))
    expect(await renameView(client, 'v1', ' New ')).toEqual({ ok: true, value: null })
    expect(ops[0].payload).toEqual({ name: 'New' })
    expect(await deleteView(client, 'v1')).toEqual({ ok: true, value: null })
    expect(ops[1].action).toBe('delete')
  })
})

describe('favorites', () => {
  it('lists my favorites oldest first', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [] }))
    await listFavorites(client)
    expect(has(ops[0], 'order', 'created_at')).toBe(true)
  })

  it('pins a record by record_id and a view by view_id', async () => {
    const { client, ops } = fakeSupabase()
    await addFavorite(client, 'client', 'c1')
    await addFavorite(client, 'view', 'v1')
    expect(ops[0].payload).toEqual({ kind: 'client', record_id: 'c1' })
    expect(ops[1].payload).toEqual({ kind: 'view', view_id: 'v1' })
  })

  it('treats pinning twice as success', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'dup', code: '23505' } }))
    expect(await addFavorite(client, 'case', 'k1')).toEqual({ ok: true, value: null })
  })

  it('reports any other failure in plain words', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'denied', code: '42501' } }))
    expect(await addFavorite(client, 'case', 'k1')).toEqual({ ok: false, error: FAVORITE_ERROR })
    expect(await removeFavorite(client, 'case', 'k1')).toEqual({ ok: false, error: FAVORITE_ERROR })
  })

  it('unpins by kind and target', async () => {
    const { client, ops } = fakeSupabase()
    await removeFavorite(client, 'view', 'v1')
    expect(ops[0].action).toBe('delete')
    expect(has(ops[0], 'eq', 'kind', 'view')).toBe(true)
    expect(has(ops[0], 'eq', 'view_id', 'v1')).toBe(true)
  })

  it('knows whether a record is pinned, and says no on error', async () => {
    expect(await isFavorite(fakeSupabase(() => ({ data: [{ id: 'f1' }] })).client, 'lead', 'l1')).toBe(true)
    expect(await isFavorite(fakeSupabase(() => ({ data: [] })).client, 'lead', 'l1')).toBe(false)
    expect(await isFavorite(fakeSupabase(() => ({ error: { message: 'x' } })).client, 'lead', 'l1')).toBe(false)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/lib/views/db.test.ts`
Expected: FAIL with `Cannot find module '@/lib/views/db'`

- [ ] **Step 3: Write the implementation**

```ts
// src/lib/views/db.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import type { FavoriteKind, SavedViewRow, ViewPage } from '@/lib/views/query'

// Supabase access for saved views and favorites. Who may do what is decided by
// RLS (migration 023); these functions only shape calls and errors.

export type Db = Pick<SupabaseClient, 'from'>

export const NAME_ERROR = 'Name must be 1–60 characters.'
export const NOT_YOURS = 'View not found or not yours to change.'
export const FAVORITE_ERROR = 'Could not update favorites.'

const OK: Result<null> = { ok: true, value: null }

/** Trimmed name, or null when it is empty or longer than 60 characters (code points, like Postgres). */
export function cleanName(name: string): string | null {
  const trimmed = name.trim()
  const length = [...trimmed].length
  return length >= 1 && length <= 60 ? trimmed : null
}

export async function listViews(db: Db, page: ViewPage): Promise<SavedViewRow[]> {
  const { data, error } = await db
    .from('saved_views')
    .select('id, page, name, query, created_by')
    .eq('page', page)
    .order('name')
  if (error) throw error
  return (data ?? []) as SavedViewRow[]
}

export async function createView(
  db: Db,
  input: { page: ViewPage; name: string; query: string }
): Promise<Result<{ id: string }>> {
  const name = cleanName(input.name)
  if (!name) return { ok: false, error: NAME_ERROR }
  const { data, error } = await db
    .from('saved_views')
    .insert({ page: input.page, name, query: input.query })
    .select('id')
    .single()
  if (error || !data) return { ok: false, error: 'Could not save the view.' }
  return { ok: true, value: { id: (data as { id: string }).id } }
}

export async function renameView(db: Db, id: string, name: string): Promise<Result<null>> {
  const clean = cleanName(name)
  if (!clean) return { ok: false, error: NAME_ERROR }
  const { data, error } = await db.from('saved_views').update({ name: clean }).eq('id', id).select('id')
  if (error) return { ok: false, error: 'Could not rename the view.' }
  return (data ?? []).length > 0 ? OK : { ok: false, error: NOT_YOURS }
}

export async function deleteView(db: Db, id: string): Promise<Result<null>> {
  const { data, error } = await db.from('saved_views').delete().eq('id', id).select('id')
  if (error) return { ok: false, error: 'Could not delete the view.' }
  return (data ?? []).length > 0 ? OK : { ok: false, error: NOT_YOURS }
}

export interface FavoriteRow {
  id: string
  kind: FavoriteKind
  record_id: string | null
  view_id: string | null
  created_at: string
}

const targetColumn = (kind: FavoriteKind) => (kind === 'view' ? 'view_id' : 'record_id')

/** The signed-in user's favorites (RLS keeps everyone else's out), oldest first. */
export async function listFavorites(db: Db): Promise<FavoriteRow[]> {
  const { data, error } = await db
    .from('favorites')
    .select('id, kind, record_id, view_id, created_at')
    .order('created_at')
  if (error) throw error
  return (data ?? []) as FavoriteRow[]
}

export async function addFavorite(db: Db, kind: FavoriteKind, target: string): Promise<Result<null>> {
  const { error } = await db.from('favorites').insert({ kind, [targetColumn(kind)]: target })
  if (!error || error.code === '23505') return OK // already pinned = pinned
  return { ok: false, error: FAVORITE_ERROR }
}

export async function removeFavorite(db: Db, kind: FavoriteKind, target: string): Promise<Result<null>> {
  const { error } = await db.from('favorites').delete().eq('kind', kind).eq(targetColumn(kind), target)
  return error ? { ok: false, error: FAVORITE_ERROR } : OK
}

/** A star that cannot be read shows as off; it never breaks the page. */
export async function isFavorite(db: Db, kind: FavoriteKind, target: string): Promise<boolean> {
  const { data, error } = await db
    .from('favorites')
    .select('id')
    .eq('kind', kind)
    .eq(targetColumn(kind), target)
    .limit(1)
  return !error && (data ?? []).length > 0
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/lib/views/db.test.ts`
Expected: PASS (11 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/views/db.ts apps/internal_app/__tests__/lib/views/db.test.ts
git commit -m "feat(internal_app): database layer for saved views and favorites"
```

---

### Task 4: Resolve favorites into sidebar links

**Files:**
- Modify: `apps/internal_app/src/lib/views/db.ts` (append)
- Test: `apps/internal_app/__tests__/lib/views/resolve-favorites.test.ts`

**Interfaces:**
- Consumes:
  - from Task 3, `Db`, `FavoriteRow`;
  - from Task 2, `viewHref`, `FavoriteKind`;
  - `SERVICE_LABELS` from `@/lib/jobs/filters`;
  - `clientName(client)` from `@/lib/eb3/list` (`"Last, First"`, or `"Unknown client"`).
- Produces:
  - `interface FavoriteLink { id: string; kind: FavoriteKind; label: string; href: string }`
  - `resolveFavorites(db: Db, favorites: readonly FavoriteRow[]): Promise<FavoriteLink[]>`

Ruling vs spec §3.3: lead labels are read from `n400_leads_view` (`user_id, full_name, email`, aliased `id:user_id`), not from `profiles`. That is the source the lead pages already read through staff RLS. The label is still the name, or the email when there is no name.

- [ ] **Step 1: Write the failing test**

```ts
// __tests__/lib/views/resolve-favorites.test.ts
import { resolveFavorites, type FavoriteRow } from '@/lib/views/db'
import { SERVICE_LABELS } from '@/lib/jobs/filters'
import { fakeSupabase, type Op, type Reply } from '../deletion/fake-supabase'
import type { FavoriteKind } from '@/lib/views/query'

let n = 0
const fav = (kind: FavoriteKind, target: string): FavoriteRow => ({
  id: `f${++n}`,
  kind,
  record_id: kind === 'view' ? null : target,
  view_id: kind === 'view' ? target : null,
  created_at: `2026-12-0${n}T00:00:00Z`,
})

const ROWS: Record<string, unknown[]> = {
  clients: [{ id: 'c1', first_name: 'An', last_name: 'Nguyen' }],
  eb3_cases: [{ id: 'e1', client: { first_name: 'Binh', last_name: 'Tran' } }],
  cases: [{ id: 'k1', case_type: 'family', primary_client: { first_name: 'Chi', last_name: 'Le' } }],
  jobs: [{ id: 'j1', service_type: 'tax', client: { first_name: 'Dung', last_name: 'Pham' } }],
  n400_leads_view: [
    { id: 'l1', full_name: null, email: 'lead@example.com' },
    { id: 'l2', full_name: null, email: null },
  ],
  saved_views: [{ id: 'v1', page: 'leads', name: 'Hot leads', query: 'status=hot' }],
}
const allRows = (op: Op): Reply => ({ data: ROWS[op.table] ?? [] })

it('labels every kind and keeps the pinned order', async () => {
  const { client } = fakeSupabase(allRows)
  const links = await resolveFavorites(client, [
    fav('view', 'v1'),
    fav('client', 'c1'),
    fav('eb3', 'e1'),
    fav('case', 'k1'),
    fav('job', 'j1'),
    fav('lead', 'l1'),
    fav('lead', 'l2'),
  ])
  expect(links.map((l) => [l.kind, l.label, l.href])).toEqual([
    ['view', 'Hot leads', '/leads?status=hot'],
    ['client', 'Nguyen, An', '/clients/c1'],
    ['eb3', 'Tran, Binh', '/eb3/e1'],
    ['case', 'Chi Le · family', '/cases/k1'],
    ['job', `Dung Pham · ${SERVICE_LABELS.tax}`, '/jobs/j1'],
    ['lead', 'lead@example.com', '/leads/l1'],
    ['lead', 'Unnamed lead', '/leads/l2'],
  ])
})

it('asks the database once per kind', async () => {
  const { client, ops } = fakeSupabase(allRows)
  await resolveFavorites(client, [fav('client', 'c1'), fav('client', 'c2'), fav('lead', 'l1')])
  expect(ops.map((op) => op.table).sort()).toEqual(['clients', 'n400_leads_view'])
  expect(ops.find((op) => op.table === 'clients')?.calls).toContainEqual(['in', 'id', ['c1', 'c2']])
})

it('drops records that are gone or hidden, and a whole kind whose query fails', async () => {
  const { client } = fakeSupabase((op) => (op.table === 'jobs' ? { error: { message: 'denied' } } : allRows(op)))
  const links = await resolveFavorites(client, [fav('client', 'gone'), fav('job', 'j1'), fav('client', 'c1')])
  expect(links.map((l) => l.href)).toEqual(['/clients/c1'])
})

it('makes no call when there is nothing pinned', async () => {
  const { client, ops } = fakeSupabase()
  expect(await resolveFavorites(client, [])).toEqual([])
  expect(ops).toHaveLength(0)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/lib/views/resolve-favorites.test.ts`
Expected: FAIL with `resolveFavorites is not a function` (or a TS "has no exported member" error)

- [ ] **Step 3: Append the implementation to `src/lib/views/db.ts`**

Add these imports at the top of the file, next to the existing ones:

```ts
import { SERVICE_LABELS } from '@/lib/jobs/filters'
import type { JobServiceType } from '@/lib/jobs/types'
import { clientName } from '@/lib/eb3/list'
import { viewHref } from '@/lib/views/query'
```

Append at the end of the file:

```ts
export interface FavoriteLink {
  id: string
  kind: FavoriteKind
  label: string
  href: string
}

type Person = { first_name: string | null; last_name: string | null }
type Link = Pick<FavoriteLink, 'label' | 'href'>

/** PostgREST returns a to-one embed as an object, but its types allow an array. */
const one = <T>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? value[0] ?? null : value ?? null)

const firstLast = (person: Person | null) =>
  (person ? [person.first_name, person.last_name].filter(Boolean).join(' ') : '') || 'Unknown client'

async function load<R extends { id: string }>(
  query: PromiseLike<{ data: unknown; error: unknown }>,
  toLink: (row: R) => Link
): Promise<Map<string, Link>> {
  const { data, error } = await query
  if (error) throw error
  return new Map(((data ?? []) as R[]).map((row) => [row.id, toLink(row)]))
}

// One query per kind, `in('id', ids)`. RLS decides what comes back.
const LOADERS: Record<FavoriteKind, (db: Db, ids: string[]) => Promise<Map<string, Link>>> = {
  client: (db, ids) =>
    load<{ id: string } & Person>(db.from('clients').select('id, first_name, last_name').in('id', ids), (r) => ({
      label: clientName(r as { first_name: string; last_name: string }),
      href: `/clients/${r.id}`,
    })),
  eb3: (db, ids) =>
    load<{ id: string; client: Person | Person[] | null }>(
      db.from('eb3_cases').select('id, client:clients!eb3_cases_client_id_fkey(first_name, last_name)').in('id', ids),
      (r) => ({ label: clientName(one(r.client) as { first_name: string; last_name: string } | null), href: `/eb3/${r.id}` })
    ),
  case: (db, ids) =>
    load<{ id: string; case_type: string | null; primary_client: Person | Person[] | null }>(
      db
        .from('cases')
        .select('id, case_type, primary_client:clients!cases_primary_client_id_fkey(first_name, last_name)')
        .in('id', ids),
      (r) => ({
        label: [firstLast(one(r.primary_client)), r.case_type].filter(Boolean).join(' · '),
        href: `/cases/${r.id}`,
      })
    ),
  job: (db, ids) =>
    load<{ id: string; service_type: JobServiceType; client: Person | Person[] | null }>(
      db.from('jobs').select('id, service_type, client:clients(first_name, last_name)').in('id', ids),
      (r) => ({
        label: `${firstLast(one(r.client))} · ${SERVICE_LABELS[r.service_type] ?? r.service_type}`,
        href: `/jobs/${r.id}`,
      })
    ),
  lead: (db, ids) =>
    load<{ id: string; full_name: string | null; email: string | null }>(
      db.from('n400_leads_view').select('id:user_id, full_name, email').in('user_id', ids),
      (r) => ({ label: r.full_name || r.email || 'Unnamed lead', href: `/leads/${r.id}` })
    ),
  view: (db, ids) =>
    load<{ id: string; page: SavedViewRow['page']; name: string; query: string }>(
      db.from('saved_views').select('id, page, name, query').in('id', ids),
      (r) => ({ label: r.name, href: viewHref(r.page, r.query) })
    ),
}

const targetOf = (fav: FavoriteRow) => (fav.kind === 'view' ? fav.view_id : fav.record_id) ?? ''

/**
 * Sidebar links for my favorites, names read fresh. A record that is gone or
 * hidden is left out, and a kind whose query fails is left out whole: the
 * sidebar never breaks because of a favorite. Order is the pinned order.
 */
export async function resolveFavorites(db: Db, favorites: readonly FavoriteRow[]): Promise<FavoriteLink[]> {
  const kinds = [...new Set(favorites.map((fav) => fav.kind))]
  const found = new Map(
    await Promise.all(
      kinds.map(async (kind) => {
        const ids = favorites.filter((fav) => fav.kind === kind).map(targetOf)
        try {
          return [kind, await LOADERS[kind](db, ids)] as const
        } catch (error) {
          console.error(`[favorites] could not read ${kind} names`, error)
          return [kind, new Map<string, Link>()] as const
        }
      })
    )
  )
  return favorites.flatMap((fav) => {
    const link = found.get(fav.kind)?.get(targetOf(fav))
    return link ? [{ id: fav.id, kind: fav.kind, ...link }] : []
  })
}
```

Note on the lead loader: `.in('user_id', ids)` filters on the real column, and the select aliases it to `id`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/lib/views/`
Expected: PASS (all view tests: migration, query, db, resolve-favorites). The "drops … a whole kind" test prints one `console.error` line. That is expected.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/views/db.ts apps/internal_app/__tests__/lib/views/resolve-favorites.test.ts
git commit -m "feat(internal_app): resolve favorites into sidebar links"
```

---

### Task 5: Server actions

**Files:**
- Create: `apps/internal_app/src/actions/views.ts`
- Test: `apps/internal_app/__tests__/actions/views.test.ts`

**Interfaces:**
- Consumes: everything in Tasks 2–4. Also `createClient` from `@/lib/supabase/server`, `isUuid` from `@/lib/jobs/validation`, and `revalidatePath` from `next/cache`.
- Produces:
  - `getSavedViewState(page: ViewPage, search: RawSearch): Promise<SavedViewState | null>`
  - `getFavoriteLinks(): Promise<FavoriteLink[]>` (throws; the caller catches)
  - `getIsFavorite(kind: FavoriteKind, target: string): Promise<boolean>`
  - `saveView(page: string, search: string, name: string): Promise<Result<{ href: string }>>`
  - `renameSavedView(id: string, name: string): Promise<Result<null>>`
  - `deleteSavedView(id: string): Promise<Result<null>>`
  - `toggleFavorite(kind: string, target: string, on: boolean): Promise<Result<null>>`

First read `apps/internal_app/node_modules/next/dist/docs/` for server actions and `revalidatePath` (`grep -ril revalidatePath node_modules/next/dist/docs | head`).

- [ ] **Step 1: Write the failing test**

```ts
// __tests__/actions/views.test.ts
import { deleteSavedView, saveView, toggleFavorite } from '@/actions/views'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { fakeSupabase } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))

const ID = '11111111-1111-4111-8111-111111111111'

beforeEach(() => jest.clearAllMocks())

it('refuses an unknown page or kind before touching the database', async () => {
  expect(await saveView('admin', '', 'x')).toEqual({ ok: false, error: 'Unknown page.' })
  expect(await toggleFavorite('profile', ID, true)).toEqual({ ok: false, error: 'Unknown favorite.' })
  expect(await toggleFavorite('client', 'not-a-uuid', true)).toEqual({ ok: false, error: 'Unknown favorite.' })
  expect(await deleteSavedView('nope')).toEqual({ ok: false, error: 'Unknown view.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('stores the normalized filters and returns the view link', async () => {
  const fake = fakeSupabase(() => ({ data: { id: ID } }))
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  const result = await saveView('leads', 'page=3&status=hot&utm=x', 'Hot')
  expect(result).toEqual({ ok: true, value: { href: '/leads?status=hot' } })
  expect(fake.ops[0].payload).toEqual({ page: 'leads', name: 'Hot', query: 'status=hot' })
  expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
})

it('does not refresh the app when the database refuses', async () => {
  const fake = fakeSupabase(() => ({ error: { message: 'denied', code: '42501' } }))
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  expect((await toggleFavorite('client', ID, true)).ok).toBe(false)
  expect(revalidatePath).not.toHaveBeenCalled()
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/actions/views.test.ts`
Expected: FAIL with `Cannot find module '@/actions/views'`

- [ ] **Step 3: Write the implementation**

```ts
// src/actions/views.ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as db from '@/lib/views/db'
import {
  isFavoriteKind,
  isViewPage,
  normalizeQuery,
  savedViewState,
  viewHref,
  type FavoriteKind,
  type RawSearch,
  type SavedViewState,
  type ViewPage,
} from '@/lib/views/query'

// Thin Next.js boundary over src/lib/views/db.ts: validate, call, revalidate.
// Access is decided by RLS (migration 023). Every write refreshes the whole
// layout, so the sidebar Favorites and the view menu show the change.

const UNKNOWN_PAGE = { ok: false, error: 'Unknown page.' } as const
const UNKNOWN_VIEW = { ok: false, error: 'Unknown view.' } as const
const UNKNOWN_FAVORITE = { ok: false, error: 'Unknown favorite.' } as const

function after<T>(result: Result<T>): Result<T> {
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

/** The view menu data of one list page; null (menu without Saved) if it cannot be read. */
export async function getSavedViewState(page: ViewPage, search: RawSearch): Promise<SavedViewState | null> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return null
    const [rows, profile, favorites] = await Promise.all([
      db.listViews(supabase, page),
      supabase.from('profiles').select('role').eq('id', user.id).single(),
      db.listFavorites(supabase),
    ])
    const favoriteViewIds = favorites.flatMap((fav) => (fav.kind === 'view' && fav.view_id ? [fav.view_id] : []))
    return savedViewState(page, search, rows, { id: user.id, isAdmin: profile.data?.role === 'admin' }, favoriteViewIds)
  } catch (error) {
    console.error('[views] saved view state failed', error)
    return null
  }
}

export async function getFavoriteLinks(): Promise<db.FavoriteLink[]> {
  const supabase = await createClient()
  return db.resolveFavorites(supabase, await db.listFavorites(supabase))
}

export async function getIsFavorite(kind: FavoriteKind, target: string): Promise<boolean> {
  if (!isFavoriteKind(kind) || !isUuid(target)) return false
  return db.isFavorite(await createClient(), kind, target)
}

export async function saveView(page: string, search: string, name: string): Promise<Result<{ href: string }>> {
  if (!isViewPage(page)) return UNKNOWN_PAGE
  const query = normalizeQuery(page, search)
  const result = await db.createView(await createClient(), { page, name, query })
  return after(result.ok ? { ok: true, value: { href: viewHref(page, query) } } : result)
}

export async function renameSavedView(id: string, name: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN_VIEW
  return after(await db.renameView(await createClient(), id, name))
}

export async function deleteSavedView(id: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN_VIEW
  return after(await db.deleteView(await createClient(), id))
}

export async function toggleFavorite(kind: string, target: string, on: boolean): Promise<Result<null>> {
  if (!isFavoriteKind(kind) || !isUuid(target)) return UNKNOWN_FAVORITE
  const supabase = await createClient()
  return after(on ? await db.addFavorite(supabase, kind, target) : await db.removeFavorite(supabase, kind, target))
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/actions/views.test.ts`
Expected: PASS (3 tests) — jest's `testMatch` covers every `__tests__/**/*.test.ts`.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/actions/views.ts apps/internal_app/__tests__/actions/views.test.ts
git commit -m "feat(internal_app): server actions for saved views and favorites"
```

---

### Task 6: Dialog primitive + view name dialog

**Files:**
- Create: `apps/internal_app/src/components/ui/dialog.tsx`
- Create: `apps/internal_app/src/components/views/ViewNameDialog.tsx`
- Test: `apps/internal_app/__tests__/components/views/view-name-dialog.test.tsx`

**Interfaces:**
- Produces:
  - `Dialog`, `DialogContent({ title, children })` from `@/components/ui/dialog`
  - `ViewNameDialog({ open, onOpenChange, title, initialName?, onSubmit }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; initialName?: string; onSubmit: (name: string) => Promise<string | null> })`
  - `onSubmit` resolves to an error message, or null on success. The parent closes the dialog on success.

Ruling vs spec §5.1: the spec says the shadcn Radix Dialog "đã có sẵn" (is already there), but `src/components/ui/` has no `dialog.tsx`. Write a minimal one by hand on top of `radix-ui` (already a dependency, used by `sheet.tsx`), with no `shadcn init` and no new package.

- [ ] **Step 1: Write the failing test**

```tsx
// __tests__/components/views/view-name-dialog.test.tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ViewNameDialog } from '@/components/views/ViewNameDialog'

const setup = (onSubmit: (name: string) => Promise<string | null>, initialName = '') =>
  render(<ViewNameDialog open onOpenChange={() => {}} title="Save view" initialName={initialName} onSubmit={onSubmit} />)

it('keeps Save disabled while the name is blank', () => {
  setup(jest.fn())
  const input = screen.getByLabelText('View name')
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  fireEvent.change(input, { target: { value: '   ' } })
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  fireEvent.change(input, { target: { value: 'Hot leads' } })
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
})

it('sends the trimmed name and locks Save while saving', async () => {
  let finish: (v: string | null) => void = () => {}
  const onSubmit = jest.fn(() => new Promise<string | null>((resolve) => (finish = resolve)))
  setup(onSubmit)
  fireEvent.change(screen.getByLabelText('View name'), { target: { value: '  Hot leads ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(onSubmit).toHaveBeenCalledWith('Hot leads')
  expect(screen.getByRole('button', { name: /saving/i })).toBeDisabled()
  await act(async () => finish(null))
})

it('shows the error the save returns', async () => {
  setup(jest.fn().mockResolvedValue('Name must be 1–60 characters.'), 'x')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Name must be 1–60 characters.')
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/components/views/view-name-dialog.test.tsx`
Expected: FAIL with `Cannot find module '@/components/views/ViewNameDialog'`

- [ ] **Step 3: Write the dialog primitive**

```tsx
// src/components/ui/dialog.tsx
'use client'

import * as React from 'react'
import { cn } from 'cn'
import { Dialog as DialogPrimitive } from 'radix-ui'

// Minimal hand-written Radix dialog in the style of sheet.tsx (no shadcn init).

export const Dialog = DialogPrimitive.Root

export function DialogContent({
  title,
  className,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & { title: string }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs" />
      <DialogPrimitive.Content
        aria-describedby={undefined}
        className={cn(
          'fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line bg-popover p-4 text-sm text-popover-foreground shadow-lg',
          className
        )}
        {...props}
      >
        <DialogPrimitive.Title className="mb-3 font-medium text-fg">{title}</DialogPrimitive.Title>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
```

- [ ] **Step 4: Write the name dialog**

```tsx
// src/components/views/ViewNameDialog.tsx
'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'

export function ViewNameDialog({
  open,
  onOpenChange,
  title,
  initialName = '',
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  initialName?: string
  /** Resolves to an error to show, or null when saved (the parent then closes the dialog). */
  onSubmit: (name: string) => Promise<string | null>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        {/* Mounted only while open, so every opening starts from initialName (no effect needed). */}
        <NameForm initialName={initialName} onSubmit={onSubmit} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function NameForm({
  initialName,
  onSubmit,
  onCancel,
}: {
  initialName: string
  onSubmit: (name: string) => Promise<string | null>
  onCancel: () => void
}) {
  const [name, setName] = useState(initialName)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const clean = name.trim()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!clean || pending) return
    setError(null)
    startTransition(async () => {
      try {
        const message = await onSubmit(clean)
        if (message) setError(message)
      } catch (err) {
        unstable_rethrow(err)
        setError('Could not save. Try again.')
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block space-y-1">
        <span className="text-xs text-fg-secondary">View name</span>
        <input
          autoFocus
          value={name}
          maxLength={60}
          onChange={(event) => setName(event.target.value)}
          className="h-8 w-full rounded-md border border-line bg-background px-2 text-sm text-fg outline-none focus:border-line-strong"
        />
      </label>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!clean || pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  )
}
```

`maxLength={60}` counts UTF-16 units in the browser, so it can block 60 emoji early. That only stops typing; the real check is `cleanName` on the server. If that matters, drop `maxLength` and rely on the server error.

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/components/views/view-name-dialog.test.tsx`
Expected: PASS (3 tests)

- [ ] **Step 6: Commit**

```bash
git add apps/internal_app/src/components/ui/dialog.tsx apps/internal_app/src/components/views/ViewNameDialog.tsx apps/internal_app/__tests__/components/views/view-name-dialog.test.tsx
git commit -m "feat(internal_app): dialog primitive and view name dialog"
```

---

### Task 7: View menu with saved views

**Files:**
- Create: `apps/internal_app/src/components/views/ViewMenu.tsx`
- Modify: `apps/internal_app/src/components/ui/view-bar.tsx` (the left dropdown becomes `<ViewMenu>`; new prop `saved`)
- Modify: `apps/internal_app/__tests__/components/ui/list-primitives.test.tsx` (add two mocks)
- Test: `apps/internal_app/__tests__/components/views/view-menu.test.tsx`

**Interfaces:**
- Consumes:
  - from Task 2, `SavedViewState`;
  - from Task 5, `saveView`, `renameSavedView`, `deleteSavedView`, `toggleFavorite`;
  - from Task 6, `ViewNameDialog`;
  - from `@/components/ui/link-menu`, `LinkMenuItems`, `LinkOption`.
- Produces:
  - `ViewMenu({ views, count, saved }: { views: LinkOption[]; count: number; saved?: SavedViewState | null })`
  - `ViewBar` gains the optional prop `saved?: SavedViewState | null`.

- [ ] **Step 1: Write the failing test**

```tsx
// __tests__/components/views/view-menu.test.tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ViewMenu } from '@/components/views/ViewMenu'
import { deleteSavedView, saveView, toggleFavorite } from '@/actions/views'
import type { SavedViewState } from '@/lib/views/query'

const push = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }), unstable_rethrow: () => {} }))
jest.mock('@/actions/views', () => ({
  saveView: jest.fn(),
  renameSavedView: jest.fn(),
  deleteSavedView: jest.fn(),
  toggleFavorite: jest.fn(),
}))

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => jest.clearAllMocks())

const views = [
  { label: 'All leads', href: '/leads', active: false },
  { label: 'Hot', href: '/leads?status=hot', active: true },
]
const state = (over: Partial<SavedViewState> = {}): SavedViewState => ({
  page: 'leads',
  search: 'status=hot',
  views: [{ id: 'v1', name: 'My hot leads', href: '/leads?status=hot' }],
  current: { id: 'v1', name: 'My hot leads' },
  canEdit: true,
  isFavorite: false,
  ...over,
})
const open = () => fireEvent.keyDown(screen.getAllByRole('button')[0], { key: 'Enter' })
const items = () => screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())

it('works as before without saved views', () => {
  render(<ViewMenu views={views} count={3} />)
  expect(screen.getByRole('button', { name: /Hot/ })).toBeInTheDocument()
  open()
  expect(items()).toEqual(['All leads', 'Hot'])
})

it('names the matching saved view and lists the saved group', () => {
  render(<ViewMenu views={views} count={3} saved={state()} />)
  expect(screen.getByRole('button', { name: /My hot leads/ })).toBeInTheDocument()
  open()
  expect(screen.getByText('Saved')).toBeInTheDocument()
  expect(items()).toEqual(
    expect.arrayContaining(['My hot leads', 'Save current view…', 'Add to favorites', 'Rename…', 'Delete view'])
  )
})

it('hides Rename and Delete from people who cannot edit the view', () => {
  render(<ViewMenu views={views} count={3} saved={state({ canEdit: false })} />)
  open()
  expect(items()).not.toContain('Rename…')
  expect(items()).not.toContain('Delete view')
  expect(items()).toContain('Add to favorites')
})

it('offers only Save when no saved view matches', () => {
  render(<ViewMenu views={views} count={3} saved={state({ current: null, canEdit: false, views: [] })} />)
  open()
  expect(items()).toEqual(['All leads', 'Hot', 'Save current view…'])
})

it('saves the current filters under a name and opens the new view', async () => {
  ;(saveView as jest.Mock).mockResolvedValue({ ok: true, value: { href: '/leads?status=hot' } })
  render(<ViewMenu views={views} count={3} saved={state({ current: null })} />)
  open()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Save current view…' }))
  fireEvent.change(await screen.findByLabelText('View name'), { target: { value: 'Hot' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
  expect(saveView).toHaveBeenCalledWith('leads', 'status=hot', 'Hot')
  expect(push).toHaveBeenCalledWith('/leads?status=hot')
})

it('pins the current view', async () => {
  ;(toggleFavorite as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<ViewMenu views={views} count={3} saved={state()} />)
  open()
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Add to favorites' })))
  expect(toggleFavorite).toHaveBeenCalledWith('view', 'v1', true)
})

it('deletes after confirming and goes back to the plain list', async () => {
  window.confirm = jest.fn(() => true)
  ;(deleteSavedView as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<ViewMenu views={views} count={3} saved={state()} />)
  open()
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Delete view' })))
  expect(deleteSavedView).toHaveBeenCalledWith('v1')
  expect(push).toHaveBeenCalledWith('/leads')
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/components/views/view-menu.test.tsx`
Expected: FAIL with `Cannot find module '@/components/views/ViewMenu'`

- [ ] **Step 3: Write `ViewMenu`**

```tsx
// src/components/views/ViewMenu.tsx
'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, Rows3 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LinkMenuItems, type LinkOption, type LinkOptionGroup } from '@/components/ui/link-menu'
import { ViewNameDialog } from '@/components/views/ViewNameDialog'
import { deleteSavedView, renameSavedView, saveView, toggleFavorite } from '@/actions/views'
import type { SavedViewState } from '@/lib/views/query'

/**
 * The left menu of a list page's ViewBar: quick views, then (when `saved` is
 * given) the team's saved views and what can be done with the current one.
 */
export function ViewMenu({ views, count, saved }: { views: LinkOption[]; count: number; saved?: SavedViewState | null }) {
  const router = useRouter()
  const [dialog, setDialog] = useState<'save' | 'rename' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const quick = views.find((view) => view.active) ?? views[0]
  const current = saved?.current ?? null

  const groups: LinkOptionGroup[] = [{ options: views }]
  if (saved && saved.views.length > 0) {
    groups.push({
      label: 'Saved',
      options: saved.views.map((view) => ({ label: view.name, href: view.href, active: view.id === current?.id })),
    })
  }

  async function save(name: string): Promise<string | null> {
    if (!saved) return null
    const result = await saveView(saved.page, saved.search, name)
    if (!result.ok) return result.error
    setDialog(null)
    router.push(result.value.href)
    return null
  }

  async function rename(name: string): Promise<string | null> {
    if (!current) return null
    const result = await renameSavedView(current.id, name)
    if (!result.ok) return result.error
    setDialog(null)
    return null
  }

  function run(task: () => Promise<{ ok: boolean; error?: string }>, fallback: string, onDone?: () => void) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await task()
        if (!result.ok) setError(result.error ?? fallback)
        else onDone?.()
      } catch {
        setError(fallback)
      }
    })
  }

  function flipFavorite() {
    if (!saved || !current) return
    run(() => toggleFavorite('view', current.id, !saved.isFavorite), 'Could not update favorites.')
  }

  function remove() {
    if (!saved || !current) return
    if (!window.confirm(`Delete the view "${current.name}" for everyone?`)) return
    run(() => deleteSavedView(current.id), 'Could not delete the view. Try again.', () => router.push(`/${saved.page}`))
  }

  return (
    <div className="relative">
      {/* modal={false}: a dialog opened from a menu item must not inherit the menu's pointer lock. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="text-fg-secondary" disabled={pending}>
            <Rows3 aria-hidden />
            <span className="text-fg">{current?.name ?? quick?.label}</span>
            <span className="text-fg-tertiary">· {count}</span>
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-52">
          <LinkMenuItems groups={groups} />
          {saved && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setDialog('save')}>Save current view…</DropdownMenuItem>
              {current && (
                <DropdownMenuItem onSelect={flipFavorite}>
                  {saved.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                </DropdownMenuItem>
              )}
              {current && saved.canEdit && (
                <>
                  <DropdownMenuItem onSelect={() => setDialog('rename')}>Rename…</DropdownMenuItem>
                  <DropdownMenuItem onSelect={remove} className="text-destructive focus:text-destructive">
                    Delete view
                  </DropdownMenuItem>
                </>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {saved && (
        <>
          <ViewNameDialog open={dialog === 'save'} onOpenChange={(o) => setDialog(o ? 'save' : null)} title="Save view" onSubmit={save} />
          <ViewNameDialog
            open={dialog === 'rename'}
            onOpenChange={(o) => setDialog(o ? 'rename' : null)}
            title="Rename view"
            initialName={current?.name ?? ''}
            onSubmit={rename}
          />
        </>
      )}
      {error && (
        <p role="alert" className="absolute top-full left-0 z-50 mt-1 w-64 rounded-md border border-line bg-background px-2 py-1 text-xs text-red-600 shadow-md">
          {error}
        </p>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Use it in `ViewBar`**

In `src/components/ui/view-bar.tsx`:
- Remove the `ChevronDown` and `Rows3` imports. Keep `ListFilter`, `Search`, `X`.
- Remove `DropdownMenuContent`/`DropdownMenuTrigger`/`DropdownMenu` only if the Filter menu no longer uses them. It still does, so keep them.
- Add these imports:
  ```ts
  import { ViewMenu } from '@/components/views/ViewMenu'
  import type { SavedViewState } from '@/lib/views/query'
  ```
- Add `saved` to the props:
  ```tsx
  export function ViewBar({
    views,
    count,
    search,
    filters,
    saved,
  }: {
    views: LinkOption[]
    count: number
    search?: ViewBarSearch
    filters?: LinkOptionGroup[]
    /** Team saved views of this page; leave out on pages without them. */
    saved?: SavedViewState | null
  }) {
  ```
- Delete the line `const current = views.find((view) => view.active) ?? views[0]`.
- Replace the whole first `<DropdownMenu>…</DropdownMenu>` block (the one with `<Rows3 …>`) with:
  ```tsx
  <ViewMenu views={views} count={count} saved={saved} />
  ```

In `__tests__/components/ui/list-primitives.test.tsx`, add under the imports (`ViewBar` now renders a client component that uses the router and the actions):

```ts
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), unstable_rethrow: () => {} }))
jest.mock('@/actions/views', () => ({
  saveView: jest.fn(),
  renameSavedView: jest.fn(),
  deleteSavedView: jest.fn(),
  toggleFavorite: jest.fn(),
}))
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/components/views __tests__/components/ui`
Expected: PASS (all; the old ViewBar tests unchanged and green)

- [ ] **Step 6: Commit**

```bash
git add apps/internal_app/src/components/views/ViewMenu.tsx apps/internal_app/src/components/ui/view-bar.tsx apps/internal_app/__tests__/components/views/view-menu.test.tsx apps/internal_app/__tests__/components/ui/list-primitives.test.tsx
git commit -m "feat(internal_app): saved views in the list view menu"
```

---

### Task 8: Wire saved views into the five list pages

**Files:**
- Modify:
  - `apps/internal_app/src/app/(app)/cases/page.tsx`
  - `apps/internal_app/src/app/(app)/clients/page.tsx`
  - `apps/internal_app/src/app/(app)/eb3/page.tsx`
  - `apps/internal_app/src/app/(app)/jobs/page.tsx`
  - `apps/internal_app/src/app/(app)/leads/page.tsx`

**Interfaces:**
- Consumes: from Task 5, `getSavedViewState(page, search)`; from Task 7, `ViewBar` prop `saved`.

There are no unit tests for server pages in this repo. This task is proven by `tsc` and `next build` here, and by the browser pass in Task 11.

- [ ] **Step 1: Cases**

In `cases/page.tsx`, add `import { getSavedViewState } from '@/actions/views'`, then replace

```ts
  const cases = await getCases({ status })
```
with
```ts
  const [cases, saved] = await Promise.all([getCases({ status }), getSavedViewState('cases', params)])
```
and `<ViewBar views={views} count={cases.length} />` with `<ViewBar views={views} count={cases.length} saved={saved} />`.

- [ ] **Step 2: Clients**

In `clients/page.tsx`, add the same import, replace

```ts
  const clients = await getClients(params.q)
```
with
```ts
  const [clients, saved] = await Promise.all([getClients(params.q), getSavedViewState('clients', params)])
```
and add `saved={saved}` to the `<ViewBar …>` props.

- [ ] **Step 3: EB-3**

In `eb3/page.tsx`, add the import, then replace

```ts
  const params = parseListParams(await searchParams)
  const [cases, bulletin] = await Promise.all([getEb3Cases(), getLatestBulletin()])
```
with
```ts
  const raw = await searchParams
  const params = parseListParams(raw)
  const [cases, bulletin, saved] = await Promise.all([getEb3Cases(), getLatestBulletin(), getSavedViewState('eb3', raw)])
```
and add `saved={saved}` to the `<ViewBar …>` props.

- [ ] **Step 4: Jobs**

In `jobs/page.tsx`, add the import, then replace

```ts
  const filters = parseJobFilters(await searchParams)
  const hasFilters = Boolean(filters.status || filters.service)
  const jobs = await getJobs(filters)
```
with
```ts
  const raw = await searchParams
  const filters = parseJobFilters(raw)
  const hasFilters = Boolean(filters.status || filters.service)
  const [jobs, saved] = await Promise.all([getJobs(filters), getSavedViewState('jobs', raw)])
```
and add `saved={saved}` to the `<ViewBar …>` props.

- [ ] **Step 5: Leads**

In `leads/page.tsx`, add the import, then replace

```ts
  const { leads, total, page, convertedClientIds } = await getLeads({
    q: params.q,
    status: params.status,
    page: requestedPage,
    hidden: showHidden,
  })
```
with
```ts
  const [{ leads, total, page, convertedClientIds }, saved] = await Promise.all([
    getLeads({ q: params.q, status: params.status, page: requestedPage, hidden: showHidden }),
    getSavedViewState('leads', params),
  ])
```
and add `saved={saved}` to the `<ViewBar …>` props. (`normalizeQuery` drops `page`, so a view saved from page 3 opens on page 1.)

- [ ] **Step 6: Type-check and build**

Run (from `apps/internal_app`, one at a time):
- `pnpm exec tsc --noEmit` → Expected: no errors
- `pnpm exec next build` → Expected: build succeeds; the five list routes stay dynamic (ƒ)

- [ ] **Step 7: Commit**

```bash
git add "apps/internal_app/src/app/(app)/cases/page.tsx" "apps/internal_app/src/app/(app)/clients/page.tsx" "apps/internal_app/src/app/(app)/eb3/page.tsx" "apps/internal_app/src/app/(app)/jobs/page.tsx" "apps/internal_app/src/app/(app)/leads/page.tsx"
git commit -m "feat(internal_app): saved views on the five list pages"
```

---

### Task 9: Star button on the five detail pages

**Files:**
- Create: `apps/internal_app/src/components/views/FavoriteButton.tsx`
- Modify:
  - `apps/internal_app/src/app/(app)/cases/[id]/page.tsx`
  - `apps/internal_app/src/app/(app)/clients/[id]/page.tsx`
  - `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`
  - `apps/internal_app/src/app/(app)/jobs/[id]/page.tsx`
  - `apps/internal_app/src/app/(app)/leads/[userId]/page.tsx`
- Test: `apps/internal_app/__tests__/components/views/favorite-button.test.tsx`

**Interfaces:**
- Consumes: from Task 5, `toggleFavorite`, `getIsFavorite`; from Task 2, `FavoriteKind`.
- Produces: `FavoriteButton({ kind, target, initial }: { kind: Exclude<FavoriteKind, 'view'>; target: string; initial: boolean })`

- [ ] **Step 1: Write the failing test**

```tsx
// __tests__/components/views/favorite-button.test.tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { FavoriteButton } from '@/components/views/FavoriteButton'
import { toggleFavorite } from '@/actions/views'

jest.mock('@/actions/views', () => ({ toggleFavorite: jest.fn() }))
beforeEach(() => jest.clearAllMocks())

it('turns on at once and saves', async () => {
  ;(toggleFavorite as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<FavoriteButton kind="client" target="c1" initial={false} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' })))
  expect(toggleFavorite).toHaveBeenCalledWith('client', 'c1', true)
  expect(screen.getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute('aria-pressed', 'true')
})

it('is locked while saving, so a double click sends one request', async () => {
  let finish: (v: unknown) => void = () => {}
  ;(toggleFavorite as jest.Mock).mockReturnValue(new Promise((resolve) => (finish = resolve)))
  render(<FavoriteButton kind="lead" target="l1" initial={false} />)
  const button = screen.getByRole('button')
  fireEvent.click(button)
  fireEvent.click(button)
  expect(button).toBeDisabled()
  expect(toggleFavorite).toHaveBeenCalledTimes(1)
  await act(async () => finish({ ok: true, value: null }))
})

it('goes back and says so when saving fails', async () => {
  ;(toggleFavorite as jest.Mock).mockResolvedValue({ ok: false, error: 'Could not update favorites.' })
  render(<FavoriteButton kind="case" target="k1" initial />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Remove from favorites' })))
  expect(screen.getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('alert')).toHaveTextContent('Could not update favorites.')
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/components/views/favorite-button.test.tsx`
Expected: FAIL with `Cannot find module '@/components/views/FavoriteButton'`

- [ ] **Step 3: Write the component**

```tsx
// src/components/views/FavoriteButton.tsx
'use client'

import { useState, useTransition } from 'react'
import { Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toggleFavorite } from '@/actions/views'
import type { FavoriteKind } from '@/lib/views/query'

const FAILED = 'Could not update favorites.'

/** The star in a record page header: flips at once, goes back if saving fails. */
export function FavoriteButton({
  kind,
  target,
  initial,
}: {
  kind: Exclude<FavoriteKind, 'view'>
  target: string
  initial: boolean
}) {
  const [on, setOn] = useState(initial)
  const [failed, setFailed] = useState(false)
  const [pending, startTransition] = useTransition()

  function click() {
    if (pending) return
    const next = !on
    setOn(next)
    setFailed(false)
    startTransition(async () => {
      try {
        const result = await toggleFavorite(kind, target, next)
        if (!result.ok) throw new Error(result.error)
      } catch {
        setOn(!next)
        setFailed(true)
      }
    })
  }

  return (
    <span className="flex items-center gap-1">
      {failed && (
        <span role="alert" className="text-xs text-red-600">
          {FAILED}
        </span>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={click}
        disabled={pending}
        aria-pressed={on}
        aria-label={on ? 'Remove from favorites' : 'Add to favorites'}
        title={failed ? FAILED : undefined}
      >
        <Star aria-hidden className={on ? 'fill-amber-400 text-amber-500' : 'text-fg-tertiary'} />
      </Button>
    </span>
  )
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/components/views/favorite-button.test.tsx`
Expected: PASS (3 tests)

- [ ] **Step 5: Put the star on the five detail pages**

In each page, add:
```ts
import { FavoriteButton } from '@/components/views/FavoriteButton'
import { getIsFavorite } from '@/actions/views'
```

- **Cases** `cases/[id]/page.tsx`:
  - Add `getIsFavorite('case', id)` as a new last entry of the existing `Promise.all([...])` after `notFound()`, and destructure it as `starred`.
  - Make `<FavoriteButton kind="case" target={id} initial={starred} />` the first child of the `actions` fragment.
- **Clients** `clients/[id]/page.tsx`:
  - Change `const [isAdmin, pendingRequest, eb3Cases] = await Promise.all([` by adding `getIsFavorite('client', id)` as the last entry, destructured as `starred`.
  - Add `actions={<FavoriteButton kind="client" target={id} initial={starred} />}` to its `<PageHeader …>`.
- **EB-3** `eb3/[id]/page.tsx`:
  - Change to `const [eb3, bulletin, isAdmin, starred] = await Promise.all([getEb3Case(id), getLatestBulletin(), isCurrentUserAdmin(), getIsFavorite('eb3', id)])`.
  - Add `<FavoriteButton kind="eb3" target={eb3.id} initial={starred} />` before `<Eb3StageMenu …/>`.
- **Jobs** `jobs/[id]/page.tsx`:
  - Change to `const [job, notifications, starred] = await Promise.all([getJob(id), getJobNotifications(id), getIsFavorite('job', id)])`.
  - Add `actions={<FavoriteButton kind="job" target={id} initial={starred} />}` to its `<PageHeader …>`.
- **Leads** `leads/[userId]/page.tsx`:
  - Add `getIsFavorite('lead', userId)` as the last entry of the `Promise.all` that yields `[timeline, weakSection, profiling, clientId, hiddenAt, isAdmin, pendingRequest]`, destructured as `starred`.
  - Make `<FavoriteButton kind="lead" target={lead.user_id} initial={starred} />` the first child of the `actions` fragment.

`getIsFavorite` returns `false` for a non-uuid id, so a bad URL still reaches `notFound()` as before.

- [ ] **Step 6: Type-check**

Run: `pnpm exec tsc --noEmit`
Expected: no errors

- [ ] **Step 7: Commit**

```bash
git add apps/internal_app/src/components/views/FavoriteButton.tsx apps/internal_app/__tests__/components/views/favorite-button.test.tsx "apps/internal_app/src/app/(app)/cases/[id]/page.tsx" "apps/internal_app/src/app/(app)/clients/[id]/page.tsx" "apps/internal_app/src/app/(app)/eb3/[id]/page.tsx" "apps/internal_app/src/app/(app)/jobs/[id]/page.tsx" "apps/internal_app/src/app/(app)/leads/[userId]/page.tsx"
git commit -m "feat(internal_app): favorite star on record pages"
```

---

### Task 10: Favorites group in the sidebar

**Files:**
- Modify:
  - `apps/internal_app/src/components/layout/nav-config.ts` (add `FAVORITE_ICONS`, `withFavorites`)
  - `apps/internal_app/src/components/layout/AppSidebar.tsx` (new prop `favorites`; item key and `title`)
  - `apps/internal_app/src/app/(app)/layout.tsx` (load favorites)
- Test: `apps/internal_app/__tests__/components/layout/nav-config.test.ts` (append)

**Interfaces:**
- Consumes: from Task 4, `FavoriteLink`; from Task 5, `getFavoriteLinks()`.
- Produces:
  - `withFavorites(groups: NavGroup[], favorites: readonly FavoriteLink[]): NavGroup[]`
  - `AppSidebarProps.favorites: FavoriteLink[]`

Ruling vs spec §5.3: favorites are **not** passed to `MobileNavBar`. On phones that bar only opens the sidebar Sheet, and the Sheet renders the same `AppSidebar`, Favorites included.

- [ ] **Step 1: Write the failing test (append to `nav-config.test.ts`)**

```ts
import { Rows3, Users } from 'lucide-react'
import { buildNav, withFavorites } from '@/components/layout/nav-config'

describe('withFavorites', () => {
  const base = buildNav({ isAdmin: false, pendingDeletions: 0 })

  it('adds nothing when there are no favorites', () => {
    expect(withFavorites(base, [])).toBe(base)
  })

  it('puts Favorites right under the top items, with an icon per kind', () => {
    const groups = withFavorites(base, [
      { id: 'f1', kind: 'client', label: 'Nguyen, An', href: '/clients/c1' },
      { id: 'f2', kind: 'view', label: 'Hot leads', href: '/leads?status=hot' },
    ])
    expect(groups.map((g) => g.label)).toEqual([null, 'Favorites', ...base.slice(1).map((g) => g.label)])
    expect(groups[1].items).toEqual([
      { href: '/clients/c1', label: 'Nguyen, An', icon: Users },
      { href: '/leads?status=hot', label: 'Hot leads', icon: Rows3 },
    ])
  })
})
```

(If the file already imports `buildNav`, merge the import lines instead of duplicating them.)

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/components/layout/nav-config.test.ts`
Expected: FAIL with `withFavorites is not a function`

- [ ] **Step 3: Implement in `nav-config.ts`**

Add `Rows3` to the `lucide-react` import list (`BriefcaseBusiness`, `FolderOpen`, `Plane`, `TrendingUp`, `Users` are already there). Add `import type { FavoriteLink } from '@/lib/views/db'` and `import type { FavoriteKind } from '@/lib/views/query'`. Append:

```ts
export const FAVORITE_ICONS: Record<FavoriteKind, LucideIcon> = {
  client: Users,
  eb3: Plane,
  case: FolderOpen,
  job: BriefcaseBusiness,
  lead: TrendingUp,
  view: Rows3,
}

/** The menu with my favorites as a group under Dashboard / Notifications; unchanged when I have none. */
export function withFavorites(groups: NavGroup[], favorites: readonly FavoriteLink[]): NavGroup[] {
  if (favorites.length === 0) return groups
  const group: NavGroup = {
    label: 'Favorites',
    items: favorites.map((fav) => ({ href: fav.href, label: fav.label, icon: FAVORITE_ICONS[fav.kind] })),
  }
  return [groups[0], group, ...groups.slice(1)]
}
```

`@/lib/views/db` imports `@supabase/supabase-js` types only (`import type`), so the client bundle gets no server code. Keep the import `import type`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/components/layout/nav-config.test.ts`
Expected: PASS

- [ ] **Step 5: Wire the sidebar and layout**

In `AppSidebar.tsx`:
- Import `withFavorites` from `nav-config` and `type FavoriteLink` from `@/lib/views/db`.
- Add `favorites: FavoriteLink[]` to `AppSidebarProps`, and add `favorites` to the destructured props.
- Change `const groups = buildNav({ isAdmin, pendingDeletions })` to `const groups = withFavorites(buildNav({ isAdmin, pendingDeletions }), favorites)`.
- In `NavSection`:
  - Change `<SidebarMenuItem key={item.href}>` to `<SidebarMenuItem key={`${item.href}|${item.label}`}>`, since two saved views may share one link.
  - Add `title={item.label}` to the `<Link …>` so long names show in full on hover.

In `src/app/(app)/layout.tsx`:
- Import `getFavoriteLinks` from `@/actions/views`.
- Replace the `pendingDeletions` block with:

```ts
  // Nav extras must never take the whole app down: on error, show none.
  const [pendingDeletions, favorites] = await Promise.all([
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
  ])
```

- Pass `favorites={favorites}` to `<AppSidebar …>`.

- [ ] **Step 6: Run the gates**

Run one at a time:
- `pnpm exec tsc --noEmit` → no errors
- `pnpm exec jest` → all suites pass (411 + the new ones)
- `pnpm exec eslint` → ≤ 81 problems, no new error in the touched files

- [ ] **Step 7: Commit**

```bash
git add apps/internal_app/src/components/layout/nav-config.ts apps/internal_app/src/components/layout/AppSidebar.tsx "apps/internal_app/src/app/(app)/layout.tsx" apps/internal_app/__tests__/components/layout/nav-config.test.ts
git commit -m "feat(internal_app): favorites group in the sidebar"
```

---

### Task 11: Apply 023, verify access, browser pass, ROADMAP (OWNER GATE)

**Files:**
- Modify: `docs/ROADMAP.md` (tick Part 3a)

- [ ] **Step 1: The owner applies migration 023**

Copy the file to the clipboard without mojibake:
```bash
LC_ALL=en_US.UTF-8 pbcopy < "apps/internal_app/supabase/migrations/023_favorites_saved_views.sql"
```
Ask the owner to paste it into Supabase SQL Editor and run it. Wait for "đã chạy" ("it's run").

- [ ] **Step 2: Check grants**

Through MCP `execute_sql`:
```sql
SELECT table_name, grantee, string_agg(privilege_type, ',' ORDER BY privilege_type) AS privs
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name IN ('saved_views', 'favorites') AND grantee IN ('anon', 'authenticated', 'PUBLIC')
GROUP BY 1, 2 ORDER BY 1, 2;
SELECT grantee, column_name, privilege_type FROM information_schema.column_privileges
WHERE table_schema = 'public' AND table_name = 'saved_views' AND privilege_type = 'UPDATE' AND grantee = 'authenticated';
```
Expected:
- `favorites | authenticated | DELETE,INSERT,SELECT`
- `saved_views | authenticated | DELETE,INSERT,SELECT`
- no `anon` row
- the second query returns exactly one row: `authenticated | name | UPDATE`

- [ ] **Step 3: Run the 4-role matrix (self-aborting, leaves zero rows)**

The block needs one admin profile and at least two `client` profiles.
- The first client profile is promoted to staff inside the block.
- The second one plays the N400 end-user.
- `RAISE EXCEPTION` at the end rolls everything back.

```sql
DO $$
DECLARE
  r text := '';
  n int;
  v uuid; v3 uuid; av uuid; jv uuid;
  admin_id uuid := (SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1);
  staff_id uuid := (SELECT id FROM public.profiles WHERE role = 'client' ORDER BY created_at LIMIT 1);
  user_id uuid := (SELECT id FROM public.profiles WHERE role = 'client' ORDER BY created_at OFFSET 1 LIMIT 1);
  some_client uuid := (SELECT id FROM public.clients LIMIT 1);
BEGIN
  -- admin: a cases view, a jobs view, one favorite
  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.saved_views (page, name, query) VALUES ('cases', 'Admin view', 'status=open') RETURNING id INTO av;
  INSERT INTO public.saved_views (page, name) VALUES ('jobs', 'Admin jobs') RETURNING id INTO jv;
  INSERT INTO public.favorites (kind, record_id) VALUES ('client', some_client);
  RESET ROLE;

  -- staff
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE public.profiles SET role = 'staff' WHERE id = staff_id;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', staff_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.saved_views (page, name, query) VALUES ('leads', 'Mine', 'status=hot') RETURNING id INTO v;
  INSERT INTO public.saved_views (page, name) VALUES ('clients', 'Kept for admin') RETURNING id INTO v3;
  r := r || 'staff create ok; ';
  UPDATE public.saved_views SET name = 'Mine 2' WHERE id = v;
  GET DIAGNOSTICS n = ROW_COUNT; r := r || format('staff rename own %s; ', n);
  BEGIN
    UPDATE public.saved_views SET query = 'x' WHERE id = v;
    r := r || 'WRONG query editable; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'query edit refused; ';
  END;
  UPDATE public.saved_views SET name = 'Hacked' WHERE id = av;
  GET DIAGNOSTICS n = ROW_COUNT; r := r || format('staff rename other %s; ', n);
  DELETE FROM public.saved_views WHERE id = av;
  GET DIAGNOSTICS n = ROW_COUNT; r := r || format('staff delete other %s; ', n);
  SELECT count(*) INTO n FROM public.saved_views WHERE id = av; r := r || format('staff sees other view %s; ', n);
  SELECT count(*) INTO n FROM public.saved_views WHERE id = jv; r := r || format('staff sees jobs view %s; ', n);
  BEGIN
    INSERT INTO public.saved_views (page, name) VALUES ('jobs', 'x');
    r := r || 'WRONG staff jobs view; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'staff jobs view refused; ';
  END;
  BEGIN
    INSERT INTO public.saved_views (page, name, created_by) VALUES ('cases', 'x', admin_id);
    r := r || 'WRONG spoofed creator; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'spoofed creator refused; ';
  END;
  INSERT INTO public.favorites (kind, view_id) VALUES ('view', v);
  SELECT count(*) INTO n FROM public.favorites; r := r || format('staff sees %s favorites; ', n);
  BEGIN
    INSERT INTO public.favorites (user_id, kind, record_id) VALUES (admin_id, 'client', gen_random_uuid());
    r := r || 'WRONG favorite for other; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'favorite for other refused; ';
  END;
  BEGIN
    TRUNCATE public.favorites;
    r := r || 'WRONG truncate; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'truncate refused; ';
  END;
  DELETE FROM public.saved_views WHERE id = v;
  GET DIAGNOSTICS n = ROW_COUNT; r := r || format('staff delete own %s; ', n);
  RESET ROLE;
  SELECT count(*) INTO n FROM public.favorites WHERE view_id = v; r := r || format('pins of deleted view %s; ', n);
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE public.profiles SET role = 'client' WHERE id = staff_id;

  -- N400 end-user
  PERFORM set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.saved_views; r := r || format('end-user sees %s views; ', n);
  SELECT count(*) INTO n FROM public.favorites; r := r || format('end-user sees %s favorites; ', n);
  BEGIN
    INSERT INTO public.favorites (kind, record_id) VALUES ('client', some_client);
    r := r || 'WRONG end-user pinned; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'end-user insert refused; ';
  END;
  RESET ROLE;

  -- anon
  SET LOCAL ROLE anon;
  BEGIN
    SELECT count(*) INTO n FROM public.saved_views;
    r := r || 'WRONG anon read; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'anon read refused; ';
  END;
  RESET ROLE;

  -- admin edits a staff view; sees only own favorites
  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.saved_views SET name = 'Renamed by admin' WHERE id = v3;
  GET DIAGNOSTICS n = ROW_COUNT; r := r || format('admin rename staff view %s; ', n);
  DELETE FROM public.saved_views WHERE id = v3;
  GET DIAGNOSTICS n = ROW_COUNT; r := r || format('admin delete staff view %s; ', n);
  SELECT count(*) INTO n FROM public.favorites; r := r || format('admin sees %s favorites', n);
  RESET ROLE;
  RAISE EXCEPTION 'MATRIX: %', r;
END $$;
```

Expected error text, exactly:

```
MATRIX: staff create ok; staff rename own 1; query edit refused; staff rename other 0; staff delete other 0; staff sees other view 1; staff sees jobs view 0; staff jobs view refused; spoofed creator refused; staff sees 1 favorites; favorite for other refused; truncate refused; staff delete own 1; pins of deleted view 0; end-user sees 0 views; end-user sees 0 favorites; end-user insert refused; anon read refused; admin rename staff view 1; admin delete staff view 1; admin sees 1 favorites
```

- Any `WRONG` line, or a different number, is a security finding: stop and fix it with a new migration, which the owner applies.
- Then confirm zero residue: `SELECT (SELECT count(*) FROM public.saved_views) AS views, (SELECT count(*) FROM public.favorites) AS favs, (SELECT count(*) FROM public.profiles WHERE role = 'staff') AS staff;` should return `0 | 0 | 0`. Staff stays 0 as before; if prod has gained a staff profile since, compare against its earlier value instead.
- Then run `get_advisors` (security and performance) and check there is no new WARN on `saved_views` / `favorites`.

- [ ] **Step 4: Gates**

Run one at a time from `apps/internal_app`:
- `pnpm exec tsc --noEmit`
- `pnpm exec jest`
- `pnpm exec eslint` (≤ 81)
- `pnpm exec next build`

Expected: all pass.

- [ ] **Step 5: Browser pass (owner signs in; never type credentials)**

Start the dev server with `preview_start` and ask the owner to sign in on the pane. Then check, and clean up whatever you created:
1. On `/leads?status=…`, use "Save current view…" with the name "Test view". It lands on the view, the menu label reads "Test view", and the Saved group shows it with ✓.
2. Menu → "Add to favorites". The sidebar shows Favorites → "Test view", and clicking it opens the same filters.
3. On one client and one EB-3 record, click the star. Both appear in the sidebar, in pinned order.
4. Edit that client's first name, then reload. The sidebar label follows. Change it back.
5. Rename the view, then delete it (confirm). It lands on `/leads`, and the favorite is gone from the sidebar.
6. Unpin the client and the EB-3 record, and check that Favorites disappears.
7. At 375px, use `resize_window` mobile, open the menu, and check that Favorites shows in the sheet and the save dialog fits the screen. Then reset to desktop.
8. `read_console_messages` with errors only: no new errors.

Finally, confirm zero residue with `SELECT count(*) FROM public.saved_views; SELECT count(*) FROM public.favorites;` → `0`, `0`.

- [ ] **Step 6: ROADMAP**

In `docs/ROADMAP.md`, find the internal app redesign list. Next to the Part 2 line, add or tick:
```
- [x] Part 3a — favorites + saved views (shared team views, personal pins, sidebar Favorites) — shipped <date>, migration 023
```
Leave Part 3b and 3c unticked.

- [ ] **Step 7: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs: tick internal app favorites + saved views (part 3a) in ROADMAP"
```

Then hand off to superpowers:finishing-a-development-branch. Merge and push only on the owner's yes.
