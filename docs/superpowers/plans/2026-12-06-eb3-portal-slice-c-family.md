# EB-3 Portal Slice C (Family) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** EB-3 clients see everyone on their case (self, spouse, children) with age, applicant category, Complete/Incomplete and passport-expiry badges, can open each person's details (passport shown as last 4 only) and can send a correction request; staff keep all of it in the internal app and answer the requests there.

**Architecture:** Migration 028 extends `clients` (principal) and `eb3_dependents` (dependents) and adds `eb3_family_change_requests`; clients reach data only through two SECURITY DEFINER RPCs (`portal_my_family`, `portal_request_family_change`). Pure rules (age, passport state, missing fields) live in one small `family.ts` per app with identical test cases. Internal app: client form gets 3 fields, the Dependents card gets the full person form plus a read-only principal row, a new "Family correction requests" card. Website: new `/portal/family` page fed by `PortalDataProvider`.

**Tech Stack:** Supabase Postgres (RLS, plpgsql), Next.js 16 (both apps), React 19, TypeScript, Jest (internal_app), Vitest + Testing Library (website), Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-06-eb3-portal-slice-c-family-design.md`

## Global Constraints

- Migrations live in `apps/internal_app/supabase/migrations/`; this one is `028_eb3_family.sql`. A statement that reads a table (policy subquery, FK) must come AFTER that table's CREATE (027 failed on prod for this).
- `authenticated` ≠ staff: staff access only via `public.is_staff_or_admin()` / `public.is_admin()`. New tables: `REVOKE ALL ... FROM anon, PUBLIC, authenticated` then grant only what policies use.
- SECURITY DEFINER functions: `SET search_path = ''`, `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon`, `GRANT EXECUTE ... TO authenticated`. Trigger functions: `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated`.
- Clients never receive `internal_note`, `created_by`, `resolved_by`, or a full passport number (`passport_last4 = right(passport_number, 4)` only).
- Passport number format everywhere: `^[A-Z0-9]{5,20}$` after normalising (upper-case, spaces and hyphens removed).
- Name parts on dependents: each 1–60 chars (so the derived `full_name` stays within its existing 200-char CHECK). Countries 1–80 chars. `client_note` ≤ 1000, `internal_note` ≤ 2000, request `message` 1–1000, `staff_reply` ≤ 1000.
- Applicant status keys: `included`, `follow_to_join`, `other` (principal is shown as `principal`, never stored).
- "Passport expiring" = expiry date is before today + 6 months; "expired" = before today. Age = whole years. No CSPA logic or wording anywhere.
- Monorepo isolation: internal_app tasks touch only `apps/internal_app/`; website tasks touch only `apps/website/`. No shared package.
- Commits: one logical change per commit, message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- internal_app lint baseline is 77 problems — do not add new ones. setState inside useEffect is a lint error in website.
- Copy: plain words, EN + VI for every portal string.

## Review Focus

1. Dependent saved with a blank middle name → `full_name` must not get a double space; principal with no middle name likewise in `person_label`.
2. Date of birth in the future or malformed → age shows "—", never a negative number or NaN.
3. Passport typed with spaces/lower case ("c 123 4567") → stored as `C1234567`; 4-char or 21-char numbers are refused with a readable message (not a raw DB error).
4. Client double-clicks Send in the correction dialog → only one request is created (button disabled while busy).
5. A dependent removed after a request → the request still shows the old name (`person_label`) in both apps, and the portal does not crash on a `dependent_id` it can no longer match.

Each line has its test in the owning task (Tasks 2/7, 2/7, 2/3, 10, 5/10).

## Files

**internal_app**
- Create `supabase/migrations/028_eb3_family.sql` — schema, triggers, policies, RPCs (Task 1)
- Create `__tests__/lib/eb3/migration-028.test.ts` (Task 1)
- Create `src/lib/eb3/family.ts` — pure rules (Task 2); test `__tests__/lib/eb3/family.test.ts`
- Modify `src/lib/eb3/types.ts`, `src/lib/eb3/validation.ts`, `src/lib/eb3/eb3-db.ts` — dependent fields (Task 3); tests in `__tests__/lib/eb3/validation.test.ts`, `__tests__/lib/eb3/eb3-db.test.ts`
- Modify `src/actions/clients.ts`, `src/components/clients/ClientForm.tsx` — passport/citizenship (Task 4); test `__tests__/components/clients/client-form-passport.test.tsx`
- Create `src/lib/eb3/family-db.ts`, `src/actions/eb3-family.ts` (Task 5); test `__tests__/lib/eb3/family-db.test.ts`
- Modify `src/components/eb3/Eb3Dependents.tsx`; create `src/components/eb3/Eb3FamilyRequests.tsx`; modify `src/app/(app)/eb3/[id]/page.tsx` (Task 6); tests `__tests__/components/eb3/sections.test.tsx`, `__tests__/components/eb3/family-requests.test.tsx`

**website** (all under `apps/website/src/`)
- Create `lib/portal/family.ts` — types, parser, rules (Task 7); test `lib/portal/family.test.ts`
- Modify `lib/portal/fetch.ts` (FamilyState, fetchFamily); create `lib/portal/family-request.ts` (Task 7); tests `lib/portal/fetch-family.test.ts`, `lib/portal/family-request.test.ts`
- Create `lib/portal/family-copy.ts`; modify `lib/portal/copy.ts` (Task 8); test `lib/portal/family-copy.test.ts`
- Modify `components/portal/PortalDataProvider.tsx`, `components/portal/PortalShell.tsx`, `components/portal/overview/StatCards.tsx`, `components/portal/overview/Overview.tsx`; create `app/[locale]/portal/(main)/family/page.tsx` (Task 9); tests in the existing `PortalDataProvider.test.tsx`, `PortalShell.test.tsx`, plus `app/[locale]/portal/(main)/family/page.test.tsx`
- Create `components/portal/family/FamilyCenter.tsx`, `FamilyBadges.tsx`, `CorrectionDialog.tsx` (Task 10); tests `FamilyCenter.test.tsx`, `CorrectionDialog.test.tsx`

**docs**
- Modify `docs/ROADMAP.md` (Task 11)

Task 6 of the rollout (apply 028 to prod) is **not** an implementer task: the controller does it after the owner says yes, right before merge/push.

---

### Task 1: Migration 028 + contract test

**Files:**
- Create: `apps/internal_app/supabase/migrations/028_eb3_family.sql`
- Test: `apps/internal_app/__tests__/lib/eb3/migration-028.test.ts`

**Interfaces:**
- Produces (DB): `clients.citizenship_country | passport_number | passport_expires_on`; `eb3_dependents.first_name | middle_name | last_name | country_of_birth | citizenship_country | passport_number | passport_expires_on | applicant_status | client_note | internal_note | client_updated_at` (`full_name` derived by trigger); table `eb3_family_change_requests(id, eb3_case_id, dependent_id, person_label, message, status 'open'|'resolved', staff_reply, created_by, created_at, resolved_at, resolved_by)`; event kind `family_update`; RPCs `portal_my_family() → jsonb`, `portal_request_family_change(p_eb3_case_id uuid, p_dependent_id uuid, p_message text) → uuid`.
- JSON shape of `portal_my_family()` (array, newest case first):
  `{ eb3_case_id, stage, people: [{ id, relation, first_name, middle_name, last_name, date_of_birth, country_of_birth, citizenship_country, passport_last4, passport_expires_on, applicant_status, client_note, client_updated_at }], requests: [{ id, dependent_id, person_label, message, status, staff_reply, created_at, resolved_at }] }`

- [ ] **Step 1: Write the failing contract test**

```ts
// apps/internal_app/__tests__/lib/eb3/migration-028.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/028_eb3_family.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}
const policiesOn = (table: string) => (sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []).filter((p) => p.includes(` ON ${table}`))

describe('migration 028 family', () => {
  it('creates the requests table before anything reads it', () => {
    const created = sql.indexOf('CREATE TABLE public.eb3_family_change_requests')
    expect(created).toBeGreaterThan(-1)
    expect(sql.search(/(FROM|INTO|ON) public\.eb3_family_change_requests\b/)).toBeGreaterThan(created)
  })

  it('locks the requests table down and gives clients no INSERT', () => {
    expect(sql).toContain('ALTER TABLE public.eb3_family_change_requests ENABLE ROW LEVEL SECURITY;')
    expect(sql).toContain('REVOKE ALL ON TABLE public.eb3_family_change_requests FROM anon, PUBLIC, authenticated;')
    expect(sql).toContain('GRANT SELECT, UPDATE, DELETE ON TABLE public.eb3_family_change_requests TO authenticated;')
    expect(sql).not.toMatch(/GRANT[^;]*INSERT[^;]*eb3_family_change_requests/)
  })

  it('gives every policy on the requests table to staff or admin only', () => {
    const policies = policiesOn('public.eb3_family_change_requests')
    expect(policies).toHaveLength(3)
    for (const p of policies) expect(p).toMatch(/public\.is_(staff_or_admin|admin)\(\)/)
    expect(policies.find((p) => p.includes('FOR DELETE'))).toContain('public.is_admin()')
  })

  it('hardens every function', () => {
    for (const name of ['portal_my_family', 'portal_request_family_change']) {
      expect(sql).toMatch(new RegExp(`FUNCTION public\\.${name}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER SET search_path = ''`))
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon;`))
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO authenticated;`))
    }
    for (const name of ['eb3_dependents_touch', 'eb3_family_change_requests_touch']) {
      expect(sql).toContain(`REVOKE EXECUTE ON FUNCTION public.${name}() FROM PUBLIC, anon, authenticated;`)
    }
  })

  it('never hands a client the internal note or a full passport number', () => {
    const body = fnBody('portal_my_family')
    expect(body).not.toContain('internal_note')
    expect(body).not.toContain('created_by')
    expect(body).not.toContain('resolved_by')
    expect(body.replace(/right\((c|d)\.passport_number, 4\)/g, '')).not.toContain('passport_number')
    expect(body).not.toMatch(/\bssn\b|a_number|address|notes/)
  })

  it('checks ownership, cancelled cases and the open-request cap in the request RPC', () => {
    const body = fnBody('portal_request_family_change')
    expect(body).toContain('c.user_id = auth.uid()')
    expect(body).toContain("x.stage <> 'cancelled'")
    expect(body).toContain('>= 20')
    expect(body).toContain("'family_update'")
  })

  it('adds family_update as a staff-only event kind and keeps document_update', () => {
    expect(sql).toContain("'document_update', 'family_update'")
    expect(sql).toMatch(/kind = 'family_update'[\s\S]*?NOT client_visible\)/)
  })

  it('derives full_name and keeps name parts short enough for its 200-char check', () => {
    expect(fnBody('eb3_dependents_touch')).toContain("NEW.full_name := concat_ws(' ', NEW.first_name, NEW.middle_name, NEW.last_name)")
    expect(sql).toMatch(/first_name[\s\S]*?BETWEEN 1 AND 60/)
  })

  it('validates passport numbers in both tables', () => {
    expect(sql.match(/passport_number ~ '\^\[A-Z0-9\]\{5,20\}\$'/g)).toHaveLength(2)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/migration-028.test.ts`
Expected: FAIL — `ENOENT ... 028_eb3_family.sql`.

- [ ] **Step 3: Write the migration**

```sql
-- 028_eb3_family.sql
--
-- EB-3 client portal, slice C: Family.
-- Spec: docs/superpowers/specs/2026-12-06-eb3-portal-slice-c-family-design.md
--
--   1. clients: citizenship + passport for the principal applicant
--   2. eb3_dependents: name parts, identity, passport, applicant status, notes
--   3. eb3_family_change_requests (client correction requests)
--   4. eb3_events: staff-only kind family_update
--   5. client RPCs: portal_my_family, portal_request_family_change
--
-- Clients reach the data through the RPCs alone. No RPC returns internal_note
-- or a full passport number (last 4 characters only).

BEGIN;

-- ── 1. principal applicant ───────────────────────────────────────────────
ALTER TABLE public.clients
  ADD COLUMN citizenship_country text CHECK (citizenship_country IS NULL OR char_length(btrim(citizenship_country)) BETWEEN 1 AND 80),
  ADD COLUMN passport_number     text CHECK (passport_number IS NULL OR passport_number ~ '^[A-Z0-9]{5,20}$'),
  ADD COLUMN passport_expires_on date;

-- ── 2. dependents ────────────────────────────────────────────────────────
ALTER TABLE public.eb3_dependents
  ADD COLUMN first_name          text,
  ADD COLUMN middle_name         text CHECK (middle_name IS NULL OR char_length(btrim(middle_name)) BETWEEN 1 AND 60),
  ADD COLUMN last_name           text,
  ADD COLUMN country_of_birth    text CHECK (country_of_birth IS NULL OR char_length(btrim(country_of_birth)) BETWEEN 1 AND 80),
  ADD COLUMN citizenship_country text CHECK (citizenship_country IS NULL OR char_length(btrim(citizenship_country)) BETWEEN 1 AND 80),
  ADD COLUMN passport_number     text CHECK (passport_number IS NULL OR passport_number ~ '^[A-Z0-9]{5,20}$'),
  ADD COLUMN passport_expires_on date,
  ADD COLUMN applicant_status    text NOT NULL DEFAULT 'included' CHECK (applicant_status IN ('included', 'follow_to_join', 'other')),
  ADD COLUMN client_note         text CHECK (client_note IS NULL OR char_length(client_note) <= 1000),
  ADD COLUMN internal_note       text CHECK (internal_note IS NULL OR char_length(internal_note) <= 2000),
  ADD COLUMN client_updated_at   timestamptz NOT NULL DEFAULT now();

-- Backfill: everything before the last space is the first name, the last word
-- is the last name (one word: both get it). Staff can fix names afterwards.
UPDATE public.eb3_dependents
   SET first_name = left(CASE WHEN btrim(full_name) ~ '\s' THEN btrim(regexp_replace(btrim(full_name), '\s+\S+$', '')) ELSE btrim(full_name) END, 60),
       last_name  = left(CASE WHEN btrim(full_name) ~ '\s' THEN substring(btrim(full_name) FROM '(\S+)$') ELSE btrim(full_name) END, 60);

ALTER TABLE public.eb3_dependents
  ALTER COLUMN first_name SET NOT NULL,
  ALTER COLUMN last_name SET NOT NULL,
  ADD CONSTRAINT eb3_dependents_first_name_len CHECK (char_length(btrim(first_name)) BETWEEN 1 AND 60),
  ADD CONSTRAINT eb3_dependents_last_name_len CHECK (char_length(btrim(last_name)) BETWEEN 1 AND 60);

-- full_name is derived (search, slice B and the case page still read it).
-- client_updated_at moves only when something the client sees changes.
CREATE FUNCTION public.eb3_dependents_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.first_name := btrim(NEW.first_name);
  NEW.middle_name := nullif(btrim(NEW.middle_name), '');
  NEW.last_name := btrim(NEW.last_name);
  NEW.full_name := concat_ws(' ', NEW.first_name, NEW.middle_name, NEW.last_name);
  IF TG_OP = 'INSERT' THEN
    NEW.client_updated_at := now();
  ELSIF NEW.first_name IS DISTINCT FROM OLD.first_name
     OR NEW.middle_name IS DISTINCT FROM OLD.middle_name
     OR NEW.last_name IS DISTINCT FROM OLD.last_name
     OR NEW.relation IS DISTINCT FROM OLD.relation
     OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
     OR NEW.country_of_birth IS DISTINCT FROM OLD.country_of_birth
     OR NEW.citizenship_country IS DISTINCT FROM OLD.citizenship_country
     OR NEW.passport_number IS DISTINCT FROM OLD.passport_number
     OR NEW.passport_expires_on IS DISTINCT FROM OLD.passport_expires_on
     OR NEW.applicant_status IS DISTINCT FROM OLD.applicant_status
     OR NEW.client_note IS DISTINCT FROM OLD.client_note THEN
    NEW.client_updated_at := now();
  ELSE
    NEW.client_updated_at := OLD.client_updated_at;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_dependents_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_dependents_touch
  BEFORE INSERT OR UPDATE ON public.eb3_dependents
  FOR EACH ROW EXECUTE FUNCTION public.eb3_dependents_touch();

-- ── 3. correction requests ───────────────────────────────────────────────
CREATE TABLE public.eb3_family_change_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id   uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  dependent_id  uuid REFERENCES public.eb3_dependents(id) ON DELETE SET NULL,
  person_label  text NOT NULL CHECK (char_length(btrim(person_label)) BETWEEN 1 AND 200),
  message       text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 1000),
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  staff_reply   text CHECK (staff_reply IS NULL OR char_length(staff_reply) <= 1000),
  created_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz,
  resolved_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX eb3_family_change_requests_case_idx ON public.eb3_family_change_requests (eb3_case_id, created_at DESC);
CREATE INDEX eb3_family_change_requests_dependent_idx ON public.eb3_family_change_requests (dependent_id);
CREATE INDEX eb3_family_change_requests_created_by_idx ON public.eb3_family_change_requests (created_by);
CREATE INDEX eb3_family_change_requests_resolved_by_idx ON public.eb3_family_change_requests (resolved_by);

CREATE FUNCTION public.eb3_family_change_requests_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.dependent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.eb3_dependents d WHERE d.id = NEW.dependent_id AND d.eb3_case_id = NEW.eb3_case_id
  ) AND (TG_OP = 'INSERT' OR NEW.dependent_id IS DISTINCT FROM OLD.dependent_id) THEN
    RAISE EXCEPTION 'That person is not on this case.' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
  END IF;
  IF NEW.status = 'resolved' AND (TG_OP = 'INSERT' OR OLD.status <> 'resolved') THEN
    NEW.resolved_at := now();
    NEW.resolved_by := auth.uid();
  ELSIF NEW.status = 'open' THEN
    NEW.resolved_at := NULL;
    NEW.resolved_by := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_family_change_requests_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_family_change_requests_touch
  BEFORE INSERT OR UPDATE ON public.eb3_family_change_requests
  FOR EACH ROW EXECUTE FUNCTION public.eb3_family_change_requests_touch();

ALTER TABLE public.eb3_family_change_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eb3_family_change_requests FROM anon, PUBLIC, authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.eb3_family_change_requests TO authenticated;

CREATE POLICY "eb3_family_change_requests staff read" ON public.eb3_family_change_requests
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_family_change_requests staff update" ON public.eb3_family_change_requests
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_family_change_requests admin delete" ON public.eb3_family_change_requests
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 4. events ────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_kind_check;
ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_shape;
ALTER TABLE public.eb3_events
  ADD CONSTRAINT eb3_events_kind_check CHECK (kind IN ('stage_change', 'note', 'milestone_update', 'document_update', 'family_update')),
  ADD CONSTRAINT eb3_events_shape CHECK (
    (kind = 'stage_change' AND to_stage IS NOT NULL AND body IS NULL AND milestone_stage IS NULL AND document_request_id IS NULL)
    OR (kind = 'note' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND document_request_id IS NULL AND char_length(btrim(body)) > 0)
    OR (kind = 'milestone_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NOT NULL AND document_request_id IS NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
    OR (kind = 'document_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
    OR (kind = 'family_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND document_request_id IS NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
  );

-- ── 5. client RPCs ───────────────────────────────────────────────────────
CREATE FUNCTION public.portal_my_family()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'eb3_case_id', x.id,
           'stage', x.stage,
           'people',
             jsonb_build_array(jsonb_build_object(
               'id', NULL,
               'relation', 'principal',
               'first_name', c.first_name,
               'middle_name', c.middle_name,
               'last_name', c.last_name,
               'date_of_birth', c.date_of_birth,
               'country_of_birth', c.country_of_birth,
               'citizenship_country', c.citizenship_country,
               'passport_last4', right(c.passport_number, 4),
               'passport_expires_on', c.passport_expires_on,
               'applicant_status', 'principal',
               'client_note', NULL,
               'client_updated_at', NULL))
             || coalesce((
               SELECT jsonb_agg(jsonb_build_object(
                        'id', d.id,
                        'relation', d.relation,
                        'first_name', d.first_name,
                        'middle_name', d.middle_name,
                        'last_name', d.last_name,
                        'date_of_birth', d.date_of_birth,
                        'country_of_birth', d.country_of_birth,
                        'citizenship_country', d.citizenship_country,
                        'passport_last4', right(d.passport_number, 4),
                        'passport_expires_on', d.passport_expires_on,
                        'applicant_status', d.applicant_status,
                        'client_note', d.client_note,
                        'client_updated_at', d.client_updated_at)
                      ORDER BY CASE d.relation WHEN 'spouse' THEN 0 ELSE 1 END, d.date_of_birth ASC NULLS LAST, d.full_name)
                 FROM public.eb3_dependents d
                WHERE d.eb3_case_id = x.id), '[]'::jsonb),
           'requests', coalesce((
             SELECT jsonb_agg(jsonb_build_object(
                      'id', q.id,
                      'dependent_id', q.dependent_id,
                      'person_label', q.person_label,
                      'message', q.message,
                      'status', q.status,
                      'staff_reply', q.staff_reply,
                      'created_at', q.created_at,
                      'resolved_at', q.resolved_at)
                    ORDER BY q.created_at DESC)
               FROM (SELECT r.id, r.dependent_id, r.person_label, r.message, r.status, r.staff_reply, r.created_at, r.resolved_at
                       FROM public.eb3_family_change_requests r
                      WHERE r.eb3_case_id = x.id
                      ORDER BY r.created_at DESC
                      LIMIT 50) q), '[]'::jsonb))
         ORDER BY x.created_at DESC), '[]'::jsonb)
    FROM public.eb3_cases x
    JOIN public.clients c ON c.id = x.client_id
   WHERE c.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.portal_my_family() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_family() TO authenticated;

CREATE FUNCTION public.portal_request_family_change(p_eb3_case_id uuid, p_dependent_id uuid, p_message text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_message text := btrim(coalesce(p_message, ''));
  v_label   text;
  v_id      uuid;
BEGIN
  SELECT concat_ws(' ', c.first_name, nullif(btrim(c.middle_name), ''), c.last_name) INTO v_label
    FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
   WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid() AND x.stage <> 'cancelled';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  IF p_dependent_id IS NOT NULL THEN
    SELECT d.full_name INTO v_label
      FROM public.eb3_dependents d
     WHERE d.id = p_dependent_id AND d.eb3_case_id = p_eb3_case_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Unknown person.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF char_length(v_message) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'Write what should be corrected (1 to 1000 characters).' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.eb3_family_change_requests r
       WHERE r.eb3_case_id = p_eb3_case_id AND r.status = 'open') >= 20 THEN
    RAISE EXCEPTION 'Too many open requests on this case.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.eb3_family_change_requests (eb3_case_id, dependent_id, person_label, message, created_by)
  VALUES (p_eb3_case_id, p_dependent_id, coalesce(nullif(btrim(v_label), ''), 'Client'), v_message, auth.uid())
  RETURNING id INTO v_id;

  INSERT INTO public.eb3_events (eb3_case_id, kind, body, client_visible)
  VALUES (p_eb3_case_id, 'family_update', 'Client asked for a correction: ' || coalesce(nullif(btrim(v_label), ''), 'Client'), false);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_request_family_change(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_request_family_change(uuid, uuid, text) TO authenticated;

COMMIT;
```

- [ ] **Step 4: Run the contract test**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/migration-028.test.ts`
Expected: PASS (10 tests). Also run `npx jest __tests__/lib/eb3/migration-027.test.ts` — still PASS.

- [ ] **Step 5: Update the internal event kind type**

In `apps/internal_app/src/lib/eb3/types.ts` change
`kind: 'stage_change' | 'note' | 'milestone_update' | 'document_update'`
to
`kind: 'stage_change' | 'note' | 'milestone_update' | 'document_update' | 'family_update'`.
`Eb3Timeline` already renders `body` for every non-`stage_change` kind; check `grep -n "document_update" src/components/eb3/Eb3Timeline.tsx` — if a label map keyed by kind exists, add `family_update: 'Family'` next to `document_update`. Run `npx tsc --noEmit` → clean.

- [ ] **Step 6: Commit**

```bash
git add apps/internal_app/supabase/migrations/028_eb3_family.sql apps/internal_app/__tests__/lib/eb3/migration-028.test.ts apps/internal_app/src/lib/eb3/types.ts apps/internal_app/src/components/eb3/Eb3Timeline.tsx
git commit -m "feat(internal): migration 028 for EB-3 family details and correction requests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
(Leave `Eb3Timeline.tsx` out of `git add` if it did not change.)

---

### Task 2: Internal family rules (`family.ts`)

**Files:**
- Create: `apps/internal_app/src/lib/eb3/family.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/family.test.ts`

**Interfaces:**
- Produces:
  - `APPLICANT_STATUSES = ['included', 'follow_to_join', 'other'] as const`; `type ApplicantStatus`; `APPLICANT_STATUS_LABELS: Record<ApplicantStatus | 'principal', string>`
  - `interface FamilyFacts { first_name: string | null; last_name: string | null; date_of_birth: string | null; citizenship_country: string | null; passport_number: string | null; passport_expires_on: string | null }`
  - `type MissingField = 'first_name' | 'last_name' | 'date_of_birth' | 'citizenship_country' | 'passport_number' | 'passport_expires_on'`; `MISSING_LABELS: Record<MissingField, string>`
  - `ageOn(dob: string | null, today: string): number | null`
  - `type PassportState = 'ok' | 'expiring' | 'expired' | 'missing'`; `passportState(expiresOn: string | null, today: string): PassportState`
  - `missingFields(p: FamilyFacts, today: string): MissingField[]`; `isComplete(p: FamilyFacts, today: string): boolean`
  - `PASSPORT_RE = /^[A-Z0-9]{5,20}$/`; `normalizePassportNumber(raw: string): string`
  - Dates are ISO `YYYY-MM-DD` strings; `today` comes from `todayInTexas(new Date())` (`@/lib/tasks/dates`).

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/eb3/family.test.ts
import { ageOn, isComplete, missingFields, normalizePassportNumber, passportState, PASSPORT_RE, type FamilyFacts } from '@/lib/eb3/family'

const TODAY = '2026-12-06'
const full: FamilyFacts = {
  first_name: 'Lan', last_name: 'Nguyen', date_of_birth: '1988-03-10',
  citizenship_country: 'Vietnam', passport_number: 'C1234567', passport_expires_on: '2030-01-01',
}

describe('ageOn', () => {
  it('counts whole years and waits for the birthday', () => {
    expect(ageOn('1988-03-10', TODAY)).toBe(38)
    expect(ageOn('1988-12-06', TODAY)).toBe(38)
    expect(ageOn('1988-12-07', TODAY)).toBe(37)
    expect(ageOn('2026-12-06', TODAY)).toBe(0)
  })
  it('returns null for a missing, malformed or future date', () => {
    expect(ageOn(null, TODAY)).toBeNull()
    expect(ageOn('1988-13-40', TODAY)).toBeNull()
    expect(ageOn('not a date', TODAY)).toBeNull()
    expect(ageOn('2027-01-01', TODAY)).toBeNull()
  })
  it('handles 29 February', () => {
    expect(ageOn('2012-02-29', '2026-02-28')).toBe(13)
    expect(ageOn('2012-02-29', '2026-03-01')).toBe(14)
  })
})

describe('passportState', () => {
  it('is missing without a date', () => expect(passportState(null, TODAY)).toBe('missing'))
  it('is expired before today', () => expect(passportState('2026-12-05', TODAY)).toBe('expired'))
  it('is expiring inside six months, ok from six months on', () => {
    expect(passportState('2026-12-06', TODAY)).toBe('expiring')
    expect(passportState('2027-06-05', TODAY)).toBe('expiring')
    expect(passportState('2027-06-06', TODAY)).toBe('ok')
  })
  it('clamps month ends (Aug 31 + 6 months = Feb 28)', () => {
    expect(passportState('2027-02-27', '2026-08-31')).toBe('expiring')
    expect(passportState('2027-02-28', '2026-08-31')).toBe('ok')
  })
})

describe('missingFields / isComplete', () => {
  it('is complete with everything and a valid passport', () => {
    expect(missingFields(full, TODAY)).toEqual([])
    expect(isComplete(full, TODAY)).toBe(true)
  })
  it('lists what is missing in a fixed order, blank strings count as missing', () => {
    expect(missingFields({ ...full, citizenship_country: ' ', passport_number: null, date_of_birth: null }, TODAY))
      .toEqual(['date_of_birth', 'citizenship_country', 'passport_number'])
  })
  it('treats an expired passport as a missing expiry date; an expiring one is still complete', () => {
    expect(missingFields({ ...full, passport_expires_on: '2026-01-01' }, TODAY)).toEqual(['passport_expires_on'])
    expect(isComplete({ ...full, passport_expires_on: '2027-01-01' }, TODAY)).toBe(true)
  })
})

describe('normalizePassportNumber', () => {
  it('upper-cases and removes spaces and hyphens', () => {
    expect(normalizePassportNumber(' c 123-4567 ')).toBe('C1234567')
    expect(PASSPORT_RE.test('C1234567')).toBe(true)
  })
  it('leaves bad lengths for the caller to refuse', () => {
    expect(PASSPORT_RE.test(normalizePassportNumber('C123'))).toBe(false)
    expect(PASSPORT_RE.test(normalizePassportNumber('A'.repeat(21)))).toBe(false)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/family.test.ts`
Expected: FAIL — cannot find module `@/lib/eb3/family`.

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/eb3/family.ts
// Pure family rules. The website keeps an identical copy (apps/website/src/lib/portal/family.ts)
// with the same test cases: the apps are isolated, so the rules are duplicated on purpose.

export const APPLICANT_STATUSES = ['included', 'follow_to_join', 'other'] as const
export type ApplicantStatus = (typeof APPLICANT_STATUSES)[number]
export const APPLICANT_STATUS_LABELS: Record<ApplicantStatus | 'principal', string> = {
  principal: 'Principal applicant',
  included: 'Included',
  follow_to_join: 'Follow-to-join',
  other: 'Other',
}

export interface FamilyFacts {
  first_name: string | null
  last_name: string | null
  date_of_birth: string | null
  citizenship_country: string | null
  passport_number: string | null
  passport_expires_on: string | null
}

export type MissingField = 'first_name' | 'last_name' | 'date_of_birth' | 'citizenship_country' | 'passport_number' | 'passport_expires_on'
export const MISSING_LABELS: Record<MissingField, string> = {
  first_name: 'first name',
  last_name: 'last name',
  date_of_birth: 'date of birth',
  citizenship_country: 'citizenship',
  passport_number: 'passport number',
  passport_expires_on: 'valid passport expiry date',
}

export type PassportState = 'ok' | 'expiring' | 'expired' | 'missing'

export const PASSPORT_RE = /^[A-Z0-9]{5,20}$/
export const normalizePassportNumber = (raw: string): string => raw.replace(/[\s-]+/g, '').toUpperCase()

type Ymd = { y: number; m: number; d: number }

function parseYmd(value: string | null): Ymd | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return { y, m, d }
}

const key = ({ y, m, d }: Ymd) => y * 10000 + m * 100 + d
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

function addMonths({ y, m, d }: Ymd, months: number): Ymd {
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return { y: ny, m: nm, d: Math.min(d, daysInMonth(ny, nm)) }
}

/** Whole years on `today`; null for a missing, malformed or future date of birth. */
export function ageOn(dob: string | null, today: string): number | null {
  const birth = parseYmd(dob)
  const now = parseYmd(today)
  if (!birth || !now || key(birth) > key(now)) return null
  let age = now.y - birth.y
  if (now.m * 100 + now.d < birth.m * 100 + birth.d) age -= 1
  return age
}

export function passportState(expiresOn: string | null, today: string): PassportState {
  const expires = parseYmd(expiresOn)
  const now = parseYmd(today)
  if (!expires || !now) return 'missing'
  if (key(expires) < key(now)) return 'expired'
  if (key(expires) < key(addMonths(now, 6))) return 'expiring'
  return 'ok'
}

const blank = (v: string | null) => v === null || v.trim() === ''

export function missingFields(p: FamilyFacts, today: string): MissingField[] {
  const missing: MissingField[] = []
  if (blank(p.first_name)) missing.push('first_name')
  if (blank(p.last_name)) missing.push('last_name')
  if (parseYmd(p.date_of_birth) === null) missing.push('date_of_birth')
  if (blank(p.citizenship_country)) missing.push('citizenship_country')
  if (blank(p.passport_number)) missing.push('passport_number')
  const state = passportState(p.passport_expires_on, today)
  if (state === 'missing' || state === 'expired') missing.push('passport_expires_on')
  return missing
}

export const isComplete = (p: FamilyFacts, today: string): boolean => missingFields(p, today).length === 0
```

- [ ] **Step 4: Run tests**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/family.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/eb3/family.ts apps/internal_app/__tests__/lib/eb3/family.test.ts
git commit -m "feat(internal): family rules for age, passport expiry and missing details

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Dependent fields in parse, types and data layer

**Files:**
- Modify: `apps/internal_app/src/lib/eb3/validation.ts` (`DependentInput`, `parseDependent`, around lines 23–27 and 187–195)
- Modify: `apps/internal_app/src/lib/eb3/types.ts` (`Eb3Dependent`, lines 48–54)
- Modify: `apps/internal_app/src/lib/eb3/eb3-db.ts` (select at line 90, map/sort at 113–117, `dependentRow` at 267–271)
- Modify tests: `apps/internal_app/__tests__/lib/eb3/validation.test.ts` (`describe('parseDependent')`), `apps/internal_app/__tests__/lib/eb3/eb3-db.test.ts`

**Interfaces:**
- Consumes: `APPLICANT_STATUSES`, `ApplicantStatus`, `PASSPORT_RE`, `normalizePassportNumber` from Task 2.
- Produces:
  ```ts
  export interface DependentInput {
    firstName: string; middleName: string | null; lastName: string
    relation: 'spouse' | 'child'; dateOfBirth: string | null
    countryOfBirth: string | null; citizenshipCountry: string | null
    passportNumber: string | null; passportExpiresOn: string | null
    applicantStatus: ApplicantStatus; clientNote: string | null; internalNote: string | null
  }
  export interface Eb3Dependent {
    id: string; full_name: string; first_name: string; middle_name: string | null; last_name: string
    relation: 'spouse' | 'child'; date_of_birth: string | null; client_id: string | null
    country_of_birth: string | null; citizenship_country: string | null
    passport_number: string | null; passport_expires_on: string | null
    applicant_status: ApplicantStatus; client_note: string | null; internal_note: string | null
    client_updated_at: string
  }
  ```
  Form field names posted by the Dependents form (Task 6): `first_name, middle_name, last_name, relation, date_of_birth, country_of_birth, citizenship_country, passport_number, passport_expires_on, applicant_status, client_note, internal_note, dependent_id`.

- [ ] **Step 1: Replace the parseDependent tests**

In `__tests__/lib/eb3/validation.test.ts` replace the whole `describe('parseDependent', …)` block with:

```ts
describe('parseDependent', () => {
  const good = {
    first_name: ' Bao ', middle_name: '', last_name: 'Tran', relation: 'child', date_of_birth: '2015-06-01',
    country_of_birth: 'Vietnam', citizenship_country: 'Vietnam', passport_number: 'c 123-4567',
    passport_expires_on: '2030-01-01', applicant_status: 'included', client_note: '', internal_note: ' check DOB ',
  }

  it('parses a full person and normalises the passport number', () => {
    expect(parseDependent(form(good))).toEqual({
      ok: true,
      value: {
        firstName: 'Bao', middleName: null, lastName: 'Tran', relation: 'child', dateOfBirth: '2015-06-01',
        countryOfBirth: 'Vietnam', citizenshipCountry: 'Vietnam', passportNumber: 'C1234567',
        passportExpiresOn: '2030-01-01', applicantStatus: 'included', clientNote: null, internalNote: 'check DOB',
      },
    })
  })

  it('needs first and last name and a known relation and status', () => {
    expect(parseDependent(form({ ...good, first_name: ' ' }))).toEqual({ ok: false, error: 'Enter a first name.' })
    expect(parseDependent(form({ ...good, last_name: '' }))).toEqual({ ok: false, error: 'Enter a last name.' })
    expect(parseDependent(form({ ...good, relation: 'cousin' }))).toEqual({ ok: false, error: 'Choose spouse or child.' })
    expect(parseDependent(form({ ...good, applicant_status: 'maybe' }))).toEqual({ ok: false, error: 'Choose an applicant status.' })
  })

  it('defaults a missing applicant status to included', () => {
    const { applicant_status: _omit, ...rest } = good
    const result = parseDependent(form(rest))
    expect(result.ok && result.value.applicantStatus).toBe('included')
  })

  it('refuses long names, bad passports and bad dates with readable messages', () => {
    expect(parseDependent(form({ ...good, first_name: 'x'.repeat(61) }))).toEqual({ ok: false, error: 'First name is too long (at most 60 characters).' })
    expect(parseDependent(form({ ...good, passport_number: 'C12' }))).toEqual({ ok: false, error: 'Passport number must be 5 to 20 letters or digits.' })
    expect(parseDependent(form({ ...good, passport_expires_on: '2030-02-31' }))).toEqual({ ok: false, error: 'Passport expiry must be a real date.' })
    expect(parseDependent(form({ ...good, client_note: 'x'.repeat(1001) }))).toEqual({ ok: false, error: 'Note to client is too long (at most 1000 characters).' })
  })
})
```

- [ ] **Step 2: Add the data-layer test**

Append to `__tests__/lib/eb3/eb3-db.test.ts` (add `insertDependent, updateDependent` to its import from `@/lib/eb3/eb3-db`, and `import type { DependentInput } from '@/lib/eb3/validation'`):

```ts
describe('insertDependent / updateDependent', () => {
  const input: DependentInput = {
    firstName: 'Bao', middleName: null, lastName: 'Tran', relation: 'child', dateOfBirth: '2015-06-01',
    countryOfBirth: 'Vietnam', citizenshipCountry: 'Vietnam', passportNumber: 'C1234567',
    passportExpiresOn: '2030-01-01', applicantStatus: 'included', clientNote: null, internalNote: 'x',
  }
  const row = {
    first_name: 'Bao', middle_name: null, last_name: 'Tran', relation: 'child', date_of_birth: '2015-06-01',
    country_of_birth: 'Vietnam', citizenship_country: 'Vietnam', passport_number: 'C1234567',
    passport_expires_on: '2030-01-01', applicant_status: 'included', client_note: null, internal_note: 'x',
  }

  it('writes every field and never full_name (the trigger derives it)', async () => {
    const { client, ops } = fakeSupabase()
    expect(await insertDependent(client, ID, input)).toEqual({ ok: true, value: null })
    expect(ops[0].payload).toEqual({ eb3_case_id: ID, ...row })
  })

  it('updates the same fields', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: ID }] }))
    expect(await updateDependent(client, ID, input)).toEqual({ ok: true, value: null })
    expect(ops[0].payload).toEqual(row)
  })
})
```

Also, in the existing `findEb3Case` test(s) in that file, if a fixture lists `dependents: [...]` rows, add the new keys to the fixture so the mapping test passes (see Step 4 for the mapped shape).

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/validation.test.ts __tests__/lib/eb3/eb3-db.test.ts`
Expected: FAIL on the new parseDependent and insert/update cases.

- [ ] **Step 4: Implement**

`src/lib/eb3/validation.ts` — add import `import { APPLICANT_STATUSES, normalizePassportNumber, PASSPORT_RE, type ApplicantStatus } from './family'`, replace `DependentInput` with the interface above, and replace `parseDependent`:

```ts
function parseName(raw: string, label: string, required: boolean): Result<string | null> {
  const value = raw.trim()
  if (value === '') return required ? fail(`Enter a ${label.toLowerCase()}.`) : { ok: true, value: null }
  if (value.length > 60) return fail(`${label} is too long (at most 60 characters).`)
  return { ok: true, value }
}

export function parsePassportNumber(raw: string): Result<string | null> {
  const value = normalizePassportNumber(raw)
  if (value === '') return { ok: true, value: null }
  if (!PASSPORT_RE.test(value)) return fail('Passport number must be 5 to 20 letters or digits.')
  return { ok: true, value }
}

export function parseDependent(form: FieldReader): Result<DependentInput> {
  const firstName = parseName(text(form, 'first_name'), 'First name', true)
  if (!firstName.ok) return firstName
  const middleName = parseName(text(form, 'middle_name'), 'Middle name', false)
  if (!middleName.ok) return middleName
  const lastName = parseName(text(form, 'last_name'), 'Last name', true)
  if (!lastName.ok) return lastName
  const relation = text(form, 'relation')
  if (relation !== 'spouse' && relation !== 'child') return fail('Choose spouse or child.')
  const dateOfBirth = parseDate(text(form, 'date_of_birth'), 'Date of birth')
  if (!dateOfBirth.ok) return dateOfBirth
  const countryOfBirth = parseText(text(form, 'country_of_birth'), 'Country of birth', 80)
  if (!countryOfBirth.ok) return countryOfBirth
  const citizenshipCountry = parseText(text(form, 'citizenship_country'), 'Citizenship', 80)
  if (!citizenshipCountry.ok) return citizenshipCountry
  const passportNumber = parsePassportNumber(text(form, 'passport_number'))
  if (!passportNumber.ok) return passportNumber
  const passportExpiresOn = parseDate(text(form, 'passport_expires_on'), 'Passport expiry')
  if (!passportExpiresOn.ok) return passportExpiresOn
  const status = text(form, 'applicant_status') || 'included'
  if (!(APPLICANT_STATUSES as readonly string[]).includes(status)) return fail('Choose an applicant status.')
  const clientNote = parseText(text(form, 'client_note'), 'Note to client', 1000)
  if (!clientNote.ok) return clientNote
  const internalNote = parseText(text(form, 'internal_note'), 'Internal note', 2000)
  if (!internalNote.ok) return internalNote
  return {
    ok: true,
    value: {
      firstName: firstName.value as string,
      middleName: middleName.value,
      lastName: lastName.value as string,
      relation,
      dateOfBirth: dateOfBirth.value,
      countryOfBirth: countryOfBirth.value,
      citizenshipCountry: citizenshipCountry.value,
      passportNumber: passportNumber.value,
      passportExpiresOn: passportExpiresOn.value,
      applicantStatus: status as ApplicantStatus,
      clientNote: clientNote.value,
      internalNote: internalNote.value,
    },
  }
}
```

(Note: `Enter a ${label.toLowerCase()}.` gives "Enter a first name." / "Enter a last name." — matches the tests.)

`src/lib/eb3/types.ts` — add `import type { ApplicantStatus } from './family'` and replace `Eb3Dependent` with the interface above.

`src/lib/eb3/eb3-db.ts`:
- line 90 select becomes
  `'dependents:eb3_dependents(id, full_name, first_name, middle_name, last_name, relation, date_of_birth, client_id, country_of_birth, citizenship_country, passport_number, passport_expires_on, applicant_status, client_note, internal_note, client_updated_at), ' +`
- the map at line 113–117 becomes:
  ```ts
  const dependents = (((raw.dependents as Eb3Dependent[] | null) ?? []) as Eb3Dependent[])
    .map((d) => ({
      ...d,
      middle_name: d.middle_name ?? null,
      date_of_birth: d.date_of_birth ?? null,
      client_id: d.client_id ?? null,
      country_of_birth: d.country_of_birth ?? null,
      citizenship_country: d.citizenship_country ?? null,
      passport_number: d.passport_number ?? null,
      passport_expires_on: d.passport_expires_on ?? null,
      applicant_status: d.applicant_status ?? 'included',
      client_note: d.client_note ?? null,
      internal_note: d.internal_note ?? null,
    }))
    .sort((a, b) =>
      a.relation === b.relation ? a.full_name.localeCompare(b.full_name) : a.relation === 'spouse' ? -1 : 1
    )
  ```
- `dependentRow` becomes:
  ```ts
  const dependentRow = (d: DependentInput) => ({
    first_name: d.firstName,
    middle_name: d.middleName,
    last_name: d.lastName,
    relation: d.relation,
    date_of_birth: d.dateOfBirth,
    country_of_birth: d.countryOfBirth,
    citizenship_country: d.citizenshipCountry,
    passport_number: d.passportNumber,
    passport_expires_on: d.passportExpiresOn,
    applicant_status: d.applicantStatus,
    client_note: d.clientNote,
    internal_note: d.internalNote,
  })
  ```

- [ ] **Step 5: Run tests and types**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3 && npx tsc --noEmit`
Expected: PASS; tsc errors only in `Eb3Dependents.tsx` / its test fixtures if they build `Eb3Dependent` objects — fix fixtures by adding the new keys (`first_name`, `middle_name: null`, `last_name`, `country_of_birth: null`, `citizenship_country: null`, `passport_number: null`, `passport_expires_on: null`, `applicant_status: 'included'`, `client_note: null`, `internal_note: null`, `client_updated_at: '2026-12-01T00:00:00Z'`). Component behaviour changes come in Task 6; for now keep `Eb3Dependents.tsx` compiling (it posts `full_name`; leave it — Task 6 replaces the form).

- [ ] **Step 6: Commit**

```bash
git add apps/internal_app/src/lib/eb3/validation.ts apps/internal_app/src/lib/eb3/types.ts apps/internal_app/src/lib/eb3/eb3-db.ts apps/internal_app/__tests__/lib/eb3/validation.test.ts apps/internal_app/__tests__/lib/eb3/eb3-db.test.ts
git commit -m "feat(internal): dependents carry name parts, identity, passport and notes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
(Add any fixture files you had to touch.)

---

### Task 4: Principal citizenship and passport on the client form

**Files:**
- Modify: `apps/internal_app/src/actions/clients.ts` (`createClient_` payload ~line 64, `updateClient` payload ~line 119)
- Modify: `apps/internal_app/src/components/clients/ClientForm.tsx` (Personal Information section, after the Date of Birth / Country of Birth grid ~line 149)
- Test: `apps/internal_app/__tests__/components/clients/client-form-passport.test.tsx`

**Interfaces:**
- Consumes: `parsePassportNumber` (exported from `validation.ts` in Task 3).
- Produces: `clients.citizenship_country`, `clients.passport_number` (normalised), `clients.passport_expires_on` written on create and update. A new exported pure helper in `actions/clients.ts` is NOT allowed (`'use server'` files export only async functions) — put it in `src/lib/eb3/client-identity.ts`:
  `export function readClientIdentity(formData: FormData): { citizenship_country: string | null; passport_number: string | null; passport_expires_on: string | null }` — throws `Error('Passport number must be 5 to 20 letters or digits.')` on a bad number.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/internal_app/__tests__/components/clients/client-form-passport.test.tsx
import { render, screen } from '@testing-library/react'
import { ClientForm } from '@/components/clients/ClientForm'
import { readClientIdentity } from '@/lib/eb3/client-identity'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/actions/clients', () => ({ createClient_: jest.fn(), updateClient: jest.fn() }))

const fd = (values: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(values)) f.set(k, v)
  return f
}

describe('readClientIdentity', () => {
  it('normalises the passport and turns blanks into null', () => {
    expect(readClientIdentity(fd({ citizenship_country: ' Vietnam ', passport_number: 'c 123-4567', passport_expires_on: '2030-01-01' })))
      .toEqual({ citizenship_country: 'Vietnam', passport_number: 'C1234567', passport_expires_on: '2030-01-01' })
    expect(readClientIdentity(fd({ citizenship_country: '', passport_number: ' ', passport_expires_on: '' })))
      .toEqual({ citizenship_country: null, passport_number: null, passport_expires_on: null })
  })

  it('refuses a bad passport number with a readable message', () => {
    expect(() => readClientIdentity(fd({ passport_number: 'C12' }))).toThrow('Passport number must be 5 to 20 letters or digits.')
  })
})

describe('ClientForm passport fields', () => {
  it('shows citizenship, passport number and expiry with the portal hint', () => {
    render(<ClientForm defaultValues={{ citizenship_country: 'Vietnam', passport_number: 'C1234567', passport_expires_on: '2030-01-01' }} clientId="c1" />)
    expect((screen.getByLabelText('Citizenship') as HTMLInputElement).value).toBe('Vietnam')
    expect((screen.getByLabelText('Passport Number') as HTMLInputElement).value).toBe('C1234567')
    expect((screen.getByLabelText('Passport Expiry') as HTMLInputElement).value).toBe('2030-01-01')
    expect(screen.getByText('EB-3 clients see only the last 4 characters and the expiry date.')).toBeInTheDocument()
  })
})
```

The `Field` component's `<label>` is not linked to its input today. Link it: give `Field` an `id={name}` on the input and `htmlFor={name}` on the label (no visual change). This also makes the existing labels accessible.

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/components/clients/client-form-passport.test.tsx`
Expected: FAIL — module `@/lib/eb3/client-identity` not found.

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/eb3/client-identity.ts
import { parsePassportNumber } from './validation'

/** Principal applicant identity fields from the client form (shown to EB-3 clients as last 4 + expiry). */
export function readClientIdentity(formData: FormData): {
  citizenship_country: string | null
  passport_number: string | null
  passport_expires_on: string | null
} {
  const get = (name: string) => {
    const v = formData.get(name)
    return typeof v === 'string' ? v : ''
  }
  const passport = parsePassportNumber(get('passport_number'))
  if (!passport.ok) throw new Error(passport.error)
  const citizenship = get('citizenship_country').trim()
  const expires = get('passport_expires_on').trim()
  return {
    citizenship_country: citizenship === '' ? null : citizenship.slice(0, 80),
    passport_number: passport.value,
    passport_expires_on: expires === '' ? null : expires,
  }
}
```

In `src/actions/clients.ts` add `import { readClientIdentity } from '@/lib/eb3/client-identity'` and spread `...readClientIdentity(formData),` into both `payload` objects (right after `country_of_birth`). Because a thrown message is hidden by Next in production, also add client-side checks on the input (below).

In `ClientForm.tsx`, in the `Field` component add `id={name}` to `<input>` and `htmlFor={name}` to `<label>`; add an optional `pattern?: string` prop passed to the input. Then after the Date of Birth / Country of Birth grid insert:

```tsx
        <div className="grid grid-cols-3 gap-4 mb-4">
          <Field label="Citizenship" name="citizenship_country" defaultValue={d.citizenship_country} />
          <Field
            label="Passport Number"
            name="passport_number"
            defaultValue={d.passport_number}
            pattern="[A-Za-z0-9 \-]{5,30}"
            hint="EB-3 clients see only the last 4 characters and the expiry date."
          />
          <Field label="Passport Expiry" name="passport_expires_on" type="date" defaultValue={d.passport_expires_on} />
        </div>
```

- [ ] **Step 4: Run tests**

Run: `cd apps/internal_app && npx jest __tests__/components/clients && npx tsc --noEmit`
Expected: PASS, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/eb3/client-identity.ts apps/internal_app/src/actions/clients.ts apps/internal_app/src/components/clients/ClientForm.tsx apps/internal_app/__tests__/components/clients/client-form-passport.test.tsx
git commit -m "feat(internal): client form records citizenship and passport for the principal

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Family data layer and server actions

**Files:**
- Create: `apps/internal_app/src/lib/eb3/family-db.ts`
- Create: `apps/internal_app/src/actions/eb3-family.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/family-db.test.ts`

**Interfaces:**
- Consumes: `Db` type — use `import type { SupabaseClient } from '@supabase/supabase-js'; type Db = SupabaseClient` (same as `documents-db.ts`); `Result` from `@/lib/jobs/types`; `isUuid` from `@/lib/jobs/validation`.
- Produces:
  ```ts
  export interface Eb3Principal {
    id: string; first_name: string; middle_name: string | null; last_name: string
    date_of_birth: string | null; country_of_birth: string | null; citizenship_country: string | null
    passport_number: string | null; passport_expires_on: string | null
  }
  export interface FamilyChangeRequest {
    id: string; dependent_id: string | null; person_label: string; message: string
    status: 'open' | 'resolved'; staff_reply: string | null; created_at: string; resolved_at: string | null
  }
  export async function loadPrincipal(db: Db, clientId: string): Promise<Eb3Principal | null>
  export async function listChangeRequests(db: Db, caseId: string): Promise<FamilyChangeRequest[]>   // open first, then newest
  export async function setRequestStatus(db: Db, requestId: string, status: 'open' | 'resolved', reply: string | null): Promise<Result<null>>
  export async function deleteChangeRequest(db: Db, requestId: string): Promise<Result<null>>
  // actions/eb3-family.ts ('use server')
  export async function getEb3Family(caseId: string, clientId: string): Promise<{ principal: Eb3Principal | null; requests: FamilyChangeRequest[] }>
  export async function resolveFamilyRequest(caseId: string, requestId: string, formData: FormData): Promise<Result<null>>  // reads 'staff_reply'
  export async function reopenFamilyRequest(caseId: string, requestId: string): Promise<Result<null>>
  export async function removeFamilyRequest(caseId: string, requestId: string): Promise<Result<null>>
  ```

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/eb3/family-db.test.ts
import { deleteChangeRequest, listChangeRequests, loadPrincipal, setRequestStatus } from '@/lib/eb3/family-db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

const CASE = '11111111-1111-4111-8111-111111111111'
const CLIENT = '22222222-2222-4222-8222-222222222222'
const REQ = '44444444-4444-4444-8444-444444444444'

describe('loadPrincipal', () => {
  it('reads the identity columns of the case client', async () => {
    const row = {
      id: CLIENT, first_name: 'Lan', middle_name: null, last_name: 'Nguyen', date_of_birth: '1988-03-10',
      country_of_birth: 'Vietnam', citizenship_country: 'Vietnam', passport_number: 'C1234567', passport_expires_on: '2030-01-01',
    }
    const { client, ops } = fakeSupabase(() => ({ data: row }))
    expect(await loadPrincipal(client, CLIENT)).toEqual(row)
    expect(ops[0].table).toBe('clients')
    expect(has(ops[0], 'eq', 'id', CLIENT)).toBe(true)
  })

  it('returns null when the row is missing', async () => {
    const { client } = fakeSupabase(() => ({ data: null }))
    expect(await loadPrincipal(client, CLIENT)).toBeNull()
  })
})

describe('listChangeRequests', () => {
  it('puts open requests first, newest first within each group', async () => {
    const rows = [
      { id: 'a', dependent_id: null, person_label: 'Lan Nguyen', message: 'm1', status: 'resolved', staff_reply: 'Done', created_at: '2026-12-05T00:00:00Z', resolved_at: '2026-12-05T01:00:00Z' },
      { id: 'b', dependent_id: null, person_label: 'Lan Nguyen', message: 'm2', status: 'open', staff_reply: null, created_at: '2026-12-01T00:00:00Z', resolved_at: null },
      { id: 'c', dependent_id: 'd1', person_label: 'Bao Tran', message: 'm3', status: 'open', staff_reply: null, created_at: '2026-12-04T00:00:00Z', resolved_at: null },
    ]
    const { client, ops } = fakeSupabase(() => ({ data: rows }))
    expect((await listChangeRequests(client, CASE)).map((r) => r.id)).toEqual(['c', 'b', 'a'])
    expect(ops[0].table).toBe('eb3_family_change_requests')
    expect(has(ops[0], 'eq', 'eb3_case_id', CASE)).toBe(true)
  })

  it('keeps the old name of a removed person', async () => {
    const { client } = fakeSupabase(() => ({ data: [{ id: 'x', dependent_id: null, person_label: 'Old Name', message: 'm', status: 'open', staff_reply: null, created_at: '2026-12-01T00:00:00Z', resolved_at: null }] }))
    expect((await listChangeRequests(client, CASE))[0].person_label).toBe('Old Name')
  })
})

describe('setRequestStatus', () => {
  it('saves status and reply', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: REQ }] }))
    expect(await setRequestStatus(client, REQ, 'resolved', 'Fixed the date')).toEqual({ ok: true, value: null })
    expect(ops[0].payload).toEqual({ status: 'resolved', staff_reply: 'Fixed the date' })
    expect(has(ops[0], 'eq', 'id', REQ)).toBe(true)
  })

  it('reports a row it could not change', async () => {
    const { client } = fakeSupabase(() => ({ data: [] }))
    expect(await setRequestStatus(client, REQ, 'open', null)).toEqual({ ok: false, error: 'Request not found.' })
  })
})

describe('deleteChangeRequest', () => {
  it('explains that only an admin can delete', async () => {
    const { client } = fakeSupabase(() => ({ data: [] }))
    expect(await deleteChangeRequest(client, REQ)).toEqual({ ok: false, error: 'Only an admin can delete a request.' })
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/family-db.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/eb3/family-db.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'

type Db = SupabaseClient
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

export interface Eb3Principal {
  id: string
  first_name: string
  middle_name: string | null
  last_name: string
  date_of_birth: string | null
  country_of_birth: string | null
  citizenship_country: string | null
  passport_number: string | null
  passport_expires_on: string | null
}

export interface FamilyChangeRequest {
  id: string
  dependent_id: string | null
  person_label: string
  message: string
  status: 'open' | 'resolved'
  staff_reply: string | null
  created_at: string
  resolved_at: string | null
}

const PRINCIPAL_COLUMNS =
  'id, first_name, middle_name, last_name, date_of_birth, country_of_birth, citizenship_country, passport_number, passport_expires_on'
const REQUEST_COLUMNS = 'id, dependent_id, person_label, message, status, staff_reply, created_at, resolved_at'

export async function loadPrincipal(db: Db, clientId: string): Promise<Eb3Principal | null> {
  const { data, error } = await db.from('clients').select(PRINCIPAL_COLUMNS).eq('id', clientId).maybeSingle()
  if (error) throw error
  return (data as Eb3Principal | null) ?? null
}

export async function listChangeRequests(db: Db, caseId: string): Promise<FamilyChangeRequest[]> {
  const { data, error } = await db
    .from('eb3_family_change_requests')
    .select(REQUEST_COLUMNS)
    .eq('eb3_case_id', caseId)
    .order('created_at', { ascending: false })
  if (error) throw error
  const rows = (data ?? []) as FamilyChangeRequest[]
  const newest = (a: FamilyChangeRequest, b: FamilyChangeRequest) => b.created_at.localeCompare(a.created_at)
  return [...rows.filter((r) => r.status === 'open').sort(newest), ...rows.filter((r) => r.status !== 'open').sort(newest)]
}

export async function setRequestStatus(db: Db, requestId: string, status: 'open' | 'resolved', reply: string | null): Promise<Result<null>> {
  const { data, error } = await db
    .from('eb3_family_change_requests')
    .update({ status, staff_reply: reply })
    .eq('id', requestId)
    .select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Request not found.')
  return { ok: true, value: null }
}

export async function deleteChangeRequest(db: Db, requestId: string): Promise<Result<null>> {
  const { data, error } = await db.from('eb3_family_change_requests').delete().eq('id', requestId).select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Only an admin can delete a request.')
  return { ok: true, value: null }
}
```

```ts
// apps/internal_app/src/actions/eb3-family.ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as family from '@/lib/eb3/family-db'

// Thin Next.js boundary over src/lib/eb3/family-db.ts. Access is decided by RLS (migration 028).

const UNKNOWN: { ok: false; error: string } = { ok: false, error: 'Unknown request.' }

async function after<T>(caseId: string, result: Result<T>): Promise<Result<T>> {
  if (result.ok) revalidatePath(`/eb3/${caseId}`)
  return result
}

export async function getEb3Family(caseId: string, clientId: string) {
  if (!isUuid(caseId) || !isUuid(clientId)) return { principal: null, requests: [] }
  const db = await createClient()
  const [principal, requests] = await Promise.all([family.loadPrincipal(db, clientId), family.listChangeRequests(db, caseId)])
  return { principal, requests }
}

export async function resolveFamilyRequest(caseId: string, requestId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  const raw = formData.get('staff_reply')
  const reply = typeof raw === 'string' ? raw.trim() : ''
  if (reply.length > 1000) return { ok: false, error: 'The reply is too long (at most 1000 characters).' }
  return after(caseId, await family.setRequestStatus(await createClient(), requestId, 'resolved', reply === '' ? null : reply))
}

export async function reopenFamilyRequest(caseId: string, requestId: string): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  const db = await createClient()
  const { data, error } = await db.from('eb3_family_change_requests').select('staff_reply').eq('id', requestId).maybeSingle()
  if (error) return { ok: false, error: error.message }
  return after(caseId, await family.setRequestStatus(db, requestId, 'open', (data?.staff_reply as string | null) ?? null))
}

export async function removeFamilyRequest(caseId: string, requestId: string): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  return after(caseId, await family.deleteChangeRequest(await createClient(), requestId))
}
```

- [ ] **Step 4: Run tests**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/family-db.test.ts && npx tsc --noEmit`
Expected: PASS, clean.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/eb3/family-db.ts apps/internal_app/src/actions/eb3-family.ts apps/internal_app/__tests__/lib/eb3/family-db.test.ts
git commit -m "feat(internal): load the principal and family correction requests for a case

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Internal UI — Dependents card, correction requests card, case page

**Files:**
- Modify: `apps/internal_app/src/components/eb3/Eb3Dependents.tsx` (rewrite)
- Create: `apps/internal_app/src/components/eb3/Eb3FamilyRequests.tsx`
- Modify: `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx` (imports, `Promise.all` at lines 35–45, render at line 132)
- Modify test: `apps/internal_app/__tests__/components/eb3/sections.test.tsx` (`describe('Eb3Dependents')`)
- Create test: `apps/internal_app/__tests__/components/eb3/family-requests.test.tsx`

**Interfaces:**
- Consumes: `Eb3Dependent` (Task 3), `ageOn, passportState, missingFields, MISSING_LABELS, APPLICANT_STATUS_LABELS, APPLICANT_STATUSES` (Task 2), `Eb3Principal, FamilyChangeRequest`, `getEb3Family, resolveFamilyRequest, reopenFamilyRequest, removeFamilyRequest` (Task 5), `saveEb3Dependent, removeEb3Dependent` (existing `@/actions/eb3`), `formatDate` (`@/lib/utils`).
- Produces:
  - `Eb3Dependents({ caseId, dependents, principal, today })` — `principal: Eb3Principal | null`, `today: string` (ISO).
  - `Eb3FamilyRequests({ caseId, requests, isAdmin })`.

- [ ] **Step 1: Replace the Eb3Dependents tests**

In `__tests__/components/eb3/sections.test.tsx`, replace the whole `describe('Eb3Dependents', …)` block with:

```tsx
describe('Eb3Dependents', () => {
  const TODAY = '2026-12-06'
  const principal = {
    id: 'cl1', first_name: 'Lan', middle_name: null, last_name: 'Nguyen', date_of_birth: '1988-03-10',
    country_of_birth: 'Vietnam', citizenship_country: 'Vietnam', passport_number: 'C1234567', passport_expires_on: '2027-02-01',
  }
  const child = {
    id: 'd1', full_name: 'Bao Tran', first_name: 'Bao', middle_name: null, last_name: 'Tran', relation: 'child' as const,
    date_of_birth: '2015-06-01', client_id: null, country_of_birth: null, citizenship_country: null, passport_number: null,
    passport_expires_on: null, applicant_status: 'included' as const, client_note: null, internal_note: null,
    client_updated_at: '2026-12-01T00:00:00Z',
  }

  beforeEach(() => jest.mocked(saveEb3Dependent).mockResolvedValue({ ok: true, value: null }))

  it('shows the principal first, read-only, with age and a passport warning', () => {
    render(<Eb3Dependents caseId="c1" dependents={[]} principal={principal} today={TODAY} />)
    const row = screen.getByRole('listitem', { name: 'Lan Nguyen' })
    expect(within(row).getByText(/Principal applicant · 38 years old/)).toBeInTheDocument()
    expect(within(row).getByText('Passport expiring')).toBeInTheDocument()
    expect(within(row).getByText('Complete')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: 'Edit in client profile' })).toHaveAttribute('href', '/clients/cl1')
  })

  it('lists what is missing for an incomplete dependent', () => {
    render(<Eb3Dependents caseId="c1" dependents={[child]} principal={null} today={TODAY} />)
    const row = screen.getByRole('listitem', { name: 'Bao Tran' })
    expect(within(row).getByText('Incomplete')).toBeInTheDocument()
    expect(within(row).getByText('Missing: citizenship, passport number, valid passport expiry date')).toBeInTheDocument()
    expect(within(row).getByText(/Child · 11 years old · Included/)).toBeInTheDocument()
  })

  it('posts every field when adding a person', async () => {
    render(<Eb3Dependents caseId="c1" dependents={[]} principal={null} today={TODAY} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add person' }))
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Bao' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Tran' } })
    fireEvent.change(screen.getByLabelText('Relation'), { target: { value: 'child' } })
    fireEvent.change(screen.getByLabelText('Passport number'), { target: { value: 'c1234567' } })
    fireEvent.change(screen.getByLabelText('Applicant status'), { target: { value: 'follow_to_join' } })
    fireEvent.change(screen.getByLabelText('Note to client'), { target: { value: 'Please bring the original' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saveEb3Dependent).toHaveBeenCalled())
    const sent = jest.mocked(saveEb3Dependent).mock.calls[0][1] as FormData
    expect(['first_name', 'last_name', 'relation', 'passport_number', 'applicant_status', 'client_note'].map((k) => sent.get(k)))
      .toEqual(['Bao', 'Tran', 'child', 'c1234567', 'follow_to_join', 'Please bring the original'])
    expect(sent.get('dependent_id')).toBeNull()
    expect(screen.getByText('The client will see this.')).toBeInTheDocument()
  })

  it('shows "—" for an age it cannot compute', () => {
    render(<Eb3Dependents caseId="c1" dependents={[{ ...child, date_of_birth: '2030-01-01' }]} principal={null} today={TODAY} />)
    expect(screen.getByText(/Child · — · Included/)).toBeInTheDocument()
  })
})
```

(Keep the existing removal test if present; update its `render` call to pass `principal={null} today="2026-12-06"` and its fixture to the full `Eb3Dependent` shape.)

- [ ] **Step 2: Write the requests-card test**

```tsx
// apps/internal_app/__tests__/components/eb3/family-requests.test.tsx
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Eb3FamilyRequests } from '@/components/eb3/Eb3FamilyRequests'
import { removeFamilyRequest, reopenFamilyRequest, resolveFamilyRequest } from '@/actions/eb3-family'

jest.mock('@/actions/eb3-family', () => ({
  resolveFamilyRequest: jest.fn(),
  reopenFamilyRequest: jest.fn(),
  removeFamilyRequest: jest.fn(),
}))

const open = { id: 'r1', dependent_id: 'd1', person_label: 'Bao Tran', message: 'DOB is wrong', status: 'open' as const, staff_reply: null, created_at: '2026-12-05T10:00:00Z', resolved_at: null }
const done = { id: 'r2', dependent_id: null, person_label: 'Lan Nguyen', message: 'Middle name', status: 'resolved' as const, staff_reply: 'Fixed', created_at: '2026-12-01T10:00:00Z', resolved_at: '2026-12-02T10:00:00Z' }

describe('Eb3FamilyRequests', () => {
  beforeEach(() => {
    jest.mocked(resolveFamilyRequest).mockResolvedValue({ ok: true, value: null })
    jest.mocked(reopenFamilyRequest).mockResolvedValue({ ok: true, value: null })
    jest.mocked(removeFamilyRequest).mockResolvedValue({ ok: true, value: null })
  })

  it('shows the open count and each request with person and message', () => {
    render(<Eb3FamilyRequests caseId="c1" requests={[open, done]} isAdmin={false} />)
    expect(screen.getByRole('heading', { name: 'Family correction requests (1 open)' })).toBeInTheDocument()
    const first = screen.getByRole('listitem', { name: 'Bao Tran' })
    expect(within(first).getByText('DOB is wrong')).toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Lan Nguyen' })).getByText('Reply: Fixed')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull()
  })

  it('sends the reply when marking handled', async () => {
    render(<Eb3FamilyRequests caseId="c1" requests={[open]} isAdmin={false} />)
    fireEvent.change(screen.getByLabelText('Reply to client for Bao Tran'), { target: { value: 'Updated the date' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mark handled' }))
    await waitFor(() => expect(resolveFamilyRequest).toHaveBeenCalledWith('c1', 'r1', expect.any(FormData)))
    expect((jest.mocked(resolveFamilyRequest).mock.calls[0][2] as FormData).get('staff_reply')).toBe('Updated the date')
  })

  it('reopens a handled request and lets an admin delete', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    render(<Eb3FamilyRequests caseId="c1" requests={[done]} isAdmin />)
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }))
    await waitFor(() => expect(reopenFamilyRequest).toHaveBeenCalledWith('c1', 'r2'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete request from Lan Nguyen' }))
    await waitFor(() => expect(removeFamilyRequest).toHaveBeenCalledWith('c1', 'r2'))
  })

  it('shows an error from the server and survives a thrown action', async () => {
    jest.mocked(resolveFamilyRequest).mockRejectedValueOnce(new Error('network'))
    render(<Eb3FamilyRequests caseId="c1" requests={[open]} isAdmin={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Mark handled' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Try again.')
  })

  it('says so when there are no requests', () => {
    render(<Eb3FamilyRequests caseId="c1" requests={[]} isAdmin={false} />)
    expect(screen.getByText('No correction requests from the client.')).toBeInTheDocument()
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd apps/internal_app && npx jest __tests__/components/eb3/sections.test.tsx __tests__/components/eb3/family-requests.test.tsx`
Expected: FAIL.

- [ ] **Step 4: Implement `Eb3Dependents.tsx`**

```tsx
'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { removeEb3Dependent, saveEb3Dependent } from '@/actions/eb3'
import type { Eb3Dependent } from '@/lib/eb3/types'
import type { Eb3Principal } from '@/lib/eb3/family-db'
import {
  ageOn, APPLICANT_STATUS_LABELS, APPLICANT_STATUSES, MISSING_LABELS, missingFields, passportState, type FamilyFacts,
} from '@/lib/eb3/family'
import { formatDate } from '@/lib/utils'

const RELATION_LABELS = { spouse: 'Spouse', child: 'Child' } as const
const SELECT =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
const AREA =
  'min-h-16 w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function Badges({ facts, today }: { facts: FamilyFacts; today: string }) {
  const missing = missingFields(facts, today)
  const passport = passportState(facts.passport_expires_on, today)
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
      <span className={`rounded px-1.5 py-0.5 ${missing.length === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
        {missing.length === 0 ? 'Complete' : 'Incomplete'}
      </span>
      {passport === 'expiring' && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">Passport expiring</span>}
      {passport === 'expired' && <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700">Passport expired</span>}
      {missing.length > 0 && <span className="text-fg-tertiary">Missing: {missing.map((m) => MISSING_LABELS[m]).join(', ')}</span>}
    </div>
  )
}

const ageText = (dob: string | null, today: string) => {
  const age = ageOn(dob, today)
  return age === null ? '—' : `${age} years old`
}

export function Eb3Dependents({
  caseId,
  dependents,
  principal,
  today,
}: {
  caseId: string
  dependents: Eb3Dependent[]
  principal: Eb3Principal | null
  today: string
}) {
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

  const field = (id: string, label: string, name: string, value: string | null | undefined, type = 'text') => (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs text-fg-secondary">{label}</label>
      <Input id={id} name={name} type={type} defaultValue={value ?? ''} />
    </div>
  )

  const form = (person?: Eb3Dependent) => (
    <form onSubmit={save} className="space-y-3 p-4">
      {person && <input type="hidden" name="dependent_id" value={person.id} />}
      <div className="grid gap-3 sm:grid-cols-3">
        {field('dep-first', 'First name', 'first_name', person?.first_name)}
        {field('dep-middle', 'Middle name', 'middle_name', person?.middle_name)}
        {field('dep-last', 'Last name', 'last_name', person?.last_name)}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor="dep-relation" className="text-xs text-fg-secondary">Relation</label>
          <select id="dep-relation" name="relation" defaultValue={person?.relation ?? 'spouse'} className={SELECT}>
            <option value="spouse">Spouse</option>
            <option value="child">Child</option>
          </select>
        </div>
        {field('dep-dob', 'Date of birth', 'date_of_birth', person?.date_of_birth, 'date')}
        <div className="space-y-1">
          <label htmlFor="dep-status" className="text-xs text-fg-secondary">Applicant status</label>
          <select id="dep-status" name="applicant_status" defaultValue={person?.applicant_status ?? 'included'} className={SELECT}>
            {APPLICANT_STATUSES.map((s) => (
              <option key={s} value={s}>{APPLICANT_STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field('dep-cob', 'Country of birth', 'country_of_birth', person?.country_of_birth)}
        {field('dep-cit', 'Citizenship', 'citizenship_country', person?.citizenship_country)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field('dep-passport', 'Passport number', 'passport_number', person?.passport_number)}
        {field('dep-passport-exp', 'Passport expiry', 'passport_expires_on', person?.passport_expires_on, 'date')}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="dep-client-note" className="text-xs text-fg-secondary">Note to client</label>
          <textarea id="dep-client-note" name="client_note" defaultValue={person?.client_note ?? ''} maxLength={1000} className={AREA} />
          <p className="text-[11px] text-amber-700">The client will see this.</p>
        </div>
        <div className="space-y-1">
          <label htmlFor="dep-internal-note" className="text-xs text-fg-secondary">Internal note</label>
          <textarea id="dep-internal-note" name="internal_note" defaultValue={person?.internal_note ?? ''} maxLength={2000} className={AREA} />
        </div>
      </div>
      <p className="text-[11px] text-fg-tertiary">The client sees names, dates, countries, applicant status, the last 4 passport characters and the note to client.</p>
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

  const principalName = principal ? [principal.first_name, principal.middle_name, principal.last_name].filter(Boolean).join(' ') : null

  return (
    <section aria-label="Family" className="rounded-lg border border-line bg-background">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">Family</h2>
        {editing === null && (
          <Button variant="ghost" size="sm" onClick={() => setEditing('new')}>
            Add person
          </Button>
        )}
      </div>
      {error && <p role="alert" className="px-4 pt-3 text-sm text-red-600">{error}</p>}
      {editing === 'new' && form()}
      <ul className="divide-y divide-line-light">
        {principal && principalName && (
          <li aria-label={principalName} className="flex items-start justify-between gap-2 px-4 py-2 text-sm">
            <div>
              <p className="text-fg">{principalName}</p>
              <p className="text-xs text-fg-tertiary">Principal applicant · {ageText(principal.date_of_birth, today)}</p>
              <Badges facts={principal} today={today} />
            </div>
            <Link href={`/clients/${principal.id}`} className="text-xs font-medium text-brand">
              Edit in client profile
            </Link>
          </li>
        )}
        {dependents.map((person) =>
          editing === person.id ? (
            <li key={person.id} aria-label={person.full_name}>{form(person)}</li>
          ) : (
            <li key={person.id} aria-label={person.full_name} className="flex items-start justify-between gap-2 px-4 py-2 text-sm">
              <div>
                <p className="text-fg">{person.full_name}</p>
                <p className="text-xs text-fg-tertiary">
                  {RELATION_LABELS[person.relation]} · {ageText(person.date_of_birth, today)} · {APPLICANT_STATUS_LABELS[person.applicant_status]}
                  {person.date_of_birth ? ` · born ${formatDate(person.date_of_birth)}` : ''}
                </p>
                <Badges facts={person} today={today} />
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
      {dependents.length === 0 && editing !== 'new' && (
        <p className="px-4 py-4 text-sm text-fg-tertiary">No spouse or children on this case.</p>
      )}
    </section>
  )
}
```

- [ ] **Step 5: Implement `Eb3FamilyRequests.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { removeFamilyRequest, reopenFamilyRequest, resolveFamilyRequest } from '@/actions/eb3-family'
import type { FamilyChangeRequest } from '@/lib/eb3/family-db'
import { formatDate } from '@/lib/utils'

const AREA =
  'min-h-14 w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

export function Eb3FamilyRequests({ caseId, requests, isAdmin }: { caseId: string; requests: FamilyChangeRequest[]; isAdmin: boolean }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const openCount = requests.filter((r) => r.status === 'open').length

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await action()
        if (!result.ok) setError(result.error ?? 'Could not save. Try again.')
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  function resolve(event: React.FormEvent<HTMLFormElement>, request: FamilyChangeRequest) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    run(() => resolveFamilyRequest(caseId, request.id, data))
  }

  function remove(request: FamilyChangeRequest) {
    if (!window.confirm(`Delete the request from ${request.person_label}?`)) return
    run(() => removeFamilyRequest(caseId, request.id))
  }

  return (
    <section aria-label="Family correction requests" className="rounded-lg border border-line bg-background">
      <div className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">
          Family correction requests{openCount > 0 ? ` (${openCount} open)` : ''}
        </h2>
      </div>
      {error && <p role="alert" className="px-4 pt-3 text-sm text-red-600">{error}</p>}
      {requests.length === 0 ? (
        <p className="px-4 py-4 text-sm text-fg-tertiary">No correction requests from the client.</p>
      ) : (
        <ul className="divide-y divide-line-light">
          {requests.map((r) => (
            <li key={r.id} aria-label={r.person_label} className="space-y-2 px-4 py-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-fg">{r.person_label}</p>
                  <p className="text-xs text-fg-tertiary">
                    {formatDate(r.created_at.slice(0, 10))} · {r.status === 'open' ? 'Open' : 'Handled'}
                  </p>
                </div>
                {isAdmin && (
                  <Button variant="ghost" size="xs" onClick={() => remove(r)} disabled={pending} aria-label={`Delete request from ${r.person_label}`}>
                    Delete
                  </Button>
                )}
              </div>
              <p className="whitespace-pre-wrap text-fg">{r.message}</p>
              {r.status === 'open' ? (
                <form onSubmit={(e) => resolve(e, r)} className="space-y-2">
                  <label htmlFor={`reply-${r.id}`} className="sr-only">Reply to client for {r.person_label}</label>
                  <textarea id={`reply-${r.id}`} name="staff_reply" maxLength={1000} placeholder="Reply to the client (they will see it)" defaultValue={r.staff_reply ?? ''} className={AREA} />
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={pending}>Mark handled</Button>
                  </div>
                </form>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs text-fg-secondary">{r.staff_reply ? `Reply: ${r.staff_reply}` : 'No reply.'}</p>
                  <Button variant="ghost" size="xs" onClick={() => run(() => reopenFamilyRequest(caseId, r.id))} disabled={pending}>
                    Reopen
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
```

- [ ] **Step 6: Wire the case page**

In `src/app/(app)/eb3/[id]/page.tsx`:
- add imports `import { getEb3Family } from '@/actions/eb3-family'` and `import { Eb3FamilyRequests } from '@/components/eb3/Eb3FamilyRequests'`;
- after `if (!eb3) notFound()` add:
  ```ts
  const family = await getEb3Family(eb3.id, eb3.client_id).catch((error: unknown) => {
    console.error('[eb3] family failed', error)
    return { principal: null, requests: [] }
  })
  ```
  (`today` is already computed below as `todayInTexas(new Date())`; move the `family` load just before it or after it — both fine.)
- replace `<Eb3Dependents caseId={eb3.id} dependents={eb3.dependents} />` with:
  ```tsx
  <Eb3Dependents caseId={eb3.id} dependents={eb3.dependents} principal={family.principal} today={today} />
  <Eb3FamilyRequests caseId={eb3.id} requests={family.requests} isAdmin={isAdmin} />
  ```
If an existing page test (`__tests__/app/...eb3...`) mocks actions, add `jest.mock('@/actions/eb3-family', () => ({ getEb3Family: jest.fn().mockResolvedValue({ principal: null, requests: [] }) }))` there.

- [ ] **Step 7: Run tests, types, lint**

Run: `cd apps/internal_app && npx jest && npx tsc --noEmit && pnpm lint 2>&1 | tail -3`
Expected: all suites PASS; tsc clean; lint still 77 problems.

- [ ] **Step 8: Commit**

```bash
git add apps/internal_app/src/components/eb3/Eb3Dependents.tsx apps/internal_app/src/components/eb3/Eb3FamilyRequests.tsx "apps/internal_app/src/app/(app)/eb3/[id]/page.tsx" apps/internal_app/__tests__/components/eb3/sections.test.tsx apps/internal_app/__tests__/components/eb3/family-requests.test.tsx
git commit -m "feat(internal): family card with principal, badges and correction requests on the EB-3 case

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Website family model, fetch and request call

**Files:**
- Create: `apps/website/src/lib/portal/family.ts`
- Create: `apps/website/src/lib/portal/family-request.ts`
- Modify: `apps/website/src/lib/portal/fetch.ts` (add `FamilyState`, `fetchFamily`)
- Tests: `apps/website/src/lib/portal/family.test.ts`, `apps/website/src/lib/portal/fetch-family.test.ts`, `apps/website/src/lib/portal/family-request.test.ts`

**Interfaces:**
- Produces (website):
  ```ts
  export type FamilyRelation = 'principal' | 'spouse' | 'child'
  export type ApplicantStatus = 'principal' | 'included' | 'follow_to_join' | 'other'
  export interface FamilyPerson {
    id: string | null; relation: FamilyRelation; first_name: string; middle_name: string | null; last_name: string
    date_of_birth: string | null; country_of_birth: string | null; citizenship_country: string | null
    passport_last4: string | null; passport_expires_on: string | null; applicant_status: ApplicantStatus
    client_note: string | null; client_updated_at: string | null
  }
  export interface FamilyRequest {
    id: string; dependent_id: string | null; person_label: string; message: string
    status: 'open' | 'resolved'; staff_reply: string | null; created_at: string; resolved_at: string | null
  }
  export interface PortalCaseFamily { eb3_case_id: string; stage: string; people: FamilyPerson[]; requests: FamilyRequest[] }
  export function parsePortalFamily(raw: unknown): PortalCaseFamily[]
  export const fullName: (p: FamilyPerson) => string
  export type MissingField = 'first_name' | 'last_name' | 'date_of_birth' | 'citizenship_country' | 'passport_number' | 'passport_expires_on'
  export type PassportState = 'ok' | 'expiring' | 'expired' | 'missing'
  export function ageOn(dob: string | null, today: string): number | null
  export function passportState(expiresOn: string | null, today: string): PassportState
  export function missingFields(p: FamilyPerson, today: string): MissingField[]
  export const isComplete: (p: FamilyPerson, today: string) => boolean
  export function todayInTexas(now?: Date): string   // 'YYYY-MM-DD' in America/Chicago
  export const MAX_REQUEST_LENGTH = 1000
  // fetch.ts
  export type FamilyState = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; cases: PortalCaseFamily[] } | { status: 'error' }
  export async function fetchFamily(): Promise<FamilyState>
  // family-request.ts
  export async function requestFamilyChange(client: Pick<SupabaseClient, 'rpc'>, args: { caseId: string; dependentId: string | null; message: string }): Promise<string | null>
  ```

- [ ] **Step 1: Write the rules + parser test** (same rule cases as internal Task 2)

```ts
// apps/website/src/lib/portal/family.test.ts
import { describe, expect, it } from 'vitest';
import { ageOn, fullName, isComplete, missingFields, parsePortalFamily, passportState, todayInTexas, type FamilyPerson } from './family';

const TODAY = '2026-12-06';
const person: FamilyPerson = {
  id: null, relation: 'principal', first_name: 'Lan', middle_name: null, last_name: 'Nguyen',
  date_of_birth: '1988-03-10', country_of_birth: 'Vietnam', citizenship_country: 'Vietnam',
  passport_last4: '4567', passport_expires_on: '2030-01-01', applicant_status: 'principal',
  client_note: null, client_updated_at: null,
};

describe('ageOn', () => {
  it('counts whole years and waits for the birthday', () => {
    expect(ageOn('1988-03-10', TODAY)).toBe(38);
    expect(ageOn('1988-12-06', TODAY)).toBe(38);
    expect(ageOn('1988-12-07', TODAY)).toBe(37);
    expect(ageOn('2026-12-06', TODAY)).toBe(0);
  });
  it('returns null for a missing, malformed or future date', () => {
    expect(ageOn(null, TODAY)).toBeNull();
    expect(ageOn('1988-13-40', TODAY)).toBeNull();
    expect(ageOn('not a date', TODAY)).toBeNull();
    expect(ageOn('2027-01-01', TODAY)).toBeNull();
  });
  it('handles 29 February', () => {
    expect(ageOn('2012-02-29', '2026-02-28')).toBe(13);
    expect(ageOn('2012-02-29', '2026-03-01')).toBe(14);
  });
});

describe('passportState', () => {
  it('is missing without a date', () => expect(passportState(null, TODAY)).toBe('missing'));
  it('is expired before today', () => expect(passportState('2026-12-05', TODAY)).toBe('expired'));
  it('is expiring inside six months, ok from six months on', () => {
    expect(passportState('2026-12-06', TODAY)).toBe('expiring');
    expect(passportState('2027-06-05', TODAY)).toBe('expiring');
    expect(passportState('2027-06-06', TODAY)).toBe('ok');
  });
  it('clamps month ends (Aug 31 + 6 months = Feb 28)', () => {
    expect(passportState('2027-02-27', '2026-08-31')).toBe('expiring');
    expect(passportState('2027-02-28', '2026-08-31')).toBe('ok');
  });
});

describe('missingFields / isComplete', () => {
  it('is complete with everything and a valid passport', () => {
    expect(missingFields(person, TODAY)).toEqual([]);
    expect(isComplete(person, TODAY)).toBe(true);
  });
  it('lists what is missing in a fixed order; the website checks passport_last4 for the number', () => {
    expect(missingFields({ ...person, citizenship_country: ' ', passport_last4: null, date_of_birth: null }, TODAY))
      .toEqual(['date_of_birth', 'citizenship_country', 'passport_number']);
  });
  it('treats an expired passport as a missing expiry date; an expiring one is still complete', () => {
    expect(missingFields({ ...person, passport_expires_on: '2026-01-01' }, TODAY)).toEqual(['passport_expires_on']);
    expect(isComplete({ ...person, passport_expires_on: '2027-01-01' }, TODAY)).toBe(true);
  });
});

describe('fullName', () => {
  it('skips a blank middle name without a double space', () => {
    expect(fullName(person)).toBe('Lan Nguyen');
    expect(fullName({ ...person, middle_name: '  ' })).toBe('Lan Nguyen');
    expect(fullName({ ...person, middle_name: 'Thi' })).toBe('Lan Thi Nguyen');
  });
});

describe('todayInTexas', () => {
  it('uses the Chicago calendar date', () => {
    expect(todayInTexas(new Date('2026-12-07T03:00:00Z'))).toBe('2026-12-06');
  });
});

describe('parsePortalFamily', () => {
  it('keeps known keys only and drops broken rows', () => {
    const parsed = parsePortalFamily([
      {
        eb3_case_id: 'c1', stage: 'nvc',
        people: [
          { ...person, passport_number: 'C1234567', internal_note: 'secret' },
          { relation: 'cousin', first_name: 'x', last_name: 'y' },
          { id: 'd1', relation: 'child', first_name: 'Bao', middle_name: null, last_name: 'Tran', applicant_status: 'weird' },
        ],
        requests: [
          { id: 'r1', dependent_id: 'gone', person_label: 'Old Name', message: 'm', status: 'open', staff_reply: null, created_at: '2026-12-01T00:00:00Z', resolved_at: null },
          { id: 'r2', status: 'open' },
        ],
      },
      'garbage',
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].people).toHaveLength(2);
    expect(JSON.stringify(parsed)).not.toContain('secret');
    expect(JSON.stringify(parsed)).not.toContain('C1234567');
    expect(parsed[0].people[1].applicant_status).toBe('other');
    expect(parsed[0].requests.map((r) => r.person_label)).toEqual(['Old Name']);
  });
  it('returns [] for non-arrays', () => {
    expect(parsePortalFamily(null)).toEqual([]);
  });
});
```

- [ ] **Step 2: Write the fetch + request tests**

```ts
// apps/website/src/lib/portal/fetch-family.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { fetchFamily } from './fetch';

describe('fetchFamily', () => {
  beforeEach(() => rpc.mockReset());

  it('parses the RPC result', async () => {
    rpc.mockResolvedValue({ data: [{ eb3_case_id: 'c1', stage: 'nvc', people: [], requests: [] }], error: null });
    expect(await fetchFamily()).toEqual({ status: 'ready', cases: [{ eb3_case_id: 'c1', stage: 'nvc', people: [], requests: [] }] });
    expect(rpc).toHaveBeenCalledWith('portal_my_family');
  });

  it('turns an RPC error or a throw into error, never throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    expect(await fetchFamily()).toEqual({ status: 'error' });
    rpc.mockRejectedValueOnce(new Error('offline'));
    expect(await fetchFamily()).toEqual({ status: 'error' });
  });
});
```

```ts
// apps/website/src/lib/portal/family-request.test.ts
import { describe, expect, it, vi } from 'vitest';
import { requestFamilyChange } from './family-request';

describe('requestFamilyChange', () => {
  it('calls the RPC with trimmed text and returns the new id', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'r1', error: null });
    expect(await requestFamilyChange({ rpc } as never, { caseId: 'c1', dependentId: null, message: '  DOB is wrong ' })).toBe('r1');
    expect(rpc).toHaveBeenCalledWith('portal_request_family_change', { p_eb3_case_id: 'c1', p_dependent_id: null, p_message: 'DOB is wrong' });
  });

  it('returns null on an error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'Too many' } });
    expect(await requestFamilyChange({ rpc } as never, { caseId: 'c1', dependentId: 'd1', message: 'x' })).toBeNull();
  });
});
```

- [ ] **Step 3: Run to verify they fail**

Run: `cd apps/website && npx vitest run src/lib/portal/family.test.ts src/lib/portal/fetch-family.test.ts src/lib/portal/family-request.test.ts`
Expected: FAIL — modules/exports missing.

- [ ] **Step 4: Implement `family.ts`**

```ts
// apps/website/src/lib/portal/family.ts
// Client-safe EB-3 family data from portal_my_family() (migration 028), plus the pure rules.
// The internal app keeps an identical copy of the rules (apps/internal_app/src/lib/eb3/family.ts)
// with the same test cases. Parsing copies known keys only: no internal note, no full passport number.

export type FamilyRelation = 'principal' | 'spouse' | 'child';
export type ApplicantStatus = 'principal' | 'included' | 'follow_to_join' | 'other';

export interface FamilyPerson {
  id: string | null;
  relation: FamilyRelation;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  date_of_birth: string | null;
  country_of_birth: string | null;
  citizenship_country: string | null;
  passport_last4: string | null;
  passport_expires_on: string | null;
  applicant_status: ApplicantStatus;
  client_note: string | null;
  client_updated_at: string | null;
}

export interface FamilyRequest {
  id: string;
  dependent_id: string | null;
  person_label: string;
  message: string;
  status: 'open' | 'resolved';
  staff_reply: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface PortalCaseFamily { eb3_case_id: string; stage: string; people: FamilyPerson[]; requests: FamilyRequest[] }

export type MissingField = 'first_name' | 'last_name' | 'date_of_birth' | 'citizenship_country' | 'passport_number' | 'passport_expires_on';
export type PassportState = 'ok' | 'expiring' | 'expired' | 'missing';
export const MAX_REQUEST_LENGTH = 1000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const STATUSES: ApplicantStatus[] = ['principal', 'included', 'follow_to_join', 'other'];

function parsePerson(v: unknown): FamilyPerson[] {
  if (!isObj(v)) return [];
  const relation = v.relation;
  if (relation !== 'principal' && relation !== 'spouse' && relation !== 'child') return [];
  const first = str(v.first_name);
  const last = str(v.last_name);
  if (first === null || last === null) return [];
  const status = STATUSES.includes(v.applicant_status as ApplicantStatus) ? (v.applicant_status as ApplicantStatus) : relation === 'principal' ? 'principal' : 'other';
  return [{
    id: str(v.id),
    relation,
    first_name: first,
    middle_name: str(v.middle_name),
    last_name: last,
    date_of_birth: str(v.date_of_birth),
    country_of_birth: str(v.country_of_birth),
    citizenship_country: str(v.citizenship_country),
    passport_last4: str(v.passport_last4),
    passport_expires_on: str(v.passport_expires_on),
    applicant_status: status,
    client_note: str(v.client_note),
    client_updated_at: str(v.client_updated_at),
  }];
}

function parseRequest(v: unknown): FamilyRequest[] {
  if (!isObj(v)) return [];
  const id = str(v.id);
  const label = str(v.person_label);
  const message = str(v.message);
  const created = str(v.created_at);
  if (!id || label === null || message === null || !created || (v.status !== 'open' && v.status !== 'resolved')) return [];
  return [{
    id,
    dependent_id: str(v.dependent_id),
    person_label: label,
    message,
    status: v.status,
    staff_reply: str(v.staff_reply),
    created_at: created,
    resolved_at: str(v.resolved_at),
  }];
}

export function parsePortalFamily(raw: unknown): PortalCaseFamily[] {
  return list(raw).flatMap((c) => {
    if (!isObj(c)) return [];
    const caseId = str(c.eb3_case_id);
    if (!caseId) return [];
    return [{ eb3_case_id: caseId, stage: str(c.stage) ?? '', people: list(c.people).flatMap(parsePerson), requests: list(c.requests).flatMap(parseRequest) }];
  });
}

export const fullName = (p: FamilyPerson): string =>
  [p.first_name, p.middle_name, p.last_name].map((s) => (s ?? '').trim()).filter(Boolean).join(' ');

export function todayInTexas(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

type Ymd = { y: number; m: number; d: number };

function parseYmd(value: string | null): Ymd | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return { y, m, d };
}

const key = ({ y, m, d }: Ymd) => y * 10000 + m * 100 + d;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function addMonths({ y, m, d }: Ymd, months: number): Ymd {
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return { y: ny, m: nm, d: Math.min(d, daysInMonth(ny, nm)) };
}

export function ageOn(dob: string | null, today: string): number | null {
  const birth = parseYmd(dob);
  const now = parseYmd(today);
  if (!birth || !now || key(birth) > key(now)) return null;
  let age = now.y - birth.y;
  if (now.m * 100 + now.d < birth.m * 100 + birth.d) age -= 1;
  return age;
}

export function passportState(expiresOn: string | null, today: string): PassportState {
  const expires = parseYmd(expiresOn);
  const now = parseYmd(today);
  if (!expires || !now) return 'missing';
  if (key(expires) < key(now)) return 'expired';
  if (key(expires) < key(addMonths(now, 6))) return 'expiring';
  return 'ok';
}

const blank = (v: string | null) => v === null || v.trim() === '';

export function missingFields(p: FamilyPerson, today: string): MissingField[] {
  const missing: MissingField[] = [];
  if (blank(p.first_name)) missing.push('first_name');
  if (blank(p.last_name)) missing.push('last_name');
  if (parseYmd(p.date_of_birth) === null) missing.push('date_of_birth');
  if (blank(p.citizenship_country)) missing.push('citizenship_country');
  if (blank(p.passport_last4)) missing.push('passport_number');
  const state = passportState(p.passport_expires_on, today);
  if (state === 'missing' || state === 'expired') missing.push('passport_expires_on');
  return missing;
}

export const isComplete = (p: FamilyPerson, today: string): boolean => missingFields(p, today).length === 0;
```

- [ ] **Step 5: Implement fetch + request**

Append to `apps/website/src/lib/portal/fetch.ts` (and add `import { parsePortalFamily, type PortalCaseFamily } from './family';` at the top):

```ts
export type FamilyState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; cases: PortalCaseFamily[] }
  | { status: 'error' };

/** The client's EB-3 family. Never throws: a failure only affects the Family page. */
export async function fetchFamily(): Promise<FamilyState> {
  try {
    const res = await supabase.rpc('portal_my_family');
    if (res.error) {
      console.error('portal_my_family failed', res.error);
      return { status: 'error' };
    }
    return { status: 'ready', cases: parsePortalFamily(res.data) };
  } catch (error) {
    console.error('portal_my_family failed', error);
    return { status: 'error' };
  }
}
```

```ts
// apps/website/src/lib/portal/family-request.ts
import type { SupabaseClient } from '@supabase/supabase-js';

/** Sends a correction request; the new request id, or null on any failure. */
export async function requestFamilyChange(
  client: Pick<SupabaseClient, 'rpc'>,
  args: { caseId: string; dependentId: string | null; message: string },
): Promise<string | null> {
  const { data, error } = await client.rpc('portal_request_family_change', {
    p_eb3_case_id: args.caseId,
    p_dependent_id: args.dependentId,
    p_message: args.message.trim(),
  });
  if (error || typeof data !== 'string') {
    if (error) console.error('portal_request_family_change failed', error);
    return null;
  }
  return data;
}
```

- [ ] **Step 6: Run tests**

Run: `cd apps/website && npx vitest run src/lib/portal && npx tsc --noEmit`
Expected: PASS, clean.

- [ ] **Step 7: Commit**

```bash
git add apps/website/src/lib/portal/family.ts apps/website/src/lib/portal/family.test.ts apps/website/src/lib/portal/family-request.ts apps/website/src/lib/portal/family-request.test.ts apps/website/src/lib/portal/fetch.ts apps/website/src/lib/portal/fetch-family.test.ts
git commit -m "feat(website): read EB-3 family data and send correction requests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Website family copy (EN + VI)

**Files:**
- Create: `apps/website/src/lib/portal/family-copy.ts`
- Modify: `apps/website/src/lib/portal/copy.ts` (lines 3, 45, 48, 109, 171–172 — same pattern as `documents`)
- Test: `apps/website/src/lib/portal/family-copy.test.ts`

**Interfaces:**
- Produces `FamilyCopy` and `PORTAL_COPY[locale].family`:
  ```ts
  export interface FamilyCopy {
    nav: string; title: string; intro: string; loadError: string; retry: string
    relation: Record<'principal' | 'spouse' | 'child', string>
    status: Record<'principal' | 'included' | 'follow_to_join' | 'other', string>
    complete: string; incomplete: string; passportExpiring: string; passportExpired: string
    age: (n: number) => string; noAge: string
    fields: { firstName: string; middleName: string; lastName: string; dateOfBirth: string; age: string; countryOfBirth: string; citizenship: string; passport: string; passportExpiry: string; category: string; note: string }
    notProvided: string; passportMasked: (last4: string) => string
    missing: Record<MissingField, string>; stillNeeds: (items: string) => string
    lastUpdated: (date: string) => string
    noDependents: string; footnote: string
    requestButton: string; requestsTitle: string; noRequests: string
    requestStatus: Record<'open' | 'resolved', string>; reply: string; sentOn: (date: string) => string
    dialog: { title: (name: string) => string; label: string; placeholder: string; send: string; sending: string; cancel: string; close: string; sent: string; error: string; tooLong: string; empty: string }
    cancelledNote: string
  }
  ```

- [ ] **Step 1: Write the failing test**

```ts
// apps/website/src/lib/portal/family-copy.test.ts
import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { FAMILY_COPY } from './family-copy';

describe('FAMILY_COPY', () => {
  it('is wired into PORTAL_COPY for both locales', () => {
    expect(PORTAL_COPY.en.family).toBe(FAMILY_COPY.en);
    expect(PORTAL_COPY.vi.family).toBe(FAMILY_COPY.vi);
  });

  it('formats ages, masked passports and dates', () => {
    expect(FAMILY_COPY.en.age(38)).toBe('38 years old');
    expect(FAMILY_COPY.vi.age(38)).toBe('38 tuổi');
    expect(FAMILY_COPY.en.passportMasked('4567')).toBe('••••4567');
    expect(FAMILY_COPY.vi.stillNeeds('số hộ chiếu')).toBe('Manna còn cần: số hộ chiếu');
  });

  it('never mentions CSPA', () => {
    expect(JSON.stringify(FAMILY_COPY)).not.toMatch(/cspa/i);
  });

  it('has the same keys in both locales', () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k])).sort();
    expect(keys(FAMILY_COPY.vi)).toEqual(keys(FAMILY_COPY.en));
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd apps/website && npx vitest run src/lib/portal/family-copy.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

```ts
// apps/website/src/lib/portal/family-copy.ts
import type { PortalLocale } from './copy';
import type { MissingField } from './family';

export interface FamilyCopy {
  nav: string;
  title: string;
  intro: string;
  loadError: string;
  retry: string;
  relation: Record<'principal' | 'spouse' | 'child', string>;
  status: Record<'principal' | 'included' | 'follow_to_join' | 'other', string>;
  complete: string;
  incomplete: string;
  passportExpiring: string;
  passportExpired: string;
  age: (n: number) => string;
  noAge: string;
  fields: {
    firstName: string; middleName: string; lastName: string; dateOfBirth: string; age: string;
    countryOfBirth: string; citizenship: string; passport: string; passportExpiry: string; category: string; note: string;
  };
  notProvided: string;
  passportMasked: (last4: string) => string;
  missing: Record<MissingField, string>;
  stillNeeds: (items: string) => string;
  lastUpdated: (date: string) => string;
  noDependents: string;
  footnote: string;
  requestButton: string;
  requestsTitle: string;
  noRequests: string;
  requestStatus: Record<'open' | 'resolved', string>;
  reply: string;
  sentOn: (date: string) => string;
  dialog: {
    title: (name: string) => string; label: string; placeholder: string; send: string; sending: string;
    cancel: string; close: string; sent: string; error: string; tooLong: string; empty: string;
  };
  cancelledNote: string;
}

const en: FamilyCopy = {
  nav: 'Family',
  title: 'Family',
  intro: 'Everyone included in your EB-3 case.',
  loadError: 'We could not load your family details.',
  retry: 'Try again',
  relation: { principal: 'Principal applicant', spouse: 'Spouse', child: 'Child' },
  status: { principal: 'Principal applicant', included: 'Included', follow_to_join: 'Follow-to-join', other: 'Other' },
  complete: 'Complete',
  incomplete: 'Incomplete',
  passportExpiring: 'Passport expiring',
  passportExpired: 'Passport expired',
  age: (n) => `${n} years old`,
  noAge: '—',
  fields: {
    firstName: 'First name', middleName: 'Middle name', lastName: 'Last name', dateOfBirth: 'Date of birth', age: 'Age',
    countryOfBirth: 'Country of birth', citizenship: 'Citizenship', passport: 'Passport number', passportExpiry: 'Passport expiry',
    category: 'Applicant category', note: 'Note from Manna',
  },
  notProvided: 'Not provided',
  passportMasked: (last4) => `••••${last4}`,
  missing: {
    first_name: 'first name', last_name: 'last name', date_of_birth: 'date of birth',
    citizenship_country: 'citizenship', passport_number: 'passport number', passport_expires_on: 'a valid passport expiry date',
  },
  stillNeeds: (items) => `Manna still needs: ${items}`,
  lastUpdated: (date) => `Last updated ${date}`,
  noDependents: 'No family members are listed on your case. If someone is missing, request a correction.',
  footnote: 'Legal identity details can only be changed by Manna. Age is calculated from date of birth.',
  requestButton: 'Request a correction',
  requestsTitle: 'Your correction requests',
  noRequests: 'You have not sent any correction requests for this person.',
  requestStatus: { open: 'Waiting', resolved: 'Handled' },
  reply: 'Manna replied',
  sentOn: (date) => `Sent ${date}`,
  dialog: {
    title: (name) => `Request a correction for ${name}`,
    label: 'What should we correct?',
    placeholder: 'For example: the date of birth should be 10 March 1988.',
    send: 'Send',
    sending: 'Sending…',
    cancel: 'Cancel',
    close: 'Close',
    sent: 'Sent. Manna will update your details and reply here.',
    error: 'We could not send your request. Please try again.',
    tooLong: 'Please keep it under 1000 characters.',
    empty: 'Please write what should be corrected.',
  },
  cancelledNote: 'This case is closed, so corrections can no longer be requested here.',
};

const vi: FamilyCopy = {
  nav: 'Gia đình',
  title: 'Gia đình',
  intro: 'Tất cả những người có trong hồ sơ EB-3 của bạn.',
  loadError: 'Chưa tải được thông tin gia đình.',
  retry: 'Thử lại',
  relation: { principal: 'Đương đơn chính', spouse: 'Vợ/chồng', child: 'Con' },
  status: { principal: 'Đương đơn chính', included: 'Đi cùng', follow_to_join: 'Đi sau', other: 'Khác' },
  complete: 'Đủ thông tin',
  incomplete: 'Còn thiếu',
  passportExpiring: 'Hộ chiếu sắp hết hạn',
  passportExpired: 'Hộ chiếu đã hết hạn',
  age: (n) => `${n} tuổi`,
  noAge: '—',
  fields: {
    firstName: 'Tên', middleName: 'Tên đệm', lastName: 'Họ', dateOfBirth: 'Ngày sinh', age: 'Tuổi',
    countryOfBirth: 'Nơi sinh (quốc gia)', citizenship: 'Quốc tịch', passport: 'Số hộ chiếu', passportExpiry: 'Hộ chiếu hết hạn',
    category: 'Diện', note: 'Ghi chú từ Manna',
  },
  notProvided: 'Chưa có',
  passportMasked: (last4) => `••••${last4}`,
  missing: {
    first_name: 'tên', last_name: 'họ', date_of_birth: 'ngày sinh',
    citizenship_country: 'quốc tịch', passport_number: 'số hộ chiếu', passport_expires_on: 'ngày hết hạn hộ chiếu còn hiệu lực',
  },
  stillNeeds: (items) => `Manna còn cần: ${items}`,
  lastUpdated: (date) => `Cập nhật ${date}`,
  noDependents: 'Hồ sơ chưa có người đi kèm nào. Nếu thiếu ai, bạn hãy gửi yêu cầu sửa.',
  footnote: 'Thông tin pháp lý chỉ Manna được sửa. Tuổi được tính từ ngày sinh.',
  requestButton: 'Yêu cầu sửa',
  requestsTitle: 'Yêu cầu sửa bạn đã gửi',
  noRequests: 'Bạn chưa gửi yêu cầu sửa nào cho người này.',
  requestStatus: { open: 'Đang chờ', resolved: 'Đã xử lý' },
  reply: 'Manna trả lời',
  sentOn: (date) => `Gửi ngày ${date}`,
  dialog: {
    title: (name) => `Yêu cầu sửa thông tin của ${name}`,
    label: 'Cần sửa gì?',
    placeholder: 'Ví dụ: ngày sinh đúng là 10/03/1988.',
    send: 'Gửi',
    sending: 'Đang gửi…',
    cancel: 'Huỷ',
    close: 'Đóng',
    sent: 'Đã gửi. Manna sẽ cập nhật và trả lời bạn tại đây.',
    error: 'Chưa gửi được yêu cầu. Bạn thử lại nhé.',
    tooLong: 'Bạn viết ngắn hơn 1000 ký tự nhé.',
    empty: 'Bạn hãy ghi cần sửa gì.',
  },
  cancelledNote: 'Hồ sơ này đã đóng nên không gửi yêu cầu sửa ở đây được nữa.',
};

export const FAMILY_COPY: Record<PortalLocale, FamilyCopy> = { en, vi };
```

In `copy.ts`: add `import { FAMILY_COPY, type FamilyCopy } from './family-copy';`, add `family: FamilyCopy;` to the `PortalCopy` interface next to `documents: DocumentsCopy;`, change both `Omit<PortalCopy, 'eb3Portal' | 'documents'>` to `Omit<PortalCopy, 'eb3Portal' | 'documents' | 'family'>`, and add `family: FAMILY_COPY.vi` / `family: FAMILY_COPY.en` to the two `PORTAL_COPY` entries.

- [ ] **Step 4: Run tests**

Run: `cd apps/website && npx vitest run src/lib/portal && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/family-copy.ts apps/website/src/lib/portal/family-copy.test.ts apps/website/src/lib/portal/copy.ts
git commit -m "feat(website): family page copy in English and Vietnamese

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Website wiring — provider, nav, route, Overview link

**Files:**
- Modify: `apps/website/src/components/portal/PortalDataProvider.tsx`
- Modify: `apps/website/src/components/portal/PortalShell.tsx` (items array, line ~21–24)
- Modify: `apps/website/src/components/portal/overview/StatCards.tsx`, `apps/website/src/components/portal/overview/Overview.tsx` (StatCards call at line ~61)
- Create: `apps/website/src/app/[locale]/portal/(main)/family/page.tsx`
- Tests: `apps/website/src/components/portal/PortalDataProvider.test.tsx`, `apps/website/src/components/portal/PortalShell.test.tsx` (add cases), create `apps/website/src/app/[locale]/portal/(main)/family/page.test.tsx`

**Interfaces:**
- Consumes: `fetchFamily`, `FamilyState` (Task 7), `PORTAL_COPY[locale].family` (Task 8), `FamilyCenter` (Task 10 — until Task 10 lands, the page renders a placeholder; see Step 4).
- Produces: context fields `family: FamilyState`, `selectedFamily: PortalCaseFamily | null`, `reloadFamily: () => void`; provider prop `familyLoader?: () => Promise<FamilyState>` (default `fetchFamily`); `StatCards` prop `familyHref?: string`.

- [ ] **Step 1: Write failing tests**

Add to `PortalDataProvider.test.tsx` (follow the existing documents tests in that file for render helpers; the key assertions):

```tsx
it('loads the family for EB-3 clients and picks the selected case', async () => {
  const familyLoader = vi.fn().mockResolvedValue({ status: 'ready', cases: [{ eb3_case_id: EB3_ID, stage: 'nvc', people: [], requests: [] }] });
  // render the provider with an EB-3 portal loader (as the documents test does) and familyLoader
  // then read usePortalData() in a probe component:
  await waitFor(() => expect(probe().family.status).toBe('ready'));
  expect(probe().selectedFamily?.eb3_case_id).toBe(EB3_ID);
  expect(familyLoader).toHaveBeenCalledTimes(1);
});

it('keeps ready family data when a quiet reload fails', async () => {
  const familyLoader = vi.fn()
    .mockResolvedValueOnce({ status: 'ready', cases: [] })
    .mockResolvedValueOnce({ status: 'error' });
  // render, wait for ready, call probe().reloadFamily() inside act(), then:
  await waitFor(() => expect(familyLoader).toHaveBeenCalledTimes(2));
  expect(probe().family.status).toBe('ready');
});

it('never loads the family for a client without EB-3', async () => {
  const familyLoader = vi.fn();
  // render with a non-EB-3 portal loader
  await waitFor(() => expect(probe().state.status).toBe('ready'));
  expect(familyLoader).not.toHaveBeenCalled();
});
```

Write these with the exact helper names already used in the file (it has a probe/consumer pattern for `documents` — copy it, swapping `documents`→`family`, `documentsLoader`→`familyLoader`, `reloadDocuments`→`reloadFamily`).

Add to `PortalShell.test.tsx`:

```tsx
it('shows Family between Case Details and Documents', () => {
  // render the shell with an EB-3 client as the existing nav test does (locale 'en')
  const links = screen.getAllByRole('link').map((a) => a.textContent);
  expect(links.slice(0, 4)).toEqual(['Overview', 'Case Details', 'Family', 'Documents']);
});
```
(Use the existing test's exact labels for Overview/Case Details if they differ.)

Create `page.test.tsx` for the route:

```tsx
// apps/website/src/app/[locale]/portal/(main)/family/page.test.tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const data = vi.fn();
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }) }));
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => data() }));
vi.mock('@/components/portal/family/FamilyCenter', () => ({ FamilyCenter: (p: { family: { eb3_case_id: string } }) => <p>center {p.family.eb3_case_id}</p> }));

import FamilyPage from './page';

const selected = { id: 'c1', stage: 'nvc' };
const ready = { status: 'ready', data: { eb3: [selected] }, notice: null };

describe('FamilyPage', () => {
  it('shows the family center for the selected case', () => {
    data.mockReturnValue({ state: ready, retry: vi.fn(), selected, family: { status: 'ready', cases: [] }, selectedFamily: { eb3_case_id: 'c1', stage: 'nvc', people: [], requests: [] }, reloadFamily: vi.fn() });
    render(<FamilyPage />);
    expect(screen.getByText('center c1')).toBeInTheDocument();
  });

  it('offers a retry when the family fails to load', () => {
    const reloadFamily = vi.fn();
    data.mockReturnValue({ state: ready, retry: vi.fn(), selected, family: { status: 'error' }, selectedFamily: null, reloadFamily });
    render(<FamilyPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('We could not load your family details.');
    screen.getByRole('button', { name: 'Try again' }).click();
    expect(reloadFamily).toHaveBeenCalled();
  });
});
```

Add to an Overview/StatCards test (create `apps/website/src/components/portal/overview/StatCards.test.tsx` if none exists):

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatCards } from './StatCards';
import { PORTAL_COPY } from '@/lib/portal/copy';
import { eb3Case } from '@/lib/portal/test-fixtures';

describe('StatCards family link', () => {
  it('links the family count to the Family page', () => {
    const copy = PORTAL_COPY.en;
    render(<StatCards eb3={eb3Case({ dependents_count: 2 })} pending={0} text={copy.eb3Portal} stageLabels={copy.eb3Stage} familyHref="/en/portal/family" />);
    expect(screen.getByRole('link', { name: /Family Members\s*3/ })).toHaveAttribute('href', '/en/portal/family');
  });
});
```
(Check `test-fixtures.ts` for the actual fixture helper name and signature — slice A/B tests use it; adapt the call, not the assertion.)

- [ ] **Step 2: Run to verify failures**

Run: `cd apps/website && npx vitest run src/components/portal "src/app/[locale]/portal/(main)/family"`
Expected: FAIL on the new cases.

- [ ] **Step 3: Implement the provider changes**

In `PortalDataProvider.tsx`:
- import `fetchFamily, type FamilyState` from `@/lib/portal/fetch` and `type PortalCaseFamily` from `@/lib/portal/family`;
- add to `PortalContextValue`: `family: FamilyState; selectedFamily: PortalCaseFamily | null; reloadFamily: () => void;`
- add prop `familyLoader = fetchFamily` (type `() => Promise<FamilyState>`);
- add state + effect + reload exactly mirroring documents:
  ```tsx
  const [family, setFamily] = useState<FamilyState>({ status: 'idle' });
  const [familyAttempt, setFamilyAttempt] = useState(0);

  useEffect(() => {
    if (!hasEb3) return;
    let alive = true;
    familyLoader().then((next) => {
      if (alive) setFamily((prev) => (next.status === 'error' && prev.status === 'ready' ? prev : next));
    });
    return () => {
      alive = false;
    };
  }, [hasEb3, familyLoader, familyAttempt]);

  const reloadFamily = useCallback(() => {
    setFamily((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    setFamilyAttempt((n) => n + 1);
  }, []);

  const selectedFamily =
    family.status === 'ready' && selected ? family.cases.find((c) => c.eb3_case_id === selected.id) ?? null : null;
  ```
- add `family, selectedFamily, reloadFamily` to the `useMemo` value and its dependency list.

(The `setFamily` inside `.then` is in a promise callback, not synchronously in the effect body — same as documents, so the setState-in-effect lint rule does not fire.)

- [ ] **Step 4: Nav, StatCards, Overview, route**

`PortalShell.tsx` items:
```tsx
  const items = [
    { href: base, label: text.navOverview, active: pathname === base },
    { href: `${base}/case`, label: text.navCase, active: pathname.startsWith(`${base}/case`) },
    { href: `${base}/family`, label: copy.family.nav, active: pathname.startsWith(`${base}/family`) },
    { href: `${base}/documents`, label: copy.documents.nav, active: pathname.startsWith(`${base}/documents`) },
  ];
```

`StatCards.tsx`: add `import Link from 'next/link';`, a `familyHref?: string` prop, give the family stat an `href: familyHref` (others `href: undefined`), and render:
```tsx
{stats.map((s) => {
  const body = (
    <>
      <dt className="text-xs text-muted-foreground">{s.label}</dt>
      <dd className="mt-1 text-lg font-semibold text-charcoal">{s.value}</dd>
    </>
  );
  const box = `block rounded-2xl border p-4 ${s.warn ? 'border-amber-200 bg-amber-50/60' : 'border-border bg-white'}`;
  return s.href ? (
    <Link key={s.label} href={s.href} className={`${box} hover:border-primary/40`}>{body}</Link>
  ) : (
    <div key={s.label} className={box}>{body}</div>
  );
})}
```
(A `<dt>/<dd>` pair inside an `<a>` inside `<dl>` is valid HTML5 when the `<a>` wraps the group, like the existing `<div>`.)

`Overview.tsx`: pass `familyHref={`/${locale}/portal/family`}` to `<StatCards …/>` (use the locale variable already in scope there; if the component receives `locale` as a prop use that).

Create the route:

```tsx
// apps/website/src/app/[locale]/portal/(main)/family/page.tsx
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { FamilyCenter } from "@/components/portal/family/FamilyCenter";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

export default function FamilyPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry, selected, family, selectedFamily, reloadFamily } = usePortalData();

  if (state.status === "loading") return <PortalSpinner />;
  if (state.status === "error" || !selected) {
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
  if (family.status === "idle" || family.status === "loading") return <PortalSpinner />;
  if (family.status === "error") {
    return (
      <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
        {copy.family.loadError}{" "}
        <button type="button" onClick={reloadFamily} className="font-semibold underline">{copy.family.retry}</button>
      </div>
    );
  }
  const data = selectedFamily ?? { eb3_case_id: selected.id, stage: selected.stage, people: [], requests: [] };
  return <FamilyCenter key={selected.id} family={data} locale={locale} onChanged={reloadFamily} />;
}
```

Because `FamilyCenter` arrives in Task 10, create a temporary stub now so this task builds on its own:

```tsx
// apps/website/src/components/portal/family/FamilyCenter.tsx  (replaced in Task 10)
import type { PortalLocale } from '@/lib/portal/copy';
import type { PortalCaseFamily } from '@/lib/portal/family';

export function FamilyCenter({ family }: { family: PortalCaseFamily; locale: PortalLocale; onChanged: () => void }) {
  return <p>{family.people.length}</p>;
}
```

- [ ] **Step 5: Run tests, types, lint**

Run: `cd apps/website && npx vitest run && npx tsc --noEmit && pnpm lint`
Expected: all PASS, lint clean.

- [ ] **Step 6: Commit**

```bash
git add apps/website/src/components/portal/PortalDataProvider.tsx apps/website/src/components/portal/PortalDataProvider.test.tsx apps/website/src/components/portal/PortalShell.tsx apps/website/src/components/portal/PortalShell.test.tsx apps/website/src/components/portal/overview/StatCards.tsx apps/website/src/components/portal/overview/StatCards.test.tsx apps/website/src/components/portal/overview/Overview.tsx "apps/website/src/app/[locale]/portal/(main)/family" apps/website/src/components/portal/family/FamilyCenter.tsx
git commit -m "feat(website): Family route, nav item and Overview link with family data loading

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Website Family page UI

**Files:**
- Replace: `apps/website/src/components/portal/family/FamilyCenter.tsx`
- Create: `apps/website/src/components/portal/family/FamilyBadges.tsx`
- Create: `apps/website/src/components/portal/family/CorrectionDialog.tsx`
- Tests: `apps/website/src/components/portal/family/FamilyCenter.test.tsx`, `apps/website/src/components/portal/family/CorrectionDialog.test.tsx`

**Interfaces:**
- Consumes: everything from Tasks 7–8; `supabase` from `@/lib/supabase`; a date formatter — reuse the one slice B uses for dates in `ReceivedList.tsx`/`documents.ts` (grep `formatDate\|toLocaleDateString` in `src/lib/portal`); if none is exported, add `export const formatPortalDate = (iso: string, locale: PortalLocale) => new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso))` to `family.ts` with a test.
- Produces: `FamilyCenter({ family, locale, onChanged, today? })` (`today` defaults to `todayInTexas()`, injectable for tests); `FamilyBadges({ person, today, text })`; `CorrectionDialog({ caseId, person, locale, onClose, onSent, send? })` where `send` defaults to `(args) => requestFamilyChange(supabase, args)`.

- [ ] **Step 1: Write the FamilyCenter test**

```tsx
// apps/website/src/components/portal/family/FamilyCenter.test.tsx
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FamilyPerson, PortalCaseFamily } from '@/lib/portal/family';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));
import { FamilyCenter } from './FamilyCenter';

const TODAY = '2026-12-06';
const principal: FamilyPerson = {
  id: null, relation: 'principal', first_name: 'Lan', middle_name: null, last_name: 'Nguyen', date_of_birth: '1988-03-10',
  country_of_birth: 'Vietnam', citizenship_country: 'Vietnam', passport_last4: '4567', passport_expires_on: '2027-02-01',
  applicant_status: 'principal', client_note: null, client_updated_at: null,
};
const child: FamilyPerson = {
  id: 'd1', relation: 'child', first_name: 'Bao', middle_name: null, last_name: 'Tran', date_of_birth: '2015-06-01',
  country_of_birth: null, citizenship_country: null, passport_last4: null, passport_expires_on: null,
  applicant_status: 'included', client_note: 'Bring the birth certificate', client_updated_at: '2026-12-01T00:00:00Z',
};
const family = (over: Partial<PortalCaseFamily> = {}): PortalCaseFamily => ({ eb3_case_id: 'c1', stage: 'nvc', people: [principal, child], requests: [], ...over });

describe('FamilyCenter', () => {
  it('lists everyone with role, age, category and status badges', () => {
    render(<FamilyCenter family={family()} locale="en" onChanged={vi.fn()} today={TODAY} />);
    const list = screen.getByRole('list', { name: 'Family' });
    const lan = within(list).getByRole('button', { name: /Lan Nguyen/ });
    expect(lan).toHaveTextContent('Principal applicant');
    expect(lan).toHaveTextContent('38 years old');
    expect(lan).toHaveTextContent('Complete');
    expect(lan).toHaveTextContent('Passport expiring');
    const bao = within(list).getByRole('button', { name: /Bao Tran/ });
    expect(bao).toHaveTextContent('Child');
    expect(bao).toHaveTextContent('11 years old');
    expect(bao).toHaveTextContent('Included');
    expect(bao).toHaveTextContent('Incomplete');
  });

  it('shows details with a masked passport and what is still needed', () => {
    render(<FamilyCenter family={family()} locale="en" onChanged={vi.fn()} today={TODAY} />);
    const details = screen.getByRole('region', { name: 'Lan Nguyen' });
    expect(within(details).getByText('••••4567')).toBeInTheDocument();
    expect(within(details).queryByText(/C1234567/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Bao Tran/ }));
    const baoDetails = screen.getByRole('region', { name: 'Bao Tran' });
    expect(within(baoDetails).getByText('Manna still needs: citizenship, passport number, a valid passport expiry date')).toBeInTheDocument();
    expect(within(baoDetails).getByText('Bring the birth certificate')).toBeInTheDocument();
    expect(within(baoDetails).getAllByText('Not provided').length).toBeGreaterThan(0);
  });

  it('shows this person’s requests with status and reply, and tolerates a request for a removed person', () => {
    render(
      <FamilyCenter
        family={family({
          requests: [
            { id: 'r1', dependent_id: null, person_label: 'Lan Nguyen', message: 'Middle name is Thi', status: 'resolved', staff_reply: 'Fixed', created_at: '2026-12-02T00:00:00Z', resolved_at: '2026-12-03T00:00:00Z' },
            { id: 'r2', dependent_id: 'gone', person_label: 'Old Name', message: 'x', status: 'open', staff_reply: null, created_at: '2026-12-01T00:00:00Z', resolved_at: null },
          ],
        })}
        locale="en"
        onChanged={vi.fn()}
        today={TODAY}
      />,
    );
    const details = screen.getByRole('region', { name: 'Lan Nguyen' });
    expect(within(details).getByText('Middle name is Thi')).toBeInTheDocument();
    expect(within(details).getByText('Handled')).toBeInTheDocument();
    expect(within(details).getByText(/Fixed/)).toBeInTheDocument();
    expect(within(details).queryByText('Old Name')).toBeNull();
  });

  it('opens the correction dialog for the selected person', () => {
    render(<FamilyCenter family={family()} locale="en" onChanged={vi.fn()} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: 'Request a correction' }));
    expect(screen.getByRole('dialog', { name: 'Request a correction for Lan Nguyen' })).toBeInTheDocument();
  });

  it('is read-only on a cancelled case', () => {
    render(<FamilyCenter family={family({ stage: 'cancelled' })} locale="en" onChanged={vi.fn()} today={TODAY} />);
    expect(screen.queryByRole('button', { name: 'Request a correction' })).toBeNull();
    expect(screen.getByText('This case is closed, so corrections can no longer be requested here.')).toBeInTheDocument();
  });

  it('explains an empty family and shows the footnote, in Vietnamese too', () => {
    render(<FamilyCenter family={family({ people: [principal] })} locale="vi" onChanged={vi.fn()} today={TODAY} />);
    expect(screen.getByText('Hồ sơ chưa có người đi kèm nào. Nếu thiếu ai, bạn hãy gửi yêu cầu sửa.')).toBeInTheDocument();
    expect(screen.getByText('Thông tin pháp lý chỉ Manna được sửa. Tuổi được tính từ ngày sinh.')).toBeInTheDocument();
    expect(screen.getAllByText(/38 tuổi/).length).toBeGreaterThan(0);
  });

  it('shows "—" for an age it cannot compute', () => {
    render(<FamilyCenter family={family({ people: [{ ...principal, date_of_birth: '2030-01-01' }] })} locale="en" onChanged={vi.fn()} today={TODAY} />);
    expect(screen.getByRole('button', { name: /Lan Nguyen/ })).toHaveTextContent('—');
  });
});
```

- [ ] **Step 2: Write the CorrectionDialog test**

```tsx
// apps/website/src/components/portal/family/CorrectionDialog.test.tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FamilyPerson } from '@/lib/portal/family';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));
import { CorrectionDialog } from './CorrectionDialog';

const person: FamilyPerson = {
  id: 'd1', relation: 'child', first_name: 'Bao', middle_name: null, last_name: 'Tran', date_of_birth: null,
  country_of_birth: null, citizenship_country: null, passport_last4: null, passport_expires_on: null,
  applicant_status: 'included', client_note: null, client_updated_at: null,
};

function setup(send = vi.fn().mockResolvedValue('r1')) {
  const onClose = vi.fn();
  const onSent = vi.fn();
  render(<CorrectionDialog caseId="c1" person={person} locale="en" onClose={onClose} onSent={onSent} send={send} />);
  return { send, onClose, onSent, box: screen.getByLabelText('What should we correct?') };
}

describe('CorrectionDialog', () => {
  it('sends once, shows success, and reports the change', async () => {
    let resolve!: (v: string) => void;
    const send = vi.fn().mockReturnValue(new Promise<string>((r) => (resolve = r)));
    const { onSent, box } = setup(send);
    fireEvent.change(box, { target: { value: 'DOB is 2015-06-02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sending…' }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ caseId: 'c1', dependentId: 'd1', message: 'DOB is 2015-06-02' });
    resolve('r1');
    expect(await screen.findByText('Sent. Manna will update your details and reply here.')).toBeInTheDocument();
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it('refuses empty and too-long text without calling the server', () => {
    const { send, box } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please write what should be corrected.');
    fireEvent.change(box, { target: { value: 'x'.repeat(1001) } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please keep it under 1000 characters.');
    expect(send).not.toHaveBeenCalled();
  });

  it('shows an error when the server refuses or throws, and lets the client retry', async () => {
    const send = vi.fn().mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('r1');
    const { box } = setup(send);
    fireEvent.change(box, { target: { value: 'fix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not send your request. Please try again.');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not send your request.');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Sent. Manna will update your details and reply here.')).toBeInTheDocument();
  });

  it('ignores Close while sending, closes otherwise', async () => {
    let resolve!: (v: string) => void;
    const send = vi.fn().mockReturnValue(new Promise<string>((r) => (resolve = r)));
    const { onClose, box } = setup(send);
    fireEvent.change(box, { target: { value: 'fix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).not.toHaveBeenCalled();
    resolve('r1');
    await screen.findByText('Sent. Manna will update your details and reply here.');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 3: Run to verify they fail**

Run: `cd apps/website && npx vitest run src/components/portal/family`
Expected: FAIL.

- [ ] **Step 4: Implement `FamilyBadges.tsx`**

```tsx
import type { FamilyCopy } from '@/lib/portal/family-copy';
import { isComplete, passportState, type FamilyPerson } from '@/lib/portal/family';

export function FamilyBadges({ person, today, text }: { person: FamilyPerson; today: string; text: FamilyCopy }) {
  const complete = isComplete(person, today);
  const passport = passportState(person.passport_expires_on, today);
  return (
    <span className="flex flex-wrap gap-1.5">
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${complete ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
        {complete ? text.complete : text.incomplete}
      </span>
      {passport === 'expiring' && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">{text.passportExpiring}</span>}
      {passport === 'expired' && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">{text.passportExpired}</span>}
    </span>
  );
}
```

- [ ] **Step 5: Implement `CorrectionDialog.tsx`**

```tsx
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { fullName, MAX_REQUEST_LENGTH, type FamilyPerson } from '@/lib/portal/family';
import { requestFamilyChange } from '@/lib/portal/family-request';
import { supabase } from '@/lib/supabase';

type Send = (args: { caseId: string; dependentId: string | null; message: string }) => Promise<string | null>;
const defaultSend: Send = (args) => requestFamilyChange(supabase, args);

export function CorrectionDialog({
  caseId,
  person,
  locale,
  onClose,
  onSent,
  send = defaultSend,
}: {
  caseId: string;
  person: FamilyPerson;
  locale: PortalLocale;
  onClose: () => void;
  onSent: () => void;
  send?: Send;
}) {
  const t = PORTAL_COPY[locale].family.dialog;
  const ids = useId();
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const name = fullName(person);

  useEffect(() => {
    boxRef.current?.focus();
  }, []);

  function close() {
    if (busy) return;
    onClose();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const text = message.trim();
    if (text === '') return setError(t.empty);
    if (text.length > MAX_REQUEST_LENGTH) return setError(t.tooLong);
    setBusy(true);
    setError(null);
    try {
      const id = await send({ caseId, dependentId: person.id, message: text });
      if (id) {
        setDone(true);
        onSent();
      } else {
        setError(t.error);
      }
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 sm:items-center" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 sm:max-w-lg sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && close()}
      >
        <h2 id={`${ids}-title`} className="text-base font-semibold text-charcoal">{t.title(name)}</h2>
        {done ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-emerald-700">{t.sent}</p>
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">{t.close}</button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <label htmlFor={`${ids}-msg`} className="block text-sm font-medium text-charcoal">{t.label}</label>
            <textarea
              id={`${ids}-msg`}
              ref={boxRef}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t.placeholder}
              rows={4}
              className="w-full rounded-lg border border-border px-3 py-2 text-sm text-charcoal outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className="rounded-lg px-4 py-2 text-sm font-medium text-charcoal hover:bg-muted">{t.cancel}</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                {busy ? t.sending : t.send}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
```

Note on "sends once": the Send button is `disabled` while busy AND `submit` returns early when `busy` — a second click on the disabled "Sending…" button does nothing.

- [ ] **Step 6: Implement `FamilyCenter.tsx`** (replaces the Task 9 stub)

```tsx
'use client';

import { useState } from 'react';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import {
  ageOn, formatPortalDate, fullName, missingFields, todayInTexas, type FamilyPerson, type PortalCaseFamily,
} from '@/lib/portal/family';
import { CorrectionDialog } from './CorrectionDialog';
import { FamilyBadges } from './FamilyBadges';

const personKey = (p: FamilyPerson) => p.id ?? 'principal';

export function FamilyCenter({
  family,
  locale,
  onChanged,
  today = todayInTexas(),
}: {
  family: PortalCaseFamily;
  locale: PortalLocale;
  onChanged: () => void;
  today?: string;
}) {
  const text = PORTAL_COPY[locale].family;
  const [selectedKey, setSelectedKey] = useState<string>(family.people[0] ? personKey(family.people[0]) : 'principal');
  const [dialogOpen, setDialogOpen] = useState(false);
  const cancelled = family.stage === 'cancelled';
  const selected = family.people.find((p) => personKey(p) === selectedKey) ?? family.people[0] ?? null;
  const ageText = (p: FamilyPerson) => {
    const age = ageOn(p.date_of_birth, today);
    return age === null ? text.noAge : text.age(age);
  };
  const value = (v: string | null) => (v && v.trim() !== '' ? v : text.notProvided);
  const requestsFor = (p: FamilyPerson) => family.requests.filter((r) => r.dependent_id === p.id);
  const dependents = family.people.filter((p) => p.relation !== 'principal');

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-charcoal">{text.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{text.intro}</p>
      </header>

      {cancelled && <p className="rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground">{text.cancelledNote}</p>}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-6">
        <div className="space-y-3">
          <ul aria-label={text.title} className="divide-y divide-border rounded-2xl border border-border bg-white">
            {family.people.map((p) => {
              const active = selected !== null && personKey(p) === personKey(selected);
              return (
                <li key={personKey(p)}>
                  <button
                    type="button"
                    onClick={() => setSelectedKey(personKey(p))}
                    aria-pressed={active}
                    className={`flex w-full flex-col gap-1 px-4 py-3 text-left ${active ? 'bg-teal-light/50' : 'hover:bg-muted/40'}`}
                  >
                    <span className="text-xs text-muted-foreground">{text.relation[p.relation]}</span>
                    <span className="font-medium text-charcoal">{fullName(p)}</span>
                    <span className="text-sm text-muted-foreground">{ageText(p)} · {text.status[p.applicant_status]}</span>
                    <FamilyBadges person={p} today={today} text={text} />
                  </button>
                </li>
              );
            })}
          </ul>
          {dependents.length === 0 && <p className="text-sm text-muted-foreground">{text.noDependents}</p>}
        </div>

        {selected && (
          <section aria-label={fullName(selected)} className="mt-6 space-y-5 rounded-2xl border border-border bg-white p-5 lg:mt-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs text-muted-foreground">{text.relation[selected.relation]}</p>
                <h2 className="text-lg font-semibold text-charcoal">{fullName(selected)}</h2>
              </div>
              {!cancelled && (
                <button type="button" onClick={() => setDialogOpen(true)} className="rounded-lg border border-primary px-3 py-1.5 text-sm font-semibold text-primary hover:bg-teal-light/40">
                  {text.requestButton}
                </button>
              )}
            </div>

            {(() => {
              const missing = missingFields(selected, today);
              return missing.length > 0 ? (
                <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{text.stillNeeds(missing.map((m) => text.missing[m]).join(', '))}</p>
              ) : null;
            })()}

            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {[
                [text.fields.firstName, value(selected.first_name)],
                [text.fields.middleName, value(selected.middle_name)],
                [text.fields.lastName, value(selected.last_name)],
                [text.fields.dateOfBirth, selected.date_of_birth ? formatPortalDate(selected.date_of_birth, locale) : text.notProvided],
                [text.fields.age, ageText(selected)],
                [text.fields.countryOfBirth, value(selected.country_of_birth)],
                [text.fields.citizenship, value(selected.citizenship_country)],
                [text.fields.passport, selected.passport_last4 ? text.passportMasked(selected.passport_last4) : text.notProvided],
                [text.fields.passportExpiry, selected.passport_expires_on ? formatPortalDate(selected.passport_expires_on, locale) : text.notProvided],
                [text.fields.category, text.status[selected.applicant_status]],
              ].map(([label, v]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 text-charcoal">{v}</dd>
                </div>
              ))}
            </dl>

            {selected.client_note && (
              <div>
                <p className="text-xs text-muted-foreground">{text.fields.note}</p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm text-charcoal">{selected.client_note}</p>
              </div>
            )}
            {selected.client_updated_at && (
              <p className="text-xs text-muted-foreground">{text.lastUpdated(formatPortalDate(selected.client_updated_at, locale))}</p>
            )}

            <div>
              <h3 className="text-sm font-semibold text-charcoal">{text.requestsTitle}</h3>
              {requestsFor(selected).length === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">{text.noRequests}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {requestsFor(selected).map((r) => (
                    <li key={r.id} className="rounded-xl border border-border p-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">{text.sentOn(formatPortalDate(r.created_at, locale))}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.status === 'open' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                          {text.requestStatus[r.status]}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-charcoal">{r.message}</p>
                      {r.staff_reply && <p className="mt-2 text-muted-foreground">{text.reply}: {r.staff_reply}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}
      </div>

      <p className="text-xs text-muted-foreground">{text.footnote}</p>

      {dialogOpen && selected && (
        <CorrectionDialog caseId={family.eb3_case_id} person={selected} locale={locale} onClose={() => setDialogOpen(false)} onSent={onChanged} />
      )}
    </div>
  );
}
```

Add `formatPortalDate` to `lib/portal/family.ts` (if no existing portal date formatter is exported) with a test in `family.test.ts`:
```ts
it('formats ISO dates and timestamps without shifting the day', () => {
  expect(formatPortalDate('2026-03-10', 'en')).toBe('Mar 10, 2026');
  expect(formatPortalDate('2026-12-01T00:00:00Z', 'en')).toBe('Dec 1, 2026');
});
```
```ts
export const formatPortalDate = (iso: string, locale: 'en' | 'vi'): string =>
  new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));
```

- [ ] **Step 7: Run tests, types, lint, build**

Run: `cd apps/website && npx vitest run && npx tsc --noEmit && pnpm lint && pnpm build 2>&1 | grep -E "portal/family|Compiled|Error"`
Expected: all PASS; build lists `/en/portal/family` and `/vi/portal/family`.

- [ ] **Step 8: Commit**

```bash
git add apps/website/src/components/portal/family apps/website/src/lib/portal/family.ts apps/website/src/lib/portal/family.test.ts
git commit -m "feat(website): Family page with member list, details and correction requests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: ROADMAP

**Files:**
- Modify: `docs/ROADMAP.md`

- [ ] **Step 1:** Under "📌 Việc cần làm" (near the slice B owner to-do, line ~24) add:

```markdown
- [ ] **Portal EB-3 lát C (Gia đình):** (1) áp migration 028 TRƯỚC khi merge/deploy (chờ chủ duyệt); (2) Internal App → khách hàng thử → nhập Quốc tịch + Số hộ chiếu + Ngày hết hạn; (3) hồ sơ EB-3 thử → thẻ Family → thêm 1 vợ/chồng + 1 con với hộ chiếu → thấy tuổi, nhãn Đủ/Còn thiếu, hộ chiếu sắp hết hạn; (4) trên điện thoại, khách thử → Gia đình → thấy đủ người, hộ chiếu chỉ ••••1234 → bấm "Yêu cầu sửa" gửi 1 dòng; (5) Internal App → "Family correction requests" → trả lời + Mark handled → portal thấy "Đã xử lý" + câu trả lời.
```

and after the slice B entry (line ~141) add:

```markdown
- [x] **Portal EB-3 lát C (Gia đình) — CODE XONG <date> (chờ áp migration 028 + deploy)** (spec `specs/2026-12-06-eb3-portal-slice-c-family-design.md`, plan `plans/2026-12-06-eb3-portal-slice-c-family.md`, nhánh `claude/eb3-portal-slice-c`): trang **Gia đình** trong portal (mỗi người: vai trò, tuổi tự tính, diện Đi cùng / Đi sau / Khác, nhãn Đủ thông tin / Còn thiếu, cảnh báo hộ chiếu sắp hết hạn <6 tháng; chi tiết có hộ chiếu ••••4 số cuối, ghi chú từ Manna; nút **Yêu cầu sửa** + danh sách yêu cầu có trạng thái và câu trả lời); ô "Thành viên gia đình" ở Overview mở trang này. Internal app: form khách thêm Quốc tịch / Số hộ chiếu / Ngày hết hạn; thẻ **Family** (đương đơn chính ở dòng đầu, người đi kèm có họ/tên đệm/tên, nơi sinh, quốc tịch, hộ chiếu, diện, ghi chú cho khách + nội bộ) + thẻ **Family correction requests**. Migration 028. Không tính CSPA. Kiểm: <numbers>.
```
(Replace `<date>` and `<numbers>` with the real date and test counts at the time.)

- [ ] **Step 2: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs(roadmap): EB-3 portal slice C code complete, owner to-dos

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Rollout (controller only, after owner yes)

1. Pre-checks on prod: no `eb3_family_change_requests` table, no `portal_my_family`, `eb3_events` constraints as in 027, count of `eb3_dependents` (expect 0; if not 0, read their `full_name`s before the backfill).
2. Apply `028_eb3_family.sql` via MCP `apply_migration` with the outer `BEGIN;`/`COMMIT;` stripped (or owner runs it in the SQL editor).
3. Structure query (grants, RLS, policies, function ACLs/config, new columns).
4. Role matrix DO block (rollback-only; write `o := o || text '…'`; set admin claims before changing `profiles.role`): anon denied on table + both RPCs; plain user `[]` + request denied; client sees principal + dependents, `passport_last4` only (assert the full test number is absent from the JSON), no `internal_note`, can request, 21st open request refused, cancelled case refused, other-case dependent refused; staff reads/updates requests, cannot INSERT directly; admin deletes; `full_name` derived without double spaces; `client_updated_at` unchanged by an internal-note-only edit.
5. Residue check, then merge/push with owner approval, then owner smoke (ROADMAP item).
