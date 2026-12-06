# EB-3 Client Portal — Slice A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give EB-3 clients a portal with an Overview and a Case Details page (14-milestone timeline, employment, immigration case information), fed by data staff maintain in one place in the internal app.

**Architecture:** One migration (026, internal_app series) adds three stages, an overlay table `eb3_milestones`, new `eb3_cases` columns, and extends `portal_my_services()`. The internal app gets stage/field/milestone editors on the existing EB-3 case page. The website portal loads the RPC once in a provider, shows a sidebar shell only for clients with an EB-3 case, and derives milestones, progress, priority date and case-information sections in pure, tested modules.

**Tech Stack:** Next.js (App Router) + React + Tailwind on both apps; Supabase (Postgres RLS, SECURITY DEFINER RPC); internal_app tests = Jest + Testing Library (`pnpm test`), website tests = Vitest + Testing Library (`pnpm test`); TypeScript strict.

**Spec:** `docs/superpowers/specs/2026-12-06-eb3-portal-slice-a-design.md` (Task 0 makes two small amendments to it).

## Global Constraints

- Migrations live only in `apps/internal_app/supabase/migrations/`; this slice is `026_eb3_portal_slice_a.sql`. Never add files to the root `supabase/` dir.
- Every portal field has a staff editor in the internal app in this same slice (owner rule 2026-12-05). No duplicate tables; reuse `eb3_cases`, `eb3_events`, `eb3_dependents`.
- Clients read data only through `portal_my_services()`. No new grants or policies that let a client read a table directly. `authenticated` is not staff: every staff policy calls `is_staff_or_admin()` / `is_admin()`.
- `internal_note` never appears in `portal_my_services()` output or in any website type.
- New table: `REVOKE ALL … FROM anon, PUBLIC, authenticated`, then grant only what policies use. New/replaced SECURITY DEFINER function ends with `REVOKE ALL … FROM PUBLIC, anon` and `GRANT EXECUTE … TO authenticated`.
- Progress is "n of m milestones" plus "Phase x of 3". Never a percentage, never a processing-time estimate. `not_applicable` milestones are excluded from the count.
- Wage amount and wage unit stay separate columns (`wage_amount`, `wage_unit` hour/year); do not assume hourly.
- Priority Date: `priority_date` if set, else `eta9089_filed_on`/`perm_filed_on` (labelled as established by PERM filing), else "Not Yet Established". Never wait for PERM approval; never invent a date or number.
- Empty values show a label (`Not Yet Filed`, `Not Yet Assigned`, `Pending`, `Awaiting Approval`, `Not Yet Established`), never a blank, `null`, `undefined` or `NaN`.
- All portal text lives in `apps/website/src/lib/portal/copy.ts` for both `vi` and `en`.
- Keep the website header, the Calendly booking links (`?utm_source=portal&utm_medium=suggestion&utm_campaign=<key>`), the service suggestions, and today's `PortalView` for clients with no EB-3 case.
- Visual language: existing tokens only (`text-charcoal`, `text-muted-foreground`, `border-border`, `bg-white`, `bg-teal-light text-primary`, `rounded-2xl`). No gradients, no new colors beyond the status-badge tones in Task 11.
- Project rule (CLAUDE.md): atomic commits, one logical change each; commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. This slice touches both apps because the spec requires internal-app editors (owner-approved).
- Work on branch `claude/eb3-portal-slice-a` (already created; spec is committed there).

## Review Focus

Failure modes the spec implies but no feature test names; each gets a test in the owning task.

1. A case at `on_hold` or `cancelled` whose events list is empty or has no earlier stage must not crash and must show no "current" milestone (Task 8 test: `on hold with no history`).
2. A case with every optional column null and no overlay rows must render Overview and Case Details with placeholders only, never `null`/`undefined`/`NaN` text (Task 12 and 13 tests: `renders a minimal case`).
3. A client with two EB-3 cases must see the picked case's data only, and switching must not mix employers, milestones or activity (Task 10 test: `switches between two cases`).
4. A staff save with a stage that is not on the case's path, an unknown status, or a note over 2000 characters must be refused with a readable message and write nothing (Task 4 tests).
5. `internal_note` must not be reachable from the portal: the RPC text must not select it and `parsePortalData` must drop it even if an RPC ever returned it (Task 2 migration test + Task 6 parse test).
6. A case moved back a stage (completed → earlier) must keep only the latest completion event date per milestone and show later milestones as upcoming (Task 8 test: `uses the latest move past a milestone`).

## File Structure

**internal_app** (`apps/internal_app`)

| File | Responsibility |
|---|---|
| `supabase/migrations/026_eb3_portal_slice_a.sql` (new) | Stages, `eb3_events` kinds, `eb3_milestones`, new `eb3_cases` columns, visible stage changes, new RPC |
| `src/lib/eb3/stages.ts` (modify) | +3 stage keys, labels, order |
| `src/lib/eb3/milestones.ts` (new) | Flags, milestone stage list per path, parse + describe milestone saves |
| `src/lib/eb3/fields.ts`, `validation.ts`, `types.ts`, `eb3-db.ts` (modify) | New column groups, validation, row types, reads, `saveMilestone` |
| `src/actions/eb3.ts` (modify) | `saveEb3Milestone` server action |
| `src/components/eb3/Eb3FieldCard.tsx` (modify) | Textarea/number kinds, wider group type |
| `src/components/eb3/Eb3Milestones.tsx` (new) | Staff milestone list + inline editor |
| `src/app/(app)/eb3/[id]/page.tsx` (modify) | New cards + milestones section |
| `__tests__/**` | One test file per unit (listed in each task) |

**website** (`apps/website/src`)

| File | Responsibility |
|---|---|
| `lib/portal/types.ts` (modify) | New types, `normalizeEb3`, safe parsing |
| `lib/portal/test-fixtures.ts` (new) | `eb3Case()` fixture builder (tests only) |
| `lib/portal/milestones.ts` (new) | Phases, milestone states/status/dates, progress, pending actions |
| `lib/portal/case-info.ts` (new) | Priority date, info sections, employment rows, recent activity |
| `lib/portal/copy.ts` (modify) | `eb3Portal` copy (vi/en), new stage labels |
| `lib/portal/fetch.ts` (new) | `fetchPortal()` moved out of the page |
| `components/portal/PortalDataProvider.tsx` (new) | One fetch, selected case, retry |
| `components/portal/PortalShell.tsx` (new) | Sidebar/tabs nav + case picker, only for EB-3 clients |
| `components/portal/StatusBadge.tsx`, `PortalSpinner.tsx` (new) | Shared small pieces |
| `components/portal/overview/*.tsx` (new) | Overview sections |
| `components/portal/case/*.tsx` (new) | Case Details tabs |
| `app/[locale]/portal/(main)/layout.tsx`, `page.tsx`, `case/page.tsx` | Route group: provider + shell + pages (`claim` stays outside) |

---

### Task 0: Amend the spec (two small decisions made while planning)

**Files:**
- Modify: `docs/superpowers/specs/2026-12-06-eb3-portal-slice-a-design.md`

- [ ] **Step 1: Make milestone audit events staff-only**

In section 2.2 replace the bullet that starts "- Every change writes an `eb3_events` row" with:

```markdown
- Every save writes one staff-only `eb3_events` row (new kind `milestone_update`, new column `milestone_stage`, `client_visible` always false; the body says what changed but never contains note text) so history is preserved. Clients get milestone client notes straight from `eb3_milestones` through the RPC, not through events. The `eb3_events_kind_check` and `eb3_events_shape` CHECKs are extended accordingly.
```

- [ ] **Step 2: Keep the selected case out of the URL**

In section 4 replace "a case picker at the top of both pages (`?case=<id>`), newest active first" with "a case picker above the page content; the selection lives in the portal provider state (not the URL, which would force a Suspense boundary), defaulting to the newest case".

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/specs/2026-12-06-eb3-portal-slice-a-design.md
git commit -m "docs(spec): milestone audit events are staff-only; case picker lives in state

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 1: Three new stages in the internal app

**Files:**
- Modify: `apps/internal_app/src/lib/eb3/stages.ts`
- Modify: `apps/internal_app/__tests__/lib/eb3/stages.test.ts`
- Modify: `apps/internal_app/__tests__/lib/eb3/migration.test.ts`

**Interfaces:**
- Produces: `VN_STAGES` = `['nvc','ds260_submitted','dq','interview_scheduled','consular_interview','visa_issued','entered_us']`; `STAGE_LABELS` entries for the new keys; `EB3_STAGES` order = shared(8) + VN(7) + US(3) + side(2).

- [ ] **Step 1: Update the stage tests first (they fail until Step 3)**

In `__tests__/lib/eb3/stages.test.ts`, replace the `vn_consular` expectation:

```ts
    expect(stagesForPath('vn_consular')).toEqual([
      'screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd',
      'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us',
      'on_hold', 'cancelled',
    ])
```

Add to the `isStageAllowed` table: `['us_aos', 'dq', false], ['vn_consular', 'dq', true],`.

In `__tests__/lib/eb3/migration.test.ts` the 021 file predates the new stages, so compare against the stages 021 knew. Replace the first three tests of `describe('migration 021 matches stages.ts', …)` with:

```ts
const ADDED_IN_026 = ['ds260_submitted', 'dq', 'interview_scheduled']
const known021 = (list: readonly string[]) => list.filter((s) => !ADDED_IN_026.includes(s))

describe('migration 021 matches stages.ts (minus the stages 026 added)', () => {
  it('knows exactly the stages of stages.ts known in 021, in order', () => {
    expect(quotedList(/eb3_cases_stage_known CHECK \(stage IN \(([^)]*)\)\)/)).toEqual(known021(EB3_STAGES))
  })

  it('ties the consular stages to the consular path', () => {
    expect(quotedList(/\(stage NOT IN \(([^)]*)\) OR path = 'vn_consular'\)/)).toEqual(known021(VN_STAGES))
  })

  it('ties the adjustment stages to the adjustment path', () => {
    expect(quotedList(/\(stage NOT IN \(([^)]*)\) OR path = 'us_aos'\)/)).toEqual([...US_STAGES])
  })
})
```

(Keep the `describe('migration 021 access rules'…)` and the 022 block unchanged.)

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3/stages.test.ts __tests__/lib/eb3/migration.test.ts`
Expected: FAIL (the VN list and `dq` allowed-ness differ).

- [ ] **Step 3: Implement**

In `src/lib/eb3/stages.ts`:

```ts
export const VN_STAGES = [
  'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us',
] as const
```

In `STAGE_LABELS` replace the `nvc` and `consular_interview` lines and add three:

```ts
  nvc: 'NVC case created',
  ds260_submitted: 'DS-260 submitted',
  dq: 'Documentarily qualified',
  interview_scheduled: 'Interview scheduled',
  consular_interview: 'Interview completed',
```

Update the comment above `SHARED_STAGES` to add: `// 2026-12-06: ds260_submitted, dq, interview_scheduled added (migration 026); consular_interview now means "interview completed".`

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3 && pnpm type-check`
Expected: PASS. If `type-check` reports a `Record<Eb3Stage, …>` that lacks the new keys, add them there (only `STAGE_LABELS` is exhaustive in the current tree).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/eb3/stages.ts apps/internal_app/__tests__/lib/eb3/stages.test.ts apps/internal_app/__tests__/lib/eb3/migration.test.ts
git commit -m "feat(internal): add DS-260, DQ and interview-scheduled EB-3 stages

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Migration 026 and its contract test

**Files:**
- Create: `apps/internal_app/supabase/migrations/026_eb3_portal_slice_a.sql`
- Create: `apps/internal_app/__tests__/lib/eb3/migration-026.test.ts`

**Interfaces:**
- Consumes: `EB3_STAGES`, `VN_STAGES`, `US_STAGES` from Task 1.
- Produces (DB): stages incl. 3 new; `eb3_events.milestone_stage`, kind `milestone_update`; table `eb3_milestones(eb3_case_id, stage, flag, completed_on, client_note, internal_note, updated_by, updated_at)`; new `eb3_cases` columns (listed in the SQL); `portal_my_services()` eb3 objects with flat column keys + `dependents_count`, `milestones[]`, `events[]` (with `from_stage`).

- [ ] **Step 1: Write the failing contract test**

Create `apps/internal_app/__tests__/lib/eb3/migration-026.test.ts`:

```ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EB3_STAGES, US_STAGES, VN_STAGES } from '@/lib/eb3/stages'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/026_eb3_portal_slice_a.sql'), 'utf8')

function quotedList(re: RegExp): string[] {
  const match = re.exec(sql)
  if (!match) throw new Error(`not found in 026: ${re}`)
  return match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

function fnBody(name: string): string {
  const m = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

describe('migration 026 stages', () => {
  it('knows exactly the stages of stages.ts, in order', () => {
    expect(quotedList(/eb3_cases_stage_known CHECK \(stage IN \(([^)]*)\)\)/)).toEqual([...EB3_STAGES])
  })

  it('ties consular and adjustment stages to their paths', () => {
    expect(quotedList(/\(stage NOT IN \(([^)]*)\) OR path = 'vn_consular'\)/)).toEqual([...VN_STAGES])
    expect(quotedList(/\(stage NOT IN \(([^)]*)\) OR path = 'us_aos'\)/)).toEqual([...US_STAGES])
  })

  it('keeps waiting_pd and the side stages out of the milestone table', () => {
    const allowed = quotedList(/CREATE TABLE public\.eb3_milestones \([\s\S]*?stage\s+text NOT NULL CHECK \(stage IN \(([^)]*)\)\)/)
    expect(allowed).toEqual(EB3_STAGES.filter((s) => !['waiting_pd', 'on_hold', 'cancelled'].includes(s)))
  })

  it('moves rows from the old meaning of consular_interview to interview_scheduled without logging them', () => {
    expect(sql).toMatch(/DISABLE TRIGGER eb3_cases_log_stage/)
    expect(sql).toMatch(/UPDATE public\.eb3_cases SET stage = 'interview_scheduled' WHERE stage = 'consular_interview';/)
    expect(sql).toMatch(/ENABLE TRIGGER eb3_cases_log_stage/)
  })
})

describe('migration 026 events', () => {
  it('adds the staff-only milestone_update kind', () => {
    expect(sql).toMatch(/kind IN \('stage_change', 'note', 'milestone_update'\)/)
    expect(sql).toMatch(/kind = 'milestone_update'[\s\S]*?NOT client_visible/)
  })

  it('makes stage changes visible to the client, old rows included', () => {
    expect(sql).toMatch(/UPDATE public\.eb3_events SET client_visible = true WHERE kind = 'stage_change';/)
    expect(fnBody('eb3_cases_log_stage')).toMatch(/client_visible\)\s*VALUES \(NEW\.id, 'stage_change', CASE WHEN TG_OP = 'UPDATE' THEN OLD\.stage END, NEW\.stage, true\)/)
  })
})

describe('migration 026 eb3_milestones access', () => {
  const policies = (sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []).filter((p) => p.includes('public.eb3_milestones'))

  it('has four policies, each for staff or admin only', () => {
    expect(policies).toHaveLength(4)
    for (const p of policies) {
      expect(p).toMatch(/TO authenticated/)
      expect(p).toMatch(/public\.is_(staff_or_admin|admin)\(\)/)
    }
  })

  it('takes everything from anon and authenticated, then grants only what the policies use', () => {
    expect(sql).toContain('ALTER TABLE public.eb3_milestones ENABLE ROW LEVEL SECURITY;')
    expect(sql).toContain('REVOKE ALL ON TABLE public.eb3_milestones FROM anon, PUBLIC, authenticated;')
    expect(sql).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_milestones TO authenticated;')
  })
})

describe('migration 026 portal_my_services', () => {
  const body = () => fnBody('portal_my_services')

  it('never selects money, notes meant for staff, or internal notes', () => {
    expect(body()).not.toMatch(/\b(fee|fee_total|notes|internal_note)\b/)
  })

  it('shows the client note and only client-visible events', () => {
    expect(body()).toMatch(/m\.client_note/)
    expect(body()).toMatch(/e\.client_visible/)
  })

  it('stays callable by signed-in users only', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon;')
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.portal_my_services() TO authenticated;')
  })

  it('keeps the other three result sections', () => {
    for (const key of ["'clients'", "'jobs'", "'cases'"]) expect(body()).toContain(key)
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3/migration-026.test.ts`
Expected: FAIL (`ENOENT … 026_eb3_portal_slice_a.sql`).

- [ ] **Step 3: Write the migration**

Create `apps/internal_app/supabase/migrations/026_eb3_portal_slice_a.sql`:

```sql
-- 026_eb3_portal_slice_a.sql
--
-- EB-3 client portal, slice A. Spec: docs/superpowers/specs/2026-12-06-eb3-portal-slice-a-design.md
--
--   1. stages: + ds260_submitted, dq, interview_scheduled (consular path);
--      consular_interview now means "interview completed"
--   2. eb3_events: kind milestone_update (staff-only audit), milestone_stage;
--      stage changes become client-visible (old rows too)
--   3. eb3_milestones: per-milestone overlay (flag, date, client note, internal note)
--   4. eb3_cases: employment, PERM, USCIS, NVC and consular columns
--   5. portal_my_services(): the same safe-fields-only function, now with the
--      EB-3 case facts, client-safe milestones and dependent count
--
-- Staff + admin only for every table. Clients read through the RPC alone, and
-- the RPC never selects internal_note.

BEGIN;

-- ── 1. stages ────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_cases DROP CONSTRAINT eb3_cases_stage_known;
ALTER TABLE public.eb3_cases DROP CONSTRAINT eb3_cases_stage_on_path;

-- A case at the old consular_interview was heading to its interview: keep that
-- meaning. Skip the triggers so this does not write fake history lines.
ALTER TABLE public.eb3_cases DISABLE TRIGGER eb3_cases_log_stage;
ALTER TABLE public.eb3_cases DISABLE TRIGGER eb3_cases_touch;
UPDATE public.eb3_cases SET stage = 'interview_scheduled' WHERE stage = 'consular_interview';
ALTER TABLE public.eb3_cases ENABLE TRIGGER eb3_cases_touch;
ALTER TABLE public.eb3_cases ENABLE TRIGGER eb3_cases_log_stage;
UPDATE public.eb3_events SET to_stage = 'interview_scheduled' WHERE to_stage = 'consular_interview';

ALTER TABLE public.eb3_cases
  ADD CONSTRAINT eb3_cases_stage_known CHECK (stage IN ('screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card', 'on_hold', 'cancelled')),
  ADD CONSTRAINT eb3_cases_stage_on_path CHECK (
    (stage NOT IN ('nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us') OR path = 'vn_consular')
    AND (stage NOT IN ('i485_filed', 'biometrics_interview', 'green_card') OR path = 'us_aos')
  );

-- ── 2. events ────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_events DROP CONSTRAINT IF EXISTS eb3_events_kind_check;
ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_shape;
ALTER TABLE public.eb3_events ADD COLUMN milestone_stage text;
ALTER TABLE public.eb3_events
  ADD CONSTRAINT eb3_events_kind_check CHECK (kind IN ('stage_change', 'note', 'milestone_update')),
  ADD CONSTRAINT eb3_events_milestone_stage_known CHECK (milestone_stage IS NULL OR milestone_stage IN ('screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card')),
  ADD CONSTRAINT eb3_events_shape CHECK (
    (kind = 'stage_change' AND to_stage IS NOT NULL AND body IS NULL AND milestone_stage IS NULL)
    OR (kind = 'note' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND char_length(btrim(body)) > 0)
    OR (kind = 'milestone_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NOT NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
  );

-- The client tracker shows moves between stages; only notes stay opt-in.
UPDATE public.eb3_events SET client_visible = true WHERE kind = 'stage_change';

CREATE OR REPLACE FUNCTION public.eb3_cases_log_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.eb3_events (eb3_case_id, kind, from_stage, to_stage, client_visible)
    VALUES (NEW.id, 'stage_change', CASE WHEN TG_OP = 'UPDATE' THEN OLD.stage END, NEW.stage, true);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_cases_log_stage() FROM PUBLIC, anon, authenticated;

-- ── 3. milestone overlay ─────────────────────────────────────────────────
CREATE TABLE public.eb3_milestones (
  eb3_case_id    uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  stage          text NOT NULL CHECK (stage IN ('screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card')),
  flag           text CHECK (flag IS NULL OR flag IN ('waiting_government', 'action_required', 'on_hold', 'not_applicable')),
  completed_on   date,
  client_note    text CHECK (client_note IS NULL OR char_length(client_note) <= 2000),
  internal_note  text CHECK (internal_note IS NULL OR char_length(internal_note) <= 2000),
  updated_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (eb3_case_id, stage)
);

CREATE INDEX eb3_milestones_updated_by_idx ON public.eb3_milestones (updated_by);

CREATE FUNCTION public.eb3_milestones_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_milestones_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_milestones_touch
  BEFORE INSERT OR UPDATE ON public.eb3_milestones
  FOR EACH ROW EXECUTE FUNCTION public.eb3_milestones_touch();

ALTER TABLE public.eb3_milestones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eb3_milestones FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_milestones TO authenticated;

CREATE POLICY "eb3_milestones staff read" ON public.eb3_milestones
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_milestones staff insert" ON public.eb3_milestones
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_milestones staff update" ON public.eb3_milestones
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_milestones admin delete" ON public.eb3_milestones
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 4. case columns (all optional) ───────────────────────────────────────
ALTER TABLE public.eb3_cases
  ADD COLUMN employer_address     text CHECK (employer_address IS NULL OR char_length(employer_address) <= 200),
  ADD COLUMN employer_city        text CHECK (employer_city IS NULL OR char_length(employer_city) <= 100),
  ADD COLUMN employer_zip         text CHECK (employer_zip IS NULL OR char_length(employer_zip) <= 20),
  ADD COLUMN work_location        text CHECK (work_location IS NULL OR char_length(work_location) <= 200),
  ADD COLUMN work_schedule        text CHECK (work_schedule IS NULL OR char_length(work_schedule) <= 100),
  ADD COLUMN hours_per_week       numeric(5,2) CHECK (hours_per_week IS NULL OR (hours_per_week > 0 AND hours_per_week <= 168)),
  ADD COLUMN soc_code             text CHECK (soc_code IS NULL OR char_length(soc_code) <= 20),
  ADD COLUMN job_description      text CHECK (job_description IS NULL OR char_length(job_description) <= 5000),
  ADD COLUMN employer_matched_on  date,
  ADD COLUMN perm_case_number     text CHECK (perm_case_number IS NULL OR char_length(perm_case_number) <= 40),
  ADD COLUMN eta9089_filed_on     date,
  ADD COLUMN perm_expires_on      date,
  ADD COLUMN perm_status          text CHECK (perm_status IS NULL OR char_length(perm_status) <= 200),
  ADD COLUMN uscis_status         text CHECK (uscis_status IS NULL OR char_length(uscis_status) <= 200),
  ADD COLUMN i140_notice_on       date,
  ADD COLUMN nvc_created_on       date,
  ADD COLUMN nvc_invoice_id       text CHECK (nvc_invoice_id IS NULL OR char_length(nvc_invoice_id) <= 40),
  ADD COLUMN ds260_status         text CHECK (ds260_status IS NULL OR char_length(ds260_status) <= 200),
  ADD COLUMN dq_on                date,
  ADD COLUMN embassy              text CHECK (embassy IS NULL OR char_length(embassy) <= 120),
  ADD COLUMN interview_on         date,
  ADD COLUMN interview_status     text CHECK (interview_status IS NULL OR char_length(interview_status) <= 200),
  ADD COLUMN visa_issued_on       date;

-- ── 5. portal read path ──────────────────────────────────────────────────
-- Same function as 025 plus the EB-3 facts. Wage is shown (the staff card says
-- "The client will be able to see this"); fees and internal notes never are.
CREATE OR REPLACE FUNCTION public.portal_my_services()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH mine AS (
    SELECT c.id, c.first_name FROM public.clients c WHERE c.user_id = auth.uid()
  )
  SELECT jsonb_build_object(
    'clients', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', m.id, 'first_name', m.first_name) ORDER BY m.first_name)
        FROM mine m), '[]'::jsonb),
    'jobs', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', j.id,
               'service_type', j.service_type,
               'template_key', j.template_key,
               'title_en', t.title_en,
               'title_vi', t.title_vi,
               'status', j.status,
               'updated_at', j.updated_at,
               'steps', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'id', s.id, 'position', s.position,
                          'title_en', s.title_en, 'title_vi', s.title_vi,
                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note)
                        ORDER BY s.position)
                   FROM public.job_steps s
                  WHERE s.job_id = j.id AND s.client_visible), '[]'::jsonb))
             ORDER BY j.updated_at DESC)
        FROM public.jobs j
        LEFT JOIN public.job_templates t ON t.key = j.template_key
       WHERE j.client_id IN (SELECT id FROM mine)), '[]'::jsonb),
    'eb3', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', x.id,
               'stage', x.stage,
               'path', x.path,
               'priority_date', x.priority_date,
               'employer_name', x.employer_name,
               'job_title', x.job_title,
               'stage_changed_at', x.stage_changed_at,
               'updated_at', x.updated_at,
               'employer_state', x.employer_state,
               'employer_address', x.employer_address,
               'employer_city', x.employer_city,
               'employer_zip', x.employer_zip,
               'work_location', x.work_location,
               'work_schedule', x.work_schedule,
               'hours_per_week', x.hours_per_week,
               'wage_amount', x.wage_amount,
               'wage_unit', x.wage_unit,
               'soc_code', x.soc_code,
               'job_description', x.job_description,
               'employer_matched_on', x.employer_matched_on,
               'perm_case_number', x.perm_case_number,
               'perm_status', x.perm_status,
               'eta9089_filed_on', x.eta9089_filed_on,
               'perm_filed_on', x.perm_filed_on,
               'perm_approved_on', x.perm_approved_on,
               'perm_expires_on', x.perm_expires_on,
               'i140_receipt', x.i140_receipt,
               'uscis_status', x.uscis_status,
               'i140_filed_on', x.i140_filed_on,
               'i140_approved_on', x.i140_approved_on,
               'i140_notice_on', x.i140_notice_on,
               'i485_receipt', x.i485_receipt,
               'nvc_case_number', x.nvc_case_number,
               'nvc_created_on', x.nvc_created_on,
               'nvc_invoice_id', x.nvc_invoice_id,
               'ds260_status', x.ds260_status,
               'dq_on', x.dq_on,
               'embassy', x.embassy,
               'interview_on', x.interview_on,
               'interview_status', x.interview_status,
               'visa_issued_on', x.visa_issued_on,
               'dependents_count', (SELECT count(*) FROM public.eb3_dependents d WHERE d.eb3_case_id = x.id),
               'milestones', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'stage', m.stage, 'flag', m.flag, 'completed_on', m.completed_on,
                          'client_note', m.client_note, 'updated_at', m.updated_at)
                        ORDER BY m.updated_at)
                   FROM public.eb3_milestones m
                  WHERE m.eb3_case_id = x.id
                    AND (m.flag IS NOT NULL OR m.completed_on IS NOT NULL OR m.client_note IS NOT NULL)), '[]'::jsonb),
               'events', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'kind', e.kind, 'from_stage', e.from_stage, 'to_stage', e.to_stage,
                          'body', e.body, 'created_at', e.created_at)
                        ORDER BY e.created_at DESC)
                   FROM public.eb3_events e
                  WHERE e.eb3_case_id = x.id AND e.client_visible), '[]'::jsonb))
             ORDER BY x.created_at DESC)
        FROM public.eb3_cases x
       WHERE x.client_id IN (SELECT id FROM mine)), '[]'::jsonb),
    'cases', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', k.id,
               'case_type', k.case_type,
               'status', k.status,
               'forms', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'form_type', f.form_type, 'receipt_number', f.receipt_number,
                          'current_uscis_status', f.current_uscis_status, 'last_checked_at', f.last_checked_at)
                        ORDER BY f.form_type)
                   FROM public.case_forms f
                  WHERE f.case_id = k.id), '[]'::jsonb))
             ORDER BY k.created_at DESC)
        FROM public.cases k
       WHERE k.primary_client_id IN (SELECT id FROM mine)
          OR k.secondary_client_id IN (SELECT id FROM mine)), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_services() TO authenticated;

COMMIT;
```

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3 __tests__/lib/portal`
Expected: PASS (026 tests, plus the unchanged 025 portal tests, since 025 is untouched).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/026_eb3_portal_slice_a.sql apps/internal_app/__tests__/lib/eb3/migration-026.test.ts
git commit -m "feat(db): migration 026 for the EB-3 client portal (stages, milestones, case facts, RPC)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Staff can edit the new case facts

**Files:**
- Modify: `apps/internal_app/src/lib/eb3/types.ts`, `fields.ts`, `validation.ts`, `eb3-db.ts`
- Modify: `apps/internal_app/src/components/eb3/Eb3FieldCard.tsx`
- Modify: `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`
- Test: `apps/internal_app/__tests__/lib/eb3/validation-portal.test.ts`, `__tests__/lib/eb3/eb3-portal-fields.test.ts`, `__tests__/components/eb3/portal-fields-card.test.tsx`

**Interfaces:**
- Produces: `Eb3PortalFields`, `EMPTY_PORTAL_FIELDS` (types.ts); `Eb3Detail` now `extends Eb3CaseRow, Eb3PortalFields`; `FIELD_GROUPS` = `['dates','employer','fees','job','perm','uscis','nvc','consular']`; field arrays `JOB_FIELDS`, `PERM_FIELDS`, `USCIS_FIELDS`, `NVC_FIELDS`, `CONSULAR_FIELDS`; `FieldDef.kind` adds `'number' | 'textarea'`.

- [ ] **Step 1: Write the failing validation tests**

Create `apps/internal_app/__tests__/lib/eb3/validation-portal.test.ts`:

```ts
import { FIELD_GROUPS, isFieldGroup, parseFieldGroup } from '@/lib/eb3/validation'

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null })

describe('the new field groups', () => {
  it('are known groups', () => {
    for (const g of ['job', 'perm', 'uscis', 'nvc', 'consular']) expect(isFieldGroup(g)).toBe(true)
    expect(FIELD_GROUPS).toHaveLength(8)
  })
})

describe('parseFieldGroup job', () => {
  it('trims text, turns blanks into null and reads hours as a number', () => {
    const result = parseFieldGroup('job', form({
      employer_address: ' 12 Main St ', employer_city: 'Charlotte', hours_per_week: '37.5',
      job_description: 'Cooks meals.', employer_matched_on: '2026-10-01',
    }))
    expect(result).toEqual({
      ok: true,
      value: {
        employer_address: '12 Main St', employer_city: 'Charlotte', employer_zip: null, work_location: null,
        work_schedule: null, hours_per_week: 37.5, soc_code: null, job_description: 'Cooks meals.',
        employer_matched_on: '2026-10-01',
      },
    })
  })

  it.each(['abc', '0', '169', '-4', '40.123'])('refuses hours per week %s', (hours) => {
    const result = parseFieldGroup('job', form({ hours_per_week: hours }))
    expect(result.ok).toBe(false)
  })

  it('refuses a description over 5000 characters and a fake date', () => {
    expect(parseFieldGroup('job', form({ job_description: 'x'.repeat(5001) })).ok).toBe(false)
    expect(parseFieldGroup('job', form({ employer_matched_on: '2026-02-31' })).ok).toBe(false)
  })
})

describe('parseFieldGroup perm, uscis, nvc, consular', () => {
  it('reads every field of perm, blanks as null', () => {
    expect(parseFieldGroup('perm', form({ perm_case_number: 'A-12345-67890', eta9089_filed_on: '2026-11-02' }))).toEqual({
      ok: true,
      value: { perm_case_number: 'A-12345-67890', eta9089_filed_on: '2026-11-02', perm_expires_on: null, perm_status: null },
    })
  })

  it('reads every field of uscis, nvc and consular', () => {
    expect(parseFieldGroup('uscis', form({ uscis_status: 'Case was approved' }))).toEqual({
      ok: true, value: { uscis_status: 'Case was approved', i140_notice_on: null },
    })
    expect(parseFieldGroup('nvc', form({ nvc_created_on: '2027-01-05', ds260_status: 'Submitted' }))).toEqual({
      ok: true, value: { nvc_created_on: '2027-01-05', nvc_invoice_id: null, ds260_status: 'Submitted', dq_on: null },
    })
    expect(parseFieldGroup('consular', form({ embassy: 'Ho Chi Minh City', interview_on: '2027-06-01' }))).toEqual({
      ok: true, value: { embassy: 'Ho Chi Minh City', interview_on: '2027-06-01', interview_status: null, visa_issued_on: null },
    })
  })

  it('names the field when a date is not real', () => {
    const result = parseFieldGroup('perm', form({ perm_expires_on: 'soon' }))
    expect(result).toEqual({ ok: false, error: 'PERM expires must be a real date.' })
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3/validation-portal.test.ts`
Expected: FAIL (groups unknown).

- [ ] **Step 3: Implement validation and field definitions**

In `src/lib/eb3/validation.ts` set the groups line:

```ts
export const FIELD_GROUPS = ['dates', 'employer', 'fees', 'job', 'perm', 'uscis', 'nvc', 'consular'] as const
```

Add above `collect`:

```ts
function parseHours(raw: string): Result<number | null> {
  const value = raw.trim()
  if (value === '') return { ok: true, value: null }
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) return fail('Hours per week must be a number like 40 or 37.5.')
  const hours = Number(value)
  if (hours <= 0 || hours > 168) return fail('Hours per week must be more than 0 and at most 168.')
  return { ok: true, value: hours }
}
```

In `parseFieldGroup`, insert these branches just before the final `return collect([['fee_total', …]])`:

```ts
  if (group === 'job') {
    return collect([
      ['employer_address', parseText(text(form, 'employer_address'), 'Address', 200)],
      ['employer_city', parseText(text(form, 'employer_city'), 'City', 100)],
      ['employer_zip', parseText(text(form, 'employer_zip'), 'ZIP', 20)],
      ['work_location', parseText(text(form, 'work_location'), 'Work location', 200)],
      ['work_schedule', parseText(text(form, 'work_schedule'), 'Work schedule', 100)],
      ['hours_per_week', parseHours(text(form, 'hours_per_week'))],
      ['soc_code', parseText(text(form, 'soc_code'), 'SOC code', 20)],
      ['job_description', parseText(text(form, 'job_description'), 'Job description', 5000)],
      ['employer_matched_on', parseDate(text(form, 'employer_matched_on'), 'Employer matched')],
    ])
  }
  if (group === 'perm') {
    return collect([
      ['perm_case_number', parseText(text(form, 'perm_case_number'), 'PERM case number', 40)],
      ['eta9089_filed_on', parseDate(text(form, 'eta9089_filed_on'), 'ETA-9089 filed')],
      ['perm_expires_on', parseDate(text(form, 'perm_expires_on'), 'PERM expires')],
      ['perm_status', parseText(text(form, 'perm_status'), 'PERM status', 200)],
    ])
  }
  if (group === 'uscis') {
    return collect([
      ['uscis_status', parseText(text(form, 'uscis_status'), 'USCIS status', 200)],
      ['i140_notice_on', parseDate(text(form, 'i140_notice_on'), 'Notice date')],
    ])
  }
  if (group === 'nvc') {
    return collect([
      ['nvc_created_on', parseDate(text(form, 'nvc_created_on'), 'NVC case created')],
      ['nvc_invoice_id', parseText(text(form, 'nvc_invoice_id'), 'Invoice ID', 40)],
      ['ds260_status', parseText(text(form, 'ds260_status'), 'DS-260 status', 200)],
      ['dq_on', parseDate(text(form, 'dq_on'), 'Documentarily qualified')],
    ])
  }
  if (group === 'consular') {
    return collect([
      ['embassy', parseText(text(form, 'embassy'), 'Embassy / consulate', 120)],
      ['interview_on', parseDate(text(form, 'interview_on'), 'Interview date')],
      ['interview_status', parseText(text(form, 'interview_status'), 'Interview status', 200)],
      ['visa_issued_on', parseDate(text(form, 'visa_issued_on'), 'Visa issued')],
    ])
  }
```

In `src/lib/eb3/fields.ts` replace `Eb3FieldName` and `FieldDef` and append the arrays:

```ts
export type Eb3FieldName =
  | 'priority_date' | 'perm_filed_on' | 'perm_approved_on' | 'i140_receipt' | 'i140_filed_on'
  | 'i140_approved_on' | 'i485_receipt' | 'nvc_case_number'
  | 'employer_name' | 'employer_state' | 'job_title' | 'wage_amount' | 'wage_unit'
  | 'employer_address' | 'employer_city' | 'employer_zip' | 'work_location' | 'work_schedule'
  | 'hours_per_week' | 'soc_code' | 'job_description' | 'employer_matched_on'
  | 'perm_case_number' | 'eta9089_filed_on' | 'perm_expires_on' | 'perm_status'
  | 'uscis_status' | 'i140_notice_on'
  | 'nvc_created_on' | 'nvc_invoice_id' | 'ds260_status' | 'dq_on'
  | 'embassy' | 'interview_on' | 'interview_status' | 'visa_issued_on'

export interface FieldDef {
  name: Eb3FieldName
  label: string
  kind: 'date' | 'text' | 'money' | 'wage_unit' | 'number' | 'textarea'
}

export const JOB_FIELDS: FieldDef[] = [
  { name: 'employer_address', label: 'Employer address', kind: 'text' },
  { name: 'employer_city', label: 'City', kind: 'text' },
  { name: 'employer_zip', label: 'ZIP', kind: 'text' },
  { name: 'work_location', label: 'Work location (if different)', kind: 'text' },
  { name: 'work_schedule', label: 'Work schedule', kind: 'text' },
  { name: 'hours_per_week', label: 'Hours per week', kind: 'number' },
  { name: 'soc_code', label: 'SOC code', kind: 'text' },
  { name: 'employer_matched_on', label: 'Employer matched', kind: 'date' },
  { name: 'job_description', label: 'Job description', kind: 'textarea' },
]

export const PERM_FIELDS: FieldDef[] = [
  { name: 'perm_case_number', label: 'PERM case number', kind: 'text' },
  { name: 'eta9089_filed_on', label: 'ETA-9089 filed', kind: 'date' },
  { name: 'perm_expires_on', label: 'PERM expires', kind: 'date' },
  { name: 'perm_status', label: 'PERM status', kind: 'text' },
]

export const USCIS_FIELDS: FieldDef[] = [
  { name: 'uscis_status', label: 'USCIS status', kind: 'text' },
  { name: 'i140_notice_on', label: 'Notice date', kind: 'date' },
]

export const NVC_FIELDS: FieldDef[] = [
  { name: 'nvc_created_on', label: 'NVC case created', kind: 'date' },
  { name: 'nvc_invoice_id', label: 'Invoice ID', kind: 'text' },
  { name: 'ds260_status', label: 'DS-260 status', kind: 'text' },
  { name: 'dq_on', label: 'Documentarily qualified', kind: 'date' },
]

export const CONSULAR_FIELDS: FieldDef[] = [
  { name: 'embassy', label: 'Embassy / consulate', kind: 'text' },
  { name: 'interview_on', label: 'Interview date', kind: 'date' },
  { name: 'interview_status', label: 'Interview status', kind: 'text' },
  { name: 'visa_issued_on', label: 'Visa issued', kind: 'date' },
]
```

(The existing `DATES_FIELDS` and `EMPLOYER_FIELDS` stay as they are.)

- [ ] **Step 4: Run to verify the validation tests pass**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3/validation-portal.test.ts __tests__/lib/eb3/validation.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing read-side and card tests**

Create `apps/internal_app/__tests__/lib/eb3/eb3-portal-fields.test.ts`:

```ts
import { findEb3Case } from '@/lib/eb3/eb3-db'
import { fakeSupabase } from '../deletion/fake-supabase'

const ID = '11111111-1111-4111-8111-111111111111'

describe('findEb3Case portal fields', () => {
  it('reads the new columns, hours as a number, missing ones as null', async () => {
    const { client, ops } = fakeSupabase(() => ({
      data: { id: ID, stage: 'contract', fee_total: null, wage_amount: null, hours_per_week: '37.50', soc_code: '35-2014', client: null, events: [], dependents: [], payments: [] },
    }))
    const detail = await findEb3Case(client, ID)
    expect(detail?.hours_per_week).toBe(37.5)
    expect(detail?.soc_code).toBe('35-2014')
    expect(detail?.embassy).toBeNull()
    const select = ops[0].calls.find((c) => c[0] === 'select')?.[1] as string
    expect(select).toContain('hours_per_week')
    expect(select).toContain('visa_issued_on')
  })
})
```

Create `apps/internal_app/__tests__/components/eb3/portal-fields-card.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { Eb3FieldCard } from '@/components/eb3/Eb3FieldCard'
import { JOB_FIELDS } from '@/lib/eb3/fields'

jest.mock('@/actions/eb3', () => ({ updateEb3Fields: jest.fn() }))

it('shows a job card with hours and a multi-line description, blanks as a dash', () => {
  render(
    <Eb3FieldCard
      caseId="c1"
      group="job"
      title="Job details"
      fields={JOB_FIELDS}
      values={{ hours_per_week: 37.5, job_description: 'Line one\nLine two', soc_code: null }}
    />
  )
  expect(screen.getByText('37.5')).toBeInTheDocument()
  expect(screen.getByText(/Line one/)).toBeInTheDocument()
  expect(screen.getAllByText('—').length).toBeGreaterThan(0)
})

it('edits the description in a textarea', () => {
  render(
    <Eb3FieldCard caseId="c1" group="job" title="Job details" fields={JOB_FIELDS} values={{ job_description: 'Cooks' }} />
  )
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  const box = screen.getByLabelText('Job description') as HTMLTextAreaElement
  expect(box.tagName).toBe('TEXTAREA')
  expect(box.value).toBe('Cooks')
})
```

- [ ] **Step 6: Run to verify failure**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3/eb3-portal-fields.test.ts __tests__/components/eb3/portal-fields-card.test.tsx`
Expected: FAIL.

- [ ] **Step 7: Implement types, db read, card and page**

In `src/lib/eb3/types.ts` add (after `Eb3Dependent`) and change `Eb3Detail`:

```ts
import type { Eb3Milestone } from './milestones'

export interface Eb3PortalFields {
  employer_address: string | null
  employer_city: string | null
  employer_zip: string | null
  work_location: string | null
  work_schedule: string | null
  hours_per_week: number | null
  soc_code: string | null
  job_description: string | null
  employer_matched_on: string | null
  perm_case_number: string | null
  eta9089_filed_on: string | null
  perm_expires_on: string | null
  perm_status: string | null
  uscis_status: string | null
  i140_notice_on: string | null
  nvc_created_on: string | null
  nvc_invoice_id: string | null
  ds260_status: string | null
  dq_on: string | null
  embassy: string | null
  interview_on: string | null
  interview_status: string | null
  visa_issued_on: string | null
}

/** For fixtures and defaults: every portal field blank. */
export const EMPTY_PORTAL_FIELDS: Eb3PortalFields = {
  employer_address: null, employer_city: null, employer_zip: null, work_location: null, work_schedule: null,
  hours_per_week: null, soc_code: null, job_description: null, employer_matched_on: null,
  perm_case_number: null, eta9089_filed_on: null, perm_expires_on: null, perm_status: null,
  uscis_status: null, i140_notice_on: null,
  nvc_created_on: null, nvc_invoice_id: null, ds260_status: null, dq_on: null,
  embassy: null, interview_on: null, interview_status: null, visa_issued_on: null,
}
```

Replace `export interface Eb3Detail extends Eb3CaseRow {` with `export interface Eb3Detail extends Eb3CaseRow, Eb3PortalFields {`.

In `src/lib/eb3/eb3-db.ts` add below `CASE_COLUMNS`:

```ts
const PORTAL_KEYS = [
  'employer_address', 'employer_city', 'employer_zip', 'work_location', 'work_schedule', 'hours_per_week',
  'soc_code', 'job_description', 'employer_matched_on', 'perm_case_number', 'eta9089_filed_on', 'perm_expires_on',
  'perm_status', 'uscis_status', 'i140_notice_on', 'nvc_created_on', 'nvc_invoice_id', 'ds260_status', 'dq_on',
  'embassy', 'interview_on', 'interview_status', 'visa_issued_on',
] as const
const PORTAL_COLUMNS = PORTAL_KEYS.join(', ')

function toPortalFields(raw: Raw): Eb3PortalFields {
  const fields = Object.fromEntries(PORTAL_KEYS.map((key) => [key, raw[key] ?? null])) as unknown as Eb3PortalFields
  return { ...fields, hours_per_week: num(raw.hours_per_week) }
}
```

In `findEb3Case` change the select string start to `` `${CASE_COLUMNS}, ${PORTAL_COLUMNS}, ${CLIENT_EMBED}, ` + `` and change the final return to:

```ts
  return {
    ...toCaseRow(raw),
    ...toPortalFields(raw),
    client: (raw.client as ClientBrief | null) ?? null,
    events,
    dependents,
    payments,
  }
```

Import `Eb3PortalFields` from `./types` in the existing type import.

In `src/components/eb3/Eb3FieldCard.tsx`:

```tsx
import type { FieldGroup } from '@/lib/eb3/validation'
import type { Eb3CaseRow, Eb3PortalFields } from '@/lib/eb3/types'
```
Replace `function show` and the props:

```tsx
function show(def: FieldDef, value: string | number | null): React.ReactNode {
  if (value === null || value === '') return <span className="text-fg-tertiary">—</span>
  if (def.kind === 'date') return formatDate(String(value))
  if (def.kind === 'money') return formatCurrency(Number(value))
  if (def.kind === 'wage_unit') return value === 'hour' ? 'per hour' : 'per year'
  if (def.kind === 'textarea') return <span className="whitespace-pre-wrap">{String(value)}</span>
  return String(value)
}
```
Props: `group: Exclude<FieldGroup, 'fees'>` and `values: Partial<Pick<Eb3CaseRow & Eb3PortalFields, Eb3FieldName>>`. In the form map use `const value = values[def.name] ?? null`, and in the read view `show(def, values[def.name] ?? null)`. Add this branch before the plain `<Input>`:

```tsx
                  ) : def.kind === 'textarea' ? (
                    <textarea
                      id={id}
                      name={def.name}
                      rows={4}
                      defaultValue={value === null ? '' : String(value)}
                      className="w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    />
                  ) : (
```
and set `inputMode={def.kind === 'money' || def.kind === 'number' ? 'decimal' : undefined}` on the `Input`. For read-view layout, give the textarea field full width: change the read-view wrapper `className` to `` `flex justify-between gap-3 sm:block ${def.kind === 'textarea' ? 'sm:col-span-2' : ''}` ``.

In `src/app/(app)/eb3/[id]/page.tsx` import `CONSULAR_FIELDS, JOB_FIELDS, NVC_FIELDS, PERM_FIELDS, USCIS_FIELDS` with the existing fields import and add after the "Employer and job" card:

```tsx
            <Eb3FieldCard
              caseId={eb3.id}
              group="job"
              title="Job details"
              note="The client will be able to see this."
              fields={JOB_FIELDS}
              values={eb3}
            />
            <Eb3FieldCard caseId={eb3.id} group="perm" title="PERM (DOL)" note="The client will be able to see this." fields={PERM_FIELDS} values={eb3} />
            <Eb3FieldCard caseId={eb3.id} group="uscis" title="USCIS" note="The client will be able to see this." fields={USCIS_FIELDS} values={eb3} />
            <Eb3FieldCard caseId={eb3.id} group="nvc" title="NVC" note="The client will be able to see this." fields={NVC_FIELDS} values={eb3} />
            <Eb3FieldCard caseId={eb3.id} group="consular" title="Consular processing" note="The client will be able to see this." fields={CONSULAR_FIELDS} values={eb3} />
```

- [ ] **Step 8: Run to verify everything passes**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3 __tests__/components/eb3 && pnpm type-check`
Expected: PASS. If `type-check` flags a test fixture that builds a full `Eb3Detail`, spread `EMPTY_PORTAL_FIELDS` into it.

- [ ] **Step 9: Commit**

```bash
git add apps/internal_app/src apps/internal_app/__tests__
git commit -m "feat(internal): staff cards for job, PERM, USCIS, NVC and consular facts

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Milestone data layer (parse, describe, save)

**Files:**
- Create: `apps/internal_app/src/lib/eb3/milestones.ts`
- Modify: `apps/internal_app/src/lib/eb3/eb3-db.ts`, `apps/internal_app/src/lib/eb3/types.ts`, `apps/internal_app/src/actions/eb3.ts`
- Modify: `apps/internal_app/__tests__/lib/deletion/fake-supabase.ts` (add `upsert`)
- Test: `apps/internal_app/__tests__/lib/eb3/milestones.test.ts`, `__tests__/lib/eb3/eb3-milestones-db.test.ts`

**Interfaces:**
- Produces:
  - `MILESTONE_FLAGS`, `type MilestoneFlag`, `FLAG_LABELS: Record<MilestoneFlag,string>`
  - `interface Eb3Milestone { stage: Eb3Stage; flag: MilestoneFlag|null; completed_on: string|null; client_note: string|null; internal_note: string|null; updated_at: string }`
  - `milestoneStages(path: Eb3Path): Eb3Stage[]`, `milestoneState(path, stage, key): 'done'|'current'|'upcoming'`
  - `interface MilestoneInput { stage: Eb3Stage; flag: MilestoneFlag|null; completedOn: string|null; clientNote: string|null; internalNote: string|null }`
  - `parseMilestone(form): Result<MilestoneInput>`, `describeMilestoneChange(prev: Eb3Milestone|null, next: MilestoneInput): string`
  - `saveMilestone(db, caseId, input): Promise<Result<null>>` (eb3-db), `saveEb3Milestone(id, formData)` (action)

- [ ] **Step 1: Write the failing unit tests**

Create `apps/internal_app/__tests__/lib/eb3/milestones.test.ts`:

```ts
import {
  FLAG_LABELS,
  describeMilestoneChange,
  milestoneStages,
  milestoneState,
  parseMilestone,
  type Eb3Milestone,
} from '@/lib/eb3/milestones'

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null })
const row = (over: Partial<Eb3Milestone>): Eb3Milestone => ({
  stage: 'dq', flag: null, completed_on: null, client_note: null, internal_note: null, updated_at: '2026-12-06T00:00:00Z', ...over,
})

describe('milestoneStages', () => {
  it('has 14 milestones on the consular path and 10 on the adjustment path, never waiting_pd', () => {
    expect(milestoneStages('vn_consular')).toHaveLength(14)
    expect(milestoneStages('us_aos')).toHaveLength(10)
    expect(milestoneStages('vn_consular')).not.toContain('waiting_pd')
    expect(milestoneStages('vn_consular').slice(0, 2)).toEqual(['screening', 'contract'])
  })
})

describe('milestoneState', () => {
  it('is done before the stage, current at it, upcoming after', () => {
    expect(milestoneState('vn_consular', 'perm_filed', 'contract')).toBe('done')
    expect(milestoneState('vn_consular', 'perm_filed', 'perm_filed')).toBe('current')
    expect(milestoneState('vn_consular', 'perm_filed', 'i140_filed')).toBe('upcoming')
  })
  it('treats waiting_pd as I-140 approved and done, and on hold as nothing reached', () => {
    expect(milestoneState('vn_consular', 'waiting_pd', 'i140_approved')).toBe('done')
    expect(milestoneState('vn_consular', 'waiting_pd', 'nvc')).toBe('upcoming')
    expect(milestoneState('vn_consular', 'on_hold', 'screening')).toBe('upcoming')
  })
})

describe('parseMilestone', () => {
  it('reads a full save, blanks as null', () => {
    expect(parseMilestone(form({ stage: 'dq', flag: 'waiting_government', completed_on: '', client_note: ' Waiting on NVC ', internal_note: '' }))).toEqual({
      ok: true,
      value: { stage: 'dq', flag: 'waiting_government', completedOn: null, clientNote: 'Waiting on NVC', internalNote: null },
    })
  })
  it.each([
    [{ stage: 'waiting_pd' }, 'Unknown milestone.'],
    [{ stage: 'nope' }, 'Unknown milestone.'],
    [{ stage: 'dq', flag: 'shrug' }, 'Unknown status.'],
    [{ stage: 'dq', completed_on: '2026-02-31' }, 'Completed date must be a real date.'],
    [{ stage: 'dq', client_note: 'x'.repeat(2001) }, 'The client note is too long (at most 2000 characters).'],
    [{ stage: 'dq', internal_note: 'x'.repeat(2001) }, 'The internal note is too long (at most 2000 characters).'],
  ])('refuses %o', (values, error) => {
    expect(parseMilestone(form(values as Record<string, string>))).toEqual({ ok: false, error })
  })
})

describe('describeMilestoneChange', () => {
  const next = { stage: 'dq' as const, flag: 'action_required' as const, completedOn: null, clientNote: 'Send the form', internalNote: 'SECRET' }
  it('names what changed and never repeats note text', () => {
    const text = describeMilestoneChange(null, next)
    expect(text).toBe(`status: ${FLAG_LABELS.action_required}, client note updated, internal note updated`)
    expect(text).not.toContain('SECRET')
    expect(text).not.toContain('Send the form')
  })
  it('is empty when nothing changed', () => {
    expect(describeMilestoneChange(row({ flag: 'action_required', client_note: 'Send the form', internal_note: 'SECRET' }), next)).toBe('')
  })
  it('says when something was cleared', () => {
    expect(describeMilestoneChange(row({ flag: 'on_hold', completed_on: '2026-12-01' }), { ...next, flag: null, completedOn: null, clientNote: null, internalNote: null })).toBe('status cleared, completed date cleared')
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3/milestones.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `milestones.ts`**

Create `apps/internal_app/src/lib/eb3/milestones.ts` (this replaces any temporary stub from Task 3):

```ts
import type { Result } from '@/lib/jobs/types'
import { parseDeadline, type FieldReader } from '@/lib/jobs/validation'
import { SHARED_STAGES, US_STAGES, VN_STAGES, isEb3Stage, type Eb3Path, type Eb3Stage } from './stages'

export const MILESTONE_FLAGS = ['waiting_government', 'action_required', 'on_hold', 'not_applicable'] as const
export type MilestoneFlag = (typeof MILESTONE_FLAGS)[number]

export const FLAG_LABELS: Record<MilestoneFlag, string> = {
  waiting_government: 'Waiting for government',
  action_required: 'Action required',
  on_hold: 'On hold',
  not_applicable: 'Not applicable',
}

export const MAX_MILESTONE_NOTE = 2000

export interface Eb3Milestone {
  stage: Eb3Stage
  flag: MilestoneFlag | null
  completed_on: string | null
  client_note: string | null
  internal_note: string | null
  updated_at: string
}

export interface MilestoneInput {
  stage: Eb3Stage
  flag: MilestoneFlag | null
  completedOn: string | null
  clientNote: string | null
  internalNote: string | null
}

const MILESTONE_STAGE_SET = new Set<string>([
  ...SHARED_STAGES.filter((s) => s !== 'waiting_pd'),
  ...VN_STAGES,
  ...US_STAGES,
])

/** The stages that are milestones on this path, in order (waiting_pd and the side stages are not). */
export function milestoneStages(path: Eb3Path): Eb3Stage[] {
  return [...SHARED_STAGES.filter((s) => s !== 'waiting_pd'), ...(path === 'vn_consular' ? VN_STAGES : US_STAGES)]
}

/** Where a milestone sits relative to the case's stage. On hold / cancelled reach nothing here. */
export function milestoneState(path: Eb3Path, stage: Eb3Stage, key: Eb3Stage): 'done' | 'current' | 'upcoming' {
  const list = milestoneStages(path)
  const i = list.indexOf(key)
  if (stage === 'waiting_pd') return i <= list.indexOf('i140_approved') ? 'done' : 'upcoming'
  const at = list.indexOf(stage)
  if (at === -1) return 'upcoming'
  return i < at ? 'done' : i === at ? 'current' : 'upcoming'
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const text = (form: FieldReader, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

function note(raw: string, label: string): Result<string | null> {
  const value = raw.trim()
  if (value === '') return { ok: true, value: null }
  if (value.length > MAX_MILESTONE_NOTE) return fail(`The ${label} is too long (at most ${MAX_MILESTONE_NOTE} characters).`)
  return { ok: true, value }
}

export function parseMilestone(form: FieldReader): Result<MilestoneInput> {
  const stage = text(form, 'stage')
  if (!isEb3Stage(stage) || !MILESTONE_STAGE_SET.has(stage)) return fail('Unknown milestone.')
  const flagRaw = text(form, 'flag')
  if (flagRaw !== '' && !(MILESTONE_FLAGS as readonly string[]).includes(flagRaw)) return fail('Unknown status.')
  const completed = parseDeadline(text(form, 'completed_on'))
  if (!completed.ok) return fail('Completed date must be a real date.')
  const clientNote = note(text(form, 'client_note'), 'client note')
  if (!clientNote.ok) return clientNote
  const internalNote = note(text(form, 'internal_note'), 'internal note')
  if (!internalNote.ok) return internalNote
  return {
    ok: true,
    value: {
      stage,
      flag: flagRaw === '' ? null : (flagRaw as MilestoneFlag),
      completedOn: completed.value,
      clientNote: clientNote.value,
      internalNote: internalNote.value,
    },
  }
}

/** One audit line: names what changed, never the text of a note. Empty = nothing changed. */
export function describeMilestoneChange(prev: Eb3Milestone | null, next: MilestoneInput): string {
  const parts: string[] = []
  if ((prev?.flag ?? null) !== next.flag) parts.push(next.flag ? `status: ${FLAG_LABELS[next.flag]}` : 'status cleared')
  if ((prev?.completed_on ?? null) !== next.completedOn) {
    parts.push(next.completedOn ? `completed on ${next.completedOn}` : 'completed date cleared')
  }
  if ((prev?.client_note ?? null) !== next.clientNote) parts.push('client note updated')
  if ((prev?.internal_note ?? null) !== next.internalNote) parts.push('internal note updated')
  return parts.join(', ')
}
```

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3/milestones.test.ts`
Expected: PASS. (If `parseDeadline('')` does not return `{ ok: true, value: null }`, read `lib/jobs/validation.ts` and match: `parseDate` in `validation.ts` relies on exactly that.)

- [ ] **Step 5: Write the failing db tests and extend the fake**

In `apps/internal_app/__tests__/lib/deletion/fake-supabase.ts` change the `Op.action` union to `'select' | 'insert' | 'update' | 'delete' | 'upsert'` and the loop to `for (const a of ['insert', 'update', 'delete', 'upsert'] as const) {` (the handler already ignores extra arguments).

Create `apps/internal_app/__tests__/lib/eb3/eb3-milestones-db.test.ts`:

```ts
import { saveMilestone } from '@/lib/eb3/eb3-db'
import type { MilestoneInput } from '@/lib/eb3/milestones'
import { fakeSupabase, type Op } from '../deletion/fake-supabase'

const ID = '11111111-1111-4111-8111-111111111111'
const input = (over: Partial<MilestoneInput> = {}): MilestoneInput => ({
  stage: 'dq', flag: 'waiting_government', completedOn: null, clientNote: 'Waiting on NVC', internalNote: 'SECRET', ...over,
})

function reply(path: 'vn_consular' | 'us_aos', prev: unknown = null) {
  return (op: Op) => {
    if (op.table === 'eb3_cases') return { data: { path, stage: 'nvc' } }
    if (op.table === 'eb3_milestones' && op.action === 'select') return { data: prev }
    return {}
  }
}

describe('saveMilestone', () => {
  it('upserts the overlay and writes one staff-only audit event without note text', async () => {
    const { client, ops } = fakeSupabase(reply('vn_consular'))
    const result = await saveMilestone(client, ID, input())
    expect(result).toEqual({ ok: true, value: null })
    const upsert = ops.find((o) => o.table === 'eb3_milestones' && o.action === 'upsert')
    expect(upsert?.payload).toEqual({
      eb3_case_id: ID, stage: 'dq', flag: 'waiting_government', completed_on: null, client_note: 'Waiting on NVC', internal_note: 'SECRET',
    })
    const event = ops.find((o) => o.table === 'eb3_events' && o.action === 'insert')
    expect(event?.payload).toMatchObject({ eb3_case_id: ID, kind: 'milestone_update', milestone_stage: 'dq', client_visible: false })
    const body = (event?.payload as { body: string }).body
    expect(body).toBe('Documentarily qualified: status: Waiting for government, client note updated, internal note updated')
    expect(body).not.toContain('SECRET')
  })

  it('refuses a milestone that is not on the case path and writes nothing', async () => {
    const { client, ops } = fakeSupabase(reply('us_aos'))
    const result = await saveMilestone(client, ID, input())
    expect(result).toEqual({ ok: false, error: "Documentarily qualified is not a milestone on this case's path." })
    expect(ops.some((o) => o.action === 'upsert' || o.action === 'insert')).toBe(false)
  })

  it('does nothing when nothing changed', async () => {
    const prev = { stage: 'dq', flag: 'waiting_government', completed_on: null, client_note: 'Waiting on NVC', internal_note: 'SECRET', updated_at: 'x' }
    const { client, ops } = fakeSupabase(reply('vn_consular', prev))
    expect(await saveMilestone(client, ID, input())).toEqual({ ok: true, value: null })
    expect(ops.some((o) => o.action === 'upsert' || o.action === 'insert')).toBe(false)
  })

  it('reports a database error instead of pretending it saved', async () => {
    const { client } = fakeSupabase((op) => (op.action === 'upsert' ? { error: { message: 'boom' } } : reply('vn_consular')(op)))
    expect(await saveMilestone(client, ID, input())).toEqual({ ok: false, error: 'boom' })
  })
})
```

- [ ] **Step 6: Run to verify failure**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3/eb3-milestones-db.test.ts`
Expected: FAIL (`saveMilestone` is not exported).

- [ ] **Step 7: Implement `saveMilestone`, `toMilestone` and the action**

In `src/lib/eb3/eb3-db.ts` add `import { describeMilestoneChange, milestoneStages, type Eb3Milestone, type MilestoneFlag, type MilestoneInput } from './milestones'` and append before `insertNote`:

```ts
const MILESTONE_COLUMNS = 'stage, flag, completed_on, client_note, internal_note, updated_at'

function toMilestone(raw: Raw): Eb3Milestone {
  return {
    stage: raw.stage as Eb3Stage,
    flag: (raw.flag as MilestoneFlag | null) ?? null,
    completed_on: (raw.completed_on as string | null) ?? null,
    client_note: (raw.client_note as string | null) ?? null,
    internal_note: (raw.internal_note as string | null) ?? null,
    updated_at: (raw.updated_at as string | undefined) ?? '',
  }
}

/** The path is read from the database. Saves nothing when nothing changed; one staff-only audit line otherwise. */
export async function saveMilestone(db: Db, caseId: string, input: MilestoneInput): Promise<Result<null>> {
  const current = await readPathAndStage(db, caseId)
  if (!current.ok) return current
  if (!milestoneStages(current.value.path).includes(input.stage)) {
    return fail(`${STAGE_LABELS[input.stage]} is not a milestone on this case's path.`)
  }
  const { data, error: readError } = await db
    .from('eb3_milestones')
    .select(MILESTONE_COLUMNS)
    .eq('eb3_case_id', caseId)
    .eq('stage', input.stage)
    .maybeSingle()
  if (readError) return fail(readError.message)
  const summary = describeMilestoneChange(data ? toMilestone(data as unknown as Raw) : null, input)
  if (summary === '') return { ok: true, value: null }

  const { error } = await db.from('eb3_milestones').upsert(
    {
      eb3_case_id: caseId,
      stage: input.stage,
      flag: input.flag,
      completed_on: input.completedOn,
      client_note: input.clientNote,
      internal_note: input.internalNote,
    },
    { onConflict: 'eb3_case_id,stage' }
  )
  if (error) return fail(error.message)
  const { error: eventError } = await db.from('eb3_events').insert({
    eb3_case_id: caseId,
    kind: 'milestone_update',
    milestone_stage: input.stage,
    body: `${STAGE_LABELS[input.stage]}: ${summary}`,
    client_visible: false,
  })
  return eventError ? fail(`Saved, but the history line failed: ${eventError.message}`) : { ok: true, value: null }
}
```

In `src/actions/eb3.ts` add the import `import { parseMilestone } from '@/lib/eb3/milestones'` and:

```ts
export async function saveEb3Milestone(id: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN
  const parsed = parseMilestone(formData)
  if (!parsed.ok) return parsed
  return after(id, await db.saveMilestone(await createClient(), id, parsed.value))
}
```

- [ ] **Step 8: Read milestones with the case (test first)**

Append to `__tests__/lib/eb3/eb3-milestones-db.test.ts`:

```ts
import { findEb3Case } from '@/lib/eb3/eb3-db'

describe('findEb3Case milestones', () => {
  it('reads the overlay rows with the case, newest data intact', async () => {
    const { client, ops } = fakeSupabase(() => ({
      data: {
        id: ID, stage: 'dq', fee_total: null, wage_amount: null, hours_per_week: null, client: null, events: [], dependents: [], payments: [],
        milestones: [{ stage: 'dq', flag: 'on_hold', completed_on: null, client_note: 'Hold', internal_note: 'why', updated_at: '2026-12-06T00:00:00Z' }],
      },
    }))
    const detail = await findEb3Case(client, ID)
    expect(detail?.milestones).toEqual([
      { stage: 'dq', flag: 'on_hold', completed_on: null, client_note: 'Hold', internal_note: 'why', updated_at: '2026-12-06T00:00:00Z' },
    ])
    const select = ops[0].calls.find((c) => c[0] === 'select')?.[1] as string
    expect(select).toContain('milestones:eb3_milestones(')
    expect(select).toContain('milestone_stage')
  })

  it('has no milestones when none were saved', async () => {
    const { client } = fakeSupabase(() => ({ data: { id: ID, stage: 'dq', fee_total: null, wage_amount: null, client: null, events: [], dependents: [], payments: [] } }))
    expect((await findEb3Case(client, ID))?.milestones).toEqual([])
  })
})
```

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3/eb3-milestones-db.test.ts`
Expected: the two new tests FAIL.

Implement. In `src/lib/eb3/types.ts` add `import type { Eb3Milestone } from './milestones'`, add `milestones: Eb3Milestone[]` as the last property of `Eb3Detail`, change `Eb3Event.kind` to `'stage_change' | 'note' | 'milestone_update'` and add `milestone_stage?: Eb3Stage | null` to it. In `findEb3Case`: add `'milestones:eb3_milestones(stage, flag, completed_on, client_note, internal_note, updated_at), '` to the embed list (before the dependents embed), add `milestone_stage` to the events embed columns, map events with `milestone_stage: (e.milestone_stage as Eb3Stage | null) ?? null`, and return `milestones: ((raw.milestones as Raw[] | null) ?? []).map(toMilestone)` as an extra property of the returned object.

- [ ] **Step 9: Run to verify pass**

Run: `cd apps/internal_app && pnpm test -- __tests__/lib/eb3 && pnpm type-check`
Expected: PASS. If `type-check` flags a fixture building an `Eb3Detail`, add `milestones: []`.

- [ ] **Step 10: Commit**

```bash
git add apps/internal_app/src apps/internal_app/__tests__
git commit -m "feat(internal): milestone overlay data layer with a staff-only audit line

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Staff milestone editor on the case page

**Files:**
- Create: `apps/internal_app/src/components/eb3/Eb3Milestones.tsx`
- Modify: `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`
- Test: `apps/internal_app/__tests__/components/eb3/milestones.test.tsx`

**Interfaces:**
- Consumes: `milestoneStages`, `milestoneState`, `FLAG_LABELS`, `MILESTONE_FLAGS`, `Eb3Milestone` (Task 4); `saveEb3Milestone` (Task 4).
- Produces: `<Eb3Milestones caseId path stage milestones />`.

- [ ] **Step 1: Write the failing component test**

Create `apps/internal_app/__tests__/components/eb3/milestones.test.tsx`:

```tsx
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Eb3Milestones } from '@/components/eb3/Eb3Milestones'
import { saveEb3Milestone } from '@/actions/eb3'

jest.mock('@/actions/eb3', () => ({ saveEb3Milestone: jest.fn() }))
const save = saveEb3Milestone as jest.Mock

beforeEach(() => save.mockReset())

const milestones = [
  { stage: 'dq' as const, flag: 'waiting_government' as const, completed_on: null, client_note: 'Waiting on NVC', internal_note: 'call Tuesday', updated_at: '2026-12-06T00:00:00Z' },
]

it('lists the 14 consular milestones with state, status and note markers', () => {
  render(<Eb3Milestones caseId="c1" path="vn_consular" stage="dq" milestones={milestones} />)
  expect(screen.getAllByRole('listitem')).toHaveLength(14)
  const row = screen.getByText('Documentarily qualified').closest('li')!
  expect(row.textContent).toContain('Current')
  expect(row.textContent).toContain('Waiting for government')
  expect(row.textContent).toContain('Client note')
  expect(row.textContent).toContain('Internal note')
  expect(screen.getByText('Screening').closest('li')!.textContent).toContain('Done')
})

it('opens an editor, saves the stage with the form values and closes', async () => {
  save.mockResolvedValueOnce({ ok: true, value: null })
  render(<Eb3Milestones caseId="c1" path="vn_consular" stage="dq" milestones={milestones} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit Interview scheduled' }))
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'action_required' } })
  fireEvent.change(screen.getByLabelText('Note for the client'), { target: { value: 'Pick a date' } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  })
  await waitFor(() => expect(save).toHaveBeenCalled())
  const [id, data] = save.mock.calls[0] as [string, FormData]
  expect(id).toBe('c1')
  expect(data.get('stage')).toBe('interview_scheduled')
  expect(data.get('flag')).toBe('action_required')
  expect(data.get('client_note')).toBe('Pick a date')
  await waitFor(() => expect(screen.queryByLabelText('Status')).toBeNull())
})

it('keeps the editor open and shows the error when saving fails', async () => {
  save.mockResolvedValueOnce({ ok: false, error: 'Completed date must be a real date.' })
  render(<Eb3Milestones caseId="c1" path="vn_consular" stage="dq" milestones={[]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit Screening' }))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('Completed date must be a real date.')
  expect(screen.getByLabelText('Status')).toBeInTheDocument()
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/internal_app && pnpm test -- __tests__/components/eb3/milestones.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement the component**

Create `apps/internal_app/src/components/eb3/Eb3Milestones.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { saveEb3Milestone } from '@/actions/eb3'
import { FLAG_LABELS, MILESTONE_FLAGS, milestoneStages, milestoneState } from '@/lib/eb3/milestones'
import type { Eb3Milestone } from '@/lib/eb3/milestones'
import { STAGE_LABELS, type Eb3Path, type Eb3Stage } from '@/lib/eb3/stages'
import { formatDate } from '@/lib/utils'

const FIELD =
  'w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
const STATE_TEXT = { done: 'Done', current: 'Current', upcoming: 'Upcoming' } as const

function MilestoneForm({
  caseId,
  stage,
  milestone,
  onDone,
}: {
  caseId: string
  stage: Eb3Stage
  milestone: Eb3Milestone | null
  onDone: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await saveEb3Milestone(caseId, data)
        if (result.ok) onDone()
        else setError(result.error)
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3">
      <input type="hidden" name="stage" value={stage} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={`flag-${stage}`} className="text-xs text-fg-secondary">Status</label>
          <select id={`flag-${stage}`} name="flag" defaultValue={milestone?.flag ?? ''} className={FIELD}>
            <option value="">Normal (from the stage)</option>
            {MILESTONE_FLAGS.map((flag) => (
              <option key={flag} value={flag}>{FLAG_LABELS[flag]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`done-${stage}`} className="text-xs text-fg-secondary">Completed on (optional)</label>
          <input id={`done-${stage}`} name="completed_on" type="date" defaultValue={milestone?.completed_on ?? ''} className={FIELD} />
        </div>
      </div>
      <div className="space-y-1">
        <label htmlFor={`client-${stage}`} className="text-xs text-fg-secondary">Note for the client</label>
        <textarea id={`client-${stage}`} name="client_note" rows={3} defaultValue={milestone?.client_note ?? ''} className={FIELD} />
      </div>
      <div className="space-y-1">
        <label htmlFor={`internal-${stage}`} className="text-xs text-fg-secondary">Internal note (never shown to the client)</label>
        <textarea id={`internal-${stage}`} name="internal_note" rows={3} defaultValue={milestone?.internal_note ?? ''} className={FIELD} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={pending}>Cancel</Button>
        <Button type="submit" size="sm" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  )
}

/** One row per milestone of the case's path; the stage menu stays the only way to move the case. */
export function Eb3Milestones({
  caseId,
  path,
  stage,
  milestones,
}: {
  caseId: string
  path: Eb3Path
  stage: Eb3Stage
  milestones: Eb3Milestone[]
}) {
  const [open, setOpen] = useState<Eb3Stage | null>(null)
  const byStage = new Map(milestones.map((m) => [m.stage, m]))
  return (
    <section aria-label="Milestones" className="rounded-lg border border-line bg-background">
      <div className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">Milestones</h2>
        <p className="text-xs text-fg-tertiary">
          The client sees the status, date and client note. Internal notes stay here.
        </p>
      </div>
      <ol className="divide-y divide-line-light">
        {milestoneStages(path).map((key) => {
          const m = byStage.get(key) ?? null
          const meta = [
            STATE_TEXT[milestoneState(path, stage, key)],
            m?.flag ? FLAG_LABELS[m.flag] : null,
            m?.completed_on ? `Completed ${formatDate(m.completed_on)}` : null,
            m?.client_note ? 'Client note' : null,
            m?.internal_note ? 'Internal note' : null,
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <li key={key} className="px-4 py-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-fg">{STAGE_LABELS[key]}</p>
                  <p className="text-xs text-fg-tertiary">{meta}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Edit ${STAGE_LABELS[key]}`}
                  aria-expanded={open === key}
                  onClick={() => setOpen(open === key ? null : key)}
                >
                  {open === key ? 'Close' : 'Edit'}
                </Button>
              </div>
              {open === key && <MilestoneForm caseId={caseId} stage={key} milestone={m} onDone={() => setOpen(null)} />}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
```

- [ ] **Step 4: Add it to the case page**

In `src/app/(app)/eb3/[id]/page.tsx` add `import { Eb3Milestones } from '@/components/eb3/Eb3Milestones'` and, after the `consular` card from Task 3 (before `<Eb3Dependents …/>`):

```tsx
            <Eb3Milestones caseId={eb3.id} path={eb3.path} stage={eb3.stage} milestones={eb3.milestones} />
```

- [ ] **Step 5: Run to verify pass**

Run: `cd apps/internal_app && pnpm test -- __tests__/components/eb3 && pnpm type-check && pnpm lint`
Expected: PASS, no lint errors. (Existing `timeline.test.tsx` still passes: a `milestone_update` event falls into the timeline's note branch and prints its body.)

- [ ] **Step 6: Commit**

```bash
git add apps/internal_app/src apps/internal_app/__tests__
git commit -m "feat(internal): milestone status and notes editor on the EB-3 case page

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Apply migration 026 to prod and verify (manual, owner in the loop)

**Files:** none (database).

Rollout order matters: apply the migration **before** the new internal-app and website code is deployed. The old internal-app code selects explicit columns, so extra columns and the extra RPC keys are harmless to it.

- [ ] **Step 1: Check what the relabel will touch**

Run through the Supabase MCP `execute_sql`:

```sql
SELECT count(*) AS interview_rows FROM public.eb3_cases WHERE stage = 'consular_interview';
SELECT count(*) AS stage_events FROM public.eb3_events WHERE kind = 'stage_change';
```
Expected: small numbers (the table holds test data). Note them; they will be re-labelled / made visible.

- [ ] **Step 2: Apply**

Use `mcp__supabase__apply_migration` with name `eb3_portal_slice_a` and the file's content. If the tool is declined (it can be for large migrations), copy for the owner with `LC_ALL=en_US.UTF-8 pbcopy < apps/internal_app/supabase/migrations/026_eb3_portal_slice_a.sql`, confirm `pbpaste | md5` equals `md5 -q` of the file, and ask the owner to run it at https://supabase.com/dashboard/project/ffsrlmtqzlidnuitkdvw/sql/new.

- [ ] **Step 3: Verify the shape**

```sql
SELECT conname FROM pg_constraint WHERE conrelid = 'public.eb3_cases'::regclass AND conname IN ('eb3_cases_stage_known','eb3_cases_stage_on_path');
SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='eb3_cases' AND column_name IN ('perm_case_number','interview_on','soc_code');
SELECT count(*) FROM public.eb3_milestones;
SELECT count(*) FILTER (WHERE client_visible) AS visible, count(*) AS total FROM public.eb3_events WHERE kind='stage_change';
```
Expected: both constraints, 3 columns, 0 milestones, `visible = total`.

- [ ] **Step 4: Run the zero-residue role matrix**

One `DO $$ … $$` block, per the recipe in memory `supabase-migrations-layout`: it ends in `RAISE EXCEPTION 'RESULT %', …` so nothing persists. Inside it:
1. Pick a linked test case: `SELECT e.id, c.user_id INTO v_case, v_user FROM public.eb3_cases e JOIN public.clients c ON c.id = e.client_id WHERE c.user_id IS NOT NULL LIMIT 1;`
2. As owner: insert an `eb3_milestones` row for `perm_filed` with `flag='action_required'`, `client_note='visible'`, `internal_note='SECRET-INTERNAL'`.
3. `set_config('role','authenticated',true)` + `set_config('request.jwt.claims', json_build_object('sub', v_user, 'role','authenticated')::text, true)`; then `v_json := public.portal_my_services();` and record: `v_json::text LIKE '%SECRET-INTERNAL%'` (must be **false**), `v_json::text LIKE '%internal_note%'` (**false**), `jsonb_array_length(v_json->'eb3')` (≥ 1), `(v_json->'eb3'->0->'milestones'->0->>'client_note')` (= `visible`).
4. Still as that client: `SELECT count(*) FROM public.eb3_milestones` must raise `insufficient_privilege` or return 0 (catch both); an `UPDATE public.eb3_cases SET job_title='x'` must change 0 rows.
5. `set_config('role','anon',true)`: `portal_my_services()` and `SELECT … FROM eb3_milestones` must both raise `insufficient_privilege`.
6. Raise `RESULT` with the recorded booleans/counts.

Expected: every "must" above holds. Afterwards re-run Step 3's `SELECT count(*) FROM public.eb3_milestones;` → 0 (no residue).

- [ ] **Step 5: Security advisors**

Run `mcp__supabase__get_advisors` (type `security`) and read lints 0028/0029 for the new objects. Expected: nothing new for `eb3_milestones`, `eb3_milestones_touch`, `portal_my_services`.

No commit (database only). Record the result in the ROADMAP entry in Task 14.

---

### Task 7: Website types, safe parsing and the test fixture

**Files:**
- Modify: `apps/website/src/lib/portal/types.ts` (full replacement below)
- Create: `apps/website/src/lib/portal/test-fixtures.ts`
- Modify: `apps/website/src/components/portal/PortalView.test.tsx` (one fixture)
- Test: `apps/website/src/lib/portal/types.test.ts`

**Interfaces:**
- Produces: `EB3_VN` (7 stages), `MILESTONE_FLAGS`/`MilestoneFlag`, `PhaseKey`, `MilestoneStatus`, `Placeholder`, `EmploymentRowId`, `InfoSectionKey`, `InfoRowId`, `PortalMilestone`, `PortalEb3Event` (now with `from_stage`), `PortalEb3` (flat facts + `dependents_count`, `milestones`, `events`), `EB3_TEXT_KEYS`, `EB3_NUMBER_KEYS`, `normalizeEb3(raw): PortalEb3 | null`; `eb3Case(over?: Partial<PortalEb3>): PortalEb3` fixture (test-fixtures.ts).

- [ ] **Step 1: Write the failing tests**

Create `apps/website/src/lib/portal/types.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { EB3_STAGES, EB3_VN, normalizeEb3, parsePortalData } from './types';

describe('stages', () => {
  it('has the seven consular stages in order and 20 stages in all', () => {
    expect([...EB3_VN]).toEqual(['nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us']);
    expect(EB3_STAGES).toHaveLength(20);
  });
});

describe('normalizeEb3', () => {
  it('fills every missing fact with null and every list with []', () => {
    const e = normalizeEb3({ id: 'e1', stage: 'contract', path: 'us_aos' });
    expect(e).not.toBeNull();
    expect(e).toMatchObject({ id: 'e1', stage: 'contract', path: 'us_aos', wage_unit: null, dependents_count: 0, milestones: [], events: [], soc_code: null, hours_per_week: null, embassy: null });
  });

  it('keeps real values and ignores wrong types', () => {
    const e = normalizeEb3({ id: 'e1', stage: 'dq', path: 'vn_consular', wage_amount: 15, wage_unit: 'hour', hours_per_week: 'forty', perm_case_number: 'A-1', dependents_count: 3, embassy: '' });
    expect(e).toMatchObject({ wage_amount: 15, wage_unit: 'hour', hours_per_week: null, perm_case_number: 'A-1', dependents_count: 3, embassy: null });
  });

  it('drops a case with an unknown stage or no id', () => {
    expect(normalizeEb3({ id: 'e1', stage: 'nope' })).toBeNull();
    expect(normalizeEb3({ stage: 'contract' })).toBeNull();
    expect(normalizeEb3('x')).toBeNull();
  });

  it('defaults an unknown path to the consular path', () => {
    expect(normalizeEb3({ id: 'e1', stage: 'contract', path: 'mars' })?.path).toBe('vn_consular');
  });

  it('keeps valid milestones and events, drops malformed ones', () => {
    const e = normalizeEb3({
      id: 'e1', stage: 'dq',
      milestones: [
        { stage: 'dq', flag: 'waiting_government', completed_on: null, client_note: 'Hi', updated_at: '2026-12-06T00:00:00Z' },
        { stage: 'nope', flag: null },
        { stage: 'nvc', flag: 'shrug', client_note: '' },
      ],
      events: [
        { kind: 'stage_change', from_stage: 'nvc', to_stage: 'dq', body: null, created_at: '2026-12-01T00:00:00Z' },
        { kind: 'milestone_update', body: 'x', created_at: '2026-12-01T00:00:00Z' },
        { kind: 'note', body: 'Hello', created_at: '2026-12-02T00:00:00Z' },
        { kind: 'note', body: 'No date' },
      ],
    });
    expect(e?.milestones).toEqual([
      { stage: 'dq', flag: 'waiting_government', completed_on: null, client_note: 'Hi', updated_at: '2026-12-06T00:00:00Z' },
      { stage: 'nvc', flag: null, completed_on: null, client_note: null, updated_at: '' },
    ]);
    expect(e?.events.map((x) => x.kind)).toEqual(['stage_change', 'note']);
  });

  it('never carries an internal note, even if one is sent', () => {
    const e = normalizeEb3({ id: 'e1', stage: 'dq', milestones: [{ stage: 'dq', flag: null, client_note: 'ok', internal_note: 'SECRET' }] });
    expect(JSON.stringify(e)).not.toContain('SECRET');
    expect(JSON.stringify(e)).not.toContain('internal_note');
  });
});

describe('parsePortalData with EB-3 cases', () => {
  it('normalizes each case and skips unusable ones', () => {
    const data = parsePortalData({ eb3: [{ id: 'e1', stage: 'contract' }, { id: 'e2', stage: 'bogus' }, 7] });
    expect(data.eb3.map((e) => e.id)).toEqual(['e1']);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/website && pnpm vitest run src/lib/portal/types.test.ts`
Expected: FAIL (`normalizeEb3` not exported).

- [ ] **Step 3: Replace `types.ts`**

Replace the whole file `apps/website/src/lib/portal/types.ts` with:

```ts
// What portal_my_services() (migration 026) returns. Keys mirror the internal
// app; labels live in copy.ts and eb3-copy.ts.

export const EB3_SHARED = ['screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd'] as const;
export const EB3_VN = ['nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us'] as const;
export const EB3_US = ['i485_filed', 'biometrics_interview', 'green_card'] as const;
export const EB3_SIDE = ['on_hold', 'cancelled'] as const;
export const EB3_STAGES = [...EB3_SHARED, ...EB3_VN, ...EB3_US, ...EB3_SIDE] as const;
export type Eb3Stage = (typeof EB3_STAGES)[number];
export type Eb3Path = 'vn_consular' | 'us_aos';

export const MILESTONE_FLAGS = ['waiting_government', 'action_required', 'on_hold', 'not_applicable'] as const;
export type MilestoneFlag = (typeof MILESTONE_FLAGS)[number];

/** Phase 3 depends on the path: NVC & consular, or adjustment of status. */
export type PhaseKey = 'employer_perm' | 'uscis' | 'nvc_consular' | 'adjustment';
export type MilestoneStatus = 'completed' | 'current' | 'upcoming' | MilestoneFlag;
export type Placeholder = 'notYetFiled' | 'notYetAssigned' | 'pending' | 'awaitingApproval' | 'notYetEstablished';
export type EmploymentRowId = 'jobTitle' | 'employer' | 'address' | 'workLocation' | 'wage' | 'schedule' | 'soc' | 'matched' | 'description';
export type InfoSectionKey = 'perm' | 'priority' | 'uscis' | 'nvc' | 'consular';
export type InfoRowId =
  | 'permCaseNumber' | 'etaFiled' | 'permStatus' | 'permCertified' | 'permExpires'
  | 'priorityDate' | 'priorityBasis'
  | 'i140Receipt' | 'i140Filed' | 'i140Approved' | 'uscisStatus' | 'i140Notice' | 'i485Receipt'
  | 'nvcCaseNumber' | 'nvcCreated' | 'nvcInvoice' | 'ds260Status' | 'dqDate'
  | 'embassy' | 'interviewDate' | 'interviewStatus' | 'visaIssued';

export const CASE_STATUSES = ['documents_pending', 'ready_to_file', 'submitted', 'receipt_received', 'in_progress', 'rfe_issued', 'approved', 'denied'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export type JobStatus = 'open' | 'in_progress' | 'complete';
export type StepStatus = 'todo' | 'in_progress' | 'waiting_client' | 'done' | 'skipped';
export type StepOwner = 'manna' | 'client' | 'third_party';
export type JobServiceType = 'immigration' | 'tax' | 'insurance' | 'ai' | 'business';

/** Service pages under /[locale]/services/<key>. */
export const SERVICE_KEYS = ['immigration', 'tax', 'insurance', 'ai', 'business', 'personal-documents'] as const;
export type ServiceKey = (typeof SERVICE_KEYS)[number];

export interface PortalStep {
  id: string; position: number; title_en: string; title_vi: string;
  owner: StepOwner; status: StepStatus; client_note: string | null;
}
export interface PortalJob {
  id: string; service_type: JobServiceType; template_key: string | null;
  title_en: string | null; title_vi: string | null; status: JobStatus; updated_at: string; steps: PortalStep[];
}

export interface PortalEb3Event {
  kind: 'stage_change' | 'note';
  from_stage: Eb3Stage | null;
  to_stage: Eb3Stage | null;
  body: string | null;
  created_at: string;
}
/** Client-safe milestone overlay. There is deliberately no internal_note here. */
export interface PortalMilestone {
  stage: Eb3Stage;
  flag: MilestoneFlag | null;
  completed_on: string | null;
  client_note: string | null;
  updated_at: string;
}

export const EB3_TEXT_KEYS = [
  'priority_date', 'employer_name', 'job_title', 'stage_changed_at', 'updated_at',
  'employer_state', 'employer_address', 'employer_city', 'employer_zip', 'work_location', 'work_schedule',
  'soc_code', 'job_description', 'employer_matched_on',
  'perm_case_number', 'perm_status', 'eta9089_filed_on', 'perm_filed_on', 'perm_approved_on', 'perm_expires_on',
  'i140_receipt', 'uscis_status', 'i140_filed_on', 'i140_approved_on', 'i140_notice_on', 'i485_receipt',
  'nvc_case_number', 'nvc_created_on', 'nvc_invoice_id', 'ds260_status', 'dq_on',
  'embassy', 'interview_on', 'interview_status', 'visa_issued_on',
] as const;
export const EB3_NUMBER_KEYS = ['hours_per_week', 'wage_amount'] as const;
export type Eb3TextKey = (typeof EB3_TEXT_KEYS)[number];
export type Eb3NumberKey = (typeof EB3_NUMBER_KEYS)[number];

export type PortalEb3 = {
  id: string;
  stage: Eb3Stage;
  path: Eb3Path;
  wage_unit: 'hour' | 'year' | null;
  dependents_count: number;
  milestones: PortalMilestone[];
  events: PortalEb3Event[];
} & Record<Eb3TextKey, string | null> & Record<Eb3NumberKey, number | null>;

export interface PortalForm { form_type: string; receipt_number: string | null; current_uscis_status: string | null; last_checked_at: string | null }
export interface PortalCase { id: string; case_type: string; status: CaseStatus; forms: PortalForm[] }
export interface PortalData {
  clients: { id: string; first_name: string }[];
  jobs: PortalJob[];
  eb3: PortalEb3[];
  cases: PortalCase[];
}

export const EMPTY_PORTAL: PortalData = { clients: [], jobs: [], eb3: [], cases: [] };

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const number = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const STAGE_SET = new Set<string>(EB3_STAGES);
const FLAG_SET = new Set<string>(MILESTONE_FLAGS);
const stage = (value: unknown): Eb3Stage | null => (typeof value === 'string' && STAGE_SET.has(value) ? (value as Eb3Stage) : null);

function normalizeMilestone(raw: unknown): PortalMilestone[] {
  const r = record(raw);
  const s = stage(r.stage);
  if (!s) return [];
  return [{
    stage: s,
    flag: typeof r.flag === 'string' && FLAG_SET.has(r.flag) ? (r.flag as MilestoneFlag) : null,
    completed_on: text(r.completed_on),
    client_note: text(r.client_note),
    updated_at: typeof r.updated_at === 'string' ? r.updated_at : '',
  }];
}

function normalizeEvent(raw: unknown): PortalEb3Event[] {
  const r = record(raw);
  if ((r.kind !== 'stage_change' && r.kind !== 'note') || typeof r.created_at !== 'string' || r.created_at.length < 10) return [];
  return [{ kind: r.kind, from_stage: stage(r.from_stage), to_stage: stage(r.to_stage), body: text(r.body), created_at: r.created_at }];
}

/** One EB-3 case from the RPC: trusted for shapes, never for being present. null when unusable. */
export function normalizeEb3(raw: unknown): PortalEb3 | null {
  const r = record(raw);
  const s = stage(r.stage);
  if (typeof r.id !== 'string' || !s) return null;
  const texts = Object.fromEntries(EB3_TEXT_KEYS.map((key) => [key, text(r[key])])) as Record<Eb3TextKey, string | null>;
  const numbers = Object.fromEntries(EB3_NUMBER_KEYS.map((key) => [key, number(r[key])])) as Record<Eb3NumberKey, number | null>;
  return {
    ...texts,
    ...numbers,
    id: r.id,
    stage: s,
    path: r.path === 'us_aos' ? 'us_aos' : 'vn_consular',
    wage_unit: r.wage_unit === 'hour' || r.wage_unit === 'year' ? r.wage_unit : null,
    dependents_count: number(r.dependents_count) ?? 0,
    milestones: list<unknown>(r.milestones).flatMap(normalizeMilestone),
    events: list<unknown>(r.events).flatMap(normalizeEvent),
  };
}

/** The function's jsonb, trusted for field shapes, never for being present. */
export function parsePortalData(raw: unknown): PortalData {
  const r = record(raw);
  return {
    clients: list(r.clients),
    jobs: list(r.jobs),
    eb3: list<unknown>(r.eb3).flatMap((e) => normalizeEb3(e) ?? []),
    cases: list(r.cases),
  };
}
```

- [ ] **Step 4: Add the fixture and fix the existing test**

Create `apps/website/src/lib/portal/test-fixtures.ts`:

```ts
import { EB3_NUMBER_KEYS, EB3_TEXT_KEYS, type PortalEb3 } from './types';

/** A minimal EB-3 case for tests: every fact blank, no milestones, no events. */
export function eb3Case(over: Partial<PortalEb3> = {}): PortalEb3 {
  const blank = Object.fromEntries([...EB3_TEXT_KEYS, ...EB3_NUMBER_KEYS].map((key) => [key, null]));
  return {
    ...blank,
    id: 'e1',
    stage: 'screening',
    path: 'vn_consular',
    wage_unit: null,
    dependents_count: 0,
    milestones: [],
    events: [],
    ...over,
  } as PortalEb3;
}
```

In `src/components/portal/PortalView.test.tsx` add `import { eb3Case } from '@/lib/portal/test-fixtures';` and replace the `eb3: [{ id: 'e1', stage: 'on_hold', … events: [] }]` literal in the last test with:

```tsx
eb3: [eb3Case({ id: 'e1', stage: 'on_hold', priority_date: '2026-03-01', employer_name: 'Acme Farms', job_title: 'Packer' })]
```

- [ ] **Step 5: Run to verify pass**

Run: `cd apps/website && pnpm vitest run src/lib/portal src/components/portal`
Expected: the new tests PASS. Existing tests that mention the EB-3 stage labels may fail until Task 10 adds the three new `eb3Stage` copy keys; `tsc` also needs them. If only `copy.ts` type errors remain, continue to Task 10 before committing Task 7's type-check, or run `pnpm vitest run` only (vitest does not type-check). Commit now.

- [ ] **Step 6: Commit**

```bash
git add apps/website/src/lib/portal/types.ts apps/website/src/lib/portal/types.test.ts apps/website/src/lib/portal/test-fixtures.ts apps/website/src/components/portal/PortalView.test.tsx
git commit -m "feat(website): EB-3 portal types with safe parsing and no internal notes

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Milestone model (states, status, dates, progress)

**Files:**
- Create: `apps/website/src/lib/portal/milestones.ts`
- Test: `apps/website/src/lib/portal/milestones.test.ts`

**Interfaces:**
- Consumes: `PortalEb3`, `Eb3Stage`, `Eb3Path`, `PhaseKey`, `MilestoneStatus`, `EB3_VN`, `EB3_US` (Task 7).
- Produces: `type MilestoneState`, `interface Milestone { stage; phase: PhaseKey; state: MilestoneState; flag: MilestoneFlag|null; status: MilestoneStatus; completedOn: string|null; clientNote: string|null; applicable: boolean }`, `phasesFor(path)`, `milestoneStages(path)`, `effectiveStage(eb3)`, `stageIndex(eb3)`, `buildMilestones(eb3)`, `progressCount(ms)`, `interface PhaseSummary { key; index; milestones; done; total; state: 'completed'|'current'|'upcoming' }`, `currentPhaseIndex(ms)`, `phaseSummaries(ms)`, `pendingActions(ms)`.

- [ ] **Step 1: Write the failing tests**

Create `apps/website/src/lib/portal/milestones.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildMilestones, currentPhaseIndex, effectiveStage, milestoneStages, pendingActions, phaseSummaries, progressCount } from './milestones';
import { eb3Case } from './test-fixtures';
import type { PortalEb3, PortalEb3Event, PortalMilestone } from './types';

const move = (from: PortalEb3Event['from_stage'], to: PortalEb3Event['to_stage'], at: string): PortalEb3Event => ({ kind: 'stage_change', from_stage: from, to_stage: to, body: null, created_at: at });
const overlay = (o: Partial<PortalMilestone> & Pick<PortalMilestone, 'stage'>): PortalMilestone => ({ flag: null, completed_on: null, client_note: null, updated_at: '2026-12-06T00:00:00Z', ...o });
const states = (over: Partial<PortalEb3> = {}) => buildMilestones(eb3Case(over));

describe('milestoneStages', () => {
  it('lists the 14 consular milestones and the 10 adjustment milestones', () => {
    expect(milestoneStages('vn_consular')).toEqual(['screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us']);
    expect(milestoneStages('us_aos')).toHaveLength(10);
  });
  it('puts the third phase under the right name for each path', () => {
    expect([...new Set(states({ path: 'vn_consular' }).map((m) => m.phase))]).toEqual(['employer_perm', 'uscis', 'nvc_consular']);
    expect([...new Set(states({ path: 'us_aos' }).map((m) => m.phase))]).toEqual(['employer_perm', 'uscis', 'adjustment']);
  });
});

describe('buildMilestones states', () => {
  it('marks what is behind the stage completed, the stage current, the rest upcoming', () => {
    const ms = states({ stage: 'perm_filed' });
    expect(ms.filter((m) => m.state === 'completed').map((m) => m.stage)).toEqual(['screening', 'contract', 'employer_match']);
    expect(ms.find((m) => m.state === 'current')?.stage).toBe('perm_filed');
    expect(ms.filter((m) => m.state === 'upcoming')).toHaveLength(10);
  });

  it('treats waiting for priority date as I-140 approved and done, with nothing current', () => {
    const ms = states({ stage: 'waiting_pd' });
    expect(ms.filter((m) => m.state === 'completed')).toHaveLength(7);
    expect(ms.some((m) => m.state === 'current')).toBe(false);
    expect(progressCount(ms)).toEqual({ done: 7, total: 14 });
  });

  it('completes everything when the last milestone of the path is reached', () => {
    expect(progressCount(states({ stage: 'entered_us' }))).toEqual({ done: 14, total: 14 });
    expect(progressCount(states({ path: 'us_aos', stage: 'green_card' }))).toEqual({ done: 10, total: 10 });
  });

  it('freezes an on-hold case at its last real stage and marks it on hold', () => {
    const events = [move('perm_filed', 'on_hold', '2026-11-20T15:00:00Z'), move('employer_match', 'perm_filed', '2026-11-02T15:00:00Z')];
    const ms = states({ stage: 'on_hold', events });
    const current = ms.find((m) => m.state === 'current');
    expect(current?.stage).toBe('perm_filed');
    expect(current?.status).toBe('on_hold');
    expect(effectiveStage(eb3Case({ stage: 'on_hold', events }))).toBe('perm_filed');
  });

  it('shows no current milestone for a cancelled case', () => {
    const events = [move('perm_filed', 'cancelled', '2026-11-20T15:00:00Z'), move('employer_match', 'perm_filed', '2026-11-02T15:00:00Z')];
    const ms = states({ stage: 'cancelled', events });
    expect(ms.some((m) => m.state === 'current')).toBe(false);
    expect(ms.filter((m) => m.state === 'completed').map((m) => m.stage)).toEqual(['screening', 'contract', 'employer_match']);
  });

  it('does not crash and shows nothing reached for on hold with no history', () => {
    const ms = states({ stage: 'on_hold', events: [] });
    expect(ms.every((m) => m.state === 'upcoming')).toBe(true);
    expect(progressCount(ms)).toEqual({ done: 0, total: 14 });
    expect(currentPhaseIndex(ms)).toBe(0);
  });
});

describe('overlay flags', () => {
  it('shows a flag on the current milestone and keeps its state', () => {
    const m = states({ stage: 'perm_filed', milestones: [overlay({ stage: 'perm_filed', flag: 'waiting_government', client_note: 'DOL is reviewing' })] }).find((x) => x.stage === 'perm_filed');
    expect(m).toMatchObject({ state: 'current', status: 'waiting_government', clientNote: 'DOL is reviewing' });
  });

  it('lets a completed milestone stay completed even if it still has a flag', () => {
    const m = states({ stage: 'perm_filed', milestones: [overlay({ stage: 'screening', flag: 'action_required' })] }).find((x) => x.stage === 'screening');
    expect(m?.status).toBe('completed');
  });

  it('removes a not-applicable milestone from the count', () => {
    const ms = states({ stage: 'interview_scheduled', milestones: [overlay({ stage: 'dq', flag: 'not_applicable' })] });
    const dq = ms.find((m) => m.stage === 'dq');
    expect(dq).toMatchObject({ status: 'not_applicable', applicable: false });
    expect(progressCount(ms)).toEqual({ done: 9, total: 13 });
  });

  it('collects the action-required milestones, current or upcoming, never completed ones', () => {
    const ms = states({ stage: 'perm_filed', milestones: [overlay({ stage: 'screening', flag: 'action_required' }), overlay({ stage: 'perm_filed', flag: 'action_required' }), overlay({ stage: 'ds260_submitted', flag: 'action_required' })] });
    expect(pendingActions(ms).map((m) => m.stage)).toEqual(['perm_filed', 'ds260_submitted']);
  });
});

describe('completion dates', () => {
  it('prefers the staff date, then the real filing date, then the move past the milestone', () => {
    const events = [move('contract', 'employer_match', '2026-10-10T12:00:00Z')];
    const ms = states({
      stage: 'i140_filed', perm_filed_on: '2026-11-02', events,
      milestones: [overlay({ stage: 'perm_filed', completed_on: '2026-11-05' })],
    });
    const by = Object.fromEntries(ms.map((m) => [m.stage, m.completedOn]));
    expect(by.perm_filed).toBe('2026-11-05');
    expect(by.contract).toBe('2026-10-10T12:00:00Z');
    expect(by.screening).toBeNull();
    expect(by.i140_filed).toBeNull();
    expect(states({ stage: 'i140_filed', perm_filed_on: '2026-11-02' }).find((m) => m.stage === 'perm_filed')?.completedOn).toBe('2026-11-02');
  });

  it('uses the latest move past a milestone when the case went back and forth', () => {
    const events = [
      move('contract', 'perm_filed', '2026-11-20T00:00:00Z'),
      move('perm_filed', 'contract', '2026-11-10T00:00:00Z'),
      move('contract', 'perm_filed', '2026-11-01T00:00:00Z'),
    ];
    const ms = states({ stage: 'perm_filed', events });
    expect(ms.find((m) => m.stage === 'contract')?.completedOn).toBe('2026-11-20T00:00:00Z');
    expect(ms.find((m) => m.stage === 'perm_filed')?.state).toBe('current');
  });

  it('never gives a date to a milestone that is not completed', () => {
    expect(states({ stage: 'screening', perm_filed_on: '2026-11-02' }).find((m) => m.stage === 'perm_filed')?.completedOn).toBeNull();
  });
});

describe('phases', () => {
  it('summarises each phase and finds the current one', () => {
    const ms = states({ stage: 'i140_filed' });
    expect(currentPhaseIndex(ms)).toBe(1);
    expect(phaseSummaries(ms).map((p) => [p.key, p.state, p.done, p.total])).toEqual([
      ['employer_perm', 'completed', 5, 5], ['uscis', 'current', 0, 2], ['nvc_consular', 'upcoming', 0, 7],
    ]);
  });
  it('keeps the USCIS phase current while waiting for the priority date', () => {
    expect(currentPhaseIndex(states({ stage: 'waiting_pd' }))).toBe(1);
  });
  it('starts at phase one for a brand-new case', () => {
    expect(currentPhaseIndex(states({ stage: 'screening' }))).toBe(0);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/website && pnpm vitest run src/lib/portal/milestones.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

Create `apps/website/src/lib/portal/milestones.ts`:

```ts
import { EB3_US, EB3_VN, type Eb3Path, type Eb3Stage, type MilestoneFlag, type MilestoneStatus, type PhaseKey, type PortalEb3, type PortalEb3Event } from './types';

export type MilestoneState = 'completed' | 'current' | 'upcoming';

const SIDE: Eb3Stage[] = ['on_hold', 'cancelled'];
const PHASE_ONE: Eb3Stage[] = ['screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved'];
const PHASE_TWO: Eb3Stage[] = ['i140_filed', 'i140_approved'];
// Real filing / approval dates staff already keep on the case row.
const REAL_DATE = {
  perm_filed: 'perm_filed_on',
  perm_approved: 'perm_approved_on',
  i140_filed: 'i140_filed_on',
  i140_approved: 'i140_approved_on',
} as const;

export interface Phase { key: PhaseKey; stages: Eb3Stage[] }

export function phasesFor(path: Eb3Path): Phase[] {
  return [
    { key: 'employer_perm', stages: PHASE_ONE },
    { key: 'uscis', stages: PHASE_TWO },
    path === 'vn_consular' ? { key: 'nvc_consular', stages: [...EB3_VN] } : { key: 'adjustment', stages: [...EB3_US] },
  ];
}

export const milestoneStages = (path: Eb3Path): Eb3Stage[] => phasesFor(path).flatMap((p) => p.stages);

export interface Milestone {
  stage: Eb3Stage;
  phase: PhaseKey;
  state: MilestoneState;
  flag: MilestoneFlag | null;
  status: MilestoneStatus;
  completedOn: string | null;
  clientNote: string | null;
  applicable: boolean;
}

const newestFirst = (events: PortalEb3Event[]) => [...events].sort((a, b) => b.created_at.localeCompare(a.created_at));

/** The stage the case is really at: on hold / cancelled fall back to the last real stage in its history, or null. */
export function effectiveStage(eb3: Pick<PortalEb3, 'stage' | 'events'>): Eb3Stage | null {
  if (!SIDE.includes(eb3.stage)) return eb3.stage;
  const last = newestFirst(eb3.events).find((e) => e.kind === 'stage_change' && e.to_stage && !SIDE.includes(e.to_stage));
  return last?.to_stage ?? null;
}

/** Index of the reached milestone in the path's list; waiting_pd counts as I-140 approved. -1 = nothing reached. */
export function stageIndex(eb3: Pick<PortalEb3, 'stage' | 'events' | 'path'>): number {
  const list = milestoneStages(eb3.path);
  const stage = effectiveStage(eb3);
  if (!stage) return -1;
  return list.indexOf(stage === 'waiting_pd' ? 'i140_approved' : stage);
}

/** When the case last moved past this milestone, from the client-visible history. */
function movedPastDate(events: PortalEb3Event[], stage: Eb3Stage): string | null {
  const moves = events.filter((e) => e.kind === 'stage_change' && e.from_stage === stage).map((e) => e.created_at).sort();
  return moves.length ? moves[moves.length - 1] : null;
}

export function buildMilestones(eb3: PortalEb3): Milestone[] {
  const list = milestoneStages(eb3.path);
  const at = stageIndex(eb3);
  const waitingPd = effectiveStage(eb3) === 'waiting_pd';
  const cancelled = eb3.stage === 'cancelled';
  const held = eb3.stage === 'on_hold';
  const last = list.length - 1;
  const overlays = new Map(eb3.milestones.map((m) => [m.stage, m]));

  return phasesFor(eb3.path).flatMap(({ key, stages }) =>
    stages.map((stage): Milestone => {
      const i = list.indexOf(stage);
      let state: MilestoneState = 'upcoming';
      if (at >= 0) {
        if (i < at || (waitingPd && i === at)) state = 'completed';
        else if (i === at) state = cancelled ? 'upcoming' : at === last && !held ? 'completed' : 'current';
      }
      const overlay = overlays.get(stage) ?? null;
      const flag = overlay?.flag ?? null;
      let status: MilestoneStatus = state;
      if (flag === 'not_applicable') status = 'not_applicable';
      else if (state !== 'completed') {
        if (flag) status = flag;
        else if (held && state === 'current') status = 'on_hold';
      }
      const real = stage in REAL_DATE ? eb3[REAL_DATE[stage as keyof typeof REAL_DATE]] : null;
      const completedOn = state === 'completed' && status !== 'not_applicable'
        ? (overlay?.completed_on ?? real ?? movedPastDate(eb3.events, stage))
        : null;
      return { stage, phase: key, state, flag, status, completedOn, clientNote: overlay?.client_note ?? null, applicable: status !== 'not_applicable' };
    })
  );
}

export function progressCount(ms: Milestone[]): { done: number; total: number } {
  const applicable = ms.filter((m) => m.applicable);
  return { done: applicable.filter((m) => m.state === 'completed').length, total: applicable.length };
}

export interface PhaseSummary {
  key: PhaseKey;
  index: number;
  milestones: Milestone[];
  done: number;
  total: number;
  state: 'completed' | 'current' | 'upcoming';
}

const phaseKeys = (ms: Milestone[]): PhaseKey[] => [...new Set(ms.map((m) => m.phase))];

/** The phase of the current milestone; with none current, the phase of the last completed one; else the first. */
export function currentPhaseIndex(ms: Milestone[]): number {
  const keys = phaseKeys(ms);
  const current = ms.find((m) => m.state === 'current');
  if (current) return keys.indexOf(current.phase);
  const completed = ms.filter((m) => m.state === 'completed');
  return completed.length ? keys.indexOf(completed[completed.length - 1].phase) : 0;
}

export function phaseSummaries(ms: Milestone[]): PhaseSummary[] {
  const current = currentPhaseIndex(ms);
  return phaseKeys(ms).map((key, index) => {
    const items = ms.filter((m) => m.phase === key);
    const applicable = items.filter((m) => m.applicable);
    const done = applicable.filter((m) => m.state === 'completed').length;
    const total = applicable.length;
    const state = total > 0 && done === total ? 'completed' : index < current ? 'completed' : index === current ? 'current' : 'upcoming';
    return { key, index, milestones: items, done, total, state };
  });
}

/** Milestones where Manna needs something from the client; a completed milestone never counts. */
export function pendingActions(ms: Milestone[]): Milestone[] {
  return ms.filter((m) => m.status === 'action_required');
}
```

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/website && pnpm vitest run src/lib/portal/milestones.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/milestones.ts apps/website/src/lib/portal/milestones.test.ts
git commit -m "feat(website): derive milestones, progress and phases from the EB-3 stage

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Case-information model (priority date, sections, employment, activity)

**Files:**
- Create: `apps/website/src/lib/portal/case-info.ts`
- Test: `apps/website/src/lib/portal/case-info.test.ts`

**Interfaces:**
- Consumes: Task 7 types; `stageIndex`, `milestoneStages` (Task 8); `formatDay` from `./model`; `PortalLocale` and `Eb3PortalCopy` types (Task 10 creates `Eb3PortalCopy`; this task imports only its `activity` shape inline — see the local `ActivityCopy` type).
- Produces: `priorityDate(eb3)`, `interface InfoRow { id: InfoRowId; value: string|null; placeholder: Placeholder }`, `interface InfoSection { key: InfoSectionKey; rows: InfoRow[] }`, `infoSections(eb3, locale, basisText)`, `interface EmploymentRow { id: EmploymentRowId; value: string }`, `formatWage(amount, unit, units)`, `employmentRows(eb3, locale, copy: { unit: {hour:string; year:string}; hours: (h:number)=>string })`, `interface ActivityItem { key; at; title; description }`, `recentActivity(eb3, copy, stageLabels, limit?)`.

- [ ] **Step 1: Write the failing tests**

Create `apps/website/src/lib/portal/case-info.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { employmentRows, formatWage, infoSections, priorityDate, recentActivity } from './case-info';
import { eb3Case } from './test-fixtures';
import type { PortalEb3 } from './types';

const BASIS = 'Established by PERM filing date';
const sectionKeys = (over: Partial<PortalEb3>) => infoSections(eb3Case(over), 'en', BASIS).map((s) => s.key);
const rows = (over: Partial<PortalEb3>, key: string) => infoSections(eb3Case(over), 'en', BASIS).find((s) => s.key === key)?.rows ?? [];

describe('priorityDate', () => {
  it('uses the staff date when there is one', () => {
    expect(priorityDate(eb3Case({ priority_date: '2026-03-01', perm_filed_on: '2026-01-01' }))).toEqual({ date: '2026-03-01', basis: 'staff' });
  });
  it('falls back to the PERM filing date, ETA-9089 first, and says so', () => {
    expect(priorityDate(eb3Case({ eta9089_filed_on: '2026-11-02', perm_filed_on: '2026-11-04' }))).toEqual({ date: '2026-11-02', basis: 'perm_filing' });
    expect(priorityDate(eb3Case({ perm_filed_on: '2026-11-04' }))).toEqual({ date: '2026-11-04', basis: 'perm_filing' });
    expect(priorityDate(eb3Case({ priority_date: '2026-11-02', eta9089_filed_on: '2026-11-02' })).basis).toBe('perm_filing');
  });
  it('is empty before PERM is filed', () => {
    expect(priorityDate(eb3Case({ stage: 'contract' }))).toEqual({ date: null, basis: null });
  });
});

describe('infoSections visibility', () => {
  it('shows only the Priority Date section for a new case, as Not Yet Established', () => {
    expect(sectionKeys({ stage: 'screening' })).toEqual(['priority']);
    expect(rows({ stage: 'screening' }, 'priority')).toEqual([{ id: 'priorityDate', value: null, placeholder: 'notYetEstablished' }]);
  });

  it('adds PERM when the case reaches PERM filed, and fills the priority date with its basis', () => {
    expect(sectionKeys({ stage: 'perm_filed', eta9089_filed_on: '2026-11-02' })).toEqual(['perm', 'priority']);
    expect(rows({ stage: 'perm_filed', eta9089_filed_on: '2026-11-02' }, 'priority')).toEqual([
      { id: 'priorityDate', value: 'Nov 2, 2026', placeholder: 'notYetEstablished' },
      { id: 'priorityBasis', value: BASIS, placeholder: 'pending' },
    ]);
    const perm = rows({ stage: 'perm_filed', eta9089_filed_on: '2026-11-02' }, 'perm');
    expect(perm.map((r) => [r.id, r.value, r.placeholder])).toEqual([
      ['permCaseNumber', null, 'notYetAssigned'], ['etaFiled', 'Nov 2, 2026', 'notYetFiled'], ['permStatus', null, 'pending'],
      ['permCertified', null, 'awaitingApproval'], ['permExpires', null, 'pending'],
    ]);
  });

  it('adds USCIS at I-140 filed with labels instead of blanks', () => {
    expect(sectionKeys({ stage: 'i140_filed' })).toEqual(['perm', 'priority', 'uscis']);
    expect(rows({ stage: 'i140_filed' }, 'uscis').map((r) => [r.id, r.placeholder])).toEqual([
      ['i140Receipt', 'notYetFiled'], ['i140Filed', 'notYetFiled'], ['i140Approved', 'awaitingApproval'], ['uscisStatus', 'pending'],
    ]);
  });

  it('adds NVC and consular only when the consular case gets there', () => {
    expect(sectionKeys({ stage: 'waiting_pd' })).toEqual(['perm', 'priority', 'uscis']);
    expect(sectionKeys({ stage: 'nvc' })).toEqual(['perm', 'priority', 'uscis', 'nvc']);
    expect(sectionKeys({ stage: 'interview_scheduled' })).toEqual(['perm', 'priority', 'uscis', 'nvc', 'consular']);
  });

  it('shows a section early when staff already entered data in it', () => {
    expect(sectionKeys({ stage: 'contract', embassy: 'Ho Chi Minh City' })).toEqual(['priority', 'consular']);
  });

  it('hides DQ when it is not applicable and shows the invoice only when it exists', () => {
    const na = { stage: 'nvc' as const, milestones: [{ stage: 'dq' as const, flag: 'not_applicable' as const, completed_on: null, client_note: null, updated_at: 'x' }] };
    expect(rows(na, 'nvc').map((r) => r.id)).toEqual(['nvcCaseNumber', 'nvcCreated', 'ds260Status']);
    expect(rows({ stage: 'nvc', nvc_invoice_id: 'INV-1' }, 'nvc').map((r) => r.id)).toEqual(['nvcCaseNumber', 'nvcCreated', 'nvcInvoice', 'ds260Status', 'dqDate']);
  });

  it('keeps NVC and consular off the adjustment path, and shows the I-485 receipt there', () => {
    expect(sectionKeys({ path: 'us_aos', stage: 'green_card' })).toEqual(['perm', 'priority', 'uscis']);
    expect(rows({ path: 'us_aos', stage: 'i485_filed' }, 'uscis').map((r) => r.id)).toContain('i485Receipt');
    expect(rows({ stage: 'i140_filed' }, 'uscis').map((r) => r.id)).not.toContain('i485Receipt');
  });

  it('formats dates in Vietnamese too', () => {
    const vi = infoSections(eb3Case({ stage: 'perm_filed', eta9089_filed_on: '2026-11-02' }), 'vi', BASIS);
    expect(vi.find((s) => s.key === 'perm')?.rows.find((r) => r.id === 'etaFiled')?.value).toBe('02/11/2026');
  });
});

describe('formatWage and employmentRows', () => {
  const units = { hour: 'hour', year: 'year' };
  const copy = { unit: units, hours: (h: number) => `${h} h/week` };

  it('keeps the unit with the amount and never assumes hourly', () => {
    expect(formatWage(15, 'hour', units)).toBe('$15.00 / hour');
    expect(formatWage(52000, 'year', units)).toBe('$52,000.00 / year');
    expect(formatWage(15, null, units)).toBeNull();
    expect(formatWage(null, 'hour', units)).toBeNull();
  });

  it('lists only what exists, defaulting the location to city and state', () => {
    const e = eb3Case({ job_title: 'Restaurant Cook', employer_name: 'ABC Restaurant LLC', employer_city: 'Charlotte', employer_state: 'North Carolina', wage_amount: 15, wage_unit: 'hour', work_schedule: 'Full-time', hours_per_week: 40, employer_matched_on: '2026-10-01' });
    expect(employmentRows(e, 'en', copy)).toEqual([
      { id: 'jobTitle', value: 'Restaurant Cook' },
      { id: 'employer', value: 'ABC Restaurant LLC' },
      { id: 'workLocation', value: 'Charlotte, North Carolina' },
      { id: 'wage', value: '$15.00 / hour' },
      { id: 'schedule', value: 'Full-time · 40 h/week' },
      { id: 'matched', value: 'Oct 1, 2026' },
    ]);
  });

  it('adds the street address only when there is one, and the description last', () => {
    const e = eb3Case({ employer_address: '12 Main St', employer_city: 'Charlotte', employer_state: 'NC', employer_zip: '28202', work_location: 'Plant 2', job_description: 'Cooks meals.', soc_code: '35-2014' });
    expect(employmentRows(e, 'en', copy)).toEqual([
      { id: 'address', value: '12 Main St, Charlotte, NC, 28202' },
      { id: 'workLocation', value: 'Plant 2' },
      { id: 'soc', value: '35-2014' },
      { id: 'description', value: 'Cooks meals.' },
    ]);
  });

  it('has no rows for a case with no job information yet', () => {
    expect(employmentRows(eb3Case(), 'en', copy)).toEqual([]);
  });
});

describe('recentActivity', () => {
  const text = { stage: (l: string) => `Case status updated to ${l}`, note: 'Update from Manna', milestone: (l: string) => `${l}: note from Manna` };
  const labels = { contract: 'Contract signed', perm_filed: 'PERM filed' } as never;

  it('merges stage changes, notes and milestone notes, newest first, at most the limit', () => {
    const e = eb3Case({
      events: [
        { kind: 'stage_change', from_stage: 'contract', to_stage: 'perm_filed', body: null, created_at: '2026-12-03T00:00:00Z' },
        { kind: 'note', from_stage: null, to_stage: null, body: 'Passport received', created_at: '2026-12-01T00:00:00Z' },
        { kind: 'stage_change', from_stage: null, to_stage: 'contract', body: null, created_at: '2026-10-01T00:00:00Z' },
      ],
      milestones: [{ stage: 'contract', flag: null, completed_on: null, client_note: 'Signed copy attached', updated_at: '2026-12-02T00:00:00Z' }, { stage: 'dq', flag: null, completed_on: null, client_note: null, updated_at: '2026-12-04T00:00:00Z' }],
    });
    expect(recentActivity(e, text, labels).map((a) => [a.title, a.description])).toEqual([
      ['Case status updated to PERM filed', null],
      ['Contract signed: note from Manna', 'Signed copy attached'],
      ['Update from Manna', 'Passport received'],
      ['Case status updated to Contract signed', null],
    ]);
    expect(recentActivity(e, text, labels, 2)).toHaveLength(2);
  });

  it('is empty when nothing visible happened', () => {
    expect(recentActivity(eb3Case(), text, labels)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/website && pnpm vitest run src/lib/portal/case-info.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

Create `apps/website/src/lib/portal/case-info.ts`:

```ts
import type { PortalLocale } from './copy';
import { milestoneStages, stageIndex } from './milestones';
import { formatDay } from './model';
import type { EmploymentRowId, Eb3Stage, InfoRowId, InfoSectionKey, Placeholder, PortalEb3 } from './types';

/** Priority Date: the staff date, else the PERM filing date (never wait for approval), else none. */
export function priorityDate(eb3: PortalEb3): { date: string | null; basis: 'perm_filing' | 'staff' | null } {
  const filing = eb3.eta9089_filed_on ?? eb3.perm_filed_on;
  const date = eb3.priority_date ?? filing;
  if (!date) return { date: null, basis: null };
  return { date, basis: date === filing ? 'perm_filing' : 'staff' };
}

export interface InfoRow { id: InfoRowId; value: string | null; placeholder: Placeholder }
export interface InfoSection { key: InfoSectionKey; rows: InfoRow[] }

function reached(eb3: PortalEb3, stage: Eb3Stage): boolean {
  const i = milestoneStages(eb3.path).indexOf(stage);
  return i >= 0 && stageIndex(eb3) >= i;
}

const hasData = (eb3: PortalEb3, keys: (keyof PortalEb3)[]): boolean =>
  keys.some((key) => eb3[key] !== null && eb3[key] !== undefined && eb3[key] !== '');

const row = (id: InfoRowId, value: string | null, placeholder: Placeholder): InfoRow => ({ id, value, placeholder });

/** Sections by agency; a section appears once the case reaches its stage or staff entered data in it. */
export function infoSections(eb3: PortalEb3, locale: PortalLocale, basisText: string): InfoSection[] {
  const day = (v: string | null) => formatDay(v, locale);
  const out: InfoSection[] = [];

  if (reached(eb3, 'perm_filed') || hasData(eb3, ['perm_case_number', 'eta9089_filed_on', 'perm_filed_on', 'perm_status', 'perm_approved_on', 'perm_expires_on'])) {
    out.push({ key: 'perm', rows: [
      row('permCaseNumber', eb3.perm_case_number, 'notYetAssigned'),
      row('etaFiled', day(eb3.eta9089_filed_on ?? eb3.perm_filed_on), 'notYetFiled'),
      row('permStatus', eb3.perm_status, 'pending'),
      row('permCertified', day(eb3.perm_approved_on), 'awaitingApproval'),
      row('permExpires', day(eb3.perm_expires_on), 'pending'),
    ] });
  }

  const pd = priorityDate(eb3);
  out.push({ key: 'priority', rows: [
    row('priorityDate', day(pd.date), 'notYetEstablished'),
    ...(pd.date && pd.basis === 'perm_filing' ? [row('priorityBasis', basisText, 'pending')] : []),
  ] });

  const showI485 = eb3.path === 'us_aos' && (reached(eb3, 'i485_filed') || eb3.i485_receipt !== null);
  if (reached(eb3, 'i140_filed') || showI485 || hasData(eb3, ['i140_receipt', 'i140_filed_on', 'i140_approved_on', 'uscis_status', 'i140_notice_on'])) {
    out.push({ key: 'uscis', rows: [
      row('i140Receipt', eb3.i140_receipt, 'notYetFiled'),
      row('i140Filed', day(eb3.i140_filed_on), 'notYetFiled'),
      row('i140Approved', day(eb3.i140_approved_on), 'awaitingApproval'),
      row('uscisStatus', eb3.uscis_status, 'pending'),
      ...(eb3.i140_notice_on ? [row('i140Notice', day(eb3.i140_notice_on), 'pending')] : []),
      ...(showI485 ? [row('i485Receipt', eb3.i485_receipt, 'notYetFiled')] : []),
    ] });
  }

  if (reached(eb3, 'nvc') || hasData(eb3, ['nvc_case_number', 'nvc_created_on', 'nvc_invoice_id', 'ds260_status', 'dq_on'])) {
    const dqNotApplicable = eb3.milestones.some((m) => m.stage === 'dq' && m.flag === 'not_applicable');
    out.push({ key: 'nvc', rows: [
      row('nvcCaseNumber', eb3.nvc_case_number, 'notYetAssigned'),
      row('nvcCreated', day(eb3.nvc_created_on), 'pending'),
      ...(eb3.nvc_invoice_id ? [row('nvcInvoice', eb3.nvc_invoice_id, 'pending')] : []),
      row('ds260Status', eb3.ds260_status, 'pending'),
      ...(dqNotApplicable ? [] : [row('dqDate', day(eb3.dq_on), 'pending')]),
    ] });
  }

  if (reached(eb3, 'interview_scheduled') || hasData(eb3, ['embassy', 'interview_on', 'interview_status', 'visa_issued_on'])) {
    out.push({ key: 'consular', rows: [
      row('embassy', eb3.embassy, 'pending'),
      row('interviewDate', day(eb3.interview_on), 'pending'),
      row('interviewStatus', eb3.interview_status, 'pending'),
      row('visaIssued', day(eb3.visa_issued_on), 'pending'),
    ] });
  }
  return out;
}

export function formatWage(amount: number | null, unit: 'hour' | 'year' | null, units: { hour: string; year: string }): string | null {
  if (amount === null || unit === null) return null;
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
  return `${money} / ${units[unit]}`;
}

export interface EmploymentRow { id: EmploymentRowId; value: string }

/** Only the facts that exist, in reading order; empty when employer and job are not known yet. */
export function employmentRows(
  eb3: PortalEb3,
  locale: PortalLocale,
  copy: { unit: { hour: string; year: string }; hours: (hours: number) => string },
): EmploymentRow[] {
  const join = (parts: (string | null)[], sep: string) => parts.filter(Boolean).join(sep) || null;
  const address = eb3.employer_address ? join([eb3.employer_address, eb3.employer_city, eb3.employer_state, eb3.employer_zip], ', ') : null;
  const location = eb3.work_location ?? join([eb3.employer_city, eb3.employer_state], ', ');
  const schedule = join([eb3.work_schedule, eb3.hours_per_week !== null ? copy.hours(eb3.hours_per_week) : null], ' · ');
  const candidates: [EmploymentRowId, string | null][] = [
    ['jobTitle', eb3.job_title],
    ['employer', eb3.employer_name],
    ['address', address],
    ['workLocation', location],
    ['wage', formatWage(eb3.wage_amount, eb3.wage_unit, copy.unit)],
    ['schedule', schedule],
    ['soc', eb3.soc_code],
    ['matched', formatDay(eb3.employer_matched_on, locale)],
    ['description', eb3.job_description],
  ];
  return candidates.flatMap(([id, value]) => (value ? [{ id, value }] : []));
}

export interface ActivityItem { key: string; at: string; title: string; description: string | null }
interface ActivityCopy { stage: (label: string) => string; note: string; milestone: (label: string) => string }

/** Client-visible history plus milestone notes for the client, newest first. */
export function recentActivity(eb3: PortalEb3, copy: ActivityCopy, stageLabels: Record<Eb3Stage, string>, limit = 5): ActivityItem[] {
  const items: ActivityItem[] = [];
  eb3.events.forEach((e, i) => {
    if (e.kind === 'stage_change' && e.to_stage) items.push({ key: `e-${i}`, at: e.created_at, title: copy.stage(stageLabels[e.to_stage]), description: null });
    else if (e.kind === 'note' && e.body) items.push({ key: `e-${i}`, at: e.created_at, title: copy.note, description: e.body });
  });
  for (const m of eb3.milestones) {
    if (m.client_note) items.push({ key: `m-${m.stage}`, at: m.updated_at, title: copy.milestone(stageLabels[m.stage]), description: m.client_note });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
```

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/website && pnpm vitest run src/lib/portal/case-info.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/case-info.ts apps/website/src/lib/portal/case-info.test.ts
git commit -m "feat(website): priority date, case information sections, employment rows, activity

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Portal copy (vi + en) and the new stage labels

**Files:**
- Create: `apps/website/src/lib/portal/eb3-copy.ts`
- Modify: `apps/website/src/lib/portal/copy.ts`
- Test: `apps/website/src/lib/portal/eb3-copy.test.ts`

**Interfaces:**
- Consumes: `PhaseKey`, `MilestoneStatus`, `Placeholder`, `EmploymentRowId`, `InfoSectionKey`, `InfoRowId`, `Eb3Stage` (Task 7).
- Produces: `interface Eb3PortalCopy`, `EB3_PORTAL_COPY: Record<PortalLocale, Eb3PortalCopy>`; `PortalCopy.eb3Portal: Eb3PortalCopy`; `eb3Stage` gains `ds260_submitted`, `dq`, `interview_scheduled`.

- [ ] **Step 1: Write the failing tests**

Create `apps/website/src/lib/portal/eb3-copy.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { EB3_PORTAL_COPY } from './eb3-copy';
import { EB3_STAGES } from './types';

/** The shape of a copy tree: functions as 'fn', strings as 'str'. */
function shape(value: unknown): unknown {
  if (typeof value === 'function') return 'fn';
  if (typeof value === 'string') return 'str';
  return Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, shape(v)]));
}

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return [];
  return Object.values(value as object).flatMap(strings);
}

describe('EB-3 portal copy', () => {
  it('has the same keys in Vietnamese and English', () => {
    expect(shape(EB3_PORTAL_COPY.vi)).toEqual(shape(EB3_PORTAL_COPY.en));
  });

  it('has no empty text', () => {
    for (const locale of ['vi', 'en'] as const) for (const s of strings(EB3_PORTAL_COPY[locale])) expect(s.trim()).not.toBe('');
  });

  it('describes and labels every stage, including the three new ones', () => {
    for (const locale of ['vi', 'en'] as const) {
      for (const stage of EB3_STAGES) {
        expect(EB3_PORTAL_COPY[locale].stageText[stage]).toBeTruthy();
        expect(PORTAL_COPY[locale].eb3Stage[stage]).toBeTruthy();
      }
    }
  });

  it('is reachable from PORTAL_COPY and keeps the English labels the portal promises', () => {
    expect(PORTAL_COPY.en.eb3Portal).toBe(EB3_PORTAL_COPY.en);
    const en = EB3_PORTAL_COPY.en;
    expect(en.placeholder).toEqual({ notYetFiled: 'Not Yet Filed', notYetAssigned: 'Not Yet Assigned', pending: 'Pending', awaitingApproval: 'Awaiting Approval', notYetEstablished: 'Not Yet Established' });
    expect(en.welcome('John')).toBe('Welcome back, John');
    expect(en.phaseOf(1, 3)).toBe('Phase 1 of 3');
    expect(en.milestonesDone(7, 13)).toBe('7 of 13 milestones completed');
    expect(en.phase.nvc_consular).toBe('NVC & Consular Processing');
  });

  it('never talks about a percentage or an estimated time', () => {
    for (const locale of ['vi', 'en'] as const) {
      const all = strings(EB3_PORTAL_COPY[locale]).join(' ').toLowerCase();
      expect(all).not.toMatch(/%|estimated|ước tính|dự kiến/);
    }
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/website && pnpm vitest run src/lib/portal/eb3-copy.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Create `eb3-copy.ts`**

Create `apps/website/src/lib/portal/eb3-copy.ts`:

```ts
import type { PortalLocale } from './copy';
import type { EmploymentRowId, Eb3Stage, InfoRowId, InfoSectionKey, MilestoneStatus, Placeholder, PhaseKey } from './types';

export interface Eb3PortalCopy {
  navLabel: string;
  navOverview: string;
  navCase: string;
  casePicker: string;
  welcome: (name: string) => string;
  intro: string;
  badge: { active: string; hold: string; cancelled: string; completed: string };
  lastUpdated: (date: string) => string;
  eb3Application: string;
  currentStage: string;
  phaseOf: (n: number, total: number) => string;
  milestonesDone: (done: number, total: number) => string;
  phase: Record<PhaseKey, string>;
  banner: { onHold: string; cancelled: string; waitingPd: string };
  stats: { stage: string; family: string; pending: string };
  next: { title: string; view: string };
  activity: { title: string; empty: string; stage: (label: string) => string; note: string; milestone: (label: string) => string };
  explore: string;
  tabs: { label: string; progress: string; employment: string; info: string };
  status: Record<MilestoneStatus, string>;
  stageText: Record<Eb3Stage, string>;
  mannaNote: string;
  completedOn: (date: string) => string;
  summary: { title: string; caseType: string; caseTypeValue: string; priorityDate: string; permCase: string; i140: string; nvc: string };
  placeholder: Record<Placeholder, string>;
  employment: { title: string; empty: string; rows: Record<EmploymentRowId, string>; unit: { hour: string; year: string }; hours: (hours: number) => string; viewDetails: string };
  info: { title: string; sections: Record<InfoSectionKey, string>; rows: Record<InfoRowId, string>; basisPerm: string };
  notFound: string;
  back: string;
}

const en: Eb3PortalCopy = {
  navLabel: 'Portal sections',
  navOverview: 'Overview',
  navCase: 'Case Details',
  casePicker: 'Case',
  welcome: (name) => `Welcome back, ${name}`,
  intro: "Here's an overview of your EB-3 application.",
  badge: { active: 'Active Case', hold: 'On Hold', cancelled: 'Closed', completed: 'Completed' },
  lastUpdated: (date) => `Last updated: ${date}`,
  eb3Application: 'EB-3 Application',
  currentStage: 'Current Stage',
  phaseOf: (n, total) => `Phase ${n} of ${total}`,
  milestonesDone: (done, total) => `${done} of ${total} milestones completed`,
  phase: { employer_perm: 'Employer & PERM', uscis: 'USCIS / I-140', nvc_consular: 'NVC & Consular Processing', adjustment: 'Adjustment of Status' },
  banner: {
    onHold: 'Your case is on hold. Manna will contact you with next steps.',
    cancelled: 'This case has been closed.',
    waitingPd: 'Your I-140 is approved. We are waiting for your Priority Date to become current before the next step.',
  },
  stats: { stage: 'Current Stage', family: 'Family Members', pending: 'Pending Actions' },
  next: { title: 'Action Required', view: 'View details' },
  activity: {
    title: 'Recent Activity',
    empty: 'No recent updates.',
    stage: (label) => `Case status updated to ${label}`,
    note: 'Update from Manna',
    milestone: (label) => `${label}: note from Manna`,
  },
  explore: 'Explore Other Manna Services',
  tabs: { label: 'Case Details sections', progress: 'Progress Tracker', employment: 'Employment', info: 'Case Information' },
  status: {
    completed: 'Completed', current: 'In Progress', upcoming: 'Not Started', waiting_government: 'Waiting for Government',
    action_required: 'Action Required', on_hold: 'On Hold', not_applicable: 'Not Applicable',
  },
  stageText: {
    screening: 'We review your information and confirm the EB-3 path fits your situation.',
    contract: 'Your service agreement with Manna is signed.',
    employer_match: 'A sponsoring employer has been matched to your case.',
    perm_filed: 'The PERM labor certification application has been submitted to the Department of Labor.',
    perm_approved: 'The Department of Labor has certified your PERM application.',
    i140_filed: 'Form I-140 has been filed with USCIS.',
    i140_approved: 'USCIS has approved your I-140 petition.',
    waiting_pd: 'Your I-140 is approved. We are waiting for your Priority Date to become current.',
    nvc: 'The National Visa Center has created your case.',
    ds260_submitted: 'Your DS-260 and civil documents have been submitted.',
    dq: 'Your case is documentarily qualified and ready for an interview date.',
    interview_scheduled: 'Your consular interview has been scheduled.',
    consular_interview: 'Your consular interview is complete.',
    visa_issued: 'Your immigrant visa has been issued.',
    entered_us: 'You have entered the United States.',
    i485_filed: 'Form I-485 has been filed with USCIS.',
    biometrics_interview: 'Biometrics appointment and interview with USCIS.',
    green_card: 'Your green card has been issued.',
    on_hold: 'Your case is on hold. Manna will contact you with next steps.',
    cancelled: 'This case has been closed.',
  },
  mannaNote: 'Note from Manna',
  completedOn: (date) => `Completed ${date}`,
  summary: { title: 'Case Summary', caseType: 'Case Type', caseTypeValue: 'EB-3', priorityDate: 'Priority Date', permCase: 'PERM Case #', i140: 'I-140 Receipt #', nvc: 'NVC Case #' },
  placeholder: { notYetFiled: 'Not Yet Filed', notYetAssigned: 'Not Yet Assigned', pending: 'Pending', awaitingApproval: 'Awaiting Approval', notYetEstablished: 'Not Yet Established' },
  employment: {
    title: 'Employment Information',
    empty: 'Your employer and job details are not available yet.',
    rows: {
      jobTitle: 'Job Title', employer: 'Employer', address: 'Employer Address', workLocation: 'Work Location', wage: 'Wage',
      schedule: 'Work Schedule', soc: 'SOC Code', matched: 'Employer Matched', description: 'Job Description',
    },
    unit: { hour: 'hour', year: 'year' },
    hours: (hours) => `${hours} hours/week`,
    viewDetails: 'View details',
  },
  info: {
    title: 'Immigration Case Information',
    sections: { perm: 'DOL / PERM', priority: 'Priority Date', uscis: 'USCIS / I-140', nvc: 'NVC', consular: 'Consular Processing' },
    rows: {
      permCaseNumber: 'PERM Case Number', etaFiled: 'ETA-9089 Filing Date', permStatus: 'PERM Status', permCertified: 'Certification Date',
      permExpires: 'PERM Expiration Date', priorityDate: 'Priority Date', priorityBasis: 'Basis', i140Receipt: 'I-140 Receipt Number',
      i140Filed: 'I-140 Filing Date', i140Approved: 'I-140 Approval Date', uscisStatus: 'USCIS Status', i140Notice: 'Notice Date',
      i485Receipt: 'I-485 Receipt Number', nvcCaseNumber: 'NVC Case Number', nvcCreated: 'NVC Case Creation Date', nvcInvoice: 'Invoice ID',
      ds260Status: 'DS-260 Status', dqDate: 'Documentarily Qualified Date', embassy: 'Embassy / Consulate', interviewDate: 'Interview Date',
      interviewStatus: 'Interview Status', visaIssued: 'Visa Issuance Date',
    },
    basisPerm: 'Established by PERM filing date',
  },
  notFound: 'We could not find an EB-3 case for this account.',
  back: 'Back to overview',
};

const vi: Eb3PortalCopy = {
  navLabel: 'Các mục của portal',
  navOverview: 'Tổng quan',
  navCase: 'Chi tiết hồ sơ',
  casePicker: 'Hồ sơ',
  welcome: (name) => `Chào mừng trở lại, ${name}`,
  intro: 'Đây là tổng quan hồ sơ EB-3 của bạn.',
  badge: { active: 'Đang xử lý', hold: 'Tạm dừng', cancelled: 'Đã đóng', completed: 'Hoàn tất' },
  lastUpdated: (date) => `Cập nhật lần cuối: ${date}`,
  eb3Application: 'Hồ sơ EB-3',
  currentStage: 'Giai đoạn hiện tại',
  phaseOf: (n, total) => `Phase ${n}/${total}`,
  milestonesDone: (done, total) => `Đã xong ${done}/${total} mốc`,
  phase: { employer_perm: 'Chủ lao động & PERM', uscis: 'USCIS / I-140', nvc_consular: 'NVC & Phỏng vấn lãnh sự', adjustment: 'Điều chỉnh tình trạng' },
  banner: {
    onHold: 'Hồ sơ của bạn đang tạm dừng. Manna sẽ liên hệ để báo bước tiếp theo.',
    cancelled: 'Hồ sơ này đã đóng.',
    waitingPd: 'I-140 của bạn đã được duyệt. Chúng tôi đang chờ đến lượt Priority Date trước khi sang bước tiếp theo.',
  },
  stats: { stage: 'Giai đoạn hiện tại', family: 'Thành viên gia đình', pending: 'Việc cần làm' },
  next: { title: 'Cần bạn hành động', view: 'Xem chi tiết' },
  activity: {
    title: 'Hoạt động gần đây',
    empty: 'Chưa có cập nhật nào.',
    stage: (label) => `Hồ sơ chuyển sang: ${label}`,
    note: 'Cập nhật từ Manna',
    milestone: (label) => `${label}: ghi chú từ Manna`,
  },
  explore: 'Khám phá dịch vụ khác của Manna',
  tabs: { label: 'Các mục của Chi tiết hồ sơ', progress: 'Tiến độ', employment: 'Việc làm', info: 'Thông tin hồ sơ' },
  status: {
    completed: 'Hoàn tất', current: 'Đang thực hiện', upcoming: 'Chưa bắt đầu', waiting_government: 'Chờ cơ quan chính phủ',
    action_required: 'Cần hành động', on_hold: 'Tạm dừng', not_applicable: 'Không áp dụng',
  },
  stageText: {
    screening: 'Chúng tôi xem lại thông tin của bạn và xác nhận diện EB-3 phù hợp.',
    contract: 'Hợp đồng dịch vụ với Manna đã được ký.',
    employer_match: 'Đã tìm được chủ lao động bảo lãnh cho hồ sơ của bạn.',
    perm_filed: 'Hồ sơ xin chứng nhận lao động PERM đã được nộp cho Bộ Lao động (DOL).',
    perm_approved: 'Bộ Lao động đã chứng nhận hồ sơ PERM của bạn.',
    i140_filed: 'Đơn I-140 đã được nộp cho USCIS.',
    i140_approved: 'USCIS đã chấp thuận đơn I-140 của bạn.',
    waiting_pd: 'I-140 đã được duyệt. Chúng tôi đang chờ Priority Date của bạn đến lượt.',
    nvc: 'Trung tâm Visa Quốc gia (NVC) đã tạo hồ sơ của bạn.',
    ds260_submitted: 'DS-260 và giấy tờ dân sự của bạn đã được nộp.',
    dq: 'Hồ sơ của bạn đã đủ giấy tờ và chờ xếp lịch phỏng vấn.',
    interview_scheduled: 'Lịch phỏng vấn tại lãnh sự quán đã được xếp.',
    consular_interview: 'Bạn đã hoàn tất phỏng vấn tại lãnh sự quán.',
    visa_issued: 'Visa định cư của bạn đã được cấp.',
    entered_us: 'Bạn đã nhập cảnh Hoa Kỳ.',
    i485_filed: 'Đơn I-485 đã được nộp cho USCIS.',
    biometrics_interview: 'Lấy dấu vân tay và phỏng vấn với USCIS.',
    green_card: 'Thẻ xanh của bạn đã được cấp.',
    on_hold: 'Hồ sơ của bạn đang tạm dừng. Manna sẽ liên hệ để báo bước tiếp theo.',
    cancelled: 'Hồ sơ này đã đóng.',
  },
  mannaNote: 'Ghi chú từ Manna',
  completedOn: (date) => `Hoàn tất ${date}`,
  summary: { title: 'Tóm tắt hồ sơ', caseType: 'Loại hồ sơ', caseTypeValue: 'EB-3', priorityDate: 'Priority Date', permCase: 'Số PERM', i140: 'Số biên nhận I-140', nvc: 'Số hồ sơ NVC' },
  placeholder: { notYetFiled: 'Chưa nộp', notYetAssigned: 'Chưa có số', pending: 'Đang chờ', awaitingApproval: 'Chờ duyệt', notYetEstablished: 'Chưa xác lập' },
  employment: {
    title: 'Thông tin việc làm',
    empty: 'Thông tin chủ lao động và công việc chưa có.',
    rows: {
      jobTitle: 'Chức danh', employer: 'Chủ lao động', address: 'Địa chỉ chủ lao động', workLocation: 'Nơi làm việc', wage: 'Mức lương',
      schedule: 'Lịch làm việc', soc: 'Mã SOC', matched: 'Ngày ghép chủ lao động', description: 'Mô tả công việc',
    },
    unit: { hour: 'giờ', year: 'năm' },
    hours: (hours) => `${hours} giờ/tuần`,
    viewDetails: 'Xem chi tiết',
  },
  info: {
    title: 'Thông tin hồ sơ di trú',
    sections: { perm: 'DOL / PERM', priority: 'Priority Date', uscis: 'USCIS / I-140', nvc: 'NVC', consular: 'Lãnh sự quán' },
    rows: {
      permCaseNumber: 'Số hồ sơ PERM', etaFiled: 'Ngày nộp ETA-9089', permStatus: 'Trạng thái PERM', permCertified: 'Ngày được chứng nhận',
      permExpires: 'Ngày hết hạn PERM', priorityDate: 'Priority Date', priorityBasis: 'Cơ sở', i140Receipt: 'Số biên nhận I-140',
      i140Filed: 'Ngày nộp I-140', i140Approved: 'Ngày duyệt I-140', uscisStatus: 'Trạng thái USCIS', i140Notice: 'Ngày thông báo',
      i485Receipt: 'Số biên nhận I-485', nvcCaseNumber: 'Số hồ sơ NVC', nvcCreated: 'Ngày NVC tạo hồ sơ', nvcInvoice: 'Mã hóa đơn',
      ds260Status: 'Trạng thái DS-260', dqDate: 'Ngày đủ điều kiện (DQ)', embassy: 'Đại sứ quán / Lãnh sự quán', interviewDate: 'Ngày phỏng vấn',
      interviewStatus: 'Trạng thái phỏng vấn', visaIssued: 'Ngày cấp visa',
    },
    basisPerm: 'Xác lập theo ngày nộp PERM',
  },
  notFound: 'Không tìm thấy hồ sơ EB-3 nào cho tài khoản này.',
  back: 'Về trang tổng quan',
};

export const EB3_PORTAL_COPY: Record<PortalLocale, Eb3PortalCopy> = { vi, en };
```

- [ ] **Step 4: Wire it into `copy.ts`**

In `src/lib/portal/copy.ts`:
1. After the first import add `import { EB3_PORTAL_COPY, type Eb3PortalCopy } from './eb3-copy';`.
2. In `interface PortalCopy`, after `service: Record<ServiceKey, { name: string; line: string }>;` add `eb3Portal: Eb3PortalCopy;`.
3. Change `const vi: PortalCopy = {` to `const vi: Omit<PortalCopy, 'eb3Portal'> = {` and `const en: PortalCopy = {` to `const en: Omit<PortalCopy, 'eb3Portal'> = {`.
4. Replace the Vietnamese stage lines
```
    i140_approved: 'I-140 được duyệt', waiting_pd: 'Chờ đến priority date', nvc: 'NVC',
    consular_interview: 'Phỏng vấn lãnh sự', visa_issued: 'Đã cấp visa', entered_us: 'Đã nhập cảnh Mỹ',
```
with
```
    i140_approved: 'I-140 được duyệt', waiting_pd: 'Chờ đến priority date', nvc: 'NVC đã tạo hồ sơ',
    ds260_submitted: 'Đã nộp DS-260', dq: 'Hồ sơ đủ điều kiện (DQ)', interview_scheduled: 'Đã có lịch phỏng vấn',
    consular_interview: 'Đã phỏng vấn lãnh sự', visa_issued: 'Đã cấp visa', entered_us: 'Đã nhập cảnh Mỹ',
```
and the English
```
    i140_approved: 'I-140 approved', waiting_pd: 'Waiting for priority date', nvc: 'NVC',
    consular_interview: 'Consular interview', visa_issued: 'Visa issued', entered_us: 'Entered the US',
```
with
```
    i140_approved: 'I-140 approved', waiting_pd: 'Waiting for priority date', nvc: 'NVC case created',
    ds260_submitted: 'DS-260 submitted', dq: 'Documentarily qualified (DQ)', interview_scheduled: 'Interview scheduled',
    consular_interview: 'Interview completed', visa_issued: 'Visa issued', entered_us: 'Entered the US',
```
5. Replace `export const PORTAL_COPY: Record<PortalLocale, PortalCopy> = { vi, en };` with:
```ts
export const PORTAL_COPY: Record<PortalLocale, PortalCopy> = {
  vi: { ...vi, eb3Portal: EB3_PORTAL_COPY.vi },
  en: { ...en, eb3Portal: EB3_PORTAL_COPY.en },
};
```

- [ ] **Step 5: Run to verify pass**

Run: `cd apps/website && pnpm vitest run src/lib/portal src/components/portal && pnpm type-check`
Expected: PASS. If an existing test fails on a changed label (`NVC`, `Consular interview`), update that test's expected text to the new label.

- [ ] **Step 6: Commit**

```bash
git add apps/website/src/lib/portal/eb3-copy.ts apps/website/src/lib/portal/eb3-copy.test.ts apps/website/src/lib/portal/copy.ts
git commit -m "feat(website): Vietnamese and English copy for the EB-3 portal

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Data provider, shell and navigation (route group)

**Files:**
- Create: `apps/website/src/lib/portal/fetch.ts`
- Create: `apps/website/src/components/portal/PortalDataProvider.tsx`, `PortalShell.tsx`, `StatusBadge.tsx`, `PortalSpinner.tsx`
- Create: `apps/website/src/app/[locale]/portal/(main)/layout.tsx`
- Move + rewrite: `apps/website/src/app/[locale]/portal/page.tsx` → `apps/website/src/app/[locale]/portal/(main)/page.tsx` (`portal/claim` and `portal/layout.tsx` stay where they are)
- Test: `apps/website/src/components/portal/PortalDataProvider.test.tsx`, `PortalShell.test.tsx`

**Interfaces:**
- Consumes: `parsePortalData`, `PortalData`, `PortalEb3` (Task 7); `PORTAL_COPY[locale].eb3Portal` (Task 10).
- Produces:
  - `type PortalState = { status: 'loading' } | { status: 'ready'; data: PortalData; notice: 'ambiguous' | null } | { status: 'error' }`, `fetchPortal(): Promise<PortalState>` (fetch.ts)
  - `interface PortalContextValue { state: PortalState; retry: () => void; eb3List: PortalEb3[]; selected: PortalEb3 | null; selectCase: (id: string) => void }`, `PortalDataProvider({ children, loader? })`, `usePortalData()`
  - `PortalShell({ children })`, `StatusBadge({ status: MilestoneStatus; label: string })`, `PortalSpinner()`

- [ ] **Step 1: Write the failing provider test**

Create `apps/website/src/components/portal/PortalDataProvider.test.tsx`:

```tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PortalDataProvider, usePortalData } from './PortalDataProvider';
import type { PortalState } from '@/lib/portal/fetch';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL } from '@/lib/portal/types';

const USER = { id: 'u1' };
vi.mock('@/components/providers/AuthProvider', () => ({ useAuth: () => ({ user: USER, loading: false }) }));

afterEach(cleanup);

const ready = (ids: string[]): PortalState => ({ status: 'ready', data: { ...EMPTY_PORTAL, eb3: ids.map((id) => eb3Case({ id })) }, notice: null });

function Probe() {
  const { state, selected, selectCase, retry, eb3List } = usePortalData();
  return (
    <div>
      <p data-testid="status">{state.status}</p>
      <p data-testid="selected">{selected?.id ?? 'none'}</p>
      <p data-testid="count">{eb3List.length}</p>
      <button onClick={() => selectCase('e2')}>pick</button>
      <button onClick={retry}>retry</button>
    </div>
  );
}

const mount = (loader: () => Promise<PortalState>) => render(<PortalDataProvider loader={loader}><Probe /></PortalDataProvider>);

describe('PortalDataProvider', () => {
  it('loads once and picks the first (newest) case by default', async () => {
    const loader = vi.fn(async () => ready(['e1', 'e2']));
    mount(loader);
    expect(screen.getByTestId('status').textContent).toBe('loading');
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(screen.getByTestId('selected').textContent).toBe('e1');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('switches between two cases without refetching', async () => {
    const loader = vi.fn(async () => ready(['e1', 'e2']));
    mount(loader);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    fireEvent.click(screen.getByText('pick'));
    expect(screen.getByTestId('selected').textContent).toBe('e2');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('has no selected case for a client without EB-3', async () => {
    mount(async () => ready([]));
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(screen.getByTestId('selected').textContent).toBe('none');
    expect(screen.getByTestId('count').textContent).toBe('0');
  });

  it('shows an error and loads again on retry', async () => {
    const loader = vi.fn<() => Promise<PortalState>>().mockResolvedValueOnce({ status: 'error' }).mockResolvedValueOnce(ready(['e1']));
    mount(loader);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('error'));
    fireEvent.click(screen.getByText('retry'));
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('refuses to be used outside its provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow('usePortalData must be used inside PortalDataProvider');
    spy.mockRestore();
  });
});
```

- [ ] **Step 2: Write the failing shell test**

Create `apps/website/src/components/portal/PortalShell.test.tsx`:

```tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PortalShell } from './PortalShell';
import type { PortalContextValue } from './PortalDataProvider';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL } from '@/lib/portal/types';

let ctx: PortalContextValue;
let path = '/en/portal';
vi.mock('./PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }), usePathname: () => path }));

afterEach(() => {
  cleanup();
  path = '/en/portal';
});

const context = (ids: string[], over: Partial<PortalContextValue> = {}): PortalContextValue => {
  const eb3List = ids.map((id) => eb3Case({ id, employer_name: `Employer ${id}`, stage: 'contract' }));
  return { state: { status: 'ready', data: { ...EMPTY_PORTAL, eb3: eb3List }, notice: null }, retry: () => {}, eb3List, selected: eb3List[0] ?? null, selectCase: () => {}, ...over };
};

describe('PortalShell', () => {
  it('shows only the page for a client without an EB-3 case', () => {
    ctx = context([]);
    render(<PortalShell><p>old portal</p></PortalShell>);
    expect(screen.getByText('old portal')).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('shows only the page while loading or after an error', () => {
    ctx = context(['e1'], { state: { status: 'loading' } });
    render(<PortalShell><p>spinner page</p></PortalShell>);
    expect(screen.getByText('spinner page')).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
    cleanup();
    ctx = context(['e1'], { state: { status: 'error' }, eb3List: [] });
    render(<PortalShell><p>error page</p></PortalShell>);
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('adds Overview and Case Details navigation for an EB-3 client and marks the current page', () => {
    ctx = context(['e1']);
    render(<PortalShell><p>page</p></PortalShell>);
    const overview = screen.getByRole('link', { name: 'Overview' });
    const caseDetails = screen.getByRole('link', { name: 'Case Details' });
    expect(overview.getAttribute('href')).toBe('/en/portal');
    expect(caseDetails.getAttribute('href')).toBe('/en/portal/case');
    expect(overview.getAttribute('aria-current')).toBe('page');
    expect(caseDetails.getAttribute('aria-current')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('marks Case Details as current on its page', () => {
    path = '/en/portal/case';
    ctx = context(['e1']);
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.getByRole('link', { name: 'Case Details' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBeNull();
  });

  it('lets a client with two cases pick one', () => {
    const selectCase = vi.fn();
    ctx = context(['e1', 'e2'], { selectCase });
    render(<PortalShell><p>page</p></PortalShell>);
    const picker = screen.getByRole('combobox', { name: 'Case' }) as HTMLSelectElement;
    expect(picker.options).toHaveLength(2);
    expect(picker.options[0].textContent).toContain('Employer e1');
    fireEvent.change(picker, { target: { value: 'e2' } });
    expect(selectCase).toHaveBeenCalledWith('e2');
  });
});
```

- [ ] **Step 3: Run to verify failure**

Run: `cd apps/website && pnpm vitest run src/components/portal/PortalDataProvider.test.tsx src/components/portal/PortalShell.test.tsx`
Expected: FAIL (modules not found).

- [ ] **Step 4: Implement fetch, provider, badge, spinner, shell**

Create `apps/website/src/lib/portal/fetch.ts`:

```ts
import { supabase } from '@/lib/supabase';
import { parsePortalData, type PortalData } from './types';

export type PortalState =
  | { status: 'loading' }
  | { status: 'ready'; data: PortalData; notice: 'ambiguous' | null }
  | { status: 'error' };

/** Links a Google sign-in to its client first (never blocks the page), then reads the file. */
export async function fetchPortal(): Promise<PortalState> {
  const link = await supabase.rpc('portal_link_by_google');
  const res = await supabase.rpc('portal_my_services');
  if (res.error) {
    console.error('portal_my_services failed', res.error);
    return { status: 'error' };
  }
  return { status: 'ready', data: parsePortalData(res.data), notice: link.data === 'ambiguous' ? 'ambiguous' : null };
}
```

Create `apps/website/src/components/portal/PortalDataProvider.tsx`:

```tsx
'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { fetchPortal, type PortalState } from '@/lib/portal/fetch';
import type { PortalEb3 } from '@/lib/portal/types';

export interface PortalContextValue {
  state: PortalState;
  retry: () => void;
  eb3List: PortalEb3[];
  selected: PortalEb3 | null;
  selectCase: (id: string) => void;
}

const PortalContext = createContext<PortalContextValue | null>(null);

/** One read of the portal for every page under it; the picked EB-3 case lives here, not in the URL. */
export function PortalDataProvider({ children, loader = fetchPortal }: { children: ReactNode; loader?: () => Promise<PortalState> }) {
  const { user } = useAuth();
  const [state, setState] = useState<PortalState>({ status: 'loading' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    loader().then((next) => {
      if (alive) setState(next);
    });
    return () => {
      alive = false;
    };
  }, [user, loader, attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const eb3List = useMemo(() => (state.status === 'ready' ? state.data.eb3 : []), [state]);
  const selected = eb3List.find((e) => e.id === selectedId) ?? eb3List[0] ?? null;
  const value = useMemo<PortalContextValue>(
    () => ({ state, retry, eb3List, selected, selectCase: setSelectedId }),
    [state, retry, eb3List, selected],
  );
  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortalData(): PortalContextValue {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortalData must be used inside PortalDataProvider');
  return ctx;
}
```

Create `apps/website/src/components/portal/StatusBadge.tsx`:

```tsx
import type { MilestoneStatus } from '@/lib/portal/types';

const TONES: Record<MilestoneStatus, string> = {
  completed: 'bg-green-50 text-green-700',
  current: 'bg-teal-light text-primary',
  upcoming: 'bg-muted text-muted-foreground',
  waiting_government: 'bg-sky-50 text-sky-700',
  action_required: 'bg-amber-50 text-amber-800',
  on_hold: 'bg-slate-100 text-slate-600',
  not_applicable: 'bg-muted text-muted-foreground',
};

/** One badge style for every status in the portal. */
export function StatusBadge({ status, label }: { status: MilestoneStatus; label: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[status]}`}>{label}</span>;
}
```

Create `apps/website/src/components/portal/PortalSpinner.tsx`:

```tsx
export function PortalSpinner() {
  return (
    <div role="status" aria-label="Loading" className="flex min-h-[40vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
    </div>
  );
}
```

Create `apps/website/src/components/portal/PortalShell.tsx`:

```tsx
'use client';

import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { PORTAL_COPY, toPortalLocale } from '@/lib/portal/copy';
import { usePortalData } from './PortalDataProvider';

/** Sidebar (desktop) / scrolling tabs (mobile) around the EB-3 pages. Anyone without an EB-3 case gets the bare page. */
export function PortalShell({ children }: { children: React.ReactNode }) {
  const { state, eb3List, selected, selectCase } = usePortalData();
  const params = useParams<{ locale: string }>();
  const pathname = usePathname();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const text = copy.eb3Portal;

  if (state.status !== 'ready' || eb3List.length === 0) return <>{children}</>;

  const base = `/${locale}/portal`;
  const items = [
    { href: base, label: text.navOverview, active: pathname === base },
    { href: `${base}/case`, label: text.navCase, active: pathname.startsWith(`${base}/case`) },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8 lg:px-8 lg:py-12">
      <aside className="mb-6 space-y-3 lg:mb-0">
        <nav aria-label={text.navLabel} className="flex gap-1 overflow-x-auto lg:flex-col">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${item.active ? 'bg-teal-light text-primary' : 'text-charcoal hover:bg-muted'}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        {eb3List.length > 1 && (
          <select
            aria-label={text.casePicker}
            value={selected?.id ?? ''}
            onChange={(e) => selectCase(e.target.value)}
            className="w-full rounded-lg border border-border bg-white px-2 py-1.5 text-sm text-charcoal"
          >
            {eb3List.map((c) => (
              <option key={c.id} value={c.id}>
                {[c.employer_name ?? c.job_title ?? 'EB-3', copy.eb3Stage[c.stage]].join(' · ')}
              </option>
            ))}
          </select>
        )}
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
```

- [ ] **Step 5: Move the route into a group and put the provider above it**

```bash
cd "apps/website/src/app/[locale]/portal"
mkdir -p "(main)"
git mv page.tsx "(main)/page.tsx"
```

Create `apps/website/src/app/[locale]/portal/(main)/layout.tsx`:

```tsx
import { PortalDataProvider } from "@/components/portal/PortalDataProvider";
import { PortalShell } from "@/components/portal/PortalShell";

// /portal and /portal/case read the file once and share it. /portal/claim lives
// outside this group on purpose: it must not touch the file before the invite is claimed.
export default function PortalMainLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalDataProvider>
      <PortalShell>{children}</PortalShell>
    </PortalDataProvider>
  );
}
```

Replace the contents of `apps/website/src/app/[locale]/portal/(main)/page.tsx` with (the Overview branch is added in Task 12):

```tsx
"use client";

import { useParams } from "next/navigation";
import { PortalView } from "@/components/portal/PortalView";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { toPortalLocale } from "@/lib/portal/copy";
import { EMPTY_PORTAL } from "@/lib/portal/types";

const CALENDLY_FALLBACK = "https://calendly.com/mannaonesolution";

export default function PortalPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const { state, retry } = usePortalData();

  if (state.status === "loading") return <PortalSpinner />;

  return (
    <PortalView
      data={state.status === "ready" ? state.data : EMPTY_PORTAL}
      locale={locale}
      calendlyUrl={process.env.NEXT_PUBLIC_CALENDLY_URL ?? CALENDLY_FALLBACK}
      notice={state.status === "ready" ? state.notice : null}
      error={state.status === "error"}
      onRetry={retry}
    />
  );
}
```

- [ ] **Step 6: Run to verify pass**

Run: `cd apps/website && pnpm vitest run src/components/portal src/lib/portal && pnpm type-check && pnpm lint`
Expected: PASS. If lint reports `react-hooks/set-state-in-effect` on the provider, the `setState` is inside a promise callback (allowed); if it still fires, add a one-line `// eslint-disable-next-line react-hooks/set-state-in-effect -- async result of an external read` with that reason.

- [ ] **Step 7: Commit**

```bash
git add apps/website/src
git commit -m "feat(website): portal data provider, EB-3 shell and navigation

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Overview page

**Files:**
- Create: `apps/website/src/components/portal/overview/Overview.tsx`, `ProgressCard.tsx`, `StatCards.tsx`, `NextActions.tsx`, `RecentActivity.tsx`, `ExploreServices.tsx`
- Modify: `apps/website/src/app/[locale]/portal/(main)/page.tsx`
- Test: `apps/website/src/components/portal/overview/Overview.test.tsx`

**Interfaces:**
- Consumes: `buildMilestones`, `phaseSummaries`, `currentPhaseIndex`, `progressCount`, `pendingActions`, `Milestone` (Task 8); `recentActivity` (Task 9); `formatDay` (model.ts); `ownedServices`, `suggestServices` (suggest.ts); `StatusBadge`, `PortalSpinner`, `usePortalData` (Task 11); `PORTAL_COPY` (Task 10).
- Produces: `Overview({ eb3: PortalEb3; data: PortalData; locale: PortalLocale; calendlyUrl: string })`.

- [ ] **Step 1: Write the failing test**

Create `apps/website/src/components/portal/overview/Overview.test.tsx`:

```tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { Overview } from './Overview';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL, type PortalData, type PortalEb3 } from '@/lib/portal/types';

afterEach(cleanup);

const dataFor = (eb3: PortalEb3, first = 'John'): PortalData => ({ ...EMPTY_PORTAL, clients: [{ id: 'c1', first_name: first }], eb3: [eb3] });
const view = (eb3: PortalEb3, data = dataFor(eb3), locale: 'en' | 'vi' = 'en') =>
  render(<Overview eb3={eb3} data={data} locale={locale} calendlyUrl="https://cal.example/x" />);

const full = eb3Case({
  stage: 'perm_filed', job_title: 'Restaurant Cook', employer_name: 'ABC Restaurant LLC', dependents_count: 3, updated_at: '2026-12-05T18:00:00Z',
  events: [{ kind: 'stage_change', from_stage: 'employer_match', to_stage: 'perm_filed', body: null, created_at: '2026-12-05T18:00:00Z' }],
  milestones: [{ stage: 'perm_filed', flag: 'action_required', completed_on: null, client_note: 'Please sign the ETA-9089', updated_at: '2026-12-04T00:00:00Z' }],
});

describe('Overview with a full case', () => {
  it('greets the client, shows the status badge and the last update', () => {
    view(full);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back, John');
    expect(screen.getByText("Here's an overview of your EB-3 application.")).toBeTruthy();
    expect(screen.getByText('Active Case')).toBeTruthy();
    expect(screen.getByText('Last updated: Dec 5, 2026')).toBeTruthy();
  });

  it('shows the phase, the milestone count and what the current stage means, without a percentage', () => {
    const { container } = view(full);
    const card = screen.getByRole('region', { name: 'EB-3 Application' });
    expect(within(card).getByText('Phase 1 of 3')).toBeTruthy();
    expect(within(card).getByText('3 of 14 milestones completed')).toBeTruthy();
    expect(within(card).getByText('The PERM labor certification application has been submitted to the Department of Labor.')).toBeTruthy();
    expect(within(card).getByText('Restaurant Cook · ABC Restaurant LLC')).toBeTruthy();
    expect(card.querySelector('[aria-current="step"]')?.textContent).toContain('Employer & PERM');
    expect(container.textContent).not.toMatch(/%/);
  });

  it('counts family and pending actions from the case', () => {
    view(full);
    const stats = screen.getByRole('region', { name: 'Key statistics' });
    expect(within(stats).getByText('Family Members').nextElementSibling?.textContent).toBe('4');
    expect(within(stats).getByText('Pending Actions').nextElementSibling?.textContent).toBe('1');
    expect(within(stats).getByText('Current Stage').nextElementSibling?.textContent).toBe('PERM filed');
    expect(within(stats).queryByText(/Documents/)).toBeNull();
  });

  it('lists the action required with a link to its milestone', () => {
    view(full);
    const next = screen.getByRole('region', { name: 'Action Required' });
    expect(within(next).getByText('PERM filed')).toBeTruthy();
    expect(within(next).getByText('Please sign the ETA-9089')).toBeTruthy();
    expect(within(next).getByRole('link', { name: 'View details' }).getAttribute('href')).toBe('/en/portal/case#milestone-perm_filed');
  });

  it('lists recent activity from visible history and milestone notes', () => {
    view(full);
    const activity = screen.getByRole('region', { name: 'Recent Activity' });
    expect(within(activity).getByText('Case status updated to PERM filed')).toBeTruthy();
    expect(within(activity).getByText('PERM filed: note from Manna')).toBeTruthy();
    expect(within(activity).getByText('Please sign the ETA-9089')).toBeTruthy();
  });

  it('keeps the other services below, three at most, with the booking links', () => {
    view(full);
    const more = screen.getByRole('region', { name: 'Explore Other Manna Services' });
    const cards = within(more).getAllByRole('article');
    expect(cards).toHaveLength(3);
    expect(within(cards[0]).getByRole('link', { name: 'Book' }).getAttribute('href')).toContain('https://cal.example/x?utm_source=portal');
    expect(within(cards[0]).getByRole('link', { name: 'Learn more' }).getAttribute('href')).toBe('/en/services/personal-documents');
  });
});

describe('Overview states', () => {
  it('renders a minimal case without null, undefined or NaN and without empty cards', () => {
    const minimal = eb3Case();
    const { container } = view(minimal, { ...EMPTY_PORTAL, eb3: [minimal] });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('EB-3 Application');
    expect(screen.queryByRole('region', { name: 'Action Required' })).toBeNull();
    expect(screen.getByText('No recent updates.')).toBeTruthy();
    const stats = screen.getByRole('region', { name: 'Key statistics' });
    expect(within(stats).getByText('Pending Actions').nextElementSibling?.textContent).toBe('0');
    expect(within(stats).getByText('Family Members').nextElementSibling?.textContent).toBe('1');
    expect(container.textContent).not.toMatch(/null|undefined|NaN/);
  });

  it('shows the on-hold banner and badge', () => {
    view(eb3Case({ stage: 'on_hold', events: [{ kind: 'stage_change', from_stage: 'contract', to_stage: 'on_hold', body: null, created_at: '2026-12-01T00:00:00Z' }] }));
    expect(screen.getByText('On Hold', { selector: 'header span' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Your case is on hold');
  });

  it('shows the waiting-for-priority-date banner without a current milestone', () => {
    view(eb3Case({ stage: 'waiting_pd' }));
    expect(screen.getByRole('status').textContent).toContain('Priority Date');
  });

  it('marks a finished case as completed', () => {
    view(eb3Case({ stage: 'entered_us' }));
    expect(screen.getByText('Completed', { selector: 'header span' })).toBeTruthy();
  });

  it('speaks Vietnamese', () => {
    view(full, dataFor(full, 'An'), 'vi');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Chào mừng trở lại, An');
    expect(screen.getByText('Phase 1/3')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/website && pnpm vitest run src/components/portal/overview/Overview.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement the sections**

Create `apps/website/src/components/portal/overview/ProgressCard.tsx`:

```tsx
import type { PortalCopy } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import { currentPhaseIndex, phaseSummaries, progressCount, type Milestone } from '@/lib/portal/milestones';
import type { PortalEb3 } from '@/lib/portal/types';

const STEP = {
  completed: 'bg-primary text-white',
  current: 'bg-primary text-white ring-4 ring-primary/20',
  upcoming: 'bg-muted text-muted-foreground',
} as const;

export function ProgressCard({ eb3, milestones, text, stageLabels }: { eb3: PortalEb3; milestones: Milestone[]; text: Eb3PortalCopy; stageLabels: PortalCopy['eb3Stage'] }) {
  const phases = phaseSummaries(milestones);
  const current = currentPhaseIndex(milestones);
  const { done, total } = progressCount(milestones);
  const banner =
    eb3.stage === 'on_hold' ? text.banner.onHold
    : eb3.stage === 'cancelled' ? text.banner.cancelled
    : eb3.stage === 'waiting_pd' ? text.banner.waitingPd
    : null;
  const subtitle = [eb3.job_title, eb3.employer_name].filter(Boolean).join(' · ');

  return (
    <section aria-label={text.eb3Application} className="rounded-2xl border border-border bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-charcoal">{text.eb3Application}</h2>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="sm:text-right">
          <p className="text-xs text-muted-foreground">{text.currentStage}</p>
          <p className="text-lg font-semibold text-primary">{stageLabels[eb3.stage]}</p>
          <p className="text-xs text-muted-foreground">{text.phaseOf(current + 1, phases.length)}</p>
        </div>
      </div>
      <ol className="mt-5 grid grid-cols-3 gap-2">
        {phases.map((phase) => (
          <li key={phase.key} aria-current={phase.index === current && phase.state !== 'completed' ? 'step' : undefined} className="flex flex-col items-center gap-1.5 text-center">
            <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold ${STEP[phase.state]}`}>
              {phase.state === 'completed' ? '✓' : phase.index + 1}
            </span>
            <span className="text-xs font-medium text-charcoal">{text.phase[phase.key]}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-muted-foreground">{text.milestonesDone(done, total)}</p>
      <p className="mt-2 text-sm text-charcoal">{text.stageText[eb3.stage]}</p>
      {banner && <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{banner}</p>}
    </section>
  );
}
```

Note for the test `card.querySelector('[aria-current="step"]')`: when the current phase is also all-completed, no step is marked; in the test case (`perm_filed`) phase 1 is current and not complete, so it is marked.

Create `apps/website/src/components/portal/overview/StatCards.tsx`:

```tsx
import type { PortalCopy } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { PortalEb3 } from '@/lib/portal/types';

/** Only numbers the database can back: the stage, the people on the case, the open actions. */
export function StatCards({ eb3, pending, text, stageLabels }: { eb3: PortalEb3; pending: number; text: Eb3PortalCopy; stageLabels: PortalCopy['eb3Stage'] }) {
  const stats = [
    { label: text.stats.stage, value: stageLabels[eb3.stage], warn: false },
    { label: text.stats.family, value: String(1 + eb3.dependents_count), warn: false },
    { label: text.stats.pending, value: String(pending), warn: pending > 0 },
  ];
  return (
    <section aria-label="Key statistics">
      <dl className="grid gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className={`rounded-2xl border p-4 ${s.warn ? 'border-amber-200 bg-amber-50/60' : 'border-border bg-white'}`}>
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="mt-1 text-lg font-semibold text-charcoal">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
```

Create `apps/website/src/components/portal/overview/NextActions.tsx`:

```tsx
import Link from 'next/link';
import type { PortalCopy } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { Milestone } from '@/lib/portal/milestones';

/** Renders nothing when Manna needs nothing from the client: no empty alert card. */
export function NextActions({ items, text, stageLabels, caseHref }: { items: Milestone[]; text: Eb3PortalCopy; stageLabels: PortalCopy['eb3Stage']; caseHref: string }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={text.next.title} className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.next.title}</h2>
      <ul className="mt-3 space-y-3">
        {items.map((m) => (
          <li key={m.stage} className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-charcoal">{stageLabels[m.stage]}</p>
              {m.clientNote && <p className="whitespace-pre-line text-sm text-muted-foreground">{m.clientNote}</p>}
            </div>
            <Link href={`${caseHref}#milestone-${m.stage}`} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90">
              {text.next.view}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
```

Create `apps/website/src/components/portal/overview/RecentActivity.tsx`:

```tsx
import type { PortalLocale } from '@/lib/portal/copy';
import type { ActivityItem } from '@/lib/portal/case-info';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import { formatDay } from '@/lib/portal/model';

export function RecentActivity({ items, text, locale }: { items: ActivityItem[]; text: Eb3PortalCopy; locale: PortalLocale }) {
  return (
    <section aria-label={text.activity.title} className="rounded-2xl border border-border bg-white p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.activity.title}</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{text.activity.empty}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((item) => (
            <li key={item.key} className="text-sm">
              <p className="text-xs text-muted-foreground">{formatDay(item.at, locale)}</p>
              <p className="font-medium text-charcoal">{item.title}</p>
              {item.description && <p className="whitespace-pre-line text-muted-foreground">{item.description}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
```

Create `apps/website/src/components/portal/overview/ExploreServices.tsx`:

```tsx
import Link from 'next/link';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import { ownedServices, suggestServices } from '@/lib/portal/suggest';
import type { PortalData } from '@/lib/portal/types';

/** The old "other services" column, smaller and below the case. Same links and booking URLs. */
export function ExploreServices({ data, copy, text, locale, calendlyUrl }: { data: PortalData; copy: PortalCopy; text: Eb3PortalCopy; locale: PortalLocale; calendlyUrl: string }) {
  const services = suggestServices(ownedServices(data));
  if (services.length === 0) return null;
  return (
    <section aria-label={text.explore} className="space-y-3">
      <h2 className="text-base font-semibold text-charcoal">{text.explore}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {services.map((key) => (
          <article key={key} className="flex flex-col rounded-2xl border border-border bg-white p-4">
            <p className="font-semibold text-charcoal">{copy.service[key].name}</p>
            {key === 'insurance' && <p className="text-xs font-medium text-amber-700">{copy.texasOnly}</p>}
            <p className="mt-1 flex-1 text-sm text-muted-foreground">{copy.service[key].line}</p>
            <div className="mt-3 flex gap-2">
              <Link href={`/${locale}/services/${key}`} className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-muted">{copy.learnMore}</Link>
              <a
                href={`${calendlyUrl}?utm_source=portal&utm_medium=suggestion&utm_campaign=${key}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-[#1e293b] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#0f172a]"
              >
                {copy.book}
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
```

Create `apps/website/src/components/portal/overview/Overview.tsx`:

```tsx
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { recentActivity } from '@/lib/portal/case-info';
import { buildMilestones, pendingActions, progressCount } from '@/lib/portal/milestones';
import { formatDay } from '@/lib/portal/model';
import type { MilestoneStatus, PortalData, PortalEb3 } from '@/lib/portal/types';
import { StatusBadge } from '@/components/portal/StatusBadge';
import { ExploreServices } from './ExploreServices';
import { NextActions } from './NextActions';
import { ProgressCard } from './ProgressCard';
import { RecentActivity } from './RecentActivity';
import { StatCards } from './StatCards';

export function Overview({ eb3, data, locale, calendlyUrl }: { eb3: PortalEb3; data: PortalData; locale: PortalLocale; calendlyUrl: string }) {
  const copy = PORTAL_COPY[locale];
  const text = copy.eb3Portal;
  const milestones = buildMilestones(eb3);
  const { done, total } = progressCount(milestones);
  const pending = pendingActions(milestones);
  const name = data.clients[0]?.first_name;
  const updated = formatDay(eb3.updated_at ?? eb3.stage_changed_at, locale);
  const badge: { status: MilestoneStatus; label: string } =
    eb3.stage === 'cancelled' ? { status: 'not_applicable', label: text.badge.cancelled }
    : eb3.stage === 'on_hold' ? { status: 'on_hold', label: text.badge.hold }
    : total > 0 && done === total ? { status: 'completed', label: text.badge.completed }
    : { status: 'current', label: text.badge.active };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-charcoal sm:text-3xl">{name ? text.welcome(name) : text.eb3Application}</h1>
          <StatusBadge status={badge.status} label={badge.label} />
        </div>
        <p className="text-muted-foreground">{text.intro}</p>
        {updated && <p className="text-xs text-muted-foreground">{text.lastUpdated(updated)}</p>}
      </header>
      <ProgressCard eb3={eb3} milestones={milestones} text={text} stageLabels={copy.eb3Stage} />
      <StatCards eb3={eb3} pending={pending.length} text={text} stageLabels={copy.eb3Stage} />
      <NextActions items={pending} text={text} stageLabels={copy.eb3Stage} caseHref={`/${locale}/portal/case`} />
      <RecentActivity items={recentActivity(eb3, text.activity, copy.eb3Stage)} text={text} locale={locale} />
      <ExploreServices data={data} copy={copy} text={text} locale={locale} calendlyUrl={calendlyUrl} />
    </div>
  );
}
```

Replace `(main)/page.tsx` with the Overview-aware version:

```tsx
"use client";

import { useParams } from "next/navigation";
import { Overview } from "@/components/portal/overview/Overview";
import { PortalView } from "@/components/portal/PortalView";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { toPortalLocale } from "@/lib/portal/copy";
import { EMPTY_PORTAL } from "@/lib/portal/types";

const CALENDLY_FALLBACK = "https://calendly.com/mannaonesolution";

export default function PortalPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const { state, retry, selected } = usePortalData();
  const calendlyUrl = process.env.NEXT_PUBLIC_CALENDLY_URL ?? CALENDLY_FALLBACK;

  if (state.status === "loading") return <PortalSpinner />;

  // EB-3 clients get the new Overview; everyone else keeps today's page until slice F.
  if (state.status === "ready" && selected) {
    return <Overview key={selected.id} eb3={selected} data={state.data} locale={locale} calendlyUrl={calendlyUrl} />;
  }

  return (
    <PortalView
      data={state.status === "ready" ? state.data : EMPTY_PORTAL}
      locale={locale}
      calendlyUrl={calendlyUrl}
      notice={state.status === "ready" ? state.notice : null}
      error={state.status === "error"}
      onRetry={retry}
    />
  );
}
```

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/website && pnpm vitest run src/components/portal src/lib/portal && pnpm type-check && pnpm lint`
Expected: PASS. If the `getByText('On Hold', { selector: 'header span' })` assertions are ambiguous (the badge is the only `span` inside `header` with that text), keep; otherwise scope with `within(container.querySelector('header')!)`.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src
git commit -m "feat(website): EB-3 Overview with progress, stats, actions and activity

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 13: Case Details page (Progress Tracker, Employment, Case Information)

**Files:**
- Create: `apps/website/src/components/portal/case/CaseDetails.tsx`, `MilestoneTimeline.tsx`, `CaseSummary.tsx`, `EmploymentPanel.tsx`, `CaseInfoPanel.tsx`
- Create: `apps/website/src/app/[locale]/portal/(main)/case/page.tsx`
- Test: `apps/website/src/components/portal/case/CaseDetails.test.tsx`

**Interfaces:**
- Consumes: `buildMilestones`, `phaseSummaries` (Task 8); `infoSections`, `employmentRows`, `priorityDate` (Task 9); `formatDay`; `StatusBadge`, `PortalSpinner`, `usePortalData` (Task 11); copy (Task 10).
- Produces: `CaseDetails({ eb3: PortalEb3; locale: PortalLocale })`.

- [ ] **Step 1: Write the failing test**

Create `apps/website/src/components/portal/case/CaseDetails.test.tsx`:

```tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { CaseDetails } from './CaseDetails';
import { eb3Case } from '@/lib/portal/test-fixtures';
import type { PortalEb3 } from '@/lib/portal/types';

afterEach(cleanup);

const view = (eb3: PortalEb3, locale: 'en' | 'vi' = 'en') => render(<CaseDetails eb3={eb3} locale={locale} />);

const full = eb3Case({
  stage: 'perm_filed', eta9089_filed_on: '2026-11-02', job_title: 'Restaurant Cook', employer_name: 'ABC Restaurant LLC',
  employer_city: 'Charlotte', employer_state: 'North Carolina', wage_amount: 15, wage_unit: 'hour', work_schedule: 'Full-time', hours_per_week: 40,
  job_description: 'Prepares and cooks meals.',
  events: [{ kind: 'stage_change', from_stage: 'contract', to_stage: 'employer_match', body: null, created_at: '2026-10-10T12:00:00Z' }],
  milestones: [{ stage: 'perm_filed', flag: 'waiting_government', completed_on: null, client_note: 'DOL is reviewing', updated_at: '2026-12-04T00:00:00Z' }],
});

describe('Progress Tracker', () => {
  it('is the first tab and lists three phases with the current one open', () => {
    view(full);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Case Details – EB-3');
    expect(screen.getByRole('tab', { name: 'Progress Tracker' }).getAttribute('aria-selected')).toBe('true');
    const phases = document.querySelectorAll('details');
    expect(phases).toHaveLength(3);
    expect(phases[0].hasAttribute('open')).toBe(true);
    expect(phases[1].hasAttribute('open')).toBe(false);
    expect(within(phases[0] as HTMLElement).getByText('Employer & PERM')).toBeTruthy();
    expect(within(phases[0] as HTMLElement).getByText('3 of 5 milestones completed')).toBeTruthy();
  });

  it('shows each milestone with status, date, description and Manna note', () => {
    view(full);
    const row = document.getElementById('milestone-perm_filed') as HTMLElement;
    expect(within(row).getByText('PERM filed')).toBeTruthy();
    expect(within(row).getByText('Waiting for Government')).toBeTruthy();
    expect(within(row).getByText('The PERM labor certification application has been submitted to the Department of Labor.')).toBeTruthy();
    expect(within(row).getByText('Note from Manna')).toBeTruthy();
    expect(within(row).getByText('DOL is reviewing')).toBeTruthy();
    const done = document.getElementById('milestone-contract') as HTMLElement;
    expect(within(done).getByText('Completed')).toBeTruthy();
    expect(within(done).getByText('Completed Oct 10, 2026')).toBeTruthy();
    const todo = document.getElementById('milestone-i140_filed') as HTMLElement;
    expect(within(todo).getByText('Not Started')).toBeTruthy();
  });

  it('shows the case summary with labels for what does not exist yet', () => {
    view(full);
    const summary = screen.getByRole('complementary', { name: 'Case Summary' });
    expect(within(summary).getByText('EB-3')).toBeTruthy();
    expect(within(summary).getByText('Nov 2, 2026')).toBeTruthy();
    expect(within(summary).getAllByText('Not Yet Assigned').length).toBe(2);
    expect(within(summary).getByText('Not Yet Filed')).toBeTruthy();
  });
});

describe('Employment', () => {
  it('shows the sponsoring employer and job, wage with its unit', () => {
    view(full);
    fireEvent.click(screen.getByRole('tab', { name: 'Employment' }));
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Employment Information')).toBeTruthy();
    expect(within(panel).getByText('Restaurant Cook')).toBeTruthy();
    expect(within(panel).getByText('ABC Restaurant LLC')).toBeTruthy();
    expect(within(panel).getByText('Charlotte, North Carolina')).toBeTruthy();
    expect(within(panel).getByText('$15.00 / hour')).toBeTruthy();
    expect(within(panel).getByText('Full-time · 40 hours/week')).toBeTruthy();
    expect(within(panel).getByText('View details')).toBeTruthy();
    expect(within(panel).getByText('Prepares and cooks meals.')).toBeTruthy();
  });

  it('says so when the employer is not known yet', () => {
    view(eb3Case());
    fireEvent.click(screen.getByRole('tab', { name: 'Employment' }));
    expect(screen.getByText('Your employer and job details are not available yet.')).toBeTruthy();
  });
});

describe('Case Information', () => {
  it('groups by agency and shows labels instead of blanks', () => {
    view(full);
    fireEvent.click(screen.getByRole('tab', { name: 'Case Information' }));
    const panel = screen.getByRole('tabpanel');
    // "Priority Date" is both a section title and a row label, so match the heading by role.
    for (const title of ['DOL / PERM', 'Priority Date']) expect(within(panel).getByRole('heading', { level: 3, name: title })).toBeTruthy();
    expect(within(panel).queryByText('NVC')).toBeNull();
    expect(within(panel).getByText('PERM Case Number').nextElementSibling?.textContent).toBe('Not Yet Assigned');
    expect(within(panel).getByText('ETA-9089 Filing Date').nextElementSibling?.textContent).toBe('Nov 2, 2026');
    expect(within(panel).getByText('Established by PERM filing date')).toBeTruthy();
  });

  it('shows Not Yet Established before PERM is filed', () => {
    view(eb3Case({ stage: 'contract' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Case Information' }));
    expect(screen.getByText('Priority Date', { selector: 'dt' }).nextElementSibling?.textContent).toBe('Not Yet Established');
  });
});

describe('a minimal case', () => {
  it('renders every tab without null, undefined or NaN', () => {
    const { container } = view(eb3Case());
    for (const name of ['Progress Tracker', 'Employment', 'Case Information']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(container.textContent).not.toMatch(/null|undefined|NaN/);
    }
  });

  it('speaks Vietnamese', () => {
    view(eb3Case({ stage: 'contract' }), 'vi');
    expect(screen.getByRole('tab', { name: 'Tiến độ' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Chi tiết hồ sơ – EB-3');
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/website && pnpm vitest run src/components/portal/case/CaseDetails.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

Create `apps/website/src/components/portal/case/MilestoneTimeline.tsx`:

```tsx
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import { phaseSummaries, type Milestone } from '@/lib/portal/milestones';
import { formatDay } from '@/lib/portal/model';
import { StatusBadge } from '@/components/portal/StatusBadge';

const ICON = {
  completed: 'bg-primary text-white',
  current: 'border-2 border-primary bg-white',
  upcoming: 'border border-border bg-muted',
} as const;

export function MilestoneTimeline({ milestones, text, stageLabels, locale }: { milestones: Milestone[]; text: Eb3PortalCopy; stageLabels: PortalCopy['eb3Stage']; locale: PortalLocale }) {
  return (
    <div className="space-y-3">
      {phaseSummaries(milestones).map((phase) => (
        <details key={phase.key} open={phase.state === 'current'} className="rounded-2xl border border-border bg-white">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-4">
            <span className="font-semibold text-charcoal">{text.phase[phase.key]}</span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              {text.milestonesDone(phase.done, phase.total)}
              <StatusBadge status={phase.state} label={text.status[phase.state]} />
            </span>
          </summary>
          <ol className="divide-y divide-border border-t border-border">
            {phase.milestones.map((m) => {
              const date = formatDay(m.completedOn, locale);
              return (
                <li key={m.stage} id={`milestone-${m.stage}`} aria-current={m.state === 'current' ? 'step' : undefined} className={`flex gap-3 p-4 ${m.state === 'current' ? 'bg-teal-light/40' : ''}`}>
                  <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${ICON[m.state]}`}>
                    {m.state === 'completed' && m.applicable ? '✓' : ''}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-charcoal">{stageLabels[m.stage]}</p>
                      <StatusBadge status={m.status} label={text.status[m.status]} />
                    </div>
                    {date && <p className="text-xs text-muted-foreground">{text.completedOn(date)}</p>}
                    <p className="text-sm text-muted-foreground">{text.stageText[m.stage]}</p>
                    {m.clientNote && (
                      <p className="whitespace-pre-line rounded-lg bg-muted px-3 py-2 text-sm text-charcoal">
                        <span className="block text-xs font-medium text-muted-foreground">{text.mannaNote}</span>
                        {m.clientNote}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </details>
      ))}
    </div>
  );
}
```

Create `apps/website/src/components/portal/case/CaseSummary.tsx`:

```tsx
import { priorityDate } from '@/lib/portal/case-info';
import type { PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import { formatDay } from '@/lib/portal/model';
import type { Placeholder, PortalEb3 } from '@/lib/portal/types';

export function CaseSummary({ eb3, text, locale }: { eb3: PortalEb3; text: Eb3PortalCopy; locale: PortalLocale }) {
  const rows: { label: string; value: string | null; placeholder: Placeholder }[] = [
    { label: text.summary.caseType, value: text.summary.caseTypeValue, placeholder: 'pending' },
    { label: text.summary.priorityDate, value: formatDay(priorityDate(eb3).date, locale), placeholder: 'notYetEstablished' },
    { label: text.summary.permCase, value: eb3.perm_case_number, placeholder: 'notYetAssigned' },
    { label: text.summary.i140, value: eb3.i140_receipt, placeholder: 'notYetFiled' },
    ...(eb3.path === 'vn_consular' ? [{ label: text.summary.nvc, value: eb3.nvc_case_number, placeholder: 'notYetAssigned' as const }] : []),
  ];
  return (
    <aside aria-label={text.summary.title} className="h-fit rounded-2xl border border-border bg-white p-5">
      <h2 className="text-base font-semibold text-charcoal">{text.summary.title}</h2>
      <dl className="mt-3 space-y-2 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className={r.value ? 'text-right text-charcoal' : 'text-right text-muted-foreground'}>{r.value ?? text.placeholder[r.placeholder]}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
```

Create `apps/website/src/components/portal/case/EmploymentPanel.tsx`:

```tsx
import { employmentRows } from '@/lib/portal/case-info';
import type { PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { PortalEb3 } from '@/lib/portal/types';

export function EmploymentPanel({ eb3, text, locale }: { eb3: PortalEb3; text: Eb3PortalCopy; locale: PortalLocale }) {
  const rows = employmentRows(eb3, locale, text.employment);
  return (
    <section aria-label={text.employment.title} className="rounded-2xl border border-border bg-white p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.employment.title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{text.employment.empty}</p>
      ) : (
        <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.id} className={r.id === 'description' ? 'sm:col-span-2' : undefined}>
              <dt className="text-xs text-muted-foreground">{text.employment.rows[r.id]}</dt>
              <dd className="text-charcoal">
                {r.id === 'description' ? (
                  <details>
                    <summary className="cursor-pointer font-medium text-primary">{text.employment.viewDetails}</summary>
                    <p className="mt-1 whitespace-pre-line">{r.value}</p>
                  </details>
                ) : (
                  r.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
```

Create `apps/website/src/components/portal/case/CaseInfoPanel.tsx`:

```tsx
import { infoSections } from '@/lib/portal/case-info';
import type { PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { PortalEb3 } from '@/lib/portal/types';

export function CaseInfoPanel({ eb3, text, locale }: { eb3: PortalEb3; text: Eb3PortalCopy; locale: PortalLocale }) {
  const sections = infoSections(eb3, locale, text.info.basisPerm);
  return (
    <section aria-label={text.info.title} className="space-y-3">
      <h2 className="text-lg font-semibold text-charcoal">{text.info.title}</h2>
      {sections.map((section) => (
        <div key={section.key} className="rounded-2xl border border-border bg-white p-5">
          <h3 className="text-sm font-semibold text-charcoal">{text.info.sections[section.key]}</h3>
          <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            {section.rows.map((row) => (
              <div key={row.id}>
                <dt className="text-xs text-muted-foreground">{text.info.rows[row.id]}</dt>
                <dd className={row.value ? 'text-charcoal' : 'text-muted-foreground'}>{row.value ?? text.placeholder[row.placeholder]}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  );
}
```

Create `apps/website/src/components/portal/case/CaseDetails.tsx`:

```tsx
'use client';

import { useState } from 'react';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { buildMilestones } from '@/lib/portal/milestones';
import type { PortalEb3 } from '@/lib/portal/types';
import { CaseInfoPanel } from './CaseInfoPanel';
import { CaseSummary } from './CaseSummary';
import { EmploymentPanel } from './EmploymentPanel';
import { MilestoneTimeline } from './MilestoneTimeline';

const TABS = ['progress', 'employment', 'info'] as const;
type Tab = (typeof TABS)[number];

export function CaseDetails({ eb3, locale }: { eb3: PortalEb3; locale: PortalLocale }) {
  const copy = PORTAL_COPY[locale];
  const text = copy.eb3Portal;
  const [tab, setTab] = useState<Tab>('progress');
  const milestones = buildMilestones(eb3);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-charcoal sm:text-3xl">{text.navCase} – EB-3</h1>
      <div role="tablist" aria-label={text.tabs.label} className="flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`case-tab-${key}`}
            aria-selected={tab === key}
            aria-controls={`case-panel-${key}`}
            onClick={() => setTab(key)}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-charcoal'}`}
          >
            {text.tabs[key]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`case-panel-${tab}`} aria-labelledby={`case-tab-${tab}`}>
        {tab === 'progress' && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <MilestoneTimeline milestones={milestones} text={text} stageLabels={copy.eb3Stage} locale={locale} />
            <CaseSummary eb3={eb3} text={text} locale={locale} />
          </div>
        )}
        {tab === 'employment' && <EmploymentPanel eb3={eb3} text={text} locale={locale} />}
        {tab === 'info' && <CaseInfoPanel eb3={eb3} text={text} locale={locale} />}
      </div>
    </div>
  );
}
```

Create `apps/website/src/app/[locale]/portal/(main)/case/page.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { CaseDetails } from "@/components/portal/case/CaseDetails";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

export default function CasePage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry, selected } = usePortalData();

  if (state.status === "loading") return <PortalSpinner />;
  if (selected) return <CaseDetails key={selected.id} eb3={selected} locale={locale} />;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 text-center">
      {state.status === "error" ? (
        <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
          {copy.loadError}{" "}
          <button type="button" onClick={retry} className="font-semibold underline">{copy.retry}</button>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-white p-6">
          <p className="font-medium text-charcoal">{copy.eb3Portal.notFound}</p>
          <Link href={`/${locale}/portal`} className="mt-3 inline-block text-sm font-semibold text-primary">{copy.eb3Portal.back}</Link>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/website && pnpm vitest run src/components/portal src/lib/portal && pnpm type-check && pnpm lint`
Expected: PASS. Likely adjustments if a query is ambiguous: the summary's `getAllByText('Not Yet Assigned')` expects 2 (PERM case # and NVC case #) and `getByText('Not Yet Filed')` expects 1 (I-140 receipt); with `perm_filed` stage and vn path that is exactly right.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src
git commit -m "feat(website): Case Details with timeline, employment and case information

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 14: Whole-slice verification, ROADMAP, rollout

**Files:**
- Modify: `docs/ROADMAP.md`

- [ ] **Step 1: Run everything**

```bash
cd apps/internal_app && pnpm test && pnpm type-check && pnpm lint
cd ../website && pnpm test && pnpm type-check && pnpm lint
```
Expected: all green. Fix any failure at its source (never skip a test).

- [ ] **Step 2: Build both apps**

```bash
cd apps/website && pnpm build
cd ../internal_app && pnpm build
```
Expected: both build; the route list for the website includes `/[locale]/portal`, `/[locale]/portal/case`, `/[locale]/portal/claim`. If a local build needs env vars that are not set on this machine, say so and rely on `type-check` + `lint` + tests instead; do not invent values.

- [ ] **Step 3: Confirm the privacy invariants by search**

```bash
grep -rn "internal_note" apps/website/src | grep -v "\.test\." ; echo "exit: $?"
```
Expected: no matches (exit 1). The only places `internal_note` may appear are the internal app, the migration and tests.

- [ ] **Step 4: Update the ROADMAP**

In `docs/ROADMAP.md`, under the "Business Progress Tracker (Internal App + portal)" section after the "Lát 3" line, add:

```markdown
- [x] **Portal EB-3 lát A — CODE XONG 2026-12-06** (spec `specs/2026-12-06-eb3-portal-slice-a-design.md`, plan `plans/2026-12-06-eb3-portal-slice-a.md`, nhánh `claude/eb3-portal-slice-a`): portal khách có hồ sơ EB-3 giờ có thanh điều hướng + **Overview** (tiến độ 3 phase, số mốc, việc cần làm, hoạt động gần đây) + **Case Details** (timeline 14 mốc, thông tin việc làm, thông tin hồ sơ theo cơ quan); khách không có EB-3 vẫn thấy trang cũ. Internal app: 3 giai đoạn mới (DS-260, DQ, đã xếp lịch phỏng vấn; `consular_interview` = "đã phỏng vấn"), thẻ nhập Job / PERM / USCIS / NVC / Consular, mục **Milestones** (cờ trạng thái, ngày, ghi chú cho khách / nội bộ). Migration 026 (`eb3_milestones`, cột mới của `eb3_cases`, `portal_my_services()` mở rộng, chuyển giai đoạn hiện cho khách xem). Còn: lát B Documents, C Family, D Messages/Activity, E Profile, F tracking LLC/thuế. **Owner:** xem 📌 mục "Portal EB-3 lát A".
```

In the 📌 owner to-do list at the top add:

```markdown
- [ ] **Portal EB-3 lát A (2026-12-06):** (1) migration 026 đã chạy trên prod chưa (mình chạy bằng MCP, nếu bị từ chối thì chạy file trong SQL Editor); (2) sau deploy, đăng nhập Google bằng email khách thử trên `mannaos.com/vi/portal` → phải thấy thanh điều hướng và thẻ EB-3 của doe, john; (3) trong Internal App mở case EB-3 đó: đổi giai đoạn, nhập vài trường Job/PERM, đặt "Cần hành động" + ghi chú cho khách ở một mốc → tải lại portal phải thấy; ghi chú nội bộ không được hiện; (4) xem thử trên điện thoại.
```

- [ ] **Step 5: Commit the ROADMAP**

```bash
git add docs/ROADMAP.md
git commit -m "docs(roadmap): EB-3 portal slice A built, owner to-dos

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 6: Rollout (order matters)**

1. Migration 026 is already applied (Task 6) **before** the code is deployed.
2. Invoke `superpowers:finishing-a-development-branch`; merge `claude/eb3-portal-slice-a` to `main` and push (Vercel deploys both apps). Afterwards `git pull --ff-only` the root Obsidian folder if it is clean and on `main`.
3. After the deploy, with the owner signed in inside the Browser pane (their login, never typed by us), check on the test client: desktop width (sidebar), `resize_window` mobile (tabs, no horizontal overflow), both tabs of Case Details, Vietnamese and English. Confirm a non-EB-3 client still sees today's page and that booking links open Calendly.
4. In the internal app, change a stage and save a milestone note on the test case; reload the portal and confirm the client note shows and the internal note does not.
5. Update memory `portal-redesign-db-sync-internal-app` with "slice A shipped" and the merge commit.
