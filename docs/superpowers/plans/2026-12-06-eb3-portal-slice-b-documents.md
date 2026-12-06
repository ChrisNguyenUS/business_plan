# EB-3 Client Portal — Slice B (Document Center) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** EB-3 clients see which documents Manna needs from each family member, upload them (new version per upload, never overwritten), re-upload when asked, and download what Manna sends; staff request, review and send documents from the EB-3 case page in the internal app.

**Architecture:** Migration 027 (internal_app series) adds `document_categories`, `eb3_document_requests`, `eb3_document_files`, a staff-only `document_update` event kind, bucket limits and two client Storage policies backed by SECURITY DEFINER helpers, plus three client RPCs. The browser uploads straight to the private `documents` bucket (no API route: Vercel caps bodies at 4.5 MB) and then calls an RPC that records the version. The internal app gets a Documents card on the case page and an admin categories page; the website portal gets a Documents page, and Overview counts and lists document actions. All logic lives in pure, tested modules; components only render.

**Tech Stack:** Next.js (App Router) + React + Tailwind on both apps; Supabase (Postgres RLS, Storage RLS, SECURITY DEFINER RPC); internal_app tests = Jest + Testing Library (`pnpm test`), website tests = Vitest + Testing Library (`pnpm test`); TypeScript strict.

**Spec:** `docs/superpowers/specs/2026-12-06-eb3-portal-slice-b-documents-design.md` (Task 0 makes two small amendments to it).

## Global Constraints

- Migrations live only in `apps/internal_app/supabase/migrations/`; this slice is `027_eb3_documents.sql`. Never add files to the root `supabase/` dir.
- Every portal-visible field has a staff editor in the internal app in this same slice (owner rule 2026-12-05).
- Clients touch the new tables only through `portal_my_documents()`, `portal_record_document_file(...)`, `portal_add_other_document(...)`. No client policies on the new tables. `authenticated` is not staff: every staff policy calls `is_staff_or_admin()` / `is_admin()`.
- `internal_note` never appears in RPC output or in any website type. Staff-only `document_update` events always have `client_visible = false` and their body never contains note text.
- New table: `REVOKE ALL … FROM anon, PUBLIC, authenticated`, then grant only what policies use. Every new SECURITY DEFINER function: `SET search_path = ''`, `REVOKE ALL … FROM PUBLIC, anon`, `GRANT EXECUTE … TO authenticated`. Trigger functions: `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated`.
- Files: PDF, JPG/JPEG, PNG only (`application/pdf`, `image/jpeg`, `image/png`); at most 10 MB = `10485760` bytes. Object path `eb3/<case_id>/<request_id>/<uuid>.<pdf|jpg|png>`; the object name never contains the client's file name.
- Clients can never update or delete a Storage object or a file row. A new upload is always a new row and a new object.
- Downloads use signed URLs valid for 300 seconds; never public URLs.
- All portal text lives in `apps/website/src/lib/portal/` copy modules for both `vi` and `en`. Internal app text is English (as today).
- Visual language: existing tokens only (website: `text-charcoal`, `text-muted-foreground`, `border-border`, `bg-white`, `bg-teal-light text-primary`, `rounded-2xl`, the `StatusBadge` tones; internal app: `border-line`, `text-fg`, `text-fg-secondary`, `text-fg-tertiary`, `bg-background`, `Button`). No gradients.
- Keep everything slice A built working: Overview, Case Details, the shell rules, `PortalView` for non-EB-3 clients, `/portal/claim` outside the provider.
- `setState` directly inside `useEffect` is a lint error in both apps; set state from promise callbacks or event handlers.
- Project rule (CLAUDE.md): atomic commits, one logical change each; commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never run destructive git commands (`git checkout -- .`, `git reset --hard`, `git clean`, `git stash drop`).
- Work on branch `claude/eb3-portal-slice-b` (already created; the spec is committed there).

## Review Focus

Failure modes the spec implies but no feature test names; each has a test in the owning task.

1. A client trying to put a file into another client's case, into an approved / not-applicable request, or into a `from_manna` request must be refused by Storage and by the record RPC (Task 1 contract test; Task 6 prod matrix).
2. Pressing "Generate standard checklist" twice, or after staff renamed an item, must not create duplicates (Task 2 test `missingChecklist skips what exists`; Task 1 partial unique index).
3. A child born exactly 16 years before today needs a police clearance; one day younger does not; unknown date of birth includes it (Task 2 age tests).
4. A file of exactly 10 MB is accepted, 10 MB + 1 byte is refused, a `.heic` or a PDF renamed with a wrong type is refused before any upload starts (Task 2 `checkFile`, Task 7 `checkUpload`, Task 11 dialog test).
5. When the documents RPC fails, Overview must still render (no document items) and the Documents page must show the error with a retry (Task 8 `fetchDocuments` test, Task 10 provider test, Task 12 Overview test).
6. A request whose `dependent_id` was deleted, or whose person is missing from `people`, must still render under the principal, never crash (Task 7 `personFor` test).

## File Structure

**internal_app** (`apps/internal_app`)

| File | Responsibility |
|---|---|
| `supabase/migrations/027_eb3_documents.sql` (new) | Tables, triggers, RLS, event kind, bucket limits, storage policies, client RPCs |
| `__tests__/lib/eb3/migration-027.test.ts` (new) | Contract test for 027 |
| `src/lib/eb3/documents.ts` (new) | Pure: statuses, labels, checklist, parsing, file checks, storage path, audit text |
| `src/lib/eb3/documents-db.ts` (new) | All reads/writes for requests, files, categories, signed URLs |
| `src/actions/eb3-documents.ts` (new) | Server actions for the case page |
| `src/actions/document-categories.ts` (new) | Server actions for the categories page |
| `src/lib/eb3/document-upload.ts` (new) | Browser upload of a staff file, then the record action |
| `src/lib/eb3/types.ts` (modify) | `Eb3Event.kind` gains `document_update` |
| `src/components/eb3/Eb3Documents.tsx`, `Eb3DocumentForm.tsx`, `Eb3DocumentReview.tsx` (new) | Staff Documents card |
| `src/app/(app)/eb3/[id]/page.tsx` (modify) | Loads documents, renders the card |
| `src/app/(app)/document-categories/page.tsx` (new), `src/components/documents/DocumentCategoriesEditor.tsx` (new) | Admin categories page |
| `src/components/layout/nav-config.ts` (modify) | Admin nav item |

**website** (`apps/website/src`)

| File | Responsibility |
|---|---|
| `lib/portal/documents.ts` (new) | Types, defensive parsing, counts, grouping, actions, activity, file checks, sizes |
| `lib/portal/document-upload.ts` (new) | Upload + record, add "Other", signed URL |
| `lib/portal/documents-copy.ts` (new), `lib/portal/copy.ts` (modify) | Documents copy vi/en, attached as `copy.documents` |
| `lib/portal/fetch.ts` (modify) | `fetchDocuments()` |
| `components/portal/PortalDataProvider.tsx`, `PortalShell.tsx` (modify) | Documents state + reload, nav item |
| `components/portal/documents/*.tsx` (new) | Document Center page pieces + upload dialog |
| `app/[locale]/portal/(main)/documents/page.tsx` (new) | Route |
| `components/portal/overview/{Overview,StatCards,NextActions}.tsx`, `app/[locale]/portal/(main)/page.tsx` (modify) | Overview integration |

---

### Task 0: Amend the spec (two decisions made while planning)

**Files:**
- Modify: `docs/superpowers/specs/2026-12-06-eb3-portal-slice-b-documents-design.md`

- [ ] **Step 1: Replace the `template_key` uniqueness line**

In section 3.2, the row for `template_key` currently ends with `UNIQUE (eb3_case_id, dependent_id, template_key) with NULLS NOT DISTINCT`. That would also forbid two non-checklist documents for the same person. Replace that row's Notes cell with:

```
nullable; set for checklist items so regeneration skips existing ones; partial unique index on `(eb3_case_id, coalesce(dependent_id, '00000000-0000-0000-0000-000000000000'), template_key) WHERE template_key IS NOT NULL`
```

- [ ] **Step 2: Add the categories `system_key` and the record-RPC trust rule**

In section 3.1, add a row to the table after `archived`:

```
| `system_key` | nullable, unique: `personal_identity` (checklist items) or `other` (client "Other" uploads); a system category cannot be archived |
```

and replace `RLS: staff + admin SELECT; admin INSERT/UPDATE/DELETE.` with `RLS: staff + admin SELECT; admin INSERT/UPDATE. No DELETE (archive instead).`

In section 3.6, at the end of the `portal_record_document_file` bullet add: `Mime type and size are taken from the Storage object's metadata when present (the browser's values are only a fallback), and the object must be owned by the caller (storage.objects.owner_id = auth.uid()).`

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/specs/2026-12-06-eb3-portal-slice-b-documents-design.md
git commit -m "docs(spec): slice B — partial unique checklist index, system categories, trusted file metadata

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 1: Migration 027 and its contract test

**Files:**
- Create: `apps/internal_app/supabase/migrations/027_eb3_documents.sql`
- Create: `apps/internal_app/__tests__/lib/eb3/migration-027.test.ts`

**Interfaces:**
- Produces (DB): tables `document_categories`, `eb3_document_requests`, `eb3_document_files`; `eb3_events.document_request_id`, kind `document_update`; functions `portal_can_upload_document(text)`, `portal_can_read_document(text)`, `portal_my_documents()`, `portal_record_document_file(uuid, text, text, text, integer, text)`, `portal_add_other_document(uuid, uuid, text)`.
- RPC output of `portal_my_documents()` (consumed by website Task 8): a JSON array, newest case first, of
  `{ eb3_case_id, people: [{ id: null|uuid, name, relation: 'principal'|'spouse'|'child' }], requests: [{ id, dependent_id, category_en, category_vi, direction, source, title_en, title_vi, required, requested_on, due_on, instructions, status, review_note, client_updated_at, files: [{ id, storage_path, file_name, mime_type, size_bytes, uploaded_by_staff, comment, created_at }] }] }`
  (requests oldest first, files newest first, principal first then spouse then children).

- [ ] **Step 1: Write the failing contract test**

Create `apps/internal_app/__tests__/lib/eb3/migration-027.test.ts`:

```ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/027_eb3_documents.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}
const policiesOn = (table: string) => (sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []).filter((p) => p.includes(` ON ${table}`))

describe('migration 027 tables', () => {
  it('locks every new table down, then grants only what the policies use', () => {
    for (const [table, grant] of [
      ['public.document_categories', 'SELECT, INSERT, UPDATE'],
      ['public.eb3_document_requests', 'SELECT, INSERT, UPDATE, DELETE'],
      ['public.eb3_document_files', 'SELECT, INSERT, DELETE'],
    ]) {
      expect(sql).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`)
      expect(sql).toContain(`REVOKE ALL ON TABLE ${table} FROM anon, PUBLIC, authenticated;`)
      expect(sql).toContain(`GRANT ${grant} ON TABLE ${table} TO authenticated;`)
    }
  })

  it('gives every policy on the new tables to staff or admin only', () => {
    for (const table of ['public.document_categories', 'public.eb3_document_requests', 'public.eb3_document_files']) {
      const policies = policiesOn(table)
      expect(policies.length).toBeGreaterThan(0)
      for (const p of policies) {
        expect(p).toMatch(/TO authenticated/)
        expect(p).toMatch(/public\.is_(staff_or_admin|admin)\(\)/)
      }
    }
  })

  it('never lets anyone update a stored file version', () => {
    expect(policiesOn('public.eb3_document_files').some((p) => /FOR UPDATE/.test(p))).toBe(false)
  })

  it('seeds the two system categories', () => {
    expect(sql).toMatch(/\('personal_identity', 'Personal Identity', 'Nhân thân'/)
    expect(sql).toMatch(/\('other', 'Other', 'Khác'/)
  })

  it('keeps checklist items unique per person without blocking other documents', () => {
    expect(sql).toMatch(/CREATE UNIQUE INDEX eb3_document_requests_template_idx[\s\S]*?WHERE template_key IS NOT NULL;/)
  })

  it('pins file type, size and path shape on the file table', () => {
    expect(sql).toContain("mime_type IN ('application/pdf', 'image/jpeg', 'image/png')")
    expect(sql).toContain('size_bytes BETWEEN 1 AND 10485760')
  })
})

describe('migration 027 events', () => {
  it('adds the staff-only document_update kind', () => {
    expect(sql).toContain("kind IN ('stage_change', 'note', 'milestone_update', 'document_update')")
    expect(sql).toMatch(/kind = 'document_update'[\s\S]*?NOT client_visible/)
  })
})

describe('migration 027 storage', () => {
  it('limits the documents bucket to 10 MB of PDF, JPG and PNG', () => {
    expect(sql).toMatch(/UPDATE storage\.buckets\s+SET file_size_limit = 10485760,\s+allowed_mime_types = ARRAY\['application\/pdf', 'image\/jpeg', 'image\/png'\]\s+WHERE id = 'documents';/)
  })

  it('gives clients insert and select only, each through a checked helper', () => {
    const client = policiesOn('storage.objects')
    expect(client).toHaveLength(2)
    expect(client.find((p) => /FOR INSERT/.test(p))).toMatch(/public\.portal_can_upload_document\(name\)/)
    expect(client.find((p) => /FOR SELECT/.test(p))).toMatch(/public\.portal_can_read_document\(name\)/)
    for (const p of client) expect(p).toMatch(/bucket_id = 'documents'/)
  })

  it('only opens upload for an open to_client request of the caller', () => {
    const body = fnBody('portal_can_upload_document')
    expect(body).toMatch(/c\.user_id = auth\.uid\(\)/)
    expect(body).toMatch(/r\.direction = 'to_client'/)
    expect(body).toMatch(/r\.status IN \('required', 'uploaded', 'under_review', 'action_required'\)/)
  })
})

describe('migration 027 client RPCs', () => {
  const rpcs = ['portal_my_documents', 'portal_record_document_file', 'portal_add_other_document', 'portal_can_upload_document', 'portal_can_read_document']

  it('are definer functions with an empty search path, callable by signed-in users only', () => {
    for (const name of rpcs) {
      expect(sql).toMatch(new RegExp(`FUNCTION public\\.${name}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER[\\s\\S]*?SET search_path = ''`))
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon;`))
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO authenticated;`))
    }
  })

  it('never return internal notes or whole rows', () => {
    for (const name of rpcs) {
      const body = fnBody(name)
      expect(body).not.toMatch(/internal_note/)
      expect(body).not.toMatch(/to_jsonb\(|row_to_json\(|to_json\(/)
      expect(body).not.toMatch(/select\s+\*|\b\w+\.\*/i)
    }
  })

  it('records a file only after checking ownership, open status, path and the stored object', () => {
    const body = fnBody('portal_record_document_file')
    expect(body).toMatch(/c\.user_id = auth\.uid\(\)/)
    expect(body).toMatch(/o\.owner_id = auth\.uid\(\)::text/)
    expect(body).toMatch(/v_meta->>'mimetype'/)
    expect(body).toMatch(/'document_update'/)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && pnpm jest __tests__/lib/eb3/migration-027.test.ts`
Expected: FAIL — `ENOENT ... 027_eb3_documents.sql`.

- [ ] **Step 3: Write the migration**

Create `apps/internal_app/supabase/migrations/027_eb3_documents.sql`:

```sql
-- 027_eb3_documents.sql
--
-- EB-3 client portal, slice B: Document Center.
-- Spec: docs/superpowers/specs/2026-12-06-eb3-portal-slice-b-documents-design.md
--
--   1. document_categories (admin-editable, two system rows)
--   2. eb3_document_requests (one row per document) + triggers
--   3. eb3_document_files (one row per uploaded version; never updated)
--   4. eb3_events: staff-only kind document_update + document_request_id
--   5. documents bucket: 10 MB, PDF/JPG/PNG; client insert/select policies
--   6. client RPCs: portal_my_documents, portal_record_document_file,
--      portal_add_other_document
--
-- Staff + admin only on every table. Clients reach the data through the
-- RPCs alone, and no RPC selects internal_note.

BEGIN;

-- ── 1. categories ────────────────────────────────────────────────────────
CREATE TABLE public.document_categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  system_key  text UNIQUE CHECK (system_key IS NULL OR system_key IN ('personal_identity', 'other')),
  name_en     text NOT NULL CHECK (char_length(btrim(name_en)) BETWEEN 1 AND 80),
  name_vi     text NOT NULL CHECK (char_length(btrim(name_vi)) BETWEEN 1 AND 80),
  position    integer NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9999),
  archived    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_categories_system_not_archived CHECK (system_key IS NULL OR NOT archived)
);

INSERT INTO public.document_categories (system_key, name_en, name_vi, position) VALUES
  ('personal_identity', 'Personal Identity', 'Nhân thân', 10),
  (NULL, 'Immigration', 'Di trú', 20),
  (NULL, 'Agreements & Forms', 'Thỏa thuận & biểu mẫu', 30),
  (NULL, 'Supporting Evidence', 'Bằng chứng bổ sung', 40),
  (NULL, 'Manna Correspondence', 'Thư từ Manna', 50),
  ('other', 'Other', 'Khác', 60);

ALTER TABLE public.document_categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.document_categories FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.document_categories TO authenticated;

CREATE POLICY "document_categories staff read" ON public.document_categories
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "document_categories admin insert" ON public.document_categories
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "document_categories admin update" ON public.document_categories
  FOR UPDATE TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- ── 2. requests ──────────────────────────────────────────────────────────
CREATE TABLE public.eb3_document_requests (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id        uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  dependent_id       uuid REFERENCES public.eb3_dependents(id) ON DELETE CASCADE,
  category_id        uuid NOT NULL REFERENCES public.document_categories(id) ON DELETE RESTRICT,
  direction          text NOT NULL CHECK (direction IN ('to_client', 'from_manna')),
  source             text NOT NULL DEFAULT 'staff' CHECK (source IN ('staff', 'client')),
  template_key       text CHECK (template_key IS NULL OR template_key IN ('passport', 'birth_certificate', 'police_clearance', 'photo', 'marriage_certificate')),
  title_en           text NOT NULL CHECK (char_length(btrim(title_en)) BETWEEN 1 AND 200),
  title_vi           text CHECK (title_vi IS NULL OR char_length(btrim(title_vi)) BETWEEN 1 AND 200),
  required           boolean NOT NULL DEFAULT true,
  requested_on       date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Chicago')::date,
  due_on             date,
  instructions       text CHECK (instructions IS NULL OR char_length(instructions) <= 2000),
  status             text NOT NULL DEFAULT 'required' CHECK (status IN ('required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable')),
  review_note        text CHECK (review_note IS NULL OR char_length(review_note) <= 2000),
  internal_note      text CHECK (internal_note IS NULL OR char_length(internal_note) <= 2000),
  created_by         uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  -- moves only when something the client sees changes (same rule as eb3_milestones in 026)
  client_updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eb3_document_requests_manna_shape CHECK (direction = 'to_client' OR (source = 'staff' AND template_key IS NULL))
);

CREATE INDEX eb3_document_requests_case_idx ON public.eb3_document_requests (eb3_case_id);
CREATE INDEX eb3_document_requests_dependent_idx ON public.eb3_document_requests (dependent_id);
CREATE INDEX eb3_document_requests_category_idx ON public.eb3_document_requests (category_id);
CREATE INDEX eb3_document_requests_created_by_idx ON public.eb3_document_requests (created_by);
CREATE UNIQUE INDEX eb3_document_requests_template_idx
  ON public.eb3_document_requests (eb3_case_id, coalesce(dependent_id, '00000000-0000-0000-0000-000000000000'::uuid), template_key)
  WHERE template_key IS NOT NULL;

CREATE FUNCTION public.eb3_document_requests_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.dependent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.eb3_dependents d WHERE d.id = NEW.dependent_id AND d.eb3_case_id = NEW.eb3_case_id
  ) THEN
    RAISE EXCEPTION 'That person is not on this case.' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
    NEW.client_updated_at := now();
  ELSIF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.review_note IS DISTINCT FROM OLD.review_note
     OR NEW.title_en IS DISTINCT FROM OLD.title_en
     OR NEW.title_vi IS DISTINCT FROM OLD.title_vi
     OR NEW.required IS DISTINCT FROM OLD.required
     OR NEW.due_on IS DISTINCT FROM OLD.due_on
     OR NEW.instructions IS DISTINCT FROM OLD.instructions
     OR NEW.category_id IS DISTINCT FROM OLD.category_id
     OR NEW.dependent_id IS DISTINCT FROM OLD.dependent_id THEN
    NEW.client_updated_at := now();
  ELSE
    NEW.client_updated_at := OLD.client_updated_at;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_document_requests_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_document_requests_touch
  BEFORE INSERT OR UPDATE ON public.eb3_document_requests
  FOR EACH ROW EXECUTE FUNCTION public.eb3_document_requests_touch();

ALTER TABLE public.eb3_document_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eb3_document_requests FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_document_requests TO authenticated;

CREATE POLICY "eb3_document_requests staff read" ON public.eb3_document_requests
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_document_requests staff insert" ON public.eb3_document_requests
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_document_requests staff update" ON public.eb3_document_requests
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
-- Staff may delete a request that has no files yet; admins may delete any.
CREATE POLICY "eb3_document_requests staff delete" ON public.eb3_document_requests
  FOR DELETE TO authenticated USING (
    (SELECT public.is_admin())
    OR ((SELECT public.is_staff_or_admin())
        AND NOT EXISTS (SELECT 1 FROM public.eb3_document_files f WHERE f.request_id = eb3_document_requests.id))
  );

-- ── 3. file versions ─────────────────────────────────────────────────────
CREATE TABLE public.eb3_document_files (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id         uuid NOT NULL REFERENCES public.eb3_document_requests(id) ON DELETE CASCADE,
  storage_path       text NOT NULL UNIQUE
                     CHECK (storage_path ~ '^eb3/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'),
  file_name          text NOT NULL CHECK (char_length(btrim(file_name)) BETWEEN 1 AND 200),
  mime_type          text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes         integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  uploaded_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  uploaded_by_staff  boolean NOT NULL,
  comment            text CHECK (comment IS NULL OR char_length(comment) <= 1000),
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX eb3_document_files_request_idx ON public.eb3_document_files (request_id);
CREATE INDEX eb3_document_files_uploaded_by_idx ON public.eb3_document_files (uploaded_by);

-- A file must sit in its own request's folder: eb3/<case>/<request>/...
CREATE FUNCTION public.eb3_document_files_check()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_case uuid;
BEGIN
  SELECT r.eb3_case_id INTO v_case FROM public.eb3_document_requests r WHERE r.id = NEW.request_id;
  IF v_case IS NULL OR NEW.storage_path NOT LIKE 'eb3/' || v_case || '/' || NEW.request_id || '/%' THEN
    RAISE EXCEPTION 'The file path does not match its document.' USING ERRCODE = '23514';
  END IF;
  NEW.uploaded_by := coalesce(NEW.uploaded_by, auth.uid());
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_document_files_check() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_document_files_check
  BEFORE INSERT ON public.eb3_document_files
  FOR EACH ROW EXECUTE FUNCTION public.eb3_document_files_check();

ALTER TABLE public.eb3_document_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eb3_document_files FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.eb3_document_files TO authenticated;

CREATE POLICY "eb3_document_files staff read" ON public.eb3_document_files
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_document_files staff insert" ON public.eb3_document_files
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_document_files admin delete" ON public.eb3_document_files
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 4. events ────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_events
  ADD COLUMN document_request_id uuid REFERENCES public.eb3_document_requests(id) ON DELETE SET NULL;
CREATE INDEX eb3_events_document_request_idx ON public.eb3_events (document_request_id);

ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_kind_check;
ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_shape;
ALTER TABLE public.eb3_events
  ADD CONSTRAINT eb3_events_kind_check CHECK (kind IN ('stage_change', 'note', 'milestone_update', 'document_update')),
  ADD CONSTRAINT eb3_events_shape CHECK (
    (kind = 'stage_change' AND to_stage IS NOT NULL AND body IS NULL AND milestone_stage IS NULL AND document_request_id IS NULL)
    OR (kind = 'note' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND document_request_id IS NULL AND char_length(btrim(body)) > 0)
    OR (kind = 'milestone_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NOT NULL AND document_request_id IS NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
    OR (kind = 'document_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
  );

-- ── 5. storage ───────────────────────────────────────────────────────────
UPDATE storage.buckets
   SET file_size_limit = 10485760,
       allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png']
 WHERE id = 'documents';

-- The caller's own case, an open to_client request, and a well-formed name.
-- Compared as text so a malformed name can never raise a cast error.
CREATE FUNCTION public.portal_can_upload_document(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT object_name ~ '^eb3/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'
     AND EXISTS (
       SELECT 1
         FROM public.eb3_document_requests r
         JOIN public.eb3_cases x ON x.id = r.eb3_case_id
         JOIN public.clients c ON c.id = x.client_id
        WHERE c.user_id = auth.uid()
          AND r.direction = 'to_client'
          AND r.status IN ('required', 'uploaded', 'under_review', 'action_required')
          AND x.id::text = split_part(object_name, '/', 2)
          AND r.id::text = split_part(object_name, '/', 3)
     );
$$;
REVOKE ALL ON FUNCTION public.portal_can_upload_document(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_can_upload_document(text) TO authenticated;

-- A recorded file version on one of the caller's own cases.
CREATE FUNCTION public.portal_can_read_document(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.eb3_document_files f
      JOIN public.eb3_document_requests r ON r.id = f.request_id
      JOIN public.eb3_cases x ON x.id = r.eb3_case_id
      JOIN public.clients c ON c.id = x.client_id
     WHERE f.storage_path = object_name
       AND c.user_id = auth.uid()
  );
$$;
REVOKE ALL ON FUNCTION public.portal_can_read_document(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_can_read_document(text) TO authenticated;

-- Staff keep the 019 policies (read, upload, update; admin remove).
CREATE POLICY "documents bucket client upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND public.portal_can_upload_document(name));
CREATE POLICY "documents bucket client read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND public.portal_can_read_document(name));

-- ── 6. client RPCs ───────────────────────────────────────────────────────
CREATE FUNCTION public.portal_my_documents()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'eb3_case_id', x.id,
           'people',
             jsonb_build_array(jsonb_build_object('id', NULL, 'name', concat_ws(' ', c.first_name, c.last_name), 'relation', 'principal'))
             || coalesce((
               SELECT jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'relation', d.relation)
                                ORDER BY d.relation DESC, d.full_name)
                 FROM public.eb3_dependents d
                WHERE d.eb3_case_id = x.id), '[]'::jsonb),
           'requests', coalesce((
             SELECT jsonb_agg(jsonb_build_object(
                      'id', r.id,
                      'dependent_id', r.dependent_id,
                      'category_en', k.name_en,
                      'category_vi', k.name_vi,
                      'direction', r.direction,
                      'source', r.source,
                      'title_en', r.title_en,
                      'title_vi', r.title_vi,
                      'required', r.required,
                      'requested_on', r.requested_on,
                      'due_on', r.due_on,
                      'instructions', r.instructions,
                      'status', r.status,
                      'review_note', r.review_note,
                      'client_updated_at', r.client_updated_at,
                      'files', coalesce((
                        SELECT jsonb_agg(jsonb_build_object(
                                 'id', f.id,
                                 'storage_path', f.storage_path,
                                 'file_name', f.file_name,
                                 'mime_type', f.mime_type,
                                 'size_bytes', f.size_bytes,
                                 'uploaded_by_staff', f.uploaded_by_staff,
                                 'comment', f.comment,
                                 'created_at', f.created_at)
                               ORDER BY f.created_at DESC)
                          FROM public.eb3_document_files f
                         WHERE f.request_id = r.id), '[]'::jsonb))
                    ORDER BY r.created_at)
               FROM public.eb3_document_requests r
               JOIN public.document_categories k ON k.id = r.category_id
              WHERE r.eb3_case_id = x.id), '[]'::jsonb))
         ORDER BY x.created_at DESC), '[]'::jsonb)
    FROM public.eb3_cases x
    JOIN public.clients c ON c.id = x.client_id
   WHERE c.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.portal_my_documents() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_documents() TO authenticated;

-- Called by the browser right after it uploaded the object itself.
CREATE FUNCTION public.portal_record_document_file(
  p_request_id uuid, p_storage_path text, p_file_name text, p_mime_type text, p_size_bytes integer, p_comment text
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_case  uuid;
  v_title text;
  v_meta  jsonb;
  v_id    uuid;
BEGIN
  SELECT r.eb3_case_id, r.title_en INTO v_case, v_title
    FROM public.eb3_document_requests r
    JOIN public.eb3_cases x ON x.id = r.eb3_case_id
    JOIN public.clients c ON c.id = x.client_id
   WHERE r.id = p_request_id
     AND c.user_id = auth.uid()
     AND r.direction = 'to_client'
     AND r.status IN ('required', 'uploaded', 'under_review', 'action_required')
     FOR UPDATE OF r;
  IF v_case IS NULL THEN
    RAISE EXCEPTION 'This document is not open for upload.' USING ERRCODE = '42501';
  END IF;
  IF p_storage_path NOT LIKE 'eb3/' || v_case || '/' || p_request_id || '/%' THEN
    RAISE EXCEPTION 'Wrong file path.' USING ERRCODE = '22023';
  END IF;

  SELECT o.metadata INTO v_meta
    FROM storage.objects o
   WHERE o.bucket_id = 'documents'
     AND o.name = p_storage_path
     AND o.owner_id = auth.uid()::text;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The file was not uploaded.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.eb3_document_files (request_id, storage_path, file_name, mime_type, size_bytes, uploaded_by, uploaded_by_staff, comment)
  VALUES (
    p_request_id,
    p_storage_path,
    coalesce(nullif(btrim(left(p_file_name, 200)), ''), 'document'),
    coalesce(v_meta->>'mimetype', p_mime_type),
    coalesce((v_meta->>'size')::integer, p_size_bytes),
    auth.uid(),
    false,
    nullif(btrim(left(p_comment, 1000)), '')
  )
  RETURNING id INTO v_id;

  UPDATE public.eb3_document_requests SET status = 'uploaded' WHERE id = p_request_id;
  INSERT INTO public.eb3_events (eb3_case_id, kind, document_request_id, body, client_visible)
  VALUES (v_case, 'document_update', p_request_id, 'Client uploaded a file: ' || v_title, false);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_record_document_file(uuid, text, text, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_record_document_file(uuid, text, text, text, integer, text) TO authenticated;

-- A document the client adds themself ("Other"); optional, reviewed like the rest.
CREATE FUNCTION public.portal_add_other_document(p_eb3_case_id uuid, p_dependent_id uuid, p_title text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_title text := btrim(coalesce(p_title, ''));
  v_id    uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
     WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  IF p_dependent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.eb3_dependents d WHERE d.id = p_dependent_id AND d.eb3_case_id = p_eb3_case_id
  ) THEN
    RAISE EXCEPTION 'Unknown person.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_title) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Name the document (1 to 200 characters).' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.eb3_document_requests r
       WHERE r.eb3_case_id = p_eb3_case_id AND r.source = 'client') >= 50 THEN
    RAISE EXCEPTION 'Too many added documents on this case.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.eb3_document_requests (eb3_case_id, dependent_id, category_id, direction, source, title_en, title_vi, required, created_by)
  SELECT p_eb3_case_id, p_dependent_id, k.id, 'to_client', 'client', v_title, v_title, false, auth.uid()
    FROM public.document_categories k
   WHERE k.system_key = 'other'
  RETURNING id INTO v_id;

  INSERT INTO public.eb3_events (eb3_case_id, kind, document_request_id, body, client_visible)
  VALUES (p_eb3_case_id, 'document_update', v_id, 'Client added a document: ' || v_title, false);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_add_other_document(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_add_other_document(uuid, uuid, text) TO authenticated;

COMMIT;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/internal_app && pnpm jest __tests__/lib/eb3/migration-027.test.ts`
Expected: PASS (all tests). Then run the 026 test too (`pnpm jest __tests__/lib/eb3/migration-026.test.ts`) — it must still pass; it reads only its own file.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/027_eb3_documents.sql apps/internal_app/__tests__/lib/eb3/migration-027.test.ts
git commit -m "feat(internal_app): migration 027 — EB-3 documents, versions, client storage policies and RPCs

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Document rules (pure) in the internal app

**Files:**
- Create: `apps/internal_app/src/lib/eb3/documents.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/documents.test.ts`

**Interfaces:**
- Consumes: `Result` from `@/lib/jobs/types`; `isUuid`, `parseDeadline`, `FieldReader` from `@/lib/jobs/validation`.
- Produces (used by Tasks 3–6):
  - `DOCUMENT_STATUSES`, `type DocumentStatus`, `DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string>`
  - `type DocumentDirection = 'to_client' | 'from_manna'`
  - `CHECKLIST_KEYS`, `type ChecklistKey`, `CHECKLIST_TITLES: Record<ChecklistKey, { en: string; vi: string }>`
  - `MAX_FILE_BYTES = 10_485_760`, `FILE_EXTENSIONS`, `type FileMime`
  - `interface DocumentCategory`, `interface DocumentFile`, `interface DocumentRequest`
  - `type PersonRelation`, `interface ChecklistPerson`, `interface ChecklistItem`
  - `ageOn(dateOfBirth: string, today: string): number`
  - `checklistFor(person: ChecklistPerson, hasSpouse: boolean, today: string): ChecklistKey[]`
  - `missingChecklist(people: ChecklistPerson[], existing: { dependent_id: string | null; template_key: string | null }[], today: string): ChecklistItem[]`
  - `interface RequestInput`, `parseRequest(form: FieldReader): Result<RequestInput>`
  - `interface ReviewInput`, `parseReview(form: FieldReader): Result<ReviewInput>`
  - `describeReview(prev: { status: DocumentStatus; review_note: string | null; internal_note: string | null }, next: ReviewInput): string`
  - `interface CategoryInput`, `parseCategory(form: FieldReader): Result<CategoryInput>`
  - `checkFile(file: { type: string; size: number }): Result<FileMime>`
  - `storagePath(caseId: string, requestId: string, fileId: string, mime: FileMime): string`
  - `formatBytes(bytes: number): string`

- [ ] **Step 1: Write the failing tests**

Create `apps/internal_app/__tests__/lib/eb3/documents.test.ts`:

```ts
import {
  ageOn,
  checkFile,
  checklistFor,
  describeReview,
  formatBytes,
  missingChecklist,
  parseCategory,
  parseRequest,
  parseReview,
  storagePath,
  type ChecklistPerson,
} from '@/lib/eb3/documents'

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null })
const CAT = '22222222-2222-4222-8222-222222222222'
const DEP = '33333333-3333-4333-8333-333333333333'
const principal: ChecklistPerson = { dependentId: null, relation: 'principal', dateOfBirth: null }
const spouse: ChecklistPerson = { dependentId: DEP, relation: 'spouse', dateOfBirth: '1990-01-01' }

describe('ageOn', () => {
  it('counts whole years, turning a year older on the birthday', () => {
    expect(ageOn('2010-12-06', '2026-12-06')).toBe(16)
    expect(ageOn('2010-12-07', '2026-12-06')).toBe(15)
    expect(ageOn('2010-02-28', '2026-03-01')).toBe(16)
  })
})

describe('checklistFor', () => {
  it('asks the principal for the marriage certificate only when there is a spouse', () => {
    expect(checklistFor(principal, false, '2026-12-06')).toEqual(['passport', 'birth_certificate', 'police_clearance', 'photo'])
    expect(checklistFor(principal, true, '2026-12-06')).toContain('marriage_certificate')
  })

  it('asks a spouse for passport, birth certificate and police clearance', () => {
    expect(checklistFor(spouse, true, '2026-12-06')).toEqual(['passport', 'birth_certificate', 'police_clearance'])
  })

  it('asks a child for a police clearance from 16, and when the birth date is unknown', () => {
    const child = (dateOfBirth: string | null): ChecklistPerson => ({ dependentId: DEP, relation: 'child', dateOfBirth })
    expect(checklistFor(child('2010-12-06'), true, '2026-12-06')).toContain('police_clearance')
    expect(checklistFor(child('2010-12-07'), true, '2026-12-06')).toEqual(['passport', 'birth_certificate'])
    expect(checklistFor(child(null), true, '2026-12-06')).toContain('police_clearance')
  })
})

describe('missingChecklist', () => {
  it('lists every item for everyone the first time, with both titles', () => {
    const items = missingChecklist([principal, spouse], [], '2026-12-06')
    expect(items).toHaveLength(8)
    expect(items[0]).toEqual({ dependentId: null, templateKey: 'passport', titleEn: 'Passport', titleVi: 'Hộ chiếu' })
    expect(items.filter((i) => i.dependentId === DEP).map((i) => i.templateKey)).toEqual(['passport', 'birth_certificate', 'police_clearance'])
  })

  it('missingChecklist skips what exists, per person, and ignores non-checklist documents', () => {
    const existing = [
      { dependent_id: null, template_key: 'passport' },
      { dependent_id: DEP, template_key: 'passport' },
      { dependent_id: null, template_key: null },
    ]
    const items = missingChecklist([principal, spouse], existing, '2026-12-06')
    expect(items.some((i) => i.templateKey === 'passport')).toBe(false)
    expect(items).toHaveLength(6)
    expect(missingChecklist([principal, spouse], [...existing, ...items.map((i) => ({ dependent_id: i.dependentId, template_key: i.templateKey }))], '2026-12-06')).toEqual([])
  })
})

describe('parseRequest', () => {
  const ok = { category_id: CAT, title_en: '  Passport  ', title_vi: 'Hộ chiếu', required: 'on', due_on: '2027-01-15', instructions: ' All pages ' }

  it('trims and reads every field', () => {
    expect(parseRequest(form({ ...ok, dependent_id: DEP }))).toEqual({
      ok: true,
      value: { dependentId: DEP, categoryId: CAT, titleEn: 'Passport', titleVi: 'Hộ chiếu', required: true, dueOn: '2027-01-15', instructions: 'All pages' },
    })
  })

  it('treats blanks as the principal, not required, no date, no instructions', () => {
    expect(parseRequest(form({ category_id: CAT, title_en: 'Photo' }))).toEqual({
      ok: true,
      value: { dependentId: null, categoryId: CAT, titleEn: 'Photo', titleVi: null, required: false, dueOn: null, instructions: null },
    })
  })

  it('refuses bad input with a readable message', () => {
    expect(parseRequest(form({ ...ok, dependent_id: 'x' }))).toEqual({ ok: false, error: 'Unknown person.' })
    expect(parseRequest(form({ ...ok, category_id: '' }))).toEqual({ ok: false, error: 'Pick a category.' })
    expect(parseRequest(form({ ...ok, title_en: '   ' }))).toEqual({ ok: false, error: 'Document name is required.' })
    expect(parseRequest(form({ ...ok, title_en: 'x'.repeat(201) }))).toEqual({ ok: false, error: 'Document name is too long (at most 200 characters).' })
    expect(parseRequest(form({ ...ok, title_vi: 'x'.repeat(201) }))).toEqual({ ok: false, error: 'Vietnamese name is too long (at most 200 characters).' })
    expect(parseRequest(form({ ...ok, due_on: '2027-02-30' }))).toEqual({ ok: false, error: 'Due date must be a real date.' })
    expect(parseRequest(form({ ...ok, instructions: 'x'.repeat(2001) }))).toEqual({ ok: false, error: 'Instructions are too long (at most 2000 characters).' })
  })
})

describe('parseReview and describeReview', () => {
  it('needs a reason for action required', () => {
    expect(parseReview(form({ status: 'action_required', review_note: '  ' }))).toEqual({ ok: false, error: 'Tell the client what to fix.' })
    expect(parseReview(form({ status: 'action_required', review_note: 'Scan is blurry' }))).toEqual({
      ok: true,
      value: { status: 'action_required', reviewNote: 'Scan is blurry', internalNote: null },
    })
  })

  it('refuses an unknown status and long notes', () => {
    expect(parseReview(form({ status: 'lost' }))).toEqual({ ok: false, error: 'Unknown status.' })
    expect(parseReview(form({ status: 'approved', review_note: 'x'.repeat(2001) }))).toEqual({
      ok: false,
      error: 'The note for the client is too long (at most 2000 characters).',
    })
    expect(parseReview(form({ status: 'approved', internal_note: 'x'.repeat(2001) }))).toEqual({
      ok: false,
      error: 'The internal note is too long (at most 2000 characters).',
    })
  })

  it('names what changed without quoting any note', () => {
    const prev = { status: 'uploaded' as const, review_note: null, internal_note: null }
    const text = describeReview(prev, { status: 'approved', reviewNote: 'Looks good', internalNote: 'SECRET' })
    expect(text).toBe('status: Approved, client note updated, internal note updated')
    expect(text).not.toContain('SECRET')
    expect(describeReview(prev, { status: 'uploaded', reviewNote: null, internalNote: null })).toBe('')
  })
})

describe('parseCategory', () => {
  it('reads both names and the order', () => {
    expect(parseCategory(form({ name_en: ' Tax ', name_vi: ' Thuế ', position: '70' }))).toEqual({
      ok: true,
      value: { nameEn: 'Tax', nameVi: 'Thuế', position: 70 },
    })
    expect(parseCategory(form({ name_en: 'Tax', name_vi: 'Thuế' }))).toEqual({ ok: true, value: { nameEn: 'Tax', nameVi: 'Thuế', position: 0 } })
  })

  it('refuses blanks, long names and a bad order', () => {
    expect(parseCategory(form({ name_vi: 'Thuế' }))).toEqual({ ok: false, error: 'English name is required.' })
    expect(parseCategory(form({ name_en: 'Tax' }))).toEqual({ ok: false, error: 'Vietnamese name is required.' })
    expect(parseCategory(form({ name_en: 'x'.repeat(81), name_vi: 'a' }))).toEqual({ ok: false, error: 'Names are at most 80 characters.' })
    expect(parseCategory(form({ name_en: 'a', name_vi: 'b', position: '1.5' }))).toEqual({ ok: false, error: 'Order must be a whole number from 0 to 9999.' })
  })
})

describe('checkFile and storagePath', () => {
  it('accepts PDF, JPG and PNG up to exactly 10 MB', () => {
    expect(checkFile({ type: 'application/pdf', size: 10_485_760 })).toEqual({ ok: true, value: 'application/pdf' })
    expect(checkFile({ type: 'image/jpeg', size: 1 })).toEqual({ ok: true, value: 'image/jpeg' })
  })

  it('refuses other types, empty files and anything over 10 MB', () => {
    expect(checkFile({ type: 'image/heic', size: 10 })).toEqual({ ok: false, error: 'Only PDF, JPG or PNG files.' })
    expect(checkFile({ type: 'toString', size: 10 })).toEqual({ ok: false, error: 'Only PDF, JPG or PNG files.' })
    expect(checkFile({ type: 'application/pdf', size: 0 })).toEqual({ ok: false, error: 'The file is empty.' })
    expect(checkFile({ type: 'application/pdf', size: 10_485_761 })).toEqual({ ok: false, error: 'The file is larger than 10 MB.' })
  })

  it('builds the object path from ids only', () => {
    expect(storagePath('c', 'r', 'f', 'image/jpeg')).toBe('eb3/c/r/f.jpg')
    expect(storagePath('c', 'r', 'f', 'application/pdf')).toBe('eb3/c/r/f.pdf')
  })

  it('formats sizes for people', () => {
    expect(formatBytes(512)).toBe('1 KB')
    expect(formatBytes(320_000)).toBe('313 KB')
    expect(formatBytes(2_500_000)).toBe('2.4 MB')
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/internal_app && pnpm jest __tests__/lib/eb3/documents.test.ts`
Expected: FAIL — `Cannot find module '@/lib/eb3/documents'`.

- [ ] **Step 3: Write the module**

Create `apps/internal_app/src/lib/eb3/documents.ts`:

```ts
import type { Result } from '@/lib/jobs/types'
import { isUuid, parseDeadline, type FieldReader } from '@/lib/jobs/validation'

// Pure rules for EB-3 documents (migration 027). No database access here.

export const DOCUMENT_STATUSES = ['required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable'] as const
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number]

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  required: 'Required',
  uploaded: 'Uploaded',
  under_review: 'Under review',
  approved: 'Approved',
  action_required: 'Action required',
  not_applicable: 'Not applicable',
}

export type DocumentDirection = 'to_client' | 'from_manna'

export const CHECKLIST_KEYS = ['passport', 'birth_certificate', 'police_clearance', 'photo', 'marriage_certificate'] as const
export type ChecklistKey = (typeof CHECKLIST_KEYS)[number]

export const CHECKLIST_TITLES: Record<ChecklistKey, { en: string; vi: string }> = {
  passport: { en: 'Passport', vi: 'Hộ chiếu' },
  birth_certificate: { en: 'Birth certificate', vi: 'Giấy khai sinh' },
  police_clearance: { en: 'Police clearance certificate', vi: 'Lý lịch tư pháp' },
  photo: { en: '2x2 passport photo', vi: 'Ảnh 2x2' },
  marriage_certificate: { en: 'Marriage certificate', vi: 'Giấy đăng ký kết hôn' },
}

export const MAX_FILE_BYTES = 10_485_760
export const FILE_EXTENSIONS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' } as const
export type FileMime = keyof typeof FILE_EXTENSIONS

const MAX_TITLE = 200
const MAX_TEXT = 2000
const MAX_CATEGORY = 80

export interface DocumentCategory {
  id: string
  system_key: 'personal_identity' | 'other' | null
  name_en: string
  name_vi: string
  position: number
  archived: boolean
}

export interface DocumentFile {
  id: string
  storage_path: string
  file_name: string
  mime_type: FileMime
  size_bytes: number
  uploaded_by_staff: boolean
  comment: string | null
  created_at: string
  uploader_name: string | null
}

export interface DocumentRequest {
  id: string
  eb3_case_id: string
  dependent_id: string | null
  category_id: string
  direction: DocumentDirection
  source: 'staff' | 'client'
  template_key: ChecklistKey | null
  title_en: string
  title_vi: string | null
  required: boolean
  requested_on: string
  due_on: string | null
  instructions: string | null
  status: DocumentStatus
  review_note: string | null
  internal_note: string | null
  created_at: string
  /** Newest first: files[0] is the current version. */
  files: DocumentFile[]
}

export type PersonRelation = 'principal' | 'spouse' | 'child'

export interface ChecklistPerson {
  dependentId: string | null
  relation: PersonRelation
  dateOfBirth: string | null
}

export interface ChecklistItem {
  dependentId: string | null
  templateKey: ChecklistKey
  titleEn: string
  titleVi: string
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const text = (form: FieldReader, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

/** Whole years between two YYYY-MM-DD dates. */
export function ageOn(dateOfBirth: string, today: string): number {
  const [by, bm, bd] = dateOfBirth.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}

/** The standard EB-3 documents for one person (owner-approved list, 2026-12-06). */
export function checklistFor(person: ChecklistPerson, hasSpouse: boolean, today: string): ChecklistKey[] {
  if (person.relation === 'principal') {
    return ['passport', 'birth_certificate', 'police_clearance', 'photo', ...(hasSpouse ? (['marriage_certificate'] as const) : [])]
  }
  if (person.relation === 'spouse') return ['passport', 'birth_certificate', 'police_clearance']
  const needsPolice = person.dateOfBirth === null || ageOn(person.dateOfBirth, today) >= 16
  return ['passport', 'birth_certificate', ...(needsPolice ? (['police_clearance'] as const) : [])]
}

/** Checklist items nobody has requested yet; running it twice adds nothing the second time. */
export function missingChecklist(
  people: ChecklistPerson[],
  existing: { dependent_id: string | null; template_key: string | null }[],
  today: string
): ChecklistItem[] {
  const have = new Set(existing.filter((e) => e.template_key).map((e) => `${e.dependent_id ?? ''}:${e.template_key}`))
  const hasSpouse = people.some((p) => p.relation === 'spouse')
  return people.flatMap((person) =>
    checklistFor(person, hasSpouse, today)
      .filter((key) => !have.has(`${person.dependentId ?? ''}:${key}`))
      .map((key) => ({ dependentId: person.dependentId, templateKey: key, titleEn: CHECKLIST_TITLES[key].en, titleVi: CHECKLIST_TITLES[key].vi }))
  )
}

export interface RequestInput {
  dependentId: string | null
  categoryId: string
  titleEn: string
  titleVi: string | null
  required: boolean
  dueOn: string | null
  instructions: string | null
}

export function parseRequest(form: FieldReader): Result<RequestInput> {
  const dependent = text(form, 'dependent_id').trim()
  if (dependent !== '' && !isUuid(dependent)) return fail('Unknown person.')
  const categoryId = text(form, 'category_id').trim()
  if (!isUuid(categoryId)) return fail('Pick a category.')
  const titleEn = text(form, 'title_en').trim()
  if (titleEn === '') return fail('Document name is required.')
  if (titleEn.length > MAX_TITLE) return fail(`Document name is too long (at most ${MAX_TITLE} characters).`)
  const titleVi = text(form, 'title_vi').trim()
  if (titleVi.length > MAX_TITLE) return fail(`Vietnamese name is too long (at most ${MAX_TITLE} characters).`)
  const due = parseDeadline(text(form, 'due_on'))
  if (!due.ok) return fail('Due date must be a real date.')
  const instructions = text(form, 'instructions').trim()
  if (instructions.length > MAX_TEXT) return fail(`Instructions are too long (at most ${MAX_TEXT} characters).`)
  const required = text(form, 'required')
  return {
    ok: true,
    value: {
      dependentId: dependent === '' ? null : dependent,
      categoryId,
      titleEn,
      titleVi: titleVi === '' ? null : titleVi,
      required: required === 'on' || required === 'true',
      dueOn: due.value,
      instructions: instructions === '' ? null : instructions,
    },
  }
}

export interface ReviewInput {
  status: DocumentStatus
  reviewNote: string | null
  internalNote: string | null
}

export function parseReview(form: FieldReader): Result<ReviewInput> {
  const status = text(form, 'status')
  if (!(DOCUMENT_STATUSES as readonly string[]).includes(status)) return fail('Unknown status.')
  const reviewNote = text(form, 'review_note').trim()
  if (reviewNote.length > MAX_TEXT) return fail(`The note for the client is too long (at most ${MAX_TEXT} characters).`)
  const internalNote = text(form, 'internal_note').trim()
  if (internalNote.length > MAX_TEXT) return fail(`The internal note is too long (at most ${MAX_TEXT} characters).`)
  if (status === 'action_required' && reviewNote === '') return fail('Tell the client what to fix.')
  return {
    ok: true,
    value: {
      status: status as DocumentStatus,
      reviewNote: reviewNote === '' ? null : reviewNote,
      internalNote: internalNote === '' ? null : internalNote,
    },
  }
}

/** One audit line: names what changed, never the text of a note. Empty = nothing changed. */
export function describeReview(
  prev: { status: DocumentStatus; review_note: string | null; internal_note: string | null },
  next: ReviewInput
): string {
  const parts: string[] = []
  if (prev.status !== next.status) parts.push(`status: ${DOCUMENT_STATUS_LABELS[next.status]}`)
  if (prev.review_note !== next.reviewNote) parts.push('client note updated')
  if (prev.internal_note !== next.internalNote) parts.push('internal note updated')
  return parts.join(', ')
}

export interface CategoryInput {
  nameEn: string
  nameVi: string
  position: number
}

export function parseCategory(form: FieldReader): Result<CategoryInput> {
  const nameEn = text(form, 'name_en').trim()
  if (nameEn === '') return fail('English name is required.')
  const nameVi = text(form, 'name_vi').trim()
  if (nameVi === '') return fail('Vietnamese name is required.')
  if (nameEn.length > MAX_CATEGORY || nameVi.length > MAX_CATEGORY) return fail(`Names are at most ${MAX_CATEGORY} characters.`)
  const raw = text(form, 'position').trim()
  if (raw !== '' && !/^\d{1,4}$/.test(raw)) return fail('Order must be a whole number from 0 to 9999.')
  return { ok: true, value: { nameEn, nameVi, position: raw === '' ? 0 : Number(raw) } }
}

/** The bucket enforces the same limits; this gives a readable message before uploading. */
export function checkFile(file: { type: string; size: number }): Result<FileMime> {
  if (!Object.hasOwn(FILE_EXTENSIONS, file.type)) return fail('Only PDF, JPG or PNG files.')
  if (file.size <= 0) return fail('The file is empty.')
  if (file.size > MAX_FILE_BYTES) return fail('The file is larger than 10 MB.')
  return { ok: true, value: file.type as FileMime }
}

/** eb3/<case>/<request>/<file id>.<ext> — never the uploader's own file name. */
export function storagePath(caseId: string, requestId: string, fileId: string, mime: FileMime): string {
  return `eb3/${caseId}/${requestId}/${fileId}.${FILE_EXTENSIONS[mime]}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1_048_576) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1_048_576).toFixed(1)} MB`
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd apps/internal_app && pnpm jest __tests__/lib/eb3/documents.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/eb3/documents.ts apps/internal_app/__tests__/lib/eb3/documents.test.ts
git commit -m "feat(internal_app): EB-3 document rules — checklist, parsing, file checks

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Document data layer and server actions

**Files:**
- Create: `apps/internal_app/src/lib/eb3/documents-db.ts`
- Create: `apps/internal_app/src/actions/eb3-documents.ts`
- Create: `apps/internal_app/src/actions/document-categories.ts`
- Modify: `apps/internal_app/src/lib/eb3/types.ts` (`Eb3Event.kind`)
- Test: `apps/internal_app/__tests__/lib/eb3/documents-db.test.ts`

**Interfaces:**
- Consumes: everything Task 2 produces; `fakeSupabase`, `has`, `Op` from `__tests__/lib/deletion/fake-supabase`; `todayInTexas` from `@/lib/tasks/dates`; `createClient` from `@/lib/supabase/server`.
- Produces:
  - `documents-db.ts`: `type Db`, `type StorageDb`, `listCaseDocuments(db, caseId): Promise<DocumentRequest[]>`, `listCategories(db): Promise<DocumentCategory[]>`, `generateChecklist(db, caseId, today): Promise<Result<{ added: number }>>`, `insertRequest(db, caseId, input, direction): Promise<Result<{ id: string }>>`, `updateRequest(db, requestId, input): Promise<Result<null>>`, `reviewRequest(db, requestId, input): Promise<Result<null>>`, `deleteRequest(db: StorageDb, requestId): Promise<Result<null>>`, `recordStaffFile(db, caseId, requestId, file: StaffFile): Promise<Result<null>>`, `signedFileUrl(db: StorageDb, path, download: boolean): Promise<Result<string>>`, `insertCategory(db, input)`, `updateCategory(db, id, input)`, `setCategoryArchived(db, id, archived)` (all `Promise<Result<null>>`), `interface StaffFile { fileId: string; mimeType: FileMime; fileName: string; sizeBytes: number }`.
  - `actions/eb3-documents.ts`: `getEb3Documents(caseId)`, `generateEb3Checklist(caseId)`, `addEb3Document(caseId, direction, formData)`, `editEb3Document(caseId, requestId, formData)`, `reviewEb3Document(caseId, requestId, formData)`, `removeEb3Document(caseId, requestId)`, `recordEb3DocumentFile(caseId, requestId, file: { fileId: string; mimeType: string; fileName: string; sizeBytes: number })`, `openEb3DocumentFile(caseId, path, download)`.
  - `actions/document-categories.ts`: `getDocumentCategories()`, `saveDocumentCategory(id: string | null, formData)`, `archiveDocumentCategory(id, archived)`.

- [ ] **Step 1: Write the failing tests**

Create `apps/internal_app/__tests__/lib/eb3/documents-db.test.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  deleteRequest,
  generateChecklist,
  insertRequest,
  listCaseDocuments,
  recordStaffFile,
  reviewRequest,
  setCategoryArchived,
  signedFileUrl,
} from '@/lib/eb3/documents-db'
import type { RequestInput } from '@/lib/eb3/documents'
import { fakeSupabase, has, type Op, type Reply } from '../deletion/fake-supabase'

const CASE = '11111111-1111-4111-8111-111111111111'
const REQ = '44444444-4444-4444-8444-444444444444'
const FILE = '55555555-5555-4555-8555-555555555555'
const DEP = '33333333-3333-4333-8333-333333333333'
const CAT = '22222222-2222-4222-8222-222222222222'

function withStorage(reply: (op: Op) => Reply, storageError: string | null = null) {
  const fake = fakeSupabase(reply)
  const calls: unknown[][] = []
  const bucket = {
    remove: async (paths: string[]) => (calls.push(['remove', paths]), { error: storageError ? { message: storageError } : null }),
    createSignedUrl: async (path: string, ttl: number, opts?: unknown) => (
      calls.push(['sign', path, ttl, opts]), { data: storageError ? null : { signedUrl: 'https://s/signed' }, error: storageError ? { message: storageError } : null }
    ),
  }
  const client = Object.assign(fake.client, { storage: { from: (b: string) => (calls.push(['bucket', b]), bucket) } }) as unknown as SupabaseClient
  return { client, ops: fake.ops, calls }
}

const eventOf = (ops: Op[]) => ops.find((o) => o.table === 'eb3_events' && o.action === 'insert')

describe('listCaseDocuments', () => {
  it('maps rows and puts the newest file first', async () => {
    const { client, ops } = fakeSupabase(() => ({
      data: [
        {
          id: REQ, eb3_case_id: CASE, dependent_id: null, category_id: CAT, direction: 'to_client', source: 'staff', template_key: 'passport',
          title_en: 'Passport', title_vi: 'Hộ chiếu', required: true, requested_on: '2026-12-06', due_on: null, instructions: null,
          status: 'uploaded', review_note: null, internal_note: 'x', created_at: '2026-12-06T00:00:00Z',
          files: [
            { id: 'f1', storage_path: 'p1', file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 10, uploaded_by_staff: false, comment: null, created_at: '2026-12-06T01:00:00Z', uploader: { full_name: 'John' } },
            { id: 'f2', storage_path: 'p2', file_name: 'b.pdf', mime_type: 'application/pdf', size_bytes: 20, uploaded_by_staff: false, comment: 'second', created_at: '2026-12-07T01:00:00Z', uploader: null },
          ],
        },
      ],
    }))
    const [doc] = await listCaseDocuments(client, CASE)
    expect(has(ops[0], 'eq', 'eb3_case_id', CASE)).toBe(true)
    expect(doc.files.map((f) => f.id)).toEqual(['f2', 'f1'])
    expect(doc.files[1].uploader_name).toBe('John')
    expect(doc.template_key).toBe('passport')
  })
})

describe('generateChecklist', () => {
  function reply(existing: unknown[]) {
    return (op: Op): Reply => {
      if (op.table === 'eb3_dependents') return { data: [{ id: DEP, relation: 'spouse', date_of_birth: '1990-01-01' }] }
      if (op.table === 'document_categories') return { data: { id: CAT } }
      if (op.table === 'eb3_document_requests' && op.action === 'select') return { data: existing }
      return {}
    }
  }

  it('inserts only the missing items in Personal Identity and logs one staff-only line', async () => {
    const { client, ops } = fakeSupabase(reply([{ dependent_id: null, template_key: 'passport' }]))
    expect(await generateChecklist(client, CASE, '2026-12-06')).toEqual({ ok: true, value: { added: 7 } })
    const insert = ops.find((o) => o.table === 'eb3_document_requests' && o.action === 'insert')
    const rows = insert?.payload as Record<string, unknown>[]
    expect(rows).toHaveLength(7)
    expect(rows[0]).toEqual({
      eb3_case_id: CASE, dependent_id: null, category_id: CAT, direction: 'to_client', source: 'staff',
      template_key: 'birth_certificate', title_en: 'Birth certificate', title_vi: 'Giấy khai sinh', required: true,
    })
    expect(eventOf(ops)?.payload).toEqual({
      eb3_case_id: CASE, kind: 'document_update', document_request_id: null, body: 'Standard checklist: 7 documents requested', client_visible: false,
    })
  })

  it('writes nothing when the checklist is complete', async () => {
    const all = ['passport', 'birth_certificate', 'police_clearance', 'photo', 'marriage_certificate'].map((k) => ({ dependent_id: null, template_key: k }))
    const spouse = ['passport', 'birth_certificate', 'police_clearance'].map((k) => ({ dependent_id: DEP, template_key: k }))
    const { client, ops } = fakeSupabase(reply([...all, ...spouse]))
    expect(await generateChecklist(client, CASE, '2026-12-06')).toEqual({ ok: true, value: { added: 0 } })
    expect(ops.some((o) => o.action === 'insert')).toBe(false)
  })
})

describe('insertRequest', () => {
  const input: RequestInput = { dependentId: DEP, categoryId: CAT, titleEn: 'Agreement', titleVi: null, required: true, dueOn: '2027-01-01', instructions: 'Sign page 3' }

  it('creates a to_client request as Required and logs it', async () => {
    const { client, ops } = fakeSupabase((op) => (op.table === 'eb3_document_requests' ? { data: { id: REQ } } : {}))
    expect(await insertRequest(client, CASE, input, 'to_client')).toEqual({ ok: true, value: { id: REQ } })
    expect(ops[0].payload).toMatchObject({ direction: 'to_client', source: 'staff', status: 'required', required: true, due_on: '2027-01-01' })
    expect((eventOf(ops)?.payload as { body: string }).body).toBe('Requested: Agreement')
  })

  it('creates a from_manna document as Approved, never required and with no due date', async () => {
    const { client, ops } = fakeSupabase((op) => (op.table === 'eb3_document_requests' ? { data: { id: REQ } } : {}))
    await insertRequest(client, CASE, input, 'from_manna')
    expect(ops[0].payload).toMatchObject({ direction: 'from_manna', status: 'approved', required: false, due_on: null })
    expect((eventOf(ops)?.payload as { body: string }).body).toBe('Sent to client: Agreement')
  })
})

describe('reviewRequest', () => {
  const prev = { eb3_case_id: CASE, title_en: 'Passport', status: 'uploaded', review_note: null, internal_note: null }

  it('saves the review and logs what changed without the note text', async () => {
    const { client, ops } = fakeSupabase((op) => (op.action === 'select' && op.table === 'eb3_document_requests' ? { data: prev } : {}))
    const result = await reviewRequest(client, REQ, { status: 'action_required', reviewNote: 'Blurry', internalNote: 'SECRET' })
    expect(result).toEqual({ ok: true, value: null })
    const update = ops.find((o) => o.action === 'update')
    expect(update?.payload).toEqual({ status: 'action_required', review_note: 'Blurry', internal_note: 'SECRET' })
    const body = (eventOf(ops)?.payload as { body: string }).body
    expect(body).toBe('Passport: status: Action required, client note updated, internal note updated')
    expect(body).not.toContain('SECRET')
  })

  it('writes nothing when nothing changed, and refuses an unknown document', async () => {
    const same = fakeSupabase((op) => (op.action === 'select' ? { data: prev } : {}))
    expect(await reviewRequest(same.client, REQ, { status: 'uploaded', reviewNote: null, internalNote: null })).toEqual({ ok: true, value: null })
    expect(same.ops.some((o) => o.action !== 'select')).toBe(false)
    const none = fakeSupabase(() => ({ data: null }))
    expect(await reviewRequest(none.client, REQ, { status: 'approved', reviewNote: null, internalNote: null })).toEqual({ ok: false, error: 'Unknown document.' })
  })
})

describe('deleteRequest', () => {
  it('deletes, removes the stored files and logs the title', async () => {
    const { client, ops, calls } = withStorage((op) => {
      if (op.action === 'select') return { data: { eb3_case_id: CASE, title_en: 'Passport', files: [{ storage_path: 'eb3/a' }] } }
      if (op.action === 'delete') return { data: [{ id: REQ }] }
      return {}
    })
    expect(await deleteRequest(client, REQ)).toEqual({ ok: true, value: null })
    expect(calls).toContainEqual(['remove', ['eb3/a']])
    expect(eventOf(ops)?.payload).toMatchObject({ document_request_id: null, body: 'Deleted: Passport' })
  })

  it('explains when RLS kept a document with files (staff, not admin)', async () => {
    const { client, calls } = withStorage((op) => {
      if (op.action === 'select') return { data: { eb3_case_id: CASE, title_en: 'Passport', files: [{ storage_path: 'eb3/a' }] } }
      if (op.action === 'delete') return { data: [] }
      return {}
    })
    expect(await deleteRequest(client, REQ)).toEqual({ ok: false, error: 'Only an admin can delete a document that already has files.' })
    expect(calls.some((c) => c[0] === 'remove')).toBe(false)
  })
})

describe('recordStaffFile', () => {
  const file = { fileId: FILE, mimeType: 'application/pdf' as const, fileName: '  scan.pdf ', sizeBytes: 1234 }

  it('records the version at the path built from ids and moves an open request to Uploaded', async () => {
    const { client, ops } = fakeSupabase((op) =>
      op.action === 'select' ? { data: { eb3_case_id: CASE, title_en: 'Passport', direction: 'to_client', status: 'action_required' } } : {}
    )
    expect(await recordStaffFile(client, CASE, REQ, file)).toEqual({ ok: true, value: null })
    expect(ops.find((o) => o.table === 'eb3_document_files')?.payload).toEqual({
      request_id: REQ, storage_path: `eb3/${CASE}/${REQ}/${FILE}.pdf`, file_name: 'scan.pdf', mime_type: 'application/pdf', size_bytes: 1234, uploaded_by_staff: true,
    })
    expect(ops.find((o) => o.action === 'update')?.payload).toEqual({ status: 'uploaded' })
    expect((eventOf(ops)?.payload as { body: string }).body).toBe('File added by Manna: Passport')
  })

  it('keeps a Manna document approved and refuses a request of another case', async () => {
    const manna = fakeSupabase((op) => (op.action === 'select' ? { data: { eb3_case_id: CASE, title_en: 'Agreement', direction: 'from_manna', status: 'approved' } } : {}))
    await recordStaffFile(manna.client, CASE, REQ, file)
    expect(manna.ops.some((o) => o.action === 'update')).toBe(false)
    const other = fakeSupabase((op) => (op.action === 'select' ? { data: { eb3_case_id: 'other', title_en: 'x', direction: 'to_client', status: 'required' } } : {}))
    expect(await recordStaffFile(other.client, CASE, REQ, file)).toEqual({ ok: false, error: 'Unknown document.' })
    expect(other.ops.some((o) => o.action === 'insert')).toBe(false)
  })
})

describe('signedFileUrl and categories', () => {
  it('signs for 300 seconds, as a download when asked', async () => {
    const { client, calls } = withStorage(() => ({}))
    expect(await signedFileUrl(client, 'eb3/x.pdf', true)).toEqual({ ok: true, value: 'https://s/signed' })
    expect(calls).toContainEqual(['sign', 'eb3/x.pdf', 300, { download: true }])
  })

  it('explains when RLS refused an archive (not admin)', async () => {
    const { client } = fakeSupabase(() => ({ data: null }))
    expect(await setCategoryArchived(client, CAT, true)).toEqual({ ok: false, error: 'Only an admin can change categories.' })
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/internal_app && pnpm jest __tests__/lib/eb3/documents-db.test.ts`
Expected: FAIL — `Cannot find module '@/lib/eb3/documents-db'`.

- [ ] **Step 3: Write the data layer**

Create `apps/internal_app/src/lib/eb3/documents-db.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import {
  describeReview,
  missingChecklist,
  storagePath,
  type CategoryInput,
  type ChecklistPerson,
  type DocumentCategory,
  type DocumentDirection,
  type DocumentFile,
  type DocumentRequest,
  type FileMime,
  type RequestInput,
  type ReviewInput,
} from './documents'

// All EB-3 document reads and writes. Access is decided by RLS (migration 027):
// staff + admin read/write, admins delete files and edit categories.

export type Db = Pick<SupabaseClient, 'from'>
export type StorageDb = Pick<SupabaseClient, 'from' | 'storage'>
type Raw = Record<string, unknown>

export interface StaffFile {
  fileId: string
  mimeType: FileMime
  fileName: string
  sizeBytes: number
}

const BUCKET = 'documents'
const SIGNED_URL_SECONDS = 300
const REQUEST_COLUMNS =
  'id, eb3_case_id, dependent_id, category_id, direction, source, template_key, title_en, title_vi, required, ' +
  'requested_on, due_on, instructions, status, review_note, internal_note, created_at'
const FILE_EMBED =
  'files:eb3_document_files(id, storage_path, file_name, mime_type, size_bytes, uploaded_by_staff, comment, created_at, ' +
  'uploader:profiles!eb3_document_files_uploaded_by_fkey(full_name))'
const CATEGORY_COLUMNS = 'id, system_key, name_en, name_vi, position, archived'
const OPEN_FOR_STAFF_UPLOAD = new Set(['required', 'action_required'])

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const done = { ok: true as const, value: null }

function toFile(raw: Raw): DocumentFile {
  return {
    id: raw.id as string,
    storage_path: raw.storage_path as string,
    file_name: raw.file_name as string,
    mime_type: raw.mime_type as FileMime,
    size_bytes: Number(raw.size_bytes),
    uploaded_by_staff: Boolean(raw.uploaded_by_staff),
    comment: (raw.comment as string | null) ?? null,
    created_at: raw.created_at as string,
    uploader_name: (raw.uploader as { full_name: string | null } | null)?.full_name ?? null,
  }
}

function toRequest(raw: Raw): DocumentRequest {
  return {
    id: raw.id as string,
    eb3_case_id: raw.eb3_case_id as string,
    dependent_id: (raw.dependent_id as string | null) ?? null,
    category_id: raw.category_id as string,
    direction: raw.direction as DocumentDirection,
    source: raw.source as 'staff' | 'client',
    template_key: (raw.template_key as DocumentRequest['template_key']) ?? null,
    title_en: raw.title_en as string,
    title_vi: (raw.title_vi as string | null) ?? null,
    required: Boolean(raw.required),
    requested_on: raw.requested_on as string,
    due_on: (raw.due_on as string | null) ?? null,
    instructions: (raw.instructions as string | null) ?? null,
    status: raw.status as DocumentRequest['status'],
    review_note: (raw.review_note as string | null) ?? null,
    internal_note: (raw.internal_note as string | null) ?? null,
    created_at: raw.created_at as string,
    files: ((raw.files as Raw[] | null) ?? []).map(toFile).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  }
}

/** One staff-only history line; never the text of a note. */
async function audit(db: Db, caseId: string, requestId: string | null, body: string): Promise<Result<null>> {
  const { error } = await db.from('eb3_events').insert({
    eb3_case_id: caseId,
    kind: 'document_update',
    document_request_id: requestId,
    body,
    client_visible: false,
  })
  return error ? fail(`Saved, but the history line failed: ${error.message}`) : done
}

export async function listCaseDocuments(db: Db, caseId: string): Promise<DocumentRequest[]> {
  const { data, error } = await db
    .from('eb3_document_requests')
    .select(`${REQUEST_COLUMNS}, ${FILE_EMBED}`)
    .eq('eb3_case_id', caseId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return ((data as unknown as Raw[] | null) ?? []).map(toRequest)
}

export async function listCategories(db: Db): Promise<DocumentCategory[]> {
  const { data, error } = await db.from('document_categories').select(CATEGORY_COLUMNS).order('position').order('name_en')
  if (error) throw error
  return ((data as unknown as DocumentCategory[] | null) ?? []).map((c) => ({ ...c, system_key: c.system_key ?? null }))
}

export async function generateChecklist(db: Db, caseId: string, today: string): Promise<Result<{ added: number }>> {
  const [deps, existing, category] = await Promise.all([
    db.from('eb3_dependents').select('id, relation, date_of_birth').eq('eb3_case_id', caseId),
    db.from('eb3_document_requests').select('dependent_id, template_key').eq('eb3_case_id', caseId),
    db.from('document_categories').select('id').eq('system_key', 'personal_identity').maybeSingle(),
  ])
  const error = deps.error ?? existing.error ?? category.error
  if (error) return fail(error.message)
  const categoryId = (category.data as { id: string } | null)?.id
  if (!categoryId) return fail('The Personal Identity category is missing.')

  const people: ChecklistPerson[] = [
    { dependentId: null, relation: 'principal', dateOfBirth: null },
    ...((deps.data as Raw[] | null) ?? []).map((d) => ({
      dependentId: d.id as string,
      relation: d.relation as 'spouse' | 'child',
      dateOfBirth: (d.date_of_birth as string | null) ?? null,
    })),
  ]
  const items = missingChecklist(people, (existing.data as { dependent_id: string | null; template_key: string | null }[] | null) ?? [], today)
  if (items.length === 0) return { ok: true, value: { added: 0 } }

  const { error: insertError } = await db.from('eb3_document_requests').insert(
    items.map((item) => ({
      eb3_case_id: caseId,
      dependent_id: item.dependentId,
      category_id: categoryId,
      direction: 'to_client',
      source: 'staff',
      template_key: item.templateKey,
      title_en: item.titleEn,
      title_vi: item.titleVi,
      required: true,
    }))
  )
  if (insertError) return fail(insertError.message)
  const logged = await audit(db, caseId, null, `Standard checklist: ${items.length} document${items.length === 1 ? '' : 's'} requested`)
  return logged.ok ? { ok: true, value: { added: items.length } } : logged
}

export async function insertRequest(
  db: Db,
  caseId: string,
  input: RequestInput,
  direction: DocumentDirection
): Promise<Result<{ id: string }>> {
  const toClient = direction === 'to_client'
  const { data, error } = await db
    .from('eb3_document_requests')
    .insert({
      eb3_case_id: caseId,
      dependent_id: input.dependentId,
      category_id: input.categoryId,
      direction,
      source: 'staff',
      title_en: input.titleEn,
      title_vi: input.titleVi,
      required: toClient ? input.required : false,
      due_on: toClient ? input.dueOn : null,
      instructions: input.instructions,
      status: toClient ? 'required' : 'approved',
    })
    .select('id')
    .single()
  if (error) return fail(error.message)
  const id = (data as { id: string }).id
  const logged = await audit(db, caseId, id, `${toClient ? 'Requested' : 'Sent to client'}: ${input.titleEn}`)
  return logged.ok ? { ok: true, value: { id } } : logged
}

export async function updateRequest(db: Db, requestId: string, input: RequestInput): Promise<Result<null>> {
  const { data, error } = await db
    .from('eb3_document_requests')
    .update({
      dependent_id: input.dependentId,
      category_id: input.categoryId,
      title_en: input.titleEn,
      title_vi: input.titleVi,
      required: input.required,
      due_on: input.dueOn,
      instructions: input.instructions,
    })
    .eq('id', requestId)
    .select('eb3_case_id')
    .maybeSingle()
  if (error) return fail(error.message)
  if (!data) return fail('Unknown document.')
  return audit(db, (data as { eb3_case_id: string }).eb3_case_id, requestId, `Edited: ${input.titleEn}`)
}

export async function reviewRequest(db: Db, requestId: string, input: ReviewInput): Promise<Result<null>> {
  const { data, error } = await db
    .from('eb3_document_requests')
    .select('eb3_case_id, title_en, status, review_note, internal_note')
    .eq('id', requestId)
    .maybeSingle()
  if (error) return fail(error.message)
  if (!data) return fail('Unknown document.')
  const prev = data as { eb3_case_id: string; title_en: string; status: DocumentRequest['status']; review_note: string | null; internal_note: string | null }
  const summary = describeReview(prev, input)
  if (summary === '') return done
  const { error: updateError } = await db
    .from('eb3_document_requests')
    .update({ status: input.status, review_note: input.reviewNote, internal_note: input.internalNote })
    .eq('id', requestId)
  if (updateError) return fail(updateError.message)
  return audit(db, prev.eb3_case_id, requestId, `${prev.title_en}: ${summary}`)
}

/** RLS lets staff delete only a document with no files; admins may delete any (files go too). */
export async function deleteRequest(db: StorageDb, requestId: string): Promise<Result<null>> {
  const { data, error } = await db
    .from('eb3_document_requests')
    .select('eb3_case_id, title_en, files:eb3_document_files(storage_path)')
    .eq('id', requestId)
    .maybeSingle()
  if (error) return fail(error.message)
  if (!data) return fail('Unknown document.')
  const row = data as unknown as { eb3_case_id: string; title_en: string; files: { storage_path: string }[] | null }

  const { data: deleted, error: deleteError } = await db.from('eb3_document_requests').delete().eq('id', requestId).select('id')
  if (deleteError) return fail(deleteError.message)
  if (!deleted || (deleted as unknown[]).length === 0) return fail('Only an admin can delete a document that already has files.')

  const paths = (row.files ?? []).map((f) => f.storage_path)
  if (paths.length > 0) {
    const { error: removeError } = await db.storage.from(BUCKET).remove(paths)
    if (removeError) return fail(`Deleted, but the files could not be removed: ${removeError.message}`)
  }
  return audit(db, row.eb3_case_id, null, `Deleted: ${row.title_en}`)
}

/** The browser already uploaded the object; record it as a new version. */
export async function recordStaffFile(db: Db, caseId: string, requestId: string, file: StaffFile): Promise<Result<null>> {
  const { data, error } = await db
    .from('eb3_document_requests')
    .select('eb3_case_id, title_en, direction, status')
    .eq('id', requestId)
    .maybeSingle()
  if (error) return fail(error.message)
  const request = data as { eb3_case_id: string; title_en: string; direction: DocumentDirection; status: string } | null
  if (!request || request.eb3_case_id !== caseId) return fail('Unknown document.')

  const { error: insertError } = await db.from('eb3_document_files').insert({
    request_id: requestId,
    storage_path: storagePath(caseId, requestId, file.fileId, file.mimeType),
    file_name: file.fileName.trim().slice(0, 200) || 'document',
    mime_type: file.mimeType,
    size_bytes: file.sizeBytes,
    uploaded_by_staff: true,
  })
  if (insertError) return fail(insertError.message)
  if (request.direction === 'to_client' && OPEN_FOR_STAFF_UPLOAD.has(request.status)) {
    const { error: statusError } = await db.from('eb3_document_requests').update({ status: 'uploaded' }).eq('id', requestId)
    if (statusError) return fail(statusError.message)
  }
  return audit(db, caseId, requestId, `File added by Manna: ${request.title_en}`)
}

export async function signedFileUrl(db: StorageDb, path: string, download: boolean): Promise<Result<string>> {
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS, download ? { download: true } : undefined)
  if (error || !data) return fail(error?.message ?? 'Could not open the file.')
  return { ok: true, value: data.signedUrl }
}

export async function insertCategory(db: Db, input: CategoryInput): Promise<Result<null>> {
  const { error } = await db.from('document_categories').insert({ name_en: input.nameEn, name_vi: input.nameVi, position: input.position })
  return error ? fail(error.message) : done
}

export async function updateCategory(db: Db, id: string, input: CategoryInput): Promise<Result<null>> {
  const { data, error } = await db
    .from('document_categories')
    .update({ name_en: input.nameEn, name_vi: input.nameVi, position: input.position })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) return fail(error.message)
  return data ? done : fail('Only an admin can change categories.')
}

export async function setCategoryArchived(db: Db, id: string, archived: boolean): Promise<Result<null>> {
  const { data, error } = await db.from('document_categories').update({ archived }).eq('id', id).select('id').maybeSingle()
  if (error) return fail(error.message.includes('system_not_archived') ? 'This category is used by the system and cannot be archived.' : error.message)
  return data ? done : fail('Only an admin can change categories.')
}
```

- [ ] **Step 4: Add the event kind**

In `apps/internal_app/src/lib/eb3/types.ts`, change the `Eb3Event` `kind` line to:

```ts
  kind: 'stage_change' | 'note' | 'milestone_update' | 'document_update'
```

(`Eb3Timeline` already renders every non-`stage_change` event by its `body`, so document lines appear in the staff history with no other change.)

- [ ] **Step 5: Write the server actions**

Create `apps/internal_app/src/actions/eb3-documents.ts`:

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as docs from '@/lib/eb3/documents-db'
import { checkFile, parseRequest, parseReview } from '@/lib/eb3/documents'
import { todayInTexas } from '@/lib/tasks/dates'

// Thin Next.js boundary over src/lib/eb3/documents-db.ts. Access is decided by RLS (migration 027).

const UNKNOWN: { ok: false; error: string } = { ok: false, error: 'Unknown document.' }

async function after<T>(caseId: string, result: Result<T>): Promise<Result<T>> {
  if (result.ok) revalidatePath(`/eb3/${caseId}`)
  return result
}

export async function getEb3Documents(caseId: string) {
  if (!isUuid(caseId)) return { requests: [], categories: [] }
  const db = await createClient()
  const [requests, categories] = await Promise.all([docs.listCaseDocuments(db, caseId), docs.listCategories(db)])
  return { requests, categories }
}

export async function generateEb3Checklist(caseId: string): Promise<Result<{ added: number }>> {
  if (!isUuid(caseId)) return UNKNOWN
  return after(caseId, await docs.generateChecklist(await createClient(), caseId, todayInTexas(new Date())))
}

export async function addEb3Document(caseId: string, direction: string, formData: FormData): Promise<Result<{ id: string }>> {
  if (!isUuid(caseId)) return UNKNOWN
  if (direction !== 'to_client' && direction !== 'from_manna') return { ok: false, error: 'Unknown direction.' }
  const parsed = parseRequest(formData)
  if (!parsed.ok) return parsed
  return after(caseId, await docs.insertRequest(await createClient(), caseId, parsed.value, direction))
}

export async function editEb3Document(caseId: string, requestId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  const parsed = parseRequest(formData)
  if (!parsed.ok) return parsed
  return after(caseId, await docs.updateRequest(await createClient(), requestId, parsed.value))
}

export async function reviewEb3Document(caseId: string, requestId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  const parsed = parseReview(formData)
  if (!parsed.ok) return parsed
  return after(caseId, await docs.reviewRequest(await createClient(), requestId, parsed.value))
}

export async function removeEb3Document(caseId: string, requestId: string): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId)) return UNKNOWN
  return after(caseId, await docs.deleteRequest(await createClient(), requestId))
}

export async function recordEb3DocumentFile(
  caseId: string,
  requestId: string,
  file: { fileId: string; mimeType: string; fileName: string; sizeBytes: number }
): Promise<Result<null>> {
  if (!isUuid(caseId) || !isUuid(requestId) || !isUuid(file.fileId)) return UNKNOWN
  const checked = checkFile({ type: file.mimeType, size: file.sizeBytes })
  if (!checked.ok) return checked
  return after(
    caseId,
    await docs.recordStaffFile(await createClient(), caseId, requestId, { ...file, mimeType: checked.value })
  )
}

/** A 5-minute link to one stored file of this case. */
export async function openEb3DocumentFile(caseId: string, path: string, download: boolean): Promise<Result<string>> {
  if (!isUuid(caseId) || typeof path !== 'string' || !path.startsWith(`eb3/${caseId}/`)) return UNKNOWN
  return docs.signedFileUrl(await createClient(), path, download)
}
```

Create `apps/internal_app/src/actions/document-categories.ts`:

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as docs from '@/lib/eb3/documents-db'
import { parseCategory } from '@/lib/eb3/documents'

// Admin-only by RLS (migration 027); staff get a readable refusal.

export async function getDocumentCategories() {
  return docs.listCategories(await createClient())
}

export async function saveDocumentCategory(id: string | null, formData: FormData): Promise<Result<null>> {
  const parsed = parseCategory(formData)
  if (!parsed.ok) return parsed
  const db = await createClient()
  if (id !== null && !isUuid(id)) return { ok: false, error: 'Unknown category.' }
  const result = id === null ? await docs.insertCategory(db, parsed.value) : await docs.updateCategory(db, id, parsed.value)
  if (result.ok) revalidatePath('/document-categories')
  return result
}

export async function archiveDocumentCategory(id: string, archived: boolean): Promise<Result<null>> {
  if (!isUuid(id)) return { ok: false, error: 'Unknown category.' }
  const result = await docs.setCategoryArchived(await createClient(), id, archived)
  if (result.ok) revalidatePath('/document-categories')
  return result
}
```

- [ ] **Step 6: Run the tests and the type check**

Run: `cd apps/internal_app && pnpm jest __tests__/lib/eb3 && pnpm tsc --noEmit`
Expected: PASS, and tsc exits 0. (If `Object.assign` on the fake trips the type check in the test helper, keep the `as unknown as SupabaseClient` cast shown.)

- [ ] **Step 7: Commit**

```bash
git add apps/internal_app/src/lib/eb3/documents-db.ts apps/internal_app/src/lib/eb3/types.ts apps/internal_app/src/actions/eb3-documents.ts apps/internal_app/src/actions/document-categories.ts apps/internal_app/__tests__/lib/eb3/documents-db.test.ts
git commit -m "feat(internal_app): EB-3 document data layer and server actions

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Staff Documents card on the EB-3 case page

**Files:**
- Create: `apps/internal_app/src/lib/eb3/document-upload.ts`
- Create: `apps/internal_app/src/components/eb3/Eb3Documents.tsx`
- Create: `apps/internal_app/src/components/eb3/Eb3DocumentForm.tsx`
- Create: `apps/internal_app/src/components/eb3/Eb3DocumentReview.tsx`
- Modify: `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`
- Test: `apps/internal_app/__tests__/lib/eb3/document-upload.test.ts`, `apps/internal_app/__tests__/components/eb3/documents.test.tsx`

**Interfaces:**
- Consumes: Task 2 (`DOCUMENT_STATUSES`, `DOCUMENT_STATUS_LABELS`, `checkFile`, `storagePath`, `formatBytes`, `DocumentRequest`, `DocumentCategory`), Task 3 actions, `Eb3Dependent` from `@/lib/eb3/types`, `createClient` from `@/lib/supabase/client`, `Button` from `@/components/ui/button`, `formatDate` from `@/lib/utils`.
- Produces: `uploadStaffFile(deps: StaffUploadDeps, caseId, requestId, file: File): Promise<Result<null>>`; `<Eb3Documents caseId principalName dependents requests categories isAdmin />`.

- [ ] **Step 1: Write the failing upload-helper test**

Create `apps/internal_app/__tests__/lib/eb3/document-upload.test.ts`:

```ts
import { uploadStaffFile } from '@/lib/eb3/document-upload'

const CASE = '11111111-1111-4111-8111-111111111111'
const REQ = '44444444-4444-4444-8444-444444444444'
const FILE = '55555555-5555-4555-8555-555555555555'

function deps(uploadError: string | null = null) {
  const upload = jest.fn(async () => ({ error: uploadError ? { message: uploadError } : null }))
  const record = jest.fn(async () => ({ ok: true as const, value: null }))
  return { upload, record, deps: { storage: { storage: { from: () => ({ upload }) } } as never, record, newId: () => FILE } }
}

it('uploads to the id-only path without overwriting, then records the version', async () => {
  const d = deps()
  const file = new File(['%PDF'], 'My Passport.pdf', { type: 'application/pdf' })
  expect(await uploadStaffFile(d.deps, CASE, REQ, file)).toEqual({ ok: true, value: null })
  expect(d.upload).toHaveBeenCalledWith(`eb3/${CASE}/${REQ}/${FILE}.pdf`, file, { contentType: 'application/pdf', upsert: false })
  expect(d.record).toHaveBeenCalledWith(CASE, REQ, { fileId: FILE, mimeType: 'application/pdf', fileName: 'My Passport.pdf', sizeBytes: 4 })
})

it('stops before uploading a wrong type, and reports a failed upload without recording', async () => {
  const bad = deps()
  expect(await uploadStaffFile(bad.deps, CASE, REQ, new File(['x'], 'a.heic', { type: 'image/heic' }))).toEqual({ ok: false, error: 'Only PDF, JPG or PNG files.' })
  expect(bad.upload).not.toHaveBeenCalled()
  const broken = deps('quota')
  expect(await uploadStaffFile(broken.deps, CASE, REQ, new File(['x'], 'a.png', { type: 'image/png' }))).toEqual({ ok: false, error: 'Upload failed: quota' })
  expect(broken.record).not.toHaveBeenCalled()
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && pnpm jest __tests__/lib/eb3/document-upload.test.ts`
Expected: FAIL — `Cannot find module '@/lib/eb3/document-upload'`.

- [ ] **Step 3: Write the upload helper**

Create `apps/internal_app/src/lib/eb3/document-upload.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import { checkFile, storagePath } from './documents'

export interface StaffUploadDeps {
  storage: Pick<SupabaseClient, 'storage'>
  record: (
    caseId: string,
    requestId: string,
    file: { fileId: string; mimeType: string; fileName: string; sizeBytes: number }
  ) => Promise<Result<null>>
  newId?: () => string
}

/** Browser → private bucket (staff policy from 019), then the server records the version. */
export async function uploadStaffFile(deps: StaffUploadDeps, caseId: string, requestId: string, file: File): Promise<Result<null>> {
  const checked = checkFile(file)
  if (!checked.ok) return checked
  const fileId = (deps.newId ?? (() => crypto.randomUUID()))()
  const path = storagePath(caseId, requestId, fileId, checked.value)
  const { error } = await deps.storage.storage.from('documents').upload(path, file, { contentType: checked.value, upsert: false })
  if (error) return { ok: false, error: `Upload failed: ${error.message}` }
  return deps.record(caseId, requestId, { fileId, mimeType: checked.value, fileName: file.name, sizeBytes: file.size })
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd apps/internal_app && pnpm jest __tests__/lib/eb3/document-upload.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing component tests**

Create `apps/internal_app/__tests__/components/eb3/documents.test.tsx`:

```tsx
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Eb3Documents } from '@/components/eb3/Eb3Documents'
import {
  addEb3Document,
  generateEb3Checklist,
  openEb3DocumentFile,
  recordEb3DocumentFile,
  removeEb3Document,
  reviewEb3Document,
} from '@/actions/eb3-documents'
import type { DocumentCategory, DocumentRequest } from '@/lib/eb3/documents'

jest.mock('@/actions/eb3-documents', () => ({
  addEb3Document: jest.fn(),
  editEb3Document: jest.fn(),
  generateEb3Checklist: jest.fn(),
  openEb3DocumentFile: jest.fn(),
  recordEb3DocumentFile: jest.fn(),
  removeEb3Document: jest.fn(),
  reviewEb3Document: jest.fn(),
}))
const upload = jest.fn(async () => ({ error: null }))
jest.mock('@/lib/supabase/client', () => ({ createClient: () => ({ storage: { from: () => ({ upload }) } }) }))

const CASE = '11111111-1111-4111-8111-111111111111'
const DEP = '33333333-3333-4333-8333-333333333333'
const CAT = '22222222-2222-4222-8222-222222222222'
const categories: DocumentCategory[] = [
  { id: CAT, system_key: 'personal_identity', name_en: 'Personal Identity', name_vi: 'Nhân thân', position: 10, archived: false },
  { id: 'old', system_key: null, name_en: 'Old stuff', name_vi: 'Cũ', position: 90, archived: true },
]
const request = (over: Partial<DocumentRequest>): DocumentRequest => ({
  id: '44444444-4444-4444-8444-444444444444', eb3_case_id: CASE, dependent_id: null, category_id: CAT, direction: 'to_client', source: 'staff',
  template_key: null, title_en: 'Passport', title_vi: 'Hộ chiếu', required: true, requested_on: '2026-12-06', due_on: '2027-01-10',
  instructions: null, status: 'required', review_note: null, internal_note: null, created_at: '2026-12-06T00:00:00Z', files: [], ...over,
})
const dependents = [{ id: DEP, full_name: 'Mary Smith', relation: 'spouse' as const, date_of_birth: null, client_id: null }]
const view = (requests: DocumentRequest[], isAdmin = false) =>
  render(<Eb3Documents caseId={CASE} principalName="John Smith" dependents={dependents} requests={requests} categories={categories} isAdmin={isAdmin} />)

beforeEach(() => jest.clearAllMocks())

it('groups documents by person and says the client sees them', () => {
  view([
    request({}),
    request({ id: '66666666-6666-4666-8666-666666666666', dependent_id: DEP, title_en: 'Birth certificate', status: 'action_required', review_note: 'Blurry', internal_note: 'call her' }),
  ])
  const card = screen.getByRole('region', { name: 'Documents' })
  expect(card.textContent).toContain('The client will be able to see this.')
  const mary = screen.getByRole('heading', { name: 'Mary Smith' }).closest('div')!
  expect(within(mary).getByText('Birth certificate')).toBeTruthy()
  expect(mary.textContent).toContain('Action required')
  expect(mary.textContent).toContain('Note for the client: Blurry')
  expect(mary.textContent).toContain('Internal: call her')
  expect(within(screen.getByRole('heading', { name: 'John Smith' }).closest('div')!).getByText('Passport')).toBeTruthy()
})

it('shows a document whose person was removed under the principal instead of dropping it', () => {
  view([request({ dependent_id: '99999999-9999-4999-8999-999999999999', title_en: 'Orphan doc' })])
  expect(within(screen.getByRole('heading', { name: 'John Smith' }).closest('div')!).getByText('Orphan doc')).toBeTruthy()
})

it('generates the standard checklist and reports how many were added', async () => {
  ;(generateEb3Checklist as jest.Mock).mockResolvedValue({ ok: true, value: { added: 8 } })
  view([])
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Generate standard checklist' })))
  expect(generateEb3Checklist).toHaveBeenCalledWith(CASE)
  expect(await screen.findByText('Added 8 documents.')).toBeTruthy()
})

it('adds a document with only active categories offered', async () => {
  ;(addEb3Document as jest.Mock).mockResolvedValue({ ok: true, value: { id: 'x' } })
  view([])
  fireEvent.click(screen.getByRole('button', { name: 'Add document' }))
  const select = screen.getByLabelText('Category') as HTMLSelectElement
  expect(Array.from(select.options).map((o) => o.text)).toEqual(['Personal Identity'])
  fireEvent.change(screen.getByLabelText('Name (English)'), { target: { value: 'I-94' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
  expect(addEb3Document).toHaveBeenCalledWith(CASE, 'to_client', expect.any(FormData))
  const sent = (addEb3Document as jest.Mock).mock.calls[0][2] as FormData
  expect(sent.get('title_en')).toBe('I-94')
  expect(sent.get('category_id')).toBe(CAT)
})

it('reviews a document and shows a refusal from the server', async () => {
  ;(reviewEb3Document as jest.Mock).mockResolvedValue({ ok: false, error: 'Tell the client what to fix.' })
  view([request({ status: 'uploaded' })])
  fireEvent.click(screen.getByRole('button', { name: 'Review Passport' }))
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'action_required' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save review' })))
  expect(reviewEb3Document).toHaveBeenCalledWith(CASE, '44444444-4444-4444-8444-444444444444', expect.any(FormData))
  expect((await screen.findByRole('alert')).textContent).toBe('Tell the client what to fix.')
})

it('uploads a file for the client, then records it', async () => {
  ;(recordEb3DocumentFile as jest.Mock).mockResolvedValue({ ok: true, value: null })
  view([request({})])
  const input = screen.getByLabelText('Upload a file for Passport') as HTMLInputElement
  const file = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' })
  await act(async () => fireEvent.change(input, { target: { files: [file] } }))
  await waitFor(() => expect(recordEb3DocumentFile).toHaveBeenCalled())
  expect(upload).toHaveBeenCalled()
})

it('opens a stored version through a signed link', async () => {
  ;(openEb3DocumentFile as jest.Mock).mockResolvedValue({ ok: true, value: 'https://s/signed' })
  const open = jest.spyOn(window, 'open').mockImplementation(() => null)
  view([request({ status: 'uploaded', files: [{ id: 'f', storage_path: `eb3/${CASE}/r/f.pdf`, file_name: 'scan.pdf', mime_type: 'application/pdf', size_bytes: 2_500_000, uploaded_by_staff: false, comment: 'front page', created_at: '2026-12-06T00:00:00Z', uploader_name: 'John' }] })])
  expect(screen.getByText(/scan\.pdf · 2\.4 MB/)).toBeTruthy()
  expect(screen.getByText('“front page”')).toBeTruthy()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open scan.pdf' })))
  expect(openEb3DocumentFile).toHaveBeenCalledWith(CASE, `eb3/${CASE}/r/f.pdf`, false)
  expect(open).toHaveBeenCalledWith('https://s/signed', '_blank', 'noopener')
  open.mockRestore()
})

it('offers Delete on a document with files only to admins', () => {
  const withFile = request({ files: [{ id: 'f', storage_path: 'p', file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 1, uploaded_by_staff: true, comment: null, created_at: '2026-12-06T00:00:00Z', uploader_name: null }] })
  const { unmount } = view([withFile])
  expect(screen.queryByRole('button', { name: 'Delete Passport' })).toBeNull()
  unmount()
  view([withFile], true)
  expect(screen.getByRole('button', { name: 'Delete Passport' })).toBeTruthy()
  expect(removeEb3Document).not.toHaveBeenCalled()
})
```

- [ ] **Step 6: Run them to verify they fail**

Run: `cd apps/internal_app && pnpm jest __tests__/components/eb3/documents.test.tsx`
Expected: FAIL — `Cannot find module '@/components/eb3/Eb3Documents'`.

- [ ] **Step 7: Write the review form**

Create `apps/internal_app/src/components/eb3/Eb3DocumentReview.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { reviewEb3Document } from '@/actions/eb3-documents'
import { DOCUMENT_STATUSES, DOCUMENT_STATUS_LABELS, type DocumentRequest } from '@/lib/eb3/documents'

export const FIELD =
  'w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

export function Eb3DocumentReview({ caseId, request, onDone }: { caseId: string; request: DocumentRequest; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const key = request.id

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await reviewEb3Document(caseId, request.id, data)
        if (result.ok) onDone()
        else setError(result.error)
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3">
      <div className="space-y-1">
        <label htmlFor={`status-${key}`} className="text-xs text-fg-secondary">Status</label>
        <select id={`status-${key}`} name="status" defaultValue={request.status} className={FIELD}>
          {DOCUMENT_STATUSES.map((s) => (
            <option key={s} value={s}>{DOCUMENT_STATUS_LABELS[s]}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={`review-${key}`} className="text-xs text-fg-secondary">Note for the client (required for Action required)</label>
        <textarea id={`review-${key}`} name="review_note" rows={3} defaultValue={request.review_note ?? ''} className={FIELD} />
      </div>
      <div className="space-y-1">
        <label htmlFor={`internal-${key}`} className="text-xs text-fg-secondary">Internal note (never shown to the client)</label>
        <textarea id={`internal-${key}`} name="internal_note" rows={2} defaultValue={request.internal_note ?? ''} className={FIELD} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={pending}>Cancel</Button>
        <Button type="submit" size="sm" disabled={pending}>{pending ? 'Saving…' : 'Save review'}</Button>
      </div>
    </form>
  )
}
```

- [ ] **Step 8: Write the add / edit / send form**

Create `apps/internal_app/src/components/eb3/Eb3DocumentForm.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { addEb3Document, editEb3Document, recordEb3DocumentFile } from '@/actions/eb3-documents'
import type { DocumentCategory, DocumentRequest } from '@/lib/eb3/documents'
import { uploadStaffFile } from '@/lib/eb3/document-upload'
import { createClient } from '@/lib/supabase/client'
import { FIELD } from './Eb3DocumentReview'

export type DocumentFormMode = 'add' | 'send' | 'edit'
export const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png'

/** Add a requested document, send one to the client (with its file), or edit one. */
export function Eb3DocumentForm({
  caseId,
  mode,
  request,
  people,
  categories,
  onDone,
}: {
  caseId: string
  mode: DocumentFormMode
  request?: DocumentRequest
  people: { id: string | null; name: string }[]
  categories: DocumentCategory[]
  onDone: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const toClient = mode === 'send' ? false : (request?.direction ?? 'to_client') === 'to_client'
  const offered = categories.filter((c) => !c.archived || c.id === request?.category_id)
  const key = request?.id ?? mode

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const file = data.get('file')
    setError(null)
    startTransition(async () => {
      try {
        if (mode === 'edit' && request) {
          const result = await editEb3Document(caseId, request.id, data)
          if (result.ok) onDone()
          else setError(result.error)
          return
        }
        if (mode === 'send' && !(file instanceof File && file.size > 0)) {
          setError('Choose the file to send.')
          return
        }
        const created = await addEb3Document(caseId, mode === 'send' ? 'from_manna' : 'to_client', data)
        if (!created.ok) {
          setError(created.error)
          return
        }
        if (mode === 'send' && file instanceof File) {
          const uploaded = await uploadStaffFile({ storage: createClient(), record: recordEb3DocumentFile }, caseId, created.value.id, file)
          if (!uploaded.ok) {
            setError(`The document was created but the file was not sent: ${uploaded.error}`)
            return
          }
        }
        onDone()
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-muted/40 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={`person-${key}`} className="text-xs text-fg-secondary">Person</label>
          <select id={`person-${key}`} name="dependent_id" defaultValue={request?.dependent_id ?? ''} className={FIELD}>
            {people.map((p) => (
              <option key={p.id ?? 'principal'} value={p.id ?? ''}>{p.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`category-${key}`} className="text-xs text-fg-secondary">Category</label>
          <select id={`category-${key}`} name="category_id" defaultValue={request?.category_id ?? offered[0]?.id} className={FIELD}>
            {offered.map((c) => (
              <option key={c.id} value={c.id}>{c.name_en}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`title-en-${key}`} className="text-xs text-fg-secondary">Name (English)</label>
          <input id={`title-en-${key}`} name="title_en" defaultValue={request?.title_en ?? ''} className={FIELD} />
        </div>
        <div className="space-y-1">
          <label htmlFor={`title-vi-${key}`} className="text-xs text-fg-secondary">Name (Vietnamese, optional)</label>
          <input id={`title-vi-${key}`} name="title_vi" defaultValue={request?.title_vi ?? ''} className={FIELD} />
        </div>
        {toClient && (
          <>
            <div className="space-y-1">
              <label htmlFor={`due-${key}`} className="text-xs text-fg-secondary">Due date (optional)</label>
              <input id={`due-${key}`} name="due_on" type="date" defaultValue={request?.due_on ?? ''} className={FIELD} />
            </div>
            <label className="flex items-center gap-2 self-end text-sm text-fg">
              <input type="checkbox" name="required" defaultChecked={request?.required ?? true} /> Required
            </label>
          </>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor={`instructions-${key}`} className="text-xs text-fg-secondary">
          {toClient ? 'Instructions for the client (optional)' : 'Message for the client (optional)'}
        </label>
        <textarea id={`instructions-${key}`} name="instructions" rows={2} defaultValue={request?.instructions ?? ''} className={FIELD} />
      </div>
      {mode === 'send' && (
        <div className="space-y-1">
          <label htmlFor={`file-${key}`} className="text-xs text-fg-secondary">File (PDF, JPG or PNG, up to 10 MB)</label>
          <input id={`file-${key}`} name="file" type="file" accept={ACCEPT} className="text-sm" />
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={pending}>Cancel</Button>
        <Button type="submit" size="sm" disabled={pending}>{pending ? 'Saving…' : mode === 'send' ? 'Send' : 'Save'}</Button>
      </div>
    </form>
  )
}
```

- [ ] **Step 9: Write the card**

Create `apps/internal_app/src/components/eb3/Eb3Documents.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import {
  generateEb3Checklist,
  openEb3DocumentFile,
  recordEb3DocumentFile,
  removeEb3Document,
} from '@/actions/eb3-documents'
import { DOCUMENT_STATUS_LABELS, formatBytes, type DocumentCategory, type DocumentFile, type DocumentRequest } from '@/lib/eb3/documents'
import { uploadStaffFile } from '@/lib/eb3/document-upload'
import type { Eb3Dependent } from '@/lib/eb3/types'
import { createClient } from '@/lib/supabase/client'
import { formatDate } from '@/lib/utils'
import { ACCEPT, Eb3DocumentForm, type DocumentFormMode } from './Eb3DocumentForm'
import { Eb3DocumentReview } from './Eb3DocumentReview'

type Panel = { kind: 'add' | 'send' } | { kind: 'edit' | 'review'; id: string } | null

function FileLine({ caseId, file }: { caseId: string; file: DocumentFile }) {
  const [error, setError] = useState<string | null>(null)
  async function open() {
    setError(null)
    const result = await openEb3DocumentFile(caseId, file.storage_path, false)
    if (result.ok) window.open(result.value, '_blank', 'noopener')
    else setError(result.error)
  }
  return (
    <li className="flex flex-wrap items-center gap-2 text-xs text-fg-tertiary">
      <button type="button" onClick={open} aria-label={`Open ${file.file_name}`} className="text-primary hover:underline">
        Open
      </button>
      <span>
        {file.file_name} · {formatBytes(file.size_bytes)} · {formatDate(file.created_at)} · {file.uploaded_by_staff ? 'by Manna' : 'by the client'}
      </span>
      {file.comment && <span className="italic">“{file.comment}”</span>}
      {error && <span role="alert" className="text-red-600">{error}</span>}
    </li>
  )
}

function UploadInput({ caseId, request }: { caseId: string; request: DocumentRequest }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  function change(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    startTransition(async () => {
      const result = await uploadStaffFile({ storage: createClient(), record: recordEb3DocumentFile }, caseId, request.id, file)
      if (!result.ok) setError(result.error)
    })
  }
  return (
    <span className="inline-flex items-center gap-2">
      <label className="cursor-pointer text-xs text-primary hover:underline">
        {pending ? 'Uploading…' : 'Upload'}
        <input type="file" accept={ACCEPT} className="sr-only" aria-label={`Upload a file for ${request.title_en}`} onChange={change} disabled={pending} />
      </label>
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </span>
  )
}

/** Requests and versions per person; the client sees status, dates, names, instructions and the client note. */
export function Eb3Documents({
  caseId,
  principalName,
  dependents,
  requests,
  categories,
  isAdmin,
}: {
  caseId: string
  principalName: string
  dependents: Eb3Dependent[]
  requests: DocumentRequest[]
  categories: DocumentCategory[]
  isAdmin: boolean
}) {
  const [panel, setPanel] = useState<Panel>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const people = [{ id: null as string | null, name: principalName }, ...dependents.map((d) => ({ id: d.id as string | null, name: d.full_name }))]
  const known = new Set(dependents.map((d) => d.id))
  const ownerOf = (r: DocumentRequest) => (r.dependent_id && known.has(r.dependent_id) ? r.dependent_id : null)
  const categoryName = new Map(categories.map((c) => [c.id, c.name_en]))

  function generate() {
    setMessage(null)
    startTransition(async () => {
      const result = await generateEb3Checklist(caseId)
      if (!result.ok) setMessage(result.error)
      else setMessage(result.value.added === 0 ? 'The standard checklist is already complete.' : `Added ${result.value.added} documents.`)
    })
  }

  function remove(request: DocumentRequest) {
    if (!window.confirm(`Delete “${request.title_en}”${request.files.length ? ' and its files' : ''}?`)) return
    setMessage(null)
    startTransition(async () => {
      const result = await removeEb3Document(caseId, request.id)
      if (!result.ok) setMessage(result.error)
    })
  }

  const form = (mode: DocumentFormMode, request?: DocumentRequest) => (
    <Eb3DocumentForm caseId={caseId} mode={mode} request={request} people={people} categories={categories} onDone={() => setPanel(null)} />
  )

  return (
    <section aria-label="Documents" className="rounded-lg border border-line bg-background">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-2.5">
        <div>
          <h2 className="text-sm font-medium text-fg">Documents</h2>
          <p className="text-xs text-fg-tertiary">The client will be able to see this. Internal notes stay here.</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button variant="ghost" size="sm" onClick={generate} disabled={pending}>Generate standard checklist</Button>
          <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'add' })}>Add document</Button>
          <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'send' })}>Send document to client</Button>
        </div>
      </div>
      {message && <p className="px-4 pt-2 text-sm text-fg-secondary" role="status">{message}</p>}
      {panel && (panel.kind === 'add' || panel.kind === 'send') && <div className="px-4 pt-3">{form(panel.kind)}</div>}
      {requests.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-fg-tertiary">No documents yet.</p>
      ) : (
        people.map((person) => {
          const mine = requests.filter((r) => ownerOf(r) === person.id)
          if (mine.length === 0) return null
          return (
            <div key={person.id ?? 'principal'} className="border-b border-line-light px-4 py-3 last:border-b-0">
              <h3 className="text-xs font-medium uppercase tracking-wide text-fg-secondary">{person.name}</h3>
              <ul className="mt-2 space-y-3">
                {mine.map((r) => {
                  const meta = [
                    categoryName.get(r.category_id),
                    r.direction === 'from_manna' ? 'Sent by Manna' : DOCUMENT_STATUS_LABELS[r.status],
                    r.direction === 'to_client' ? (r.required ? 'Required' : 'Optional') : null,
                    r.source === 'client' ? 'Added by the client' : null,
                    r.due_on ? `Due ${formatDate(r.due_on)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  const canDelete = r.files.length === 0 || isAdmin
                  return (
                    <li key={r.id} className="text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-fg">{r.title_en}</p>
                          <p className="text-xs text-fg-tertiary">{meta}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {r.direction === 'to_client' && (
                            <Button variant="ghost" size="sm" aria-label={`Review ${r.title_en}`} onClick={() => setPanel({ kind: 'review', id: r.id })}>
                              Review
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" aria-label={`Edit ${r.title_en}`} onClick={() => setPanel({ kind: 'edit', id: r.id })}>
                            Edit
                          </Button>
                          <UploadInput caseId={caseId} request={r} />
                          {canDelete && (
                            <Button variant="ghost" size="sm" aria-label={`Delete ${r.title_en}`} onClick={() => remove(r)} disabled={pending}>
                              Delete
                            </Button>
                          )}
                        </div>
                      </div>
                      {r.instructions && <p className="mt-1 whitespace-pre-line text-xs text-fg-secondary">Instructions: {r.instructions}</p>}
                      {r.review_note && <p className="mt-1 whitespace-pre-line text-xs text-fg-secondary">Note for the client: {r.review_note}</p>}
                      {r.internal_note && <p className="mt-1 whitespace-pre-line text-xs text-amber-700">Internal: {r.internal_note}</p>}
                      {r.files.length > 0 && (
                        <ul className="mt-1 space-y-0.5">
                          {r.files.map((f) => (
                            <FileLine key={f.id} caseId={caseId} file={f} />
                          ))}
                        </ul>
                      )}
                      {panel?.kind === 'review' && panel.id === r.id && <Eb3DocumentReview caseId={caseId} request={r} onDone={() => setPanel(null)} />}
                      {panel?.kind === 'edit' && panel.id === r.id && <div className="mt-3">{form('edit', r)}</div>}
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })
      )}
    </section>
  )
}
```

- [ ] **Step 10: Wire the card into the case page**

In `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`:

1. Add imports:

```tsx
import { getEb3Documents } from '@/actions/eb3-documents'
import { Eb3Documents } from '@/components/eb3/Eb3Documents'
```

2. Replace the `Promise.all` block with:

```tsx
  const [eb3, bulletin, isAdmin, starred, documents] = await Promise.all([
    getEb3Case(id),
    getLatestBulletin(),
    isCurrentUserAdmin(),
    getIsFavorite('eb3', id),
    getEb3Documents(id).catch((error: unknown) => {
      console.error('[eb3] documents failed', error)
      return { requests: [], categories: [] }
    }),
  ])
```

3. Directly after `<Eb3Milestones … />`, add:

```tsx
            <Eb3Documents
              caseId={eb3.id}
              principalName={clientName(eb3.client)}
              dependents={eb3.dependents}
              requests={documents.requests}
              categories={documents.categories}
              isAdmin={isAdmin}
            />
```

- [ ] **Step 11: Run the tests, type check and lint**

Run: `cd apps/internal_app && pnpm jest __tests__/components/eb3 __tests__/lib/eb3 && pnpm tsc --noEmit && pnpm lint 2>&1 | tail -3`
Expected: tests PASS, tsc exits 0, lint shows no problem in the files this task created or changed (the app has 77 older problems elsewhere; compare the count — it must not grow).

- [ ] **Step 12: Commit**

```bash
git add apps/internal_app/src/lib/eb3/document-upload.ts apps/internal_app/src/components/eb3/Eb3Documents.tsx apps/internal_app/src/components/eb3/Eb3DocumentForm.tsx apps/internal_app/src/components/eb3/Eb3DocumentReview.tsx "apps/internal_app/src/app/(app)/eb3/[id]/page.tsx" apps/internal_app/__tests__/lib/eb3/document-upload.test.ts apps/internal_app/__tests__/components/eb3/documents.test.tsx
git commit -m "feat(internal_app): Documents card on the EB-3 case page — request, review, send, upload

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Admin page for document categories

**Files:**
- Create: `apps/internal_app/src/components/documents/DocumentCategoriesEditor.tsx`
- Create: `apps/internal_app/src/app/(app)/document-categories/page.tsx`
- Modify: `apps/internal_app/src/components/layout/nav-config.ts`
- Test: `apps/internal_app/__tests__/components/documents/categories-editor.test.tsx`, `apps/internal_app/__tests__/components/layout/nav-config.test.ts` (extend)

**Interfaces:**
- Consumes: `getDocumentCategories`, `saveDocumentCategory`, `archiveDocumentCategory` (Task 3); `DocumentCategory` (Task 2); `isCurrentUserAdmin`; `PageHeader`.
- Produces: route `/document-categories` (admin only; others get 404), nav item `Document categories` in the Admin group.

- [ ] **Step 1: Write the failing tests**

Create `apps/internal_app/__tests__/components/documents/categories-editor.test.tsx`:

```tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { DocumentCategoriesEditor } from '@/components/documents/DocumentCategoriesEditor'
import { archiveDocumentCategory, saveDocumentCategory } from '@/actions/document-categories'
import type { DocumentCategory } from '@/lib/eb3/documents'

jest.mock('@/actions/document-categories', () => ({ saveDocumentCategory: jest.fn(), archiveDocumentCategory: jest.fn() }))

const categories: DocumentCategory[] = [
  { id: 'a', system_key: 'personal_identity', name_en: 'Personal Identity', name_vi: 'Nhân thân', position: 10, archived: false },
  { id: 'b', system_key: null, name_en: 'Immigration', name_vi: 'Di trú', position: 20, archived: false },
  { id: 'c', system_key: null, name_en: 'Old', name_vi: 'Cũ', position: 90, archived: true },
]

beforeEach(() => jest.clearAllMocks())

it('lists categories with both names, marks archived ones and protects system ones', () => {
  render(<DocumentCategoriesEditor categories={categories} />)
  expect(screen.getByText('Personal Identity')).toBeTruthy()
  expect(screen.getByText('Di trú')).toBeTruthy()
  expect(screen.getByText('Old').closest('li')!.textContent).toContain('Archived')
  expect(screen.queryByRole('button', { name: 'Archive Personal Identity' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Archive Immigration' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Restore Old' })).toBeTruthy()
})

it('adds a category', async () => {
  ;(saveDocumentCategory as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<DocumentCategoriesEditor categories={categories} />)
  fireEvent.change(screen.getByLabelText('English name'), { target: { value: 'Tax' } })
  fireEvent.change(screen.getByLabelText('Vietnamese name'), { target: { value: 'Thuế' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add category' })))
  expect(saveDocumentCategory).toHaveBeenCalledWith(null, expect.any(FormData))
})

it('archives and shows a refusal', async () => {
  ;(archiveDocumentCategory as jest.Mock).mockResolvedValue({ ok: false, error: 'Only an admin can change categories.' })
  render(<DocumentCategoriesEditor categories={categories} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Archive Immigration' })))
  expect(archiveDocumentCategory).toHaveBeenCalledWith('b', true)
  expect((await screen.findByRole('alert')).textContent).toBe('Only an admin can change categories.')
})
```

In `apps/internal_app/__tests__/components/layout/nav-config.test.ts`, add this test at the end of the file:

```ts
it('shows Document categories to admins only', () => {
  const admin = buildNav({ isAdmin: true, pendingDeletions: 0 }).flatMap((g) => g.items.map((i) => i.href))
  const staff = buildNav({ isAdmin: false, pendingDeletions: 0 }).flatMap((g) => g.items.map((i) => i.href))
  expect(admin).toContain('/document-categories')
  expect(staff).not.toContain('/document-categories')
})
```

(If that file's existing tests import `buildNav` under another name, use the same import; if one test asserts the full admin href list in order, add `'/document-categories'` after `'/deletion-requests'` in it.)

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/internal_app && pnpm jest __tests__/components/documents __tests__/components/layout/nav-config.test.ts`
Expected: FAIL — module not found, and the nav test fails.

- [ ] **Step 3: Write the editor**

Create `apps/internal_app/src/components/documents/DocumentCategoriesEditor.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { archiveDocumentCategory, saveDocumentCategory } from '@/actions/document-categories'
import type { DocumentCategory } from '@/lib/eb3/documents'

const FIELD =
  'w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function CategoryForm({ category, onDone }: { category: DocumentCategory | null; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const key = category?.id ?? 'new'
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setError(null)
    startTransition(async () => {
      const result = await saveDocumentCategory(category?.id ?? null, data)
      if (!result.ok) return setError(result.error)
      if (!category) form.reset()
      onDone()
    })
  }
  return (
    <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem_auto] sm:items-end">
      <div className="space-y-1">
        <label htmlFor={`en-${key}`} className="text-xs text-fg-secondary">English name</label>
        <input id={`en-${key}`} name="name_en" defaultValue={category?.name_en ?? ''} className={FIELD} />
      </div>
      <div className="space-y-1">
        <label htmlFor={`vi-${key}`} className="text-xs text-fg-secondary">Vietnamese name</label>
        <input id={`vi-${key}`} name="name_vi" defaultValue={category?.name_vi ?? ''} className={FIELD} />
      </div>
      <div className="space-y-1">
        <label htmlFor={`pos-${key}`} className="text-xs text-fg-secondary">Order</label>
        <input id={`pos-${key}`} name="position" inputMode="numeric" defaultValue={category ? String(category.position) : ''} className={FIELD} />
      </div>
      <Button type="submit" size="sm" disabled={pending}>{category ? 'Save' : 'Add category'}</Button>
      {error && <p role="alert" className="text-sm text-red-600 sm:col-span-4">{error}</p>}
    </form>
  )
}

/** Admins rename, reorder and archive categories; none is ever deleted (requests point at them). */
export function DocumentCategoriesEditor({ categories }: { categories: DocumentCategory[] }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function toggle(c: DocumentCategory) {
    setError(null)
    startTransition(async () => {
      const result = await archiveDocumentCategory(c.id, !c.archived)
      if (!result.ok) setError(result.error)
    })
  }

  return (
    <div className="space-y-4">
      <section aria-label="New category" className="rounded-lg border border-line bg-background p-4">
        <CategoryForm category={null} onDone={() => undefined} />
      </section>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <ul className="divide-y divide-line-light rounded-lg border border-line bg-background">
        {categories.map((c) => (
          <li key={c.id} className="px-4 py-2.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-fg">{c.name_en}</p>
                <p className="text-xs text-fg-tertiary">
                  {[c.name_vi, `Order ${c.position}`, c.system_key ? 'Used by the system' : null, c.archived ? 'Archived' : null].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" aria-label={`Edit ${c.name_en}`} onClick={() => setEditing(editing === c.id ? null : c.id)}>
                  {editing === c.id ? 'Close' : 'Edit'}
                </Button>
                {!c.system_key && (
                  <Button variant="ghost" size="sm" aria-label={`${c.archived ? 'Restore' : 'Archive'} ${c.name_en}`} onClick={() => toggle(c)} disabled={pending}>
                    {c.archived ? 'Restore' : 'Archive'}
                  </Button>
                )}
              </div>
            </div>
            {editing === c.id && (
              <div className="mt-3">
                <CategoryForm category={c} onDone={() => setEditing(null)} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
```

- [ ] **Step 4: Write the page**

Create `apps/internal_app/src/app/(app)/document-categories/page.tsx`:

```tsx
import { notFound } from 'next/navigation'
import { Tags } from 'lucide-react'
import { getDocumentCategories } from '@/actions/document-categories'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { PageHeader } from '@/components/layout/PageHeader'
import { DocumentCategoriesEditor } from '@/components/documents/DocumentCategoriesEditor'

export const dynamic = 'force-dynamic'

export default async function DocumentCategoriesPage() {
  if (!(await isCurrentUserAdmin())) notFound()
  const categories = await getDocumentCategories()
  return (
    <>
      <PageHeader icon={Tags} title="Document categories" />
      <p className="mb-4 text-sm text-fg-secondary">
        Clients see these names in the portal. Archived categories are hidden from new documents; existing documents keep theirs.
      </p>
      <DocumentCategoriesEditor categories={categories} />
    </>
  )
}
```

- [ ] **Step 5: Add the nav item**

In `apps/internal_app/src/components/layout/nav-config.ts`, add `Tags` to the `lucide-react` import list (alphabetical, after `ScanSearch`), and replace the Admin group's `items` with:

```ts
    items: [
      { href: '/deletion-requests', label: 'Deletion requests', icon: Trash2 },
      { href: '/document-categories', label: 'Document categories', icon: Tags },
    ],
```

- [ ] **Step 6: Run the tests, type check and lint**

Run: `cd apps/internal_app && pnpm jest __tests__/components/documents __tests__/components/layout && pnpm tsc --noEmit && pnpm lint 2>&1 | tail -3`
Expected: PASS; tsc exits 0; lint count unchanged from the baseline.

- [ ] **Step 7: Commit**

```bash
git add apps/internal_app/src/components/documents/DocumentCategoriesEditor.tsx "apps/internal_app/src/app/(app)/document-categories/page.tsx" apps/internal_app/src/components/layout/nav-config.ts apps/internal_app/__tests__/components/documents/categories-editor.test.tsx apps/internal_app/__tests__/components/layout/nav-config.test.ts
git commit -m "feat(internal_app): admin page to rename, reorder and archive document categories

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Apply migration 027 to prod and verify (controller + owner; not for an implementer)

This task changes the production database. The controller does it only with the owner's explicit yes in chat, immediately before merging (website code that calls the new RPCs must not be live before 027; 027 itself is additive and safe for the old code).

- [ ] **Step 1: Pre-checks (read-only, `execute_sql`)**: the `documents` bucket exists and is private with 0 objects; constraints `eb3_events_kind_check` and `eb3_events_shape` exist; no table named `document_categories` / `eb3_document_requests` / `eb3_document_files` exists; `storage.objects` has `owner_id`.
- [ ] **Step 2: Apply** the file through MCP `apply_migration` (strip `BEGIN;`/`COMMIT;`, name `eb3_documents`). If the tool is declined, the owner runs the file in the SQL Editor (copy with `LC_ALL=en_US.UTF-8 pbcopy < file`, check `pbpaste | md5` equals the file's md5 — Vietnamese seed names).
- [ ] **Step 3: Verify with one rolled-back `DO` block** (memory `supabase-migrations-layout` recipe; `execute_sql` rejects any text containing `DROP`). As the admin: create a request on the test case, insert a file row is refused for a wrong path. As the case's client (`set_config('role','authenticated')` + jwt claims): `portal_can_upload_document` is true for `eb3/<case>/<req>/<uuid>.pdf` and false for another case, an approved request and a `from_manna` request; `portal_my_documents()` returns the request without any `internal_note` text; `portal_record_document_file` fails with "The file was not uploaded." when no object exists; `portal_add_other_document` works for the own case and fails for a random case id; selecting `eb3_document_requests` directly returns 0 rows. As a stranger: `portal_my_documents()` = `[]`. As anon: calling any of the three RPCs raises `insufficient_privilege`. End with `RAISE EXCEPTION 'RESULT %'`. Then confirm zero residue (no requests, files or `document_update` events) and that the bucket now shows `file_size_limit = 10485760` and the three mime types.

---

### Task 7: Website document model (types, safe parsing, counts, groups, actions, activity)

**Files:**
- Create: `apps/website/src/lib/portal/documents.ts`
- Test: `apps/website/src/lib/portal/documents.test.ts`

**Interfaces:**
- Consumes: `ActivityItem` from `./case-info`; `PortalLocale` from `./copy`.
- Produces (Tasks 8–12):
  - `DOCUMENT_STATUSES`, `type DocumentStatus`, `MAX_FILE_BYTES`, `FILE_TYPES`, `type FileMime`, `ACCEPT_FILES`
  - `interface PortalPerson { id: string | null; name: string; relation: 'principal' | 'spouse' | 'child' }`
  - `interface PortalDocFile { id; storage_path; file_name; mime_type: FileMime; size_bytes: number; uploaded_by_staff: boolean; comment: string | null; created_at: string }`
  - `interface PortalDocRequest { id; dependent_id: string | null; category_en; category_vi; direction: 'to_client' | 'from_manna'; source: 'staff' | 'client'; title_en; title_vi: string | null; required: boolean; requested_on: string; due_on: string | null; instructions: string | null; status: DocumentStatus; review_note: string | null; client_updated_at: string; files: PortalDocFile[] }`
  - `interface PortalCaseDocuments { eb3_case_id: string; people: PortalPerson[]; requests: PortalDocRequest[] }`
  - `parsePortalDocuments(raw: unknown): PortalCaseDocuments[]`
  - `docTitle(r, locale)`, `categoryName(r, locale)`, `personFor(r, people): PortalPerson`, `canUpload(r): boolean`
  - `documentCounts(requests): DocumentCounts` with `{ toSubmit, received, underReview, approved, actionRequired }`
  - `toSubmitGroups(doc): PersonGroup[]` (`{ person, requests }`), `receivedItems(doc): ReceivedItem[]` (`{ request, person, current, older }`)
  - `documentActions(doc): DocumentAction[]` (`{ request, person }`)
  - `documentActivity(doc, copy: DocumentActivityCopy, locale): ActivityItem[]`
  - `checkUpload(file: { type: string; size: number }): { ok: true; mime: FileMime } | { ok: false; reason: 'type' | 'size' | 'empty' }`
  - `formatFileSize(bytes): string`, `fileTypeLabel(mime): 'PDF' | 'JPG' | 'PNG'`, `isOverdue(due, today): boolean`, `todayIso(now?: Date): string`

- [ ] **Step 1: Write the failing tests**

Create `apps/website/src/lib/portal/documents.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  canUpload,
  checkUpload,
  documentActions,
  documentActivity,
  documentCounts,
  docTitle,
  formatFileSize,
  isOverdue,
  parsePortalDocuments,
  personFor,
  receivedItems,
  toSubmitGroups,
  type PortalCaseDocuments,
  type PortalDocFile,
  type PortalDocRequest,
} from './documents';

const SPOUSE = 'd-spouse';
const people = [
  { id: null, name: 'John Smith', relation: 'principal' as const },
  { id: SPOUSE, name: 'Mary Smith', relation: 'spouse' as const },
];
const file = (over: Partial<PortalDocFile> = {}): PortalDocFile => ({
  id: 'f1', storage_path: 'eb3/c/r/f1.pdf', file_name: 'scan.pdf', mime_type: 'application/pdf', size_bytes: 1000,
  uploaded_by_staff: false, comment: null, created_at: '2026-12-06T10:00:00Z', ...over,
});
const req = (over: Partial<PortalDocRequest> = {}): PortalDocRequest => ({
  id: 'r1', dependent_id: null, category_en: 'Personal Identity', category_vi: 'Nhân thân', direction: 'to_client', source: 'staff',
  title_en: 'Passport', title_vi: 'Hộ chiếu', required: true, requested_on: '2026-12-06', due_on: null, instructions: null,
  status: 'required', review_note: null, client_updated_at: '2026-12-06T00:00:00Z', files: [], ...over,
});
const doc = (requests: PortalDocRequest[]): PortalCaseDocuments => ({ eb3_case_id: 'c1', people, requests });

describe('parsePortalDocuments', () => {
  it('keeps known fields only and drops anything malformed', () => {
    const parsed = parsePortalDocuments([
      {
        eb3_case_id: 'c1',
        people: [{ id: null, name: 'John Smith', relation: 'principal' }, { id: SPOUSE, name: 'Mary', relation: 'spouse' }, { id: 'x', relation: 'cousin' }],
        requests: [
          { ...req(), internal_note: 'SECRET', files: [{ ...file(), extra: 1 }, { id: 'bad', mime_type: 'image/heic' }] },
          { id: 'r2', status: 'lost' },
          'nope',
        ],
      },
      { people: [] },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].people.map((p) => p.name)).toEqual(['John Smith', 'Mary']);
    expect(parsed[0].requests).toHaveLength(1);
    expect(JSON.stringify(parsed)).not.toContain('SECRET');
    expect(parsed[0].requests[0].files).toEqual([file()]);
  });

  it('returns [] for anything that is not a list, and adds a principal when none came back', () => {
    expect(parsePortalDocuments(null)).toEqual([]);
    expect(parsePortalDocuments({})).toEqual([]);
    expect(parsePortalDocuments([{ eb3_case_id: 'c1', people: [], requests: [] }])[0].people).toEqual([{ id: null, name: '', relation: 'principal' }]);
  });
});

describe('people and titles', () => {
  it('finds the person, and falls back to the principal for a removed one', () => {
    expect(personFor(req({ dependent_id: SPOUSE }), people).name).toBe('Mary Smith');
    expect(personFor(req({ dependent_id: 'gone' }), people).name).toBe('John Smith');
    expect(personFor(req({ dependent_id: 'gone' }), []).relation).toBe('principal');
  });

  it('uses the Vietnamese title when there is one', () => {
    expect(docTitle(req(), 'vi')).toBe('Hộ chiếu');
    expect(docTitle(req({ title_vi: null }), 'vi')).toBe('Passport');
    expect(docTitle(req(), 'en')).toBe('Passport');
  });
});

describe('documentCounts and canUpload', () => {
  it('counts what the client must still send, what was received, under review, approved and to fix', () => {
    const counts = documentCounts([
      req({ id: 'a', status: 'required' }),
      req({ id: 'b', status: 'action_required', files: [file()] }),
      req({ id: 'c', status: 'uploaded', files: [file()] }),
      req({ id: 'd', status: 'under_review', files: [file()] }),
      req({ id: 'e', status: 'approved', files: [file()] }),
      req({ id: 'f', status: 'not_applicable' }),
      req({ id: 'g', direction: 'from_manna', status: 'approved', files: [file()] }),
    ]);
    expect(counts).toEqual({ toSubmit: 2, received: 4, underReview: 2, approved: 1, actionRequired: 1 });
  });

  it('lets the client upload only into open requests addressed to them', () => {
    expect(canUpload(req({ status: 'required' }))).toBe(true);
    expect(canUpload(req({ status: 'under_review' }))).toBe(true);
    expect(canUpload(req({ status: 'approved' }))).toBe(false);
    expect(canUpload(req({ status: 'not_applicable' }))).toBe(false);
    expect(canUpload(req({ direction: 'from_manna', status: 'approved' }))).toBe(false);
  });
});

describe('toSubmitGroups and receivedItems', () => {
  it('groups open requests by person in family order, fixes first, then required, then soonest due', () => {
    const groups = toSubmitGroups(doc([
      req({ id: 'opt', required: false, title_en: 'Other' }),
      req({ id: 'late', due_on: '2027-02-01' }),
      req({ id: 'soon', due_on: '2027-01-01' }),
      req({ id: 'fix', status: 'action_required' }),
      req({ id: 'done', status: 'approved' }),
      req({ id: 'mary', dependent_id: SPOUSE }),
      req({ id: 'manna', direction: 'from_manna', status: 'approved' }),
    ]));
    expect(groups.map((g) => g.person.name)).toEqual(['John Smith', 'Mary Smith']);
    expect(groups[0].requests.map((r) => r.id)).toEqual(['fix', 'soon', 'late', 'opt']);
    expect(groups[1].requests.map((r) => r.id)).toEqual(['mary']);
  });

  it('lists one row per document with files, newest first, older versions kept', () => {
    const items = receivedItems(doc([
      req({ id: 'a', files: [file({ id: 'a2', created_at: '2026-12-08T00:00:00Z' }), file({ id: 'a1', created_at: '2026-12-01T00:00:00Z' })] }),
      req({ id: 'b', direction: 'from_manna', status: 'approved', files: [file({ id: 'b1', created_at: '2026-12-09T00:00:00Z' })] }),
      req({ id: 'c' }),
    ]));
    expect(items.map((i) => i.current.id)).toEqual(['b1', 'a2']);
    expect(items[1].older.map((f) => f.id)).toEqual(['a1']);
  });
});

describe('documentActions and documentActivity', () => {
  it('lists required documents still owed, soonest due first, undated last', () => {
    const actions = documentActions(doc([
      req({ id: 'nodate' }),
      req({ id: 'jan', due_on: '2027-01-05' }),
      req({ id: 'dec', due_on: '2026-12-20', status: 'action_required' }),
      req({ id: 'optional', required: false }),
      req({ id: 'sent', status: 'uploaded' }),
    ]));
    expect(actions.map((a) => a.request.id)).toEqual(['dec', 'jan', 'nodate']);
  });

  it('turns client-visible changes into activity lines without staff-only text', () => {
    const copy = {
      approved: (t: string, p: string) => `${t} (${p}) approved`,
      actionRequired: (t: string, p: string) => `${t} (${p}) needs changes`,
      sent: (t: string) => `Manna sent: ${t}`,
    };
    const items = documentActivity(doc([
      req({ id: 'a', status: 'approved', client_updated_at: '2026-12-07T00:00:00Z' }),
      req({ id: 'b', dependent_id: SPOUSE, status: 'action_required', review_note: 'Blurry', client_updated_at: '2026-12-08T00:00:00Z' }),
      req({ id: 'c', direction: 'from_manna', status: 'approved', title_en: 'Agreement', title_vi: null, files: [file({ created_at: '2026-12-09T00:00:00Z' })] }),
      req({ id: 'd', direction: 'from_manna', status: 'approved', title_en: 'Pending send' }),
      req({ id: 'e', status: 'required' }),
    ]), copy, 'en');
    expect(items).toEqual([
      { key: 'd-a', at: '2026-12-07T00:00:00Z', title: 'Passport (John Smith) approved', description: null },
      { key: 'd-b', at: '2026-12-08T00:00:00Z', title: 'Passport (Mary Smith) needs changes', description: 'Blurry' },
      { key: 'd-c', at: '2026-12-09T00:00:00Z', title: 'Manna sent: Agreement', description: null },
    ]);
  });
});

describe('file checks and labels', () => {
  it('accepts PDF, JPG and PNG up to exactly 10 MB, nothing else', () => {
    expect(checkUpload({ type: 'application/pdf', size: 10_485_760 })).toEqual({ ok: true, mime: 'application/pdf' });
    expect(checkUpload({ type: 'application/pdf', size: 10_485_761 })).toEqual({ ok: false, reason: 'size' });
    expect(checkUpload({ type: 'image/heic', size: 10 })).toEqual({ ok: false, reason: 'type' });
    expect(checkUpload({ type: 'constructor', size: 10 })).toEqual({ ok: false, reason: 'type' });
    expect(checkUpload({ type: 'image/png', size: 0 })).toEqual({ ok: false, reason: 'empty' });
  });

  it('formats sizes and overdue dates', () => {
    expect(formatFileSize(320_000)).toBe('313 KB');
    expect(formatFileSize(2_500_000)).toBe('2.4 MB');
    expect(isOverdue('2026-12-05', '2026-12-06')).toBe(true);
    expect(isOverdue('2026-12-06', '2026-12-06')).toBe(false);
    expect(isOverdue(null, '2026-12-06')).toBe(false);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/website && pnpm vitest run src/lib/portal/documents.test.ts`
Expected: FAIL — cannot resolve `./documents`.

- [ ] **Step 3: Write the module**

Create `apps/website/src/lib/portal/documents.ts`:

```ts
import type { ActivityItem } from './case-info';
import type { PortalLocale } from './copy';

// Client-safe EB-3 documents from portal_my_documents() (migration 027).
// Parsing copies known keys only: there is deliberately no internal_note here.

export const DOCUMENT_STATUSES = ['required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const MAX_FILE_BYTES = 10_485_760;
export const FILE_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' } as const;
export type FileMime = keyof typeof FILE_TYPES;
export const ACCEPT_FILES = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

export interface PortalPerson { id: string | null; name: string; relation: 'principal' | 'spouse' | 'child' }

export interface PortalDocFile {
  id: string;
  storage_path: string;
  file_name: string;
  mime_type: FileMime;
  size_bytes: number;
  uploaded_by_staff: boolean;
  comment: string | null;
  created_at: string;
}

export interface PortalDocRequest {
  id: string;
  dependent_id: string | null;
  category_en: string;
  category_vi: string;
  direction: 'to_client' | 'from_manna';
  source: 'staff' | 'client';
  title_en: string;
  title_vi: string | null;
  required: boolean;
  requested_on: string;
  due_on: string | null;
  instructions: string | null;
  status: DocumentStatus;
  review_note: string | null;
  client_updated_at: string;
  /** Newest first: files[0] is the current version. */
  files: PortalDocFile[];
}

export interface PortalCaseDocuments { eb3_case_id: string; people: PortalPerson[]; requests: PortalDocRequest[] }

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const PRINCIPAL: PortalPerson = { id: null, name: '', relation: 'principal' };
const OPEN: DocumentStatus[] = ['required', 'uploaded', 'under_review', 'action_required'];

function parsePerson(v: unknown): PortalPerson[] {
  if (!isObj(v) || (v.relation !== 'principal' && v.relation !== 'spouse' && v.relation !== 'child')) return [];
  const name = str(v.name);
  if (name === null) return [];
  return [{ id: str(v.id), name, relation: v.relation }];
}

function parseFile(v: unknown): PortalDocFile[] {
  if (!isObj(v)) return [];
  const id = str(v.id), path = str(v.storage_path), name = str(v.file_name), mime = str(v.mime_type), at = str(v.created_at);
  if (!id || !path || !name || !mime || !Object.hasOwn(FILE_TYPES, mime) || !at || typeof v.size_bytes !== 'number') return [];
  return [{
    id, storage_path: path, file_name: name, mime_type: mime as FileMime, size_bytes: v.size_bytes,
    uploaded_by_staff: v.uploaded_by_staff === true, comment: str(v.comment), created_at: at,
  }];
}

function parseRequest(v: unknown): PortalDocRequest[] {
  if (!isObj(v)) return [];
  const id = str(v.id), title = str(v.title_en), status = str(v.status);
  if (!id || !title || !status || !(DOCUMENT_STATUSES as readonly string[]).includes(status)) return [];
  if (v.direction !== 'to_client' && v.direction !== 'from_manna') return [];
  return [{
    id,
    dependent_id: str(v.dependent_id),
    category_en: str(v.category_en) ?? '',
    category_vi: str(v.category_vi) ?? str(v.category_en) ?? '',
    direction: v.direction,
    source: v.source === 'client' ? 'client' : 'staff',
    title_en: title,
    title_vi: str(v.title_vi),
    required: v.required === true,
    requested_on: str(v.requested_on) ?? '',
    due_on: str(v.due_on),
    instructions: str(v.instructions),
    status: status as DocumentStatus,
    review_note: str(v.review_note),
    client_updated_at: str(v.client_updated_at) ?? '',
    files: list(v.files).flatMap(parseFile),
  }];
}

export function parsePortalDocuments(raw: unknown): PortalCaseDocuments[] {
  return list(raw).flatMap((v) => {
    if (!isObj(v)) return [];
    const caseId = str(v.eb3_case_id);
    if (!caseId) return [];
    const people = list(v.people).flatMap(parsePerson);
    return [{
      eb3_case_id: caseId,
      people: people.some((p) => p.relation === 'principal') ? people : [PRINCIPAL, ...people],
      requests: list(v.requests).flatMap(parseRequest),
    }];
  });
}

export const docTitle = (r: PortalDocRequest, locale: PortalLocale) => (locale === 'vi' ? r.title_vi ?? r.title_en : r.title_en);
export const categoryName = (r: PortalDocRequest, locale: PortalLocale) => (locale === 'vi' ? r.category_vi : r.category_en);

/** A removed person's documents stay visible under the principal. */
export function personFor(r: PortalDocRequest, people: PortalPerson[]): PortalPerson {
  return people.find((p) => p.id !== null && p.id === r.dependent_id) ?? people.find((p) => p.relation === 'principal') ?? PRINCIPAL;
}

export const canUpload = (r: PortalDocRequest) => r.direction === 'to_client' && OPEN.includes(r.status);

export interface DocumentCounts { toSubmit: number; received: number; underReview: number; approved: number; actionRequired: number }

export function documentCounts(requests: PortalDocRequest[]): DocumentCounts {
  const mine = requests.filter((r) => r.direction === 'to_client' && r.status !== 'not_applicable');
  const count = (statuses: DocumentStatus[]) => mine.filter((r) => statuses.includes(r.status)).length;
  return {
    toSubmit: count(['required', 'action_required']),
    received: mine.filter((r) => r.files.length > 0).length,
    underReview: count(['uploaded', 'under_review']),
    approved: count(['approved']),
    actionRequired: count(['action_required']),
  };
}

const byUrgency = (a: PortalDocRequest, b: PortalDocRequest) =>
  Number(b.status === 'action_required') - Number(a.status === 'action_required') ||
  Number(b.required) - Number(a.required) ||
  (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31') ||
  a.title_en.localeCompare(b.title_en);

export interface PersonGroup { person: PortalPerson; requests: PortalDocRequest[] }

/** Requests the client still has to deal with, per person in family order. */
export function toSubmitGroups(doc: PortalCaseDocuments): PersonGroup[] {
  const open = doc.requests.filter((r) => r.direction === 'to_client' && r.status !== 'approved' && r.status !== 'not_applicable');
  return doc.people
    .map((person) => ({ person, requests: open.filter((r) => personFor(r, doc.people) === person).sort(byUrgency) }))
    .filter((g) => g.requests.length > 0);
}

export interface ReceivedItem { request: PortalDocRequest; person: PortalPerson; current: PortalDocFile; older: PortalDocFile[] }

export function receivedItems(doc: PortalCaseDocuments): ReceivedItem[] {
  return doc.requests
    .filter((r) => r.files.length > 0)
    .map((r) => ({ request: r, person: personFor(r, doc.people), current: r.files[0], older: r.files.slice(1) }))
    .sort((a, b) => b.current.created_at.localeCompare(a.current.created_at));
}

export interface DocumentAction { request: PortalDocRequest; person: PortalPerson }

/** Required documents the client still owes, soonest due first. */
export function documentActions(doc: PortalCaseDocuments): DocumentAction[] {
  return doc.requests
    .filter((r) => r.direction === 'to_client' && r.required && (r.status === 'required' || r.status === 'action_required'))
    .sort((a, b) =>
      (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31') ||
      Number(b.status === 'action_required') - Number(a.status === 'action_required') ||
      a.title_en.localeCompare(b.title_en))
    .map((request) => ({ request, person: personFor(request, doc.people) }));
}

export interface DocumentActivityCopy {
  approved: (title: string, person: string) => string;
  actionRequired: (title: string, person: string) => string;
  sent: (title: string) => string;
}

export function documentActivity(doc: PortalCaseDocuments, copy: DocumentActivityCopy, locale: PortalLocale): ActivityItem[] {
  return doc.requests.flatMap((r): ActivityItem[] => {
    const title = docTitle(r, locale);
    const person = personFor(r, doc.people).name;
    if (r.direction === 'from_manna') {
      return r.files.length > 0 ? [{ key: `d-${r.id}`, at: r.files[0].created_at, title: copy.sent(title), description: null }] : [];
    }
    if (r.status === 'approved') return [{ key: `d-${r.id}`, at: r.client_updated_at, title: copy.approved(title, person), description: null }];
    if (r.status === 'action_required') {
      return [{ key: `d-${r.id}`, at: r.client_updated_at, title: copy.actionRequired(title, person), description: r.review_note }];
    }
    return [];
  });
}

export function checkUpload(file: { type: string; size: number }): { ok: true; mime: FileMime } | { ok: false; reason: 'type' | 'size' | 'empty' } {
  if (!Object.hasOwn(FILE_TYPES, file.type)) return { ok: false, reason: 'type' };
  if (file.size <= 0) return { ok: false, reason: 'empty' };
  if (file.size > MAX_FILE_BYTES) return { ok: false, reason: 'size' };
  return { ok: true, mime: file.type as FileMime };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1_048_576) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

export const fileTypeLabel = (mime: FileMime) => FILE_TYPES[mime].toUpperCase() as 'PDF' | 'JPG' | 'PNG';
export const isOverdue = (due: string | null, today: string) => due !== null && due < today;
/** The visitor's local calendar day, YYYY-MM-DD. */
export const todayIso = (now: Date = new Date()) => now.toLocaleDateString('en-CA');
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd apps/website && pnpm vitest run src/lib/portal/documents.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/documents.ts apps/website/src/lib/portal/documents.test.ts
git commit -m "feat(website): client-safe EB-3 document model — parsing, counts, groups, actions

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Upload, add-other, signed links and the documents fetch

**Files:**
- Create: `apps/website/src/lib/portal/document-upload.ts`
- Modify: `apps/website/src/lib/portal/fetch.ts`
- Test: `apps/website/src/lib/portal/document-upload.test.ts`, `apps/website/src/lib/portal/fetch-documents.test.ts`

**Interfaces:**
- Consumes: Task 7 (`checkUpload`, `FILE_TYPES`, `parsePortalDocuments`, `PortalCaseDocuments`); `supabase` from `@/lib/supabase`.
- Produces:
  - `type UploadFailure = 'type' | 'size' | 'empty' | 'upload' | 'record'`
  - `uploadDocument(client, { caseId, requestId, file, comment }, newId?): Promise<{ ok: true } | { ok: false; reason: UploadFailure }>`
  - `addOtherDocument(client, { caseId, dependentId, title }): Promise<string | null>`
  - `signedDocumentUrl(client, path, downloadAs: string | null): Promise<string | null>`
  - `type DocumentsState = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; cases: PortalCaseDocuments[] } | { status: 'error' }`
  - `fetchDocuments(): Promise<DocumentsState>` (never throws)

- [ ] **Step 1: Write the failing tests**

Create `apps/website/src/lib/portal/document-upload.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { addOtherDocument, signedDocumentUrl, uploadDocument } from './document-upload';

const ID = '55555555-5555-4555-8555-555555555555';

function client({ uploadError = null as string | null, rpcError = null as string | null, rpcData = null as unknown } = {}) {
  const upload = vi.fn(async () => ({ error: uploadError ? { message: uploadError } : null }));
  const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: 'https://s/signed' }, error: null }));
  const rpc = vi.fn(async () => ({ data: rpcData, error: rpcError ? { message: rpcError } : null }));
  return { upload, createSignedUrl, rpc, c: { storage: { from: vi.fn(() => ({ upload, createSignedUrl })) }, rpc } as never };
}

describe('uploadDocument', () => {
  it('uploads to an id-only path without overwriting, then records it with the comment', async () => {
    const k = client();
    const file = new File(['%PDF'], 'Hộ chiếu của tôi.pdf', { type: 'application/pdf' });
    expect(await uploadDocument(k.c, { caseId: 'c1', requestId: 'r1', file, comment: '  front page ' }, () => ID)).toEqual({ ok: true });
    expect(k.upload).toHaveBeenCalledWith(`eb3/c1/r1/${ID}.pdf`, file, { contentType: 'application/pdf', upsert: false });
    expect(k.rpc).toHaveBeenCalledWith('portal_record_document_file', {
      p_request_id: 'r1', p_storage_path: `eb3/c1/r1/${ID}.pdf`, p_file_name: 'Hộ chiếu của tôi.pdf', p_mime_type: 'application/pdf', p_size_bytes: 4, p_comment: 'front page',
    });
  });

  it('refuses a bad file before any network call', async () => {
    const k = client();
    expect(await uploadDocument(k.c, { caseId: 'c1', requestId: 'r1', file: new File(['x'], 'a.heic', { type: 'image/heic' }), comment: '' })).toEqual({ ok: false, reason: 'type' });
    expect(k.upload).not.toHaveBeenCalled();
  });

  it('reports which step failed', async () => {
    const png = new File(['x'], 'a.png', { type: 'image/png' });
    const up = client({ uploadError: 'denied' });
    expect(await uploadDocument(up.c, { caseId: 'c1', requestId: 'r1', file: png, comment: '' }, () => ID)).toEqual({ ok: false, reason: 'upload' });
    expect(up.rpc).not.toHaveBeenCalled();
    const rec = client({ rpcError: 'closed' });
    expect(await uploadDocument(rec.c, { caseId: 'c1', requestId: 'r1', file: png, comment: '' }, () => ID)).toEqual({ ok: false, reason: 'record' });
  });
});

describe('addOtherDocument and signedDocumentUrl', () => {
  it('creates the client document and returns its id, or null on error', async () => {
    const ok = client({ rpcData: 'r9' });
    expect(await addOtherDocument(ok.c, { caseId: 'c1', dependentId: null, title: ' Bank letter ' })).toBe('r9');
    expect(ok.rpc).toHaveBeenCalledWith('portal_add_other_document', { p_eb3_case_id: 'c1', p_dependent_id: null, p_title: 'Bank letter' });
    expect(await addOtherDocument(client({ rpcError: 'x' }).c, { caseId: 'c1', dependentId: null, title: 'a' })).toBeNull();
  });

  it('signs for 300 seconds, as a download with the original name when asked', async () => {
    const k = client();
    expect(await signedDocumentUrl(k.c, 'eb3/a.pdf', 'scan.pdf')).toBe('https://s/signed');
    expect(k.createSignedUrl).toHaveBeenCalledWith('eb3/a.pdf', 300, { download: 'scan.pdf' });
    await signedDocumentUrl(k.c, 'eb3/a.pdf', null);
    expect(k.createSignedUrl).toHaveBeenLastCalledWith('eb3/a.pdf', 300, undefined);
  });
});
```

Create `apps/website/src/lib/portal/fetch-documents.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { fetchDocuments } from './fetch';

describe('fetchDocuments', () => {
  it('parses the RPC result', async () => {
    rpc.mockResolvedValueOnce({ data: [{ eb3_case_id: 'c1', people: [], requests: [] }], error: null });
    const state = await fetchDocuments();
    expect(rpc).toHaveBeenCalledWith('portal_my_documents');
    expect(state).toEqual({ status: 'ready', cases: [{ eb3_case_id: 'c1', people: [{ id: null, name: '', relation: 'principal' }], requests: [] }] });
  });

  it('turns an RPC error or a thrown error into the error state', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    expect(await fetchDocuments()).toEqual({ status: 'error' });
    rpc.mockRejectedValueOnce(new Error('offline'));
    expect(await fetchDocuments()).toEqual({ status: 'error' });
    quiet.mockRestore();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/website && pnpm vitest run src/lib/portal/document-upload.test.ts src/lib/portal/fetch-documents.test.ts`
Expected: FAIL — module / export not found.

- [ ] **Step 3: Write the upload module**

Create `apps/website/src/lib/portal/document-upload.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkUpload, FILE_TYPES } from './documents';

// The browser uploads straight to the private bucket with the client's own session
// (Storage policy from migration 027), then the RPC records the version.

export type UploadFailure = 'type' | 'size' | 'empty' | 'upload' | 'record';
type Client = Pick<SupabaseClient, 'storage' | 'rpc'>;

const BUCKET = 'documents';
const SIGNED_URL_SECONDS = 300;

export async function uploadDocument(
  client: Client,
  args: { caseId: string; requestId: string; file: File; comment: string },
  newId: () => string = () => crypto.randomUUID(),
): Promise<{ ok: true } | { ok: false; reason: UploadFailure }> {
  const checked = checkUpload(args.file);
  if (!checked.ok) return checked;
  const path = `eb3/${args.caseId}/${args.requestId}/${newId()}.${FILE_TYPES[checked.mime]}`;
  const { error: uploadError } = await client.storage.from(BUCKET).upload(path, args.file, { contentType: checked.mime, upsert: false });
  if (uploadError) {
    console.error('document upload failed', uploadError);
    return { ok: false, reason: 'upload' };
  }
  const { error } = await client.rpc('portal_record_document_file', {
    p_request_id: args.requestId,
    p_storage_path: path,
    p_file_name: args.file.name,
    p_mime_type: checked.mime,
    p_size_bytes: args.file.size,
    p_comment: args.comment.trim(),
  });
  if (error) {
    console.error('portal_record_document_file failed', error);
    return { ok: false, reason: 'record' };
  }
  return { ok: true };
}

export async function addOtherDocument(
  client: Pick<SupabaseClient, 'rpc'>,
  args: { caseId: string; dependentId: string | null; title: string },
): Promise<string | null> {
  const { data, error } = await client.rpc('portal_add_other_document', {
    p_eb3_case_id: args.caseId,
    p_dependent_id: args.dependentId,
    p_title: args.title.trim(),
  });
  if (error || typeof data !== 'string') {
    if (error) console.error('portal_add_other_document failed', error);
    return null;
  }
  return data;
}

/** A 5-minute link; with downloadAs the browser saves it under that name. */
export async function signedDocumentUrl(client: Pick<SupabaseClient, 'storage'>, path: string, downloadAs: string | null): Promise<string | null> {
  const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS, downloadAs ? { download: downloadAs } : undefined);
  return error || !data ? null : data.signedUrl;
}
```

- [ ] **Step 4: Add `fetchDocuments`**

Append to `apps/website/src/lib/portal/fetch.ts` (and add `import { parsePortalDocuments, type PortalCaseDocuments } from './documents';` with the other imports):

```ts
export type DocumentsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; cases: PortalCaseDocuments[] }
  | { status: 'error' };

/** The client's EB-3 documents. Never throws: a failure only affects the document parts of the portal. */
export async function fetchDocuments(): Promise<DocumentsState> {
  try {
    const res = await supabase.rpc('portal_my_documents');
    if (res.error) {
      console.error('portal_my_documents failed', res.error);
      return { status: 'error' };
    }
    return { status: 'ready', cases: parsePortalDocuments(res.data) };
  } catch (error) {
    console.error('portal_my_documents failed', error);
    return { status: 'error' };
  }
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd apps/website && pnpm vitest run src/lib/portal/`
Expected: PASS (all portal lib tests).

- [ ] **Step 6: Commit**

```bash
git add apps/website/src/lib/portal/document-upload.ts apps/website/src/lib/portal/fetch.ts apps/website/src/lib/portal/document-upload.test.ts apps/website/src/lib/portal/fetch-documents.test.ts
git commit -m "feat(website): document upload, client additions, signed links and the documents fetch

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Documents copy (vi + en)

**Files:**
- Create: `apps/website/src/lib/portal/documents-copy.ts`
- Modify: `apps/website/src/lib/portal/copy.ts`
- Test: `apps/website/src/lib/portal/documents-copy.test.ts`

**Interfaces:**
- Consumes: `DocumentStatus` (Task 7), `UploadFailure` (Task 8).
- Produces: `interface DocumentsCopy`, `DOCUMENTS_COPY: Record<PortalLocale, DocumentsCopy>`, and `PORTAL_COPY[locale].documents`.

- [ ] **Step 1: Write the failing test**

Create `apps/website/src/lib/portal/documents-copy.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { DOCUMENTS_COPY } from './documents-copy';
import { DOCUMENT_STATUSES } from './documents';

describe('documents copy', () => {
  it('is attached to both locales of the portal copy', () => {
    expect(PORTAL_COPY.en.documents.nav).toBe('Documents');
    expect(PORTAL_COPY.vi.documents.nav).toBe('Giấy tờ');
  });

  it('has a label for every status in both languages, and no empty strings anywhere', () => {
    for (const locale of ['en', 'vi'] as const) {
      const c = DOCUMENTS_COPY[locale];
      for (const s of DOCUMENT_STATUSES) expect(c.status[s].length).toBeGreaterThan(0);
      const strings = JSON.stringify(c, (_k, v) => (typeof v === 'function' ? v('A', 'B') : v));
      expect(strings).not.toMatch(/""/);
    }
  });

  it('states the file rules and the empty state the spec asks for', () => {
    expect(DOCUMENTS_COPY.en.dialog.rules).toBe('PDF, JPG or PNG · up to 10 MB');
    expect(DOCUMENTS_COPY.en.emptyAll).toBe('Manna has not requested any documents yet.');
    expect(DOCUMENTS_COPY.vi.dialog.rules).toBe('PDF, JPG hoặc PNG · tối đa 10 MB');
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/website && pnpm vitest run src/lib/portal/documents-copy.test.ts`
Expected: FAIL — cannot resolve `./documents-copy`.

- [ ] **Step 3: Write the copy**

Create `apps/website/src/lib/portal/documents-copy.ts`:

```ts
import type { PortalLocale } from './copy';
import type { DocumentStatus } from './documents';
import type { UploadFailure } from './document-upload';

export interface DocumentsCopy {
  nav: string;
  title: string;
  intro: string;
  counts: { label: string; toSubmit: string; received: string; underReview: string; approved: string; actionRequired: string };
  tabs: { label: string; toSubmit: string; received: string };
  status: Record<DocumentStatus, string>;
  sentByManna: string;
  required: string;
  optional: string;
  requestedOn: (date: string) => string;
  dueOn: (date: string) => string;
  overdue: (date: string) => string;
  instructions: string;
  fixReason: string;
  upload: string;
  uploadNew: string;
  uploadOther: string;
  emptyAll: string;
  emptyToSubmit: string;
  emptyReceived: string;
  view: string;
  download: string;
  olderVersions: (n: number) => string;
  uploadedOn: (date: string) => string;
  byManna: string;
  byYou: string;
  relation: { principal: string; spouse: string; child: string };
  dialog: {
    title: (doc: string) => string;
    otherTitle: string;
    name: string;
    person: string;
    file: string;
    choose: string;
    drop: string;
    rules: string;
    comment: string;
    submit: string;
    uploading: string;
    cancel: string;
    success: string;
    errors: Record<UploadFailure | 'name' | 'add' | 'nofile', string>;
  };
  openError: string;
  loadError: string;
  retry: string;
  stat: string;
  next: { upload: string; due: (date: string) => string };
  activity: { approved: (title: string, person: string) => string; actionRequired: (title: string, person: string) => string; sent: (title: string) => string };
}

const en: DocumentsCopy = {
  nav: 'Documents',
  title: 'Document Center',
  intro: 'Upload the documents Manna needs and download the ones Manna sends you.',
  counts: { label: 'Document summary', toSubmit: 'To submit', received: 'Received', underReview: 'Under review', approved: 'Approved', actionRequired: 'Action required' },
  tabs: { label: 'Document lists', toSubmit: 'Documents to Submit', received: 'Documents Received' },
  status: {
    required: 'Required',
    uploaded: 'Uploaded',
    under_review: 'Under review',
    approved: 'Approved',
    action_required: 'Action required',
    not_applicable: 'Not applicable',
  },
  sentByManna: 'From Manna',
  required: 'Required',
  optional: 'Optional',
  requestedOn: (date) => `Requested ${date}`,
  dueOn: (date) => `Due ${date}`,
  overdue: (date) => `Overdue since ${date}`,
  instructions: 'Instructions',
  fixReason: 'What to fix',
  upload: 'Upload',
  uploadNew: 'Upload new version',
  uploadOther: 'Upload another document',
  emptyAll: 'Manna has not requested any documents yet.',
  emptyToSubmit: 'Nothing to submit right now.',
  emptyReceived: 'No documents yet.',
  view: 'View',
  download: 'Download',
  olderVersions: (n) => `${n} earlier version${n === 1 ? '' : 's'}`,
  uploadedOn: (date) => `Uploaded ${date}`,
  byManna: 'by Manna',
  byYou: 'by you',
  relation: { principal: 'Main applicant', spouse: 'Spouse', child: 'Child' },
  dialog: {
    title: (doc) => `Upload: ${doc}`,
    otherTitle: 'Upload another document',
    name: 'Document name',
    person: 'For',
    file: 'File',
    choose: 'Choose a file',
    drop: 'or drag it here',
    rules: 'PDF, JPG or PNG · up to 10 MB',
    comment: 'Comment for Manna (optional)',
    submit: 'Upload',
    uploading: 'Uploading…',
    cancel: 'Cancel',
    success: 'Uploaded. Manna will review it.',
    errors: {
      type: 'Only PDF, JPG or PNG files can be uploaded.',
      size: 'This file is larger than 10 MB.',
      empty: 'This file is empty.',
      upload: 'The upload did not go through. Check your connection and try again.',
      record: 'The file was sent but could not be saved. Please try again.',
      name: 'Please name the document.',
      add: 'Could not add the document. Please try again.',
      nofile: 'Choose a file first.',
    },
  },
  openError: 'Could not open the file. Please try again.',
  loadError: 'Could not load your documents.',
  retry: 'Try again',
  stat: 'Documents Received',
  next: { upload: 'Upload', due: (date) => `Due ${date}` },
  activity: {
    approved: (title, person) => `${title} (${person}) approved`,
    actionRequired: (title, person) => `${title} (${person}) needs changes`,
    sent: (title) => `Manna sent: ${title}`,
  },
};

const vi: DocumentsCopy = {
  nav: 'Giấy tờ',
  title: 'Trung tâm giấy tờ',
  intro: 'Tải lên giấy tờ Manna cần và tải về giấy tờ Manna gửi cho bạn.',
  counts: { label: 'Tóm tắt giấy tờ', toSubmit: 'Cần nộp', received: 'Đã nhận', underReview: 'Đang duyệt', approved: 'Đã duyệt', actionRequired: 'Cần làm lại' },
  tabs: { label: 'Danh sách giấy tờ', toSubmit: 'Giấy tờ cần nộp', received: 'Giấy tờ đã nhận' },
  status: {
    required: 'Cần nộp',
    uploaded: 'Đã tải lên',
    under_review: 'Đang duyệt',
    approved: 'Đã duyệt',
    action_required: 'Cần làm lại',
    not_applicable: 'Không áp dụng',
  },
  sentByManna: 'Manna gửi',
  required: 'Bắt buộc',
  optional: 'Không bắt buộc',
  requestedOn: (date) => `Yêu cầu ngày ${date}`,
  dueOn: (date) => `Hạn ${date}`,
  overdue: (date) => `Quá hạn từ ${date}`,
  instructions: 'Hướng dẫn',
  fixReason: 'Cần sửa',
  upload: 'Tải lên',
  uploadNew: 'Tải bản mới',
  uploadOther: 'Tải giấy tờ khác',
  emptyAll: 'Manna chưa yêu cầu giấy tờ nào.',
  emptyToSubmit: 'Hiện chưa có giấy tờ cần nộp.',
  emptyReceived: 'Chưa có giấy tờ nào.',
  view: 'Xem',
  download: 'Tải về',
  olderVersions: (n) => `${n} bản trước`,
  uploadedOn: (date) => `Tải lên ngày ${date}`,
  byManna: 'Manna gửi',
  byYou: 'bạn tải lên',
  relation: { principal: 'Đương đơn chính', spouse: 'Vợ/chồng', child: 'Con' },
  dialog: {
    title: (doc) => `Tải lên: ${doc}`,
    otherTitle: 'Tải giấy tờ khác',
    name: 'Tên giấy tờ',
    person: 'Của ai',
    file: 'Tệp',
    choose: 'Chọn tệp',
    drop: 'hoặc kéo tệp vào đây',
    rules: 'PDF, JPG hoặc PNG · tối đa 10 MB',
    comment: 'Ghi chú cho Manna (không bắt buộc)',
    submit: 'Tải lên',
    uploading: 'Đang tải lên…',
    cancel: 'Hủy',
    success: 'Đã tải lên. Manna sẽ xem và duyệt.',
    errors: {
      type: 'Chỉ nhận tệp PDF, JPG hoặc PNG.',
      size: 'Tệp lớn hơn 10 MB.',
      empty: 'Tệp trống.',
      upload: 'Tải lên không thành công. Vui lòng kiểm tra mạng và thử lại.',
      record: 'Tệp đã gửi nhưng chưa lưu được. Vui lòng thử lại.',
      name: 'Vui lòng đặt tên giấy tờ.',
      add: 'Không thêm được giấy tờ. Vui lòng thử lại.',
      nofile: 'Vui lòng chọn tệp trước.',
    },
  },
  openError: 'Không mở được tệp. Vui lòng thử lại.',
  loadError: 'Không tải được giấy tờ.',
  retry: 'Thử lại',
  stat: 'Giấy tờ đã nhận',
  next: { upload: 'Tải lên', due: (date) => `Hạn ${date}` },
  activity: {
    approved: (title, person) => `${title} (${person}) đã được duyệt`,
    actionRequired: (title, person) => `${title} (${person}) cần làm lại`,
    sent: (title) => `Manna gửi: ${title}`,
  },
};

export const DOCUMENTS_COPY: Record<PortalLocale, DocumentsCopy> = { en, vi };
```

- [ ] **Step 4: Attach it to the portal copy**

In `apps/website/src/lib/portal/copy.ts`:

1. Add `import { DOCUMENTS_COPY, type DocumentsCopy } from './documents-copy';` next to the `eb3-copy` import.
2. In `interface PortalCopy`, after `eb3Portal: Eb3PortalCopy;`, add `documents: DocumentsCopy;`.
3. Change the two `Omit<PortalCopy, 'eb3Portal'>` annotations to `Omit<PortalCopy, 'eb3Portal' | 'documents'>`.
4. Change the export lines to:

```ts
  vi: { ...vi, eb3Portal: EB3_PORTAL_COPY.vi, documents: DOCUMENTS_COPY.vi },
  en: { ...en, eb3Portal: EB3_PORTAL_COPY.en, documents: DOCUMENTS_COPY.en },
```

(`documents-copy.ts` imports only types from `./copy`, so there is no runtime import cycle.)

- [ ] **Step 5: Run the tests and the type check**

Run: `cd apps/website && pnpm vitest run src/lib/portal/ && pnpm tsc --noEmit`
Expected: PASS; tsc exits 0.

- [ ] **Step 6: Commit**

```bash
git add apps/website/src/lib/portal/documents-copy.ts apps/website/src/lib/portal/copy.ts apps/website/src/lib/portal/documents-copy.test.ts
git commit -m "feat(website): Document Center copy in Vietnamese and English

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Provider loads documents, shell links to them, route exists

**Files:**
- Modify: `apps/website/src/components/portal/PortalDataProvider.tsx`
- Modify: `apps/website/src/components/portal/PortalShell.tsx`
- Create: `apps/website/src/app/[locale]/portal/(main)/documents/page.tsx`
- Test: `apps/website/src/components/portal/PortalDataProvider.test.tsx` (extend), `apps/website/src/components/portal/PortalShell.test.tsx` (extend)

**Interfaces:**
- Consumes: `fetchDocuments`, `DocumentsState` (Task 8), `PortalCaseDocuments` (Task 7), `PORTAL_COPY[locale].documents` (Task 9).
- Produces: `PortalContextValue` gains `documents: DocumentsState`, `selectedDocuments: PortalCaseDocuments | null`, `reloadDocuments: () => void`; `PortalDataProvider` gains prop `documentsLoader?: () => Promise<DocumentsState>`; nav item `Documents` → `/<locale>/portal/documents`; page component `DocumentsPage` (renders `DocumentCenter` from Task 11 — until Task 11 exists, it renders the states below and a plain `<p>` with `copy.documents.title`).

- [ ] **Step 1: Write the failing provider tests**

In `apps/website/src/components/portal/PortalDataProvider.test.tsx`:

1. Change the `Probe` component to also read `documents`, `selectedDocuments` and `reloadDocuments`:

```tsx
function Probe() {
  const { state, selected, selectCase, retry, eb3List, documents, selectedDocuments, reloadDocuments } = usePortalData();
  return (
    <div>
      <p data-testid="status">{state.status}</p>
      <p data-testid="selected">{selected?.id ?? 'none'}</p>
      <p data-testid="count">{eb3List.length}</p>
      <p data-testid="docs">{documents.status}</p>
      <p data-testid="docs-case">{selectedDocuments?.eb3_case_id ?? 'none'}</p>
      <button onClick={() => selectCase('e2')}>pick</button>
      <button onClick={retry}>retry</button>
      <button onClick={reloadDocuments}>reload docs</button>
    </div>
  );
}
```

2. Change `mount` to pass a documents loader (default: resolves to an empty ready state):

```tsx
const noDocs = async (): Promise<DocumentsState> => ({ status: 'ready', cases: [] });
const mount = (loader: () => Promise<PortalState>, documentsLoader: () => Promise<DocumentsState> = noDocs) =>
  render(<PortalDataProvider loader={loader} documentsLoader={documentsLoader}><Probe /></PortalDataProvider>);
```

and add `import type { DocumentsState } from '@/lib/portal/fetch';` (merge with the existing `PortalState` import).

3. Add these tests inside the `describe('PortalDataProvider', …)` block:

```tsx
  it('loads documents once for EB-3 clients and matches them to the selected case', async () => {
    const docs = vi.fn(async (): Promise<DocumentsState> => ({
      status: 'ready',
      cases: [{ eb3_case_id: 'e2', people: [], requests: [] }, { eb3_case_id: 'e1', people: [], requests: [] }],
    }));
    mount(async () => ready(['e1', 'e2']), docs);
    await waitFor(() => expect(screen.getByTestId('docs').textContent).toBe('ready'));
    expect(screen.getByTestId('docs-case').textContent).toBe('e1');
    fireEvent.click(screen.getByText('pick'));
    expect(screen.getByTestId('docs-case').textContent).toBe('e2');
    expect(docs).toHaveBeenCalledTimes(1);
  });

  it('never asks for documents when the client has no EB-3 case', async () => {
    const docs = vi.fn(noDocs);
    mount(async () => ready([]), docs);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(docs).not.toHaveBeenCalled();
    expect(screen.getByTestId('docs').textContent).toBe('idle');
  });

  it('keeps the portal working when documents fail, and reloads them on request', async () => {
    const docs = vi.fn(async (): Promise<DocumentsState> => ({ status: 'error' }));
    mount(async () => ready(['e1']), docs);
    await waitFor(() => expect(screen.getByTestId('docs').textContent).toBe('error'));
    expect(screen.getByTestId('status').textContent).toBe('ready');
    docs.mockResolvedValueOnce({ status: 'ready', cases: [] });
    fireEvent.click(screen.getByText('reload docs'));
    await waitFor(() => expect(screen.getByTestId('docs').textContent).toBe('ready'));
    expect(docs).toHaveBeenCalledTimes(2);
  });
```

In `apps/website/src/components/portal/PortalShell.test.tsx`, add a test next to the existing nav test (reuse that file's own render helper and fixtures; the assertion is what matters):

```tsx
  it('links to the Documents page and marks it current there', () => {
    // render the shell for an EB-3 client with pathname '/en/portal/documents' using this file's helper
    const link = screen.getByRole('link', { name: 'Documents' });
    expect(link.getAttribute('href')).toBe('/en/portal/documents');
    expect(link.getAttribute('aria-current')).toBe('page');
  });
```

(Read the existing tests in `PortalShell.test.tsx` first: they mock `next/navigation`'s `usePathname`; set it to `'/en/portal/documents'` for this test the same way the other tests set their path.)

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/website && pnpm vitest run src/components/portal/PortalDataProvider.test.tsx src/components/portal/PortalShell.test.tsx`
Expected: FAIL — `documents` is undefined / no Documents link.

- [ ] **Step 3: Extend the provider**

Replace `apps/website/src/components/portal/PortalDataProvider.tsx` with:

```tsx
'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { fetchDocuments, fetchPortal, type DocumentsState, type PortalState } from '@/lib/portal/fetch';
import type { PortalCaseDocuments } from '@/lib/portal/documents';
import type { PortalEb3 } from '@/lib/portal/types';

export interface PortalContextValue {
  state: PortalState;
  retry: () => void;
  eb3List: PortalEb3[];
  selected: PortalEb3 | null;
  selectCase: (id: string) => void;
  documents: DocumentsState;
  selectedDocuments: PortalCaseDocuments | null;
  reloadDocuments: () => void;
}

const PortalContext = createContext<PortalContextValue | null>(null);

/** One read of the portal (and, for EB-3 clients, of their documents) for every page under it. */
export function PortalDataProvider({
  children,
  loader = fetchPortal,
  documentsLoader = fetchDocuments,
}: {
  children: ReactNode;
  loader?: () => Promise<PortalState>;
  documentsLoader?: () => Promise<DocumentsState>;
}) {
  const { user } = useAuth();
  const [state, setState] = useState<PortalState>({ status: 'loading' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [documents, setDocuments] = useState<DocumentsState>({ status: 'idle' });
  const [docAttempt, setDocAttempt] = useState(0);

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

  const eb3List = useMemo(() => (state.status === 'ready' ? state.data.eb3 : []), [state]);
  const hasEb3 = eb3List.length > 0;

  useEffect(() => {
    if (!hasEb3) return;
    let alive = true;
    documentsLoader().then((next) => {
      if (alive) setDocuments(next);
    });
    return () => {
      alive = false;
    };
  }, [hasEb3, documentsLoader, docAttempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const reloadDocuments = useCallback(() => {
    setDocuments({ status: 'loading' });
    setDocAttempt((n) => n + 1);
  }, []);

  const selected = eb3List.find((e) => e.id === selectedId) ?? eb3List[0] ?? null;
  const selectedDocuments =
    documents.status === 'ready' && selected ? documents.cases.find((c) => c.eb3_case_id === selected.id) ?? null : null;
  const value = useMemo<PortalContextValue>(
    () => ({ state, retry, eb3List, selected, selectCase: setSelectedId, documents, selectedDocuments, reloadDocuments }),
    [state, retry, eb3List, selected, documents, selectedDocuments, reloadDocuments],
  );
  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortalData(): PortalContextValue {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortalData must be used inside PortalDataProvider');
  return ctx;
}
```

- [ ] **Step 4: Add the nav item**

In `apps/website/src/components/portal/PortalShell.tsx`, replace the `items` array with:

```tsx
  const items = [
    { href: base, label: text.navOverview, active: pathname === base },
    { href: `${base}/case`, label: text.navCase, active: pathname.startsWith(`${base}/case`) },
    { href: `${base}/documents`, label: copy.documents.nav, active: pathname.startsWith(`${base}/documents`) },
  ];
```

- [ ] **Step 5: Create the route**

Create `apps/website/src/app/[locale]/portal/(main)/documents/page.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

export default function DocumentsPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry, selected, documents, selectedDocuments, reloadDocuments } = usePortalData();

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
  if (documents.status === "idle" || documents.status === "loading") return <PortalSpinner />;
  if (documents.status === "error") {
    return (
      <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
        {copy.documents.loadError}{" "}
        <button type="button" onClick={reloadDocuments} className="font-semibold underline">{copy.documents.retry}</button>
      </div>
    );
  }
  const doc = selectedDocuments ?? { eb3_case_id: selected.id, people: [], requests: [] };
  return <h1 className="text-2xl font-bold text-charcoal">{copy.documents.title}</h1>;
}
```

(Task 11 replaces the last `return` with `<DocumentCenter key={selected.id} doc={doc} locale={locale} onChanged={reloadDocuments} />`. The unused `doc` is intentional until then; if lint flags it, prefix with `void doc;` on the line before the return and remove that in Task 11.)

- [ ] **Step 6: Run tests, type check, lint and typegen**

Run: `cd apps/website && pnpm vitest run src/components/portal && pnpm tsc --noEmit && pnpm lint`
Expected: PASS; tsc 0; lint clean. If tsc complains about route types for the new page, run `pnpm next typegen` once and re-run tsc.

- [ ] **Step 7: Commit**

```bash
git add apps/website/src/components/portal/PortalDataProvider.tsx apps/website/src/components/portal/PortalShell.tsx "apps/website/src/app/[locale]/portal/(main)/documents/page.tsx" apps/website/src/components/portal/PortalDataProvider.test.tsx apps/website/src/components/portal/PortalShell.test.tsx
git commit -m "feat(website): portal loads EB-3 documents once and links the Documents page

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Document Center page (summary, two tabs, upload dialog)

**Files:**
- Create: `apps/website/src/components/portal/documents/DocumentCenter.tsx`
- Create: `apps/website/src/components/portal/documents/DocumentSummary.tsx`
- Create: `apps/website/src/components/portal/documents/ToSubmitList.tsx`
- Create: `apps/website/src/components/portal/documents/ReceivedList.tsx`
- Create: `apps/website/src/components/portal/documents/UploadDialog.tsx`
- Create: `apps/website/src/components/portal/documents/DocStatusBadge.tsx`
- Modify: `apps/website/src/app/[locale]/portal/(main)/documents/page.tsx`
- Test: `apps/website/src/components/portal/documents/DocumentCenter.test.tsx`, `apps/website/src/components/portal/documents/UploadDialog.test.tsx`

**Interfaces:**
- Consumes: Tasks 7–9; `formatDay` from `@/lib/portal/model`; `StatusBadge` + its `MilestoneStatus` tones; `supabase` from `@/lib/supabase`.
- Produces: `<DocumentCenter doc locale onChanged />`, `<UploadDialog caseId request people locale onClose onUploaded />` (`request === null` means "Other").

- [ ] **Step 1: Write the failing tests**

Create `apps/website/src/components/portal/documents/DocumentCenter.test.tsx`:

```tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DocumentCenter } from './DocumentCenter';
import type { PortalCaseDocuments, PortalDocFile, PortalDocRequest } from '@/lib/portal/documents';

const signed = vi.fn(async () => 'https://s/signed');
vi.mock('@/lib/portal/document-upload', () => ({
  signedDocumentUrl: (...a: unknown[]) => signed(...(a as [])),
  uploadDocument: vi.fn(),
  addOtherDocument: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

afterEach(cleanup);

const file = (over: Partial<PortalDocFile> = {}): PortalDocFile => ({
  id: 'f1', storage_path: 'eb3/c1/r1/f1.pdf', file_name: 'passport.pdf', mime_type: 'application/pdf', size_bytes: 2_500_000,
  uploaded_by_staff: false, comment: null, created_at: '2026-12-05T10:00:00Z', ...over,
});
const req = (over: Partial<PortalDocRequest> = {}): PortalDocRequest => ({
  id: 'r1', dependent_id: null, category_en: 'Personal Identity', category_vi: 'Nhân thân', direction: 'to_client', source: 'staff',
  title_en: 'Passport', title_vi: 'Hộ chiếu', required: true, requested_on: '2026-12-01', due_on: null, instructions: null,
  status: 'required', review_note: null, client_updated_at: '2026-12-01T00:00:00Z', files: [], ...over,
});
const doc = (requests: PortalDocRequest[]): PortalCaseDocuments => ({
  eb3_case_id: 'c1',
  people: [{ id: null, name: 'John Smith', relation: 'principal' }, { id: 'd1', name: 'Mary Smith', relation: 'spouse' }],
  requests,
});
const view = (requests: PortalDocRequest[], locale: 'en' | 'vi' = 'en') =>
  render(<DocumentCenter doc={doc(requests)} locale={locale} onChanged={() => undefined} today="2026-12-06" />);

describe('DocumentCenter', () => {
  it('shows the counts and the documents to submit grouped by person', () => {
    view([
      req({ id: 'a', due_on: '2026-12-01', instructions: 'All pages, color scan' }),
      req({ id: 'b', dependent_id: 'd1', title_en: 'Birth certificate', status: 'action_required', review_note: 'The scan is cut off', files: [file()] }),
      req({ id: 'c', status: 'approved', files: [file({ id: 'f2' })] }),
    ]);
    const summary = screen.getByRole('region', { name: 'Document summary' });
    expect(within(summary).getByText('To submit').nextElementSibling?.textContent).toBe('2');
    expect(within(summary).getByText('Approved').nextElementSibling?.textContent).toBe('1');
    const john = screen.getByRole('heading', { name: 'John Smith' }).parentElement!;
    expect(john.textContent).toContain('Passport');
    expect(john.textContent).toContain('Overdue since Dec 1, 2026');
    expect(john.textContent).toContain('All pages, color scan');
    const mary = screen.getByRole('heading', { name: 'Mary Smith' }).parentElement!;
    expect(mary.textContent).toContain('The scan is cut off');
    expect(within(mary).getByRole('button', { name: 'Upload new version: Birth certificate' })).toBeTruthy();
  });

  it('shows the empty state when Manna has asked for nothing', () => {
    view([]);
    expect(screen.getByText('Manna has not requested any documents yet.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Upload another document' })).toBeTruthy();
  });

  it('lists received files with type, size and status, and opens them through a signed link', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    view([
      req({ status: 'under_review', files: [file(), file({ id: 'old', created_at: '2026-12-01T00:00:00Z' })] }),
      req({ id: 'm', direction: 'from_manna', status: 'approved', title_en: 'Service agreement', files: [file({ id: 'm1', file_name: 'agreement.pdf', uploaded_by_staff: true, created_at: '2026-12-06T00:00:00Z', storage_path: 'eb3/c1/m/m1.pdf' })] }),
    ]);
    fireEvent.click(screen.getByRole('tab', { name: 'Documents Received' }));
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].textContent).toContain('Service agreement');
    expect(rows[0].textContent).toContain('From Manna');
    expect(rows[1].textContent).toContain('PDF · 2.4 MB');
    expect(rows[1].textContent).toContain('Under review');
    expect(rows[1].textContent).toContain('1 earlier version');
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Download: Service agreement' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith('https://s/signed', '_blank', 'noopener'));
    expect(signed).toHaveBeenCalledWith({}, 'eb3/c1/m/m1.pdf', 'agreement.pdf');
    open.mockRestore();
  });

  it('never offers a new version for an approved document', () => {
    view([req({ status: 'approved', files: [file()] })]);
    fireEvent.click(screen.getByRole('tab', { name: 'Documents Received' }));
    expect(screen.queryByRole('button', { name: /Upload new version/ })).toBeNull();
  });

  it('speaks Vietnamese', () => {
    view([req()], 'vi');
    expect(screen.getByRole('tab', { name: 'Giấy tờ cần nộp' })).toBeTruthy();
    expect(screen.getByText('Hộ chiếu')).toBeTruthy();
  });
});
```

Create `apps/website/src/components/portal/documents/UploadDialog.test.tsx`:

```tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UploadDialog } from './UploadDialog';
import { addOtherDocument, uploadDocument } from '@/lib/portal/document-upload';
import type { PortalDocRequest } from '@/lib/portal/documents';

vi.mock('@/lib/portal/document-upload', () => ({ uploadDocument: vi.fn(), addOtherDocument: vi.fn(), signedDocumentUrl: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const people = [{ id: null, name: 'John Smith', relation: 'principal' as const }, { id: 'd1', name: 'Mary Smith', relation: 'spouse' as const }];
const request = { id: 'r1', title_en: 'Passport', title_vi: 'Hộ chiếu' } as PortalDocRequest;
const pdf = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' });

function open(req: PortalDocRequest | null, onUploaded = vi.fn(), onClose = vi.fn()) {
  render(<UploadDialog caseId="c1" request={req} people={people} locale="en" onClose={onClose} onUploaded={onUploaded} />);
  return { onUploaded, onClose };
}

describe('UploadDialog', () => {
  it('shows the rules, uploads the chosen file with the comment, and reports success', async () => {
    vi.mocked(uploadDocument).mockResolvedValue({ ok: true });
    const { onUploaded } = open(request);
    expect(screen.getByRole('dialog', { name: 'Upload: Passport' })).toBeTruthy();
    expect(screen.getByText('PDF, JPG or PNG · up to 10 MB')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.change(screen.getByLabelText('Comment for Manna (optional)'), { target: { value: 'front page' } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await waitFor(() => expect(onUploaded).toHaveBeenCalled());
    expect(uploadDocument).toHaveBeenCalledWith({}, { caseId: 'c1', requestId: 'r1', file: pdf, comment: 'front page' });
    expect(screen.getByRole('status').textContent).toBe('Uploaded. Manna will review it.');
  });

  it('refuses a wrong type or a big file before uploading', () => {
    open(request);
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [new File(['x'], 'a.heic', { type: 'image/heic' })] } });
    expect(screen.getByRole('alert').textContent).toBe('Only PDF, JPG or PNG files can be uploaded.');
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 10_485_761 });
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [big] } });
    expect(screen.getByRole('alert').textContent).toBe('This file is larger than 10 MB.');
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect(uploadDocument).not.toHaveBeenCalled();
  });

  it('accepts a dropped file', () => {
    open(request);
    fireEvent.drop(screen.getByText('or drag it here'), { dataTransfer: { files: [pdf] } });
    expect(screen.getByText('scan.pdf')).toBeTruthy();
  });

  it('explains which step failed', async () => {
    vi.mocked(uploadDocument).mockResolvedValue({ ok: false, reason: 'record' });
    const { onUploaded } = open(request);
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The file was sent but could not be saved. Please try again.');
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it('for "Other": needs a name, creates the document for the chosen person, then uploads into it', async () => {
    vi.mocked(addOtherDocument).mockResolvedValue('r9');
    vi.mocked(uploadDocument).mockResolvedValue({ ok: true });
    open(null);
    expect(screen.getByRole('dialog', { name: 'Upload another document' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect(screen.getByRole('alert').textContent).toBe('Please name the document.');
    fireEvent.change(screen.getByLabelText('Document name'), { target: { value: 'Bank letter' } });
    fireEvent.change(screen.getByLabelText('For'), { target: { value: 'd1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await waitFor(() => expect(uploadDocument).toHaveBeenCalled());
    expect(addOtherDocument).toHaveBeenCalledWith({}, { caseId: 'c1', dependentId: 'd1', title: 'Bank letter' });
    expect(vi.mocked(uploadDocument).mock.calls[0][1]).toMatchObject({ requestId: 'r9' });
  });

  it('closes on Cancel and on Escape', () => {
    const { onClose } = open(request);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/website && pnpm vitest run src/components/portal/documents`
Expected: FAIL — cannot resolve `./DocumentCenter` / `./UploadDialog`.

- [ ] **Step 3: Write the status badge mapping**

Create `apps/website/src/components/portal/documents/DocStatusBadge.tsx`:

```tsx
import { StatusBadge } from '@/components/portal/StatusBadge';
import type { DocumentStatus } from '@/lib/portal/documents';
import type { MilestoneStatus } from '@/lib/portal/types';

// Reuses the one portal badge style; each document status borrows a milestone tone.
const TONE: Record<DocumentStatus, MilestoneStatus> = {
  required: 'upcoming',
  uploaded: 'current',
  under_review: 'waiting_government',
  approved: 'completed',
  action_required: 'action_required',
  not_applicable: 'not_applicable',
};

export function DocStatusBadge({ status, label }: { status: DocumentStatus; label: string }) {
  return <StatusBadge status={TONE[status]} label={label} />;
}
```

- [ ] **Step 4: Write the summary**

Create `apps/website/src/components/portal/documents/DocumentSummary.tsx`:

```tsx
import type { DocumentsCopy } from '@/lib/portal/documents-copy';
import type { DocumentCounts } from '@/lib/portal/documents';

export function DocumentSummary({ counts, text }: { counts: DocumentCounts; text: DocumentsCopy }) {
  const stats = [
    { label: text.counts.toSubmit, value: counts.toSubmit, warn: false },
    { label: text.counts.received, value: counts.received, warn: false },
    { label: text.counts.underReview, value: counts.underReview, warn: false },
    { label: text.counts.approved, value: counts.approved, warn: false },
    { label: text.counts.actionRequired, value: counts.actionRequired, warn: counts.actionRequired > 0 },
  ];
  return (
    <section aria-label={text.counts.label}>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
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

- [ ] **Step 5: Write the two lists**

Create `apps/website/src/components/portal/documents/ToSubmitList.tsx`:

```tsx
import type { PortalLocale } from '@/lib/portal/copy';
import type { DocumentsCopy } from '@/lib/portal/documents-copy';
import { docTitle, isOverdue, type PersonGroup, type PortalDocRequest } from '@/lib/portal/documents';
import { formatDay } from '@/lib/portal/model';
import { DocStatusBadge } from './DocStatusBadge';

export function ToSubmitList({
  groups,
  text,
  locale,
  today,
  onUpload,
}: {
  groups: PersonGroup[];
  text: DocumentsCopy;
  locale: PortalLocale;
  today: string;
  onUpload: (request: PortalDocRequest) => void;
}) {
  if (groups.length === 0) return <p className="rounded-2xl border border-border bg-white p-5 text-sm text-muted-foreground">{text.emptyToSubmit}</p>;
  return (
    <div className="space-y-4">
      {groups.map(({ person, requests }) => (
        <section key={person.id ?? 'principal'} className="rounded-2xl border border-border bg-white p-5">
          <h2 className="text-base font-semibold text-charcoal">{person.name || text.relation[person.relation]}</h2>
          <ul className="mt-3 divide-y divide-border">
            {requests.map((r) => {
              const title = docTitle(r, locale);
              const due = r.due_on ? formatDay(r.due_on, locale) : null;
              return (
                <li key={r.id} id={`document-${r.id}`} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-charcoal">{title}</p>
                      <DocStatusBadge status={r.status} label={text.status[r.status]} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[r.required ? text.required : text.optional, text.requestedOn(formatDay(r.requested_on, locale) ?? r.requested_on)].join(' · ')}
                      {due && (
                        <span className={isOverdue(r.due_on, today) ? 'font-medium text-red-600' : ''}>
                          {' · '}
                          {isOverdue(r.due_on, today) ? text.overdue(due) : text.dueOn(due)}
                        </span>
                      )}
                    </p>
                    {r.review_note && r.status === 'action_required' && (
                      <p className="whitespace-pre-line rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
                        <span className="font-medium">{text.fixReason}: </span>
                        {r.review_note}
                      </p>
                    )}
                    {r.instructions && (
                      <p className="whitespace-pre-line text-sm text-muted-foreground">
                        <span className="font-medium text-charcoal">{text.instructions}: </span>
                        {r.instructions}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpload(r)}
                    aria-label={`${r.files.length > 0 ? text.uploadNew : text.upload}: ${title}`}
                    className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90"
                  >
                    {r.files.length > 0 ? text.uploadNew : text.upload}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
```

Create `apps/website/src/components/portal/documents/ReceivedList.tsx`:

```tsx
'use client';

import { useState } from 'react';
import type { PortalLocale } from '@/lib/portal/copy';
import type { DocumentsCopy } from '@/lib/portal/documents-copy';
import { canUpload, categoryName, docTitle, fileTypeLabel, formatFileSize, type PortalDocFile, type PortalDocRequest, type ReceivedItem } from '@/lib/portal/documents';
import { signedDocumentUrl } from '@/lib/portal/document-upload';
import { formatDay } from '@/lib/portal/model';
import { supabase } from '@/lib/supabase';
import { DocStatusBadge } from './DocStatusBadge';

function FileActions({ file, title, text, onError }: { file: PortalDocFile; title: string; text: DocumentsCopy; onError: () => void }) {
  async function open(download: boolean) {
    const url = await signedDocumentUrl(supabase, file.storage_path, download ? file.file_name : null);
    if (url) window.open(url, '_blank', 'noopener');
    else onError();
  }
  const btn = 'rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-charcoal hover:bg-muted';
  return (
    <span className="flex gap-2">
      <button type="button" className={btn} onClick={() => open(false)} aria-label={`${text.view}: ${title}`}>{text.view}</button>
      <button type="button" className={btn} onClick={() => open(true)} aria-label={`${text.download}: ${title}`}>{text.download}</button>
    </span>
  );
}

export function ReceivedList({
  items,
  text,
  locale,
  onUpload,
}: {
  items: ReceivedItem[];
  text: DocumentsCopy;
  locale: PortalLocale;
  onUpload: (request: PortalDocRequest) => void;
}) {
  const [error, setError] = useState(false);
  if (items.length === 0) return <p className="rounded-2xl border border-border bg-white p-5 text-sm text-muted-foreground">{text.emptyReceived}</p>;
  const meta = (f: PortalDocFile) =>
    [fileTypeLabel(f.mime_type), formatFileSize(f.size_bytes), text.uploadedOn(formatDay(f.created_at, locale) ?? f.created_at), f.uploaded_by_staff ? text.byManna : text.byYou].join(' · ');
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{text.openError}</p>}
      <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
        {items.map(({ request, person, current, older }) => {
          const title = docTitle(request, locale);
          return (
            <li key={request.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-charcoal">{title}</p>
                    {request.direction === 'from_manna' ? (
                      <DocStatusBadge status="uploaded" label={text.sentByManna} />
                    ) : (
                      <DocStatusBadge status={request.status} label={text.status[request.status]} />
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{[person.name || text.relation[person.relation], categoryName(request, locale)].filter(Boolean).join(' · ')}</p>
                  <p className="text-xs text-muted-foreground">{meta(current)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <FileActions file={current} title={title} text={text} onError={() => setError(true)} />
                  {canUpload(request) && (
                    <button
                      type="button"
                      onClick={() => onUpload(request)}
                      aria-label={`${text.uploadNew}: ${title}`}
                      className="rounded-lg px-2.5 py-1 text-xs font-semibold text-primary hover:bg-teal-light"
                    >
                      {text.uploadNew}
                    </button>
                  )}
                </div>
              </div>
              {older.length > 0 && (
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">{text.olderVersions(older.length)}</summary>
                  <ul className="mt-2 space-y-2">
                    {older.map((f) => (
                      <li key={f.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{meta(f)}</span>
                        <FileActions file={f} title={title} text={text} onError={() => setError(true)} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
```

Note for the test `rows[0]` / `rows[1]`: `getAllByRole('listitem')` returns top-level rows first in document order only if older versions render inside a closed `<details>`; jsdom still exposes them as list items. The test's row 0 is the Manna document (newest) and row 1 the passport; the older version's `<li>` comes after row 1's contents, so indexes 0 and 1 are the two top-level rows.

- [ ] **Step 6: Write the upload dialog**

Create `apps/website/src/components/portal/documents/UploadDialog.tsx`:

```tsx
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { ACCEPT_FILES, checkUpload, docTitle, type PortalDocRequest, type PortalPerson } from '@/lib/portal/documents';
import { addOtherDocument, uploadDocument } from '@/lib/portal/document-upload';
import { supabase } from '@/lib/supabase';

/** request === null: the client adds an "Other" document, then uploads into it. */
export function UploadDialog({
  caseId,
  request,
  people,
  locale,
  onClose,
  onUploaded,
}: {
  caseId: string;
  request: PortalDocRequest | null;
  people: PortalPerson[];
  locale: PortalLocale;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const text = PORTAL_COPY[locale].documents;
  const t = text.dialog;
  const ids = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const title = request ? t.title(docTitle(request, locale)) : t.otherTitle;

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  function pick(next: File | undefined) {
    if (!next) return;
    const checked = checkUpload(next);
    setDone(false);
    if (!checked.ok) {
      setFile(null);
      setError(t.errors[checked.reason]);
      return;
    }
    setError(null);
    setFile(next);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    if (!file) return setError(t.errors.nofile);
    let requestId = request?.id ?? createdId;
    if (!requestId) {
      const name = String(form.get('name') ?? '').trim();
      if (name === '') return setError(t.errors.name);
      const person = String(form.get('person') ?? '');
      setBusy(true);
      requestId = await addOtherDocument(supabase, { caseId, dependentId: person === '' ? null : person, title: name });
      if (!requestId) {
        setBusy(false);
        return setError(t.errors.add);
      }
      setCreatedId(requestId);
    }
    setBusy(true);
    setError(null);
    const result = await uploadDocument(supabase, { caseId, requestId, file, comment: String(form.get('comment') ?? '') });
    setBusy(false);
    if (!result.ok) return setError(t.errors[result.reason]);
    setDone(true);
    setFile(null);
    onUploaded();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-charcoal/40 p-4 sm:items-center" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl outline-none"
      >
        <h2 id={`${ids}-title`} className="text-lg font-semibold text-charcoal">{title}</h2>
        <form onSubmit={submit} className="mt-4 space-y-4">
          {!request && !createdId && (
            <>
              <div className="space-y-1">
                <label htmlFor={`${ids}-name`} className="text-sm font-medium text-charcoal">{t.name}</label>
                <input id={`${ids}-name`} name="name" maxLength={200} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
              </div>
              <div className="space-y-1">
                <label htmlFor={`${ids}-person`} className="text-sm font-medium text-charcoal">{t.person}</label>
                <select id={`${ids}-person`} name="person" className="w-full rounded-lg border border-border px-3 py-2 text-sm">
                  {people.map((p) => (
                    <option key={p.id ?? 'principal'} value={p.id ?? ''}>{p.name || text.relation[p.relation]}</option>
                  ))}
                </select>
              </div>
            </>
          )}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files[0]);
            }}
            className="rounded-xl border border-dashed border-border p-4 text-center text-sm"
          >
            <label className="cursor-pointer font-semibold text-primary">
              {t.choose}
              <input type="file" accept={ACCEPT_FILES} className="sr-only" aria-label={t.choose} onChange={(e) => pick(e.target.files?.[0])} />
            </label>{' '}
            <span className="text-muted-foreground">{t.drop}</span>
            <p className="mt-1 text-xs text-muted-foreground">{t.rules}</p>
            {file && <p className="mt-2 truncate font-medium text-charcoal">{file.name}</p>}
          </div>
          <div className="space-y-1">
            <label htmlFor={`${ids}-comment`} className="text-sm font-medium text-charcoal">{t.comment}</label>
            <textarea id={`${ids}-comment`} name="comment" rows={2} maxLength={1000} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
          {done && <p role="status" className="rounded-lg bg-green-50 p-2 text-sm text-green-700">{t.success}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm font-medium text-charcoal hover:bg-muted">{t.cancel}</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
              {busy ? t.uploading : t.submit}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

(If lint's react-hooks rule objects to `setState` calls after `await` inside `submit`, they are in an event handler, which the rule allows; do not move them into an effect.)

- [ ] **Step 7: Write the page component**

Create `apps/website/src/components/portal/documents/DocumentCenter.tsx`:

```tsx
'use client';

import { useState } from 'react';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { documentCounts, receivedItems, todayIso, toSubmitGroups, type PortalCaseDocuments, type PortalDocRequest } from '@/lib/portal/documents';
import { DocumentSummary } from './DocumentSummary';
import { ReceivedList } from './ReceivedList';
import { ToSubmitList } from './ToSubmitList';
import { UploadDialog } from './UploadDialog';

type Tab = 'submit' | 'received';

export function DocumentCenter({
  doc,
  locale,
  onChanged,
  today = todayIso(),
}: {
  doc: PortalCaseDocuments;
  locale: PortalLocale;
  onChanged: () => void;
  today?: string;
}) {
  const text = PORTAL_COPY[locale].documents;
  const [tab, setTab] = useState<Tab>('submit');
  const [dialog, setDialog] = useState<{ request: PortalDocRequest | null } | null>(null);
  const tabs: { key: Tab; label: string }[] = [
    { key: 'submit', label: text.tabs.toSubmit },
    { key: 'received', label: text.tabs.received },
  ];

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-charcoal sm:text-3xl">{text.title}</h1>
        <p className="text-muted-foreground">{text.intro}</p>
      </header>
      <DocumentSummary counts={documentCounts(doc.requests)} text={text} />
      {doc.requests.length === 0 && <p className="rounded-2xl border border-border bg-white p-5 text-sm text-muted-foreground">{text.emptyAll}</p>}
      <div role="tablist" aria-label={text.tabs.label} className="flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`documents-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={tab === t.key ? `documents-panel-${t.key}` : undefined}
            onClick={() => setTab(t.key)}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === t.key ? 'border-primary text-primary' : 'border-transparent text-charcoal hover:text-primary'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`documents-panel-${tab}`} aria-labelledby={`documents-tab-${tab}`} className="space-y-4">
        {tab === 'submit' ? (
          <ToSubmitList groups={toSubmitGroups(doc)} text={text} locale={locale} today={today} onUpload={(request) => setDialog({ request })} />
        ) : (
          <ReceivedList items={receivedItems(doc)} text={text} locale={locale} onUpload={(request) => setDialog({ request })} />
        )}
        <button
          type="button"
          onClick={() => setDialog({ request: null })}
          className="rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-primary hover:bg-teal-light"
        >
          {text.uploadOther}
        </button>
      </div>
      {dialog && (
        <UploadDialog
          caseId={doc.eb3_case_id}
          request={dialog.request}
          people={doc.people}
          locale={locale}
          onClose={() => setDialog(null)}
          onUploaded={onChanged}
        />
      )}
    </div>
  );
}
```

(The "+" in the spec's "+ Upload another document" is visual only; the accessible name stays "Upload another document".)

- [ ] **Step 8: Render it on the route**

In `apps/website/src/app/[locale]/portal/(main)/documents/page.tsx`, add `import { DocumentCenter } from "@/components/portal/documents/DocumentCenter";` and replace the final `return <h1 …>` line (and any `void doc;` placeholder) with:

```tsx
  return <DocumentCenter key={selected.id} doc={doc} locale={locale} onChanged={reloadDocuments} />;
```

- [ ] **Step 9: Run tests, type check and lint**

Run: `cd apps/website && pnpm vitest run src/components/portal && pnpm tsc --noEmit && pnpm lint`
Expected: PASS; tsc 0; lint clean.

- [ ] **Step 10: Commit**

```bash
git add apps/website/src/components/portal/documents "apps/website/src/app/[locale]/portal/(main)/documents/page.tsx"
git commit -m "feat(website): Document Center — summary, documents to submit, received files, upload dialog

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Overview counts and lists document actions

**Files:**
- Modify: `apps/website/src/components/portal/overview/Overview.tsx`
- Modify: `apps/website/src/components/portal/overview/StatCards.tsx`
- Modify: `apps/website/src/components/portal/overview/NextActions.tsx`
- Modify: `apps/website/src/app/[locale]/portal/(main)/page.tsx`
- Test: `apps/website/src/components/portal/overview/Overview.test.tsx` (extend)

**Interfaces:**
- Consumes: `documentActions`, `documentActivity`, `documentCounts`, `docTitle`, `PortalCaseDocuments`, `DocumentAction` (Task 7); `PORTAL_COPY[locale].documents` (Task 9); `selectedDocuments` from the provider (Task 10).
- Produces: `<Overview … documents?: PortalCaseDocuments | null />`; `StatCards` prop `documentsReceived?: number`; `NextActions` props `documents?: DocumentAction[]`, `documentsHref?: string`, `docText?: DocumentsCopy`, `locale?: PortalLocale`.

- [ ] **Step 1: Write the failing tests**

Append to `apps/website/src/components/portal/overview/Overview.test.tsx` (it already imports `render`, `screen`, `within`, `eb3Case`, `EMPTY_PORTAL`, and defines `dataFor`):

```tsx
import type { PortalCaseDocuments, PortalDocRequest } from '@/lib/portal/documents';

const docReq = (over: Partial<PortalDocRequest>): PortalDocRequest => ({
  id: 'r1', dependent_id: null, category_en: 'Personal Identity', category_vi: 'Nhân thân', direction: 'to_client', source: 'staff',
  title_en: 'Passport', title_vi: 'Hộ chiếu', required: true, requested_on: '2026-12-01', due_on: null, instructions: null,
  status: 'required', review_note: null, client_updated_at: '2026-12-01T00:00:00Z', files: [], ...over,
});
const docsFor = (requests: PortalDocRequest[]): PortalCaseDocuments => ({
  eb3_case_id: 'e1', people: [{ id: null, name: 'John Smith', relation: 'principal' }], requests,
});

describe('Overview with documents', () => {
  const caseOnly = eb3Case({ stage: 'nvc', updated_at: '2026-11-01T00:00:00Z' });
  const renderWith = (documents: PortalCaseDocuments | null) =>
    render(<Overview eb3={caseOnly} data={dataFor(caseOnly)} locale="en" calendlyUrl="https://cal.example/x" documents={documents} />);

  it('counts received documents and adds owed ones to pending actions', () => {
    renderWith(docsFor([
      docReq({ id: 'a', due_on: '2027-01-10' }),
      docReq({ id: 'b', title_en: 'Birth certificate', status: 'approved', files: [{ id: 'f', storage_path: 'p', file_name: 'b.pdf', mime_type: 'application/pdf', size_bytes: 1, uploaded_by_staff: false, comment: null, created_at: '2026-12-02T00:00:00Z' }] }),
    ]));
    const stats = screen.getByRole('region', { name: 'Key statistics' });
    expect(within(stats).getByText('Documents Received').nextElementSibling?.textContent).toBe('1');
    expect(within(stats).getByText('Pending Actions').nextElementSibling?.textContent).toBe('1');
    const next = screen.getByRole('region', { name: 'Action Required' });
    expect(next.textContent).toContain('Passport');
    expect(next.textContent).toContain('Due Jan 10, 2027');
    expect(within(next).getByRole('link', { name: 'Upload' }).getAttribute('href')).toBe('/en/portal/documents');
  });

  it('shows document changes in recent activity, newest first', () => {
    renderWith(docsFor([docReq({ status: 'approved', client_updated_at: '2026-12-03T00:00:00Z' })]));
    const activity = screen.getByRole('region', { name: 'Recent Activity' });
    expect(activity.textContent).toContain('Passport (John Smith) approved');
  });

  it('renders without document parts when documents did not load', () => {
    renderWith(null);
    expect(screen.queryByText('Documents Received')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Action Required' })).toBeNull();
  });
});
```

(Move the new `import type` line to the top of the file with the other imports.)

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/website && pnpm vitest run src/components/portal/overview/Overview.test.tsx`
Expected: FAIL — no `Documents Received`, no document action.

- [ ] **Step 3: StatCards gains the documents card**

Replace `apps/website/src/components/portal/overview/StatCards.tsx` with:

```tsx
import type { PortalCopy } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { PortalEb3 } from '@/lib/portal/types';

/** Only numbers the database can back: the stage, the people on the case, open actions, documents received. */
export function StatCards({
  eb3,
  pending,
  text,
  stageLabels,
  documentsReceived,
  documentsLabel,
}: {
  eb3: PortalEb3;
  pending: number;
  text: Eb3PortalCopy;
  stageLabels: PortalCopy['eb3Stage'];
  documentsReceived?: number;
  documentsLabel?: string;
}) {
  const stats = [
    { label: text.stats.stage, value: stageLabels[eb3.stage], warn: false },
    { label: text.stats.family, value: String(1 + eb3.dependents_count), warn: false },
    { label: text.stats.pending, value: String(pending), warn: pending > 0 },
    ...(documentsReceived === undefined || !documentsLabel ? [] : [{ label: documentsLabel, value: String(documentsReceived), warn: false }]),
  ];
  return (
    <section aria-label={text.stats.label}>
      <dl className={`grid gap-3 ${stats.length === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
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

- [ ] **Step 4: NextActions lists document items too**

Replace `apps/website/src/components/portal/overview/NextActions.tsx` with:

```tsx
import Link from 'next/link';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import type { DocumentsCopy } from '@/lib/portal/documents-copy';
import { docTitle, type DocumentAction } from '@/lib/portal/documents';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { Milestone } from '@/lib/portal/milestones';
import { formatDay } from '@/lib/portal/model';

const CTA = 'rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90';

/** Renders nothing when Manna needs nothing from the client: no empty alert card. */
export function NextActions({
  items,
  text,
  stageLabels,
  caseHref,
  documents = [],
  documentsHref,
  docText,
  locale = 'en',
}: {
  items: Milestone[];
  text: Eb3PortalCopy;
  stageLabels: PortalCopy['eb3Stage'];
  caseHref: string;
  documents?: DocumentAction[];
  documentsHref?: string;
  docText?: DocumentsCopy;
  locale?: PortalLocale;
}) {
  const docs = docText && documentsHref ? documents : [];
  if (items.length === 0 && docs.length === 0) return null;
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
            <Link href={`${caseHref}#milestone-${m.stage}`} className={CTA}>
              {text.next.view}
            </Link>
          </li>
        ))}
        {docText &&
          documentsHref &&
          docs.map(({ request, person }) => {
            const due = request.due_on ? formatDay(request.due_on, locale) : null;
            return (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-charcoal">{docTitle(request, locale)}</p>
                  <p className="text-sm text-muted-foreground">
                    {[person.name || docText.relation[person.relation], docText.status[request.status], due ? docText.next.due(due) : null].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <Link href={documentsHref} className={CTA}>
                  {docText.next.upload}
                </Link>
              </li>
            );
          })}
      </ul>
    </section>
  );
}
```

- [ ] **Step 5: Overview wires documents in**

In `apps/website/src/components/portal/overview/Overview.tsx`:

1. Add imports:

```tsx
import { documentActions, documentActivity, documentCounts, type PortalCaseDocuments } from '@/lib/portal/documents';
```

2. Add `documents = null` to the destructured props and `documents?: PortalCaseDocuments | null` to the props type.
3. After the line computing `pending`, add:

```tsx
  const docText = copy.documents;
  const docActions = documents && eb3.stage !== 'cancelled' ? documentActions(documents) : [];
  const activity = [
    ...recentActivity(eb3, text.activity, copy.eb3Stage, 50),
    ...(documents ? documentActivity(documents, docText.activity, locale) : []),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);
```

4. Replace the `<StatCards …/>`, `<NextActions …/>` and `<RecentActivity …/>` lines with:

```tsx
      <StatCards
        eb3={eb3}
        pending={pending.length + docActions.length}
        text={text}
        stageLabels={copy.eb3Stage}
        documentsReceived={documents ? documentCounts(documents.requests).received : undefined}
        documentsLabel={docText.stat}
      />
      <NextActions
        items={pending}
        text={text}
        stageLabels={copy.eb3Stage}
        caseHref={`/${locale}/portal/case`}
        documents={docActions}
        documentsHref={`/${locale}/portal/documents`}
        docText={docText}
        locale={locale}
      />
      <RecentActivity items={activity} text={text} locale={locale} />
```

(`recentActivity`'s fourth argument is its limit; it already defaults to 5, so passing 50 keeps all milestone/event lines before the merged sort.)

- [ ] **Step 6: Pass the documents from the page**

In `apps/website/src/app/[locale]/portal/(main)/page.tsx`, read `selectedDocuments` from `usePortalData()` and pass it:

```tsx
  const { state, retry, selected, selectedDocuments } = usePortalData();
```

```tsx
        <Overview key={selected.id} eb3={selected} data={state.data} locale={locale} calendlyUrl={calendlyUrl} documents={selectedDocuments} />
```

- [ ] **Step 7: Run the whole website suite, type check and lint**

Run: `cd apps/website && pnpm vitest run && pnpm tsc --noEmit && pnpm lint`
Expected: all PASS (slice A's Overview tests still pass: with no `documents` prop nothing changes); tsc 0; lint clean.

- [ ] **Step 8: Commit**

```bash
git add apps/website/src/components/portal/overview/Overview.tsx apps/website/src/components/portal/overview/StatCards.tsx apps/website/src/components/portal/overview/NextActions.tsx "apps/website/src/app/[locale]/portal/(main)/page.tsx" apps/website/src/components/portal/overview/Overview.test.tsx
git commit -m "feat(website): Overview counts received documents and lists the ones still owed

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 13: Whole-slice verification, ROADMAP, rollout

- [ ] **Step 1: Full checks (controller)**

```bash
cd apps/internal_app && pnpm jest && pnpm tsc --noEmit && pnpm lint 2>&1 | tail -3
cd ../website && pnpm vitest run && pnpm tsc --noEmit && pnpm lint
cd ../internal_app && pnpm build
cd ../website && pnpm build
```

Expected: all tests pass; tsc 0 in both; website lint clean; internal_app lint at the 77-problem baseline; both builds succeed and the website build lists `/en/portal/documents` and `/vi/portal/documents`.

- [ ] **Step 2: Privacy greps**

```bash
grep -rn "internal_note" apps/website/src | grep -v test
grep -n "internal_note" apps/internal_app/supabase/migrations/027_eb3_documents.sql
```

Expected: website — no hits (or comments only); 027 — only the column definition line.

- [ ] **Step 3: ROADMAP**

In `docs/ROADMAP.md`, after the line starting `- [x] **Portal EB-3 lát A — XONG 2026-12-06`, add:

```markdown
- [x] **Portal EB-3 lát B (Giấy tờ) — CODE XONG <date> (chờ áp migration 027 + deploy)** (spec `specs/2026-12-06-eb3-portal-slice-b-documents-design.md`, plan `plans/2026-12-06-eb3-portal-slice-b-documents.md`, nhánh `claude/eb3-portal-slice-b`): trang **Giấy tờ** trong portal (đếm Cần nộp / Đã nhận / Đang duyệt / Đã duyệt / Cần làm lại; tab Cần nộp theo từng người; tab Đã nhận có Xem / Tải về / Tải bản mới + bản cũ; hộp tải lên PDF/JPG/PNG ≤ 10 MB; khách tự thêm "Giấy tờ khác"); Overview thêm ô "Giấy tờ đã nhận" + việc cần nộp + hoạt động giấy tờ. Internal app: thẻ **Giấy tờ** trên hồ sơ EB-3 (tạo danh sách chuẩn, thêm, gửi tài liệu cho khách, duyệt / cần làm lại có lý do, ghi chú nội bộ, tải lên thay khách, mở file bằng link 5 phút) + trang Admin **Danh mục giấy tờ**. Migration 027 (3 bảng, mỗi lần tải = 1 phiên bản mới, bucket 10 MB + 3 loại file, khách chỉ thêm được file vào giấy tờ đang mở của chính mình, không sửa/xoá được). Việc để sau: email báo khi có giấy tờ mới (lát D), dọn file mồ côi, xem trước trong trang.
```

and in the 📌 list, after the slice A to-do line, add:

```markdown
- [ ] **Portal EB-3 lát B (Giấy tờ):** (1) áp migration 027 TRƯỚC khi merge/deploy; (2) Internal App → hồ sơ EB-3 thử → "Generate standard checklist" → phải thấy hộ chiếu/khai sinh/... cho từng người; (3) trên điện thoại, đăng nhập khách thử → Giấy tờ → tải 1 ảnh chụp hộ chiếu → Internal App thấy file, bấm "Action required" + lý do → portal thấy lý do, tải bản mới → bản cũ vẫn còn; (4) Internal App "Send document to client" 1 file PDF → khách tải về được; (5) Admin → Document categories: đổi tên 1 danh mục → portal hiện tên mới.
```

Commit:

```bash
git add docs/ROADMAP.md
git commit -m "docs(roadmap): EB-3 portal slice B code complete, owner to-dos

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 4: Rollout (controller, owner approval for each outward step)** — Task 6 (apply 027 + verify), then fast-forward `main` to the branch and push (both apps deploy on Vercel), `git pull --ff-only` the root folder if it is clean and on `main`, update the ROADMAP line to "XONG", and update memory `portal-redesign-db-sync-internal-app` (slice B shipped, next migration 028).
