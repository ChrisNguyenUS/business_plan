# Client Portal Slice F3 — Documents per Service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff (admins) can ask a client for documents on a service (job) and send finished documents to the client; the client uploads, adds their own documents and downloads Manna's files from the service page in the portal.

**Architecture:** Migration 033 adds two admin-only tables (`job_document_requests`, `job_document_files`), narrows the 019 staff storage policies so `jobs/…` objects need an admin, and adds client storage policies plus four SECURITY DEFINER `portal_*` RPCs modelled on 027. The internal app gets job document modules (`lib/jobs/documents*.ts`, `actions/job-documents.ts`, `components/jobs/JobDocuments.tsx`) that mirror the EB-3 ones without people/categories/checklists, and a "N new documents" chip on job lists. The website gets `lib/portal/job-documents.ts` and a `JobDocuments` section on the service page that reuses the EB-3 status badge, file actions and upload dialog (now taking an upload target of kind `'eb3' | 'job'`), plus a "N documents to submit" pill fed by a provider count.

**Tech Stack:** Postgres/Supabase (RLS, Storage), Next.js 16 internal_app (Jest + Testing Library), Next.js 16 website (Vitest + Testing Library, jsdom per file).

**Spec:** `docs/superpowers/specs/2026-12-07-client-portal-slice-f3-service-documents-design.md`

## Global Constraints

- Migration file: `apps/internal_app/supabase/migrations/033_job_documents.sql`, one transaction (`BEGIN;` … `COMMIT;`), first line `-- 033_job_documents.sql`.
- Staff access to both new tables is admin-only: every policy is `(SELECT public.is_admin())`. `authenticated` is not staff.
- New tables: `REVOKE ALL ON TABLE … FROM anon, PUBLIC, authenticated;` then `GRANT SELECT, INSERT, UPDATE, DELETE` (requests) / `GRANT SELECT, INSERT, DELETE` (files) `TO authenticated`.
- Every new function: `SET search_path = ''`. Client RPCs and storage helpers: `SECURITY DEFINER`, `REVOKE ALL ON FUNCTION … FROM PUBLIC, anon;` `GRANT EXECUTE … TO authenticated;`. Trigger functions: `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated;`.
- No client payload ever contains `internal_note`, `created_by`, `uploaded_by`, job `notes` or `fee`.
- The EB-3 document tables, functions and the 027 client storage policies are not changed. The EB-3 Documents page behaves exactly as today.
- Storage paths: `jobs/<job id>/<request id>/<file uuid>.(pdf|jpg|png)`; EB-3 stays `eb3/…`. Bucket `documents`, 10 MB, PDF/JPG/PNG.
- Client errors: unknown/foreign job → `42501 'Unknown service.'`; closed request → `42501 'This document is not open for upload.'`; `22023 'Wrong file path.'`; `22023 'The file was not uploaded.'`; `22023 'Too many added documents on this service.'` (max 50 client-added per job).
- Open statuses (client may upload): `required`, `uploaded`, `under_review`, `action_required`. "Due" for the client = `to_client` with status `required` or `action_required`. Staff "new" = status `uploaded`.
- Portal copy EN + VI. VI title shown when locale is `vi` and `title_vi` is set.
- internal_app lint baseline is 77 problems; do not add new ones. website: a synchronous `setState` inside `useEffect` is a lint error (call setState only inside `.then`/event handlers).
- Commits: atomic, message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never stage `.claude/launch.json`, `handoff-tiktok-kenh-di-tru-2026-11-12.md`, `videos/`, `.superpowers/`.
- Monorepo isolation: internal_app tasks touch only `apps/internal_app/`; website tasks only `apps/website/`.

## Review Focus

1. **A non-admin staff member** opening a job URL or the `documents` bucket must never read or write `jobs/…` objects or job document rows, while their EB-3 `eb3/…` uploads keep working — Task 1 pins the policy text; the role matrix (rollout) proves it.
2. **The client uploads to a request that Manna closed meanwhile** (approved / not needed) — the record RPC must refuse with 42501 and the dialog shows the "record" error, not a success — Task 1 (SQL) and Task 5 (upload maps an RPC error to `record`).
3. **A Manna document with no file yet** (staff created it, upload failed) must not show to the client — Task 1 pins the `EXISTS` filter in `portal_my_job_documents`.
4. **The client added a document then closed the dialog before uploading** — the new request must appear in the list on close (reload), as on EB-3 — Task 6 test.
5. **The jobs list for a job with no document rows** (or before the migration ran) must still render: the chip counts only `uploaded` and treats a missing `documents` embed as zero — Task 4 test.

---

## File Structure

internal_app:
- Create `supabase/migrations/033_job_documents.sql` — tables, triggers, policies, storage, RPCs.
- Create `__tests__/lib/jobs/migration-033.test.ts` — contract test.
- Create `src/lib/jobs/documents.ts` — pure job document rules (types, form parse, path, new count).
- Create `src/lib/jobs/documents-db.ts` — job document reads/writes.
- Modify `src/lib/eb3/document-upload.ts` — optional `pathFor` dep so jobs reuse the uploader.
- Create `src/actions/job-documents.ts` — thin server actions.
- Modify `src/components/eb3/Eb3DocumentReview.tsx` — takes a `save` function (EB-3 caller passes the EB-3 action).
- Modify `src/components/eb3/Eb3Documents.tsx` — pass `save`.
- Create `src/components/jobs/JobDocuments.tsx`, `src/components/jobs/JobDocumentForm.tsx`.
- Modify `src/app/(app)/jobs/[id]/page.tsx` — Documents card between Steps and Messages.
- Modify `src/lib/jobs/types.ts`, `src/lib/jobs/jobs-db.ts`, `src/app/(app)/jobs/page.tsx`, `src/app/(app)/clients/[id]/page.tsx` — "N new documents" chip.

website:
- Modify `src/lib/portal/documents.ts` — export `parseDocFile`; `docTitle`/`canUpload` accept the fields they use.
- Create `src/lib/portal/job-documents.ts` — job document types, parser, loaders, counts.
- Modify `src/lib/portal/document-upload.ts` — shared upload core; `uploadJobDocument`, `addOtherJobDocument`.
- Modify `src/components/portal/documents/UploadDialog.tsx` — `target` prop (`eb3` | `job`).
- Modify `src/components/portal/documents/DocumentCenter.tsx` — pass the EB-3 target.
- Modify `src/components/portal/documents/ReceivedList.tsx` — export `FileActions`.
- Create `src/components/portal/services/JobDocuments.tsx` — the service page section.
- Modify `src/components/portal/services/ServiceDetail.tsx`, `src/app/[locale]/portal/(main)/services/[id]/page.tsx`.
- Modify `src/lib/portal/services-copy.ts` — documents strings.
- Modify `src/components/portal/PortalDataProvider.tsx` — `jobDocsDue`, `reloadJobDocsDue`.
- Modify `src/components/portal/JobCard.tsx`, `services/ServicesList.tsx`, `overview/OtherServices.tsx`, `overview/Overview.tsx`, `PortalView.tsx`, `app/[locale]/portal/(main)/page.tsx`, `app/[locale]/portal/(main)/services/page.tsx` — pill plumbing.

Design rulings carried in this plan:
- **No staff audit lines for job documents** — jobs have no event table (EB-3 writes to `eb3_events`); the spec asks for none.
- **Staff review form** is the EB-3 status select (it offers Approved, Action required, Not applicable — the spec's Approve / Needs changes / Not needed) with the same "Tell the client what to fix." rule, reused through a `save` prop.
- **Portal lists for jobs** are a small `JobDocuments` component (no people, no categories, no tabs); it reuses `DocStatusBadge`, `FileActions` and `UploadDialog` from the EB-3 Document Center. `ToSubmitList`/`ReceivedList` stay EB-3-only because they group by person and category.
- **Record RPC** refuses an object whose stored size or mime differs from what the browser declared (spec "matching size and mime"), then stores the storage values.

---

### Task 1: Migration 033 and its contract test

**Files:**
- Create: `apps/internal_app/supabase/migrations/033_job_documents.sql`
- Test: `apps/internal_app/__tests__/lib/jobs/migration-033.test.ts`

**Interfaces:**
- Produces (SQL, used by Tasks 2–7): tables `public.job_document_requests`, `public.job_document_files`; FK names `job_document_files_uploaded_by_fkey`, `job_document_requests_job_id_fkey`; RPCs `portal_my_job_documents(p_job_id uuid) → jsonb`, `portal_record_job_document_file(p_request_id uuid, p_storage_path text, p_file_name text, p_mime_type text, p_size_bytes integer, p_comment text) → uuid`, `portal_add_other_job_document(p_job_id uuid, p_title text) → uuid`, `portal_job_document_counts() → jsonb [{job_id, due}]`.
- `portal_my_job_documents` payload: `{ job_id, requests: [{ id, direction, source, title_en, title_vi, instructions, due_on, status, review_note, updated_at, files: [{ id, file_name, mime_type, size_bytes, storage_path, uploaded_by_staff, comment, created_at }] }] }`.

- [ ] **Step 1: Write the failing contract test**

```ts
// apps/internal_app/__tests__/lib/jobs/migration-033.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/033_job_documents.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

const RPCS: [string, string][] = [
  ['portal_my_job_documents', 'uuid'],
  ['portal_record_job_document_file', 'uuid, text, text, text, integer, text'],
  ['portal_add_other_job_document', 'uuid, text'],
  ['portal_job_document_counts', ''],
  ['portal_can_upload_job_document', 'text'],
  ['portal_can_read_job_document', 'text'],
]

describe('migration 033 job documents', () => {
  it('is one transaction', () => {
    expect(sql.trimStart().startsWith('-- 033_job_documents.sql')).toBe(true)
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('creates the request table with its rules', () => {
    expect(sql).toContain('CREATE TABLE public.job_document_requests (')
    expect(sql).toContain('job_id            uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE')
    expect(sql).toContain("CHECK (direction IN ('to_client', 'from_manna'))")
    expect(sql).toContain("CHECK (status IN ('required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable'))")
    expect(sql).toContain("CONSTRAINT job_document_requests_manna_shape CHECK (direction = 'to_client' OR source = 'staff')")
    expect(sql).toContain("CREATE INDEX job_document_requests_new_idx ON public.job_document_requests (job_id) WHERE status = 'uploaded';")
  })

  it('keeps job, direction and source fixed and moves client_updated_at only on client-visible fields', () => {
    const body = fnBody('job_document_requests_touch')
    expect(body).toContain('NEW.job_id IS DISTINCT FROM OLD.job_id')
    expect(body).toContain('NEW.direction IS DISTINCT FROM OLD.direction')
    expect(body).toContain('NEW.source IS DISTINCT FROM OLD.source')
    expect(body).toContain("USING ERRCODE = '23514'")
    expect(body).not.toContain('internal_note')
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.job_document_requests_touch() FROM PUBLIC, anon, authenticated;')
  })

  it('stores files only under their own job and request folder, never updated', () => {
    expect(sql).toContain("CHECK (storage_path ~ '^jobs/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg|png)$')")
    expect(fnBody('job_document_files_check')).toContain("NEW.storage_path NOT LIKE 'jobs/' || v_job || '/' || NEW.request_id || '/%'")
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.job_document_files_check() FROM PUBLIC, anon, authenticated;')
    expect(sql).toContain('GRANT SELECT, INSERT, DELETE ON TABLE public.job_document_files TO authenticated;')
  })

  it('locks both tables to admins', () => {
    for (const table of ['job_document_requests', 'job_document_files']) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`)
      expect(sql).toContain(`REVOKE ALL ON TABLE public.${table} FROM anon, PUBLIC, authenticated;`)
    }
    const policies = sql.match(/CREATE POLICY "job_document_[^"]+" ON public\.job_document_\w+[\s\S]*?;/g) ?? []
    expect(policies).toHaveLength(7)
    for (const p of policies) {
      expect(p).toContain('(SELECT public.is_admin())')
      expect(p).not.toContain('is_staff_or_admin')
    }
  })

  it('keeps jobs/ objects admin-only in the staff storage policies and leaves eb3/ to staff', () => {
    for (const name of ['documents bucket staff read', 'documents bucket staff upload', 'documents bucket staff update']) {
      expect(sql).toContain(`DROP POLICY "${name}" ON storage.objects;`)
      const policy = new RegExp(`CREATE POLICY "${name}" ON storage\\.objects[\\s\\S]*?;`).exec(sql)?.[0] ?? ''
      expect(policy).toContain('(SELECT public.is_staff_or_admin())')
      expect(policy).toContain("(name NOT LIKE 'jobs/%' OR (SELECT public.is_admin()))")
    }
    expect(sql).not.toContain('documents bucket admin remove')
    expect(sql).not.toMatch(/DROP POLICY "documents bucket client (upload|read)"/)
    expect(sql).toContain('WITH CHECK (bucket_id = \'documents\' AND public.portal_can_upload_job_document(name))')
    expect(sql).toContain('USING (bucket_id = \'documents\' AND public.portal_can_read_job_document(name))')
  })

  it('hardens every client function', () => {
    for (const [name, args] of RPCS) {
      expect(sql).toMatch(new RegExp(`CREATE FUNCTION public\\.${name}\\([^)]*\\)\\s*RETURNS \\w+\\s*LANGUAGE \\w+(?: STABLE)? SECURITY DEFINER SET search_path = ''`))
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${name}(${args}) FROM PUBLIC, anon;`)
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${name}(${args}) TO authenticated;`)
      expect(fnBody(name)).toContain('c.user_id = auth.uid()')
    }
  })

  it('never returns staff-only fields to the client', () => {
    for (const name of ['portal_my_job_documents', 'portal_job_document_counts']) {
      const body = fnBody(name)
      for (const secret of ['internal_note', 'created_by', 'uploaded_by\'', 'notes', 'fee']) expect(body).not.toContain(secret)
    }
    const read = fnBody('portal_my_job_documents')
    expect(read).toContain("RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';")
    expect(read).toContain("r.direction = 'to_client' OR EXISTS (SELECT 1 FROM public.job_document_files f WHERE f.request_id = r.id)")
    expect(read).toContain("ORDER BY (r.direction = 'from_manna'), r.created_at")
    expect(read).toContain("'updated_at', r.client_updated_at")
  })

  it('records a client file only for an open request, in the right folder, after the object exists', () => {
    const body = fnBody('portal_record_job_document_file')
    expect(body).toContain("r.direction = 'to_client'")
    expect(body).toContain("r.status IN ('required', 'uploaded', 'under_review', 'action_required')")
    expect(body).toContain('FOR UPDATE OF r')
    expect(body).toContain("RAISE EXCEPTION 'This document is not open for upload.' USING ERRCODE = '42501';")
    expect(body).toContain("RAISE EXCEPTION 'Wrong file path.' USING ERRCODE = '22023';")
    expect(body).toContain('o.owner_id = auth.uid()::text')
    expect(body).toContain("RAISE EXCEPTION 'The file was not uploaded.' USING ERRCODE = '22023';")
    expect(body).toContain("UPDATE public.job_document_requests SET status = 'uploaded' WHERE id = p_request_id;")
  })

  it('caps client-added documents at 50 per service', () => {
    const body = fnBody('portal_add_other_job_document')
    expect(body).toContain('>= 50')
    expect(body).toContain("RAISE EXCEPTION 'Too many added documents on this service.' USING ERRCODE = '22023';")
    expect(body).toContain("'to_client', 'client'")
  })

  it('counts due documents per job', () => {
    expect(fnBody('portal_job_document_counts')).toContain("r.status IN ('required', 'action_required')")
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run (from `apps/internal_app`): `npx jest __tests__/lib/jobs/migration-033.test.ts`
Expected: FAIL — `ENOENT … 033_job_documents.sql`.

- [ ] **Step 3: Write the migration**

```sql
-- 033_job_documents.sql
--
-- Client portal, slice F3: documents per service (job).
-- Spec: docs/superpowers/specs/2026-12-07-client-portal-slice-f3-service-documents-design.md
--
--   1. job_document_requests (one row per document) + touch trigger
--   2. job_document_files (one row per uploaded version; never updated)
--   3. documents bucket: staff policies keep jobs/ for admins; client job policies
--   4. client RPCs: portal_my_job_documents, portal_record_job_document_file,
--      portal_add_other_job_document, portal_job_document_counts
--
-- Admin-only for staff, like jobs (010) and job messages (032). Clients reach
-- the data through the RPCs alone; no RPC returns internal_note, created_by
-- or uploaded_by. The EB-3 document tables, functions and the 027 client
-- storage policies are not changed.

BEGIN;

-- ── 1. requests ──────────────────────────────────────────────────────────
CREATE TABLE public.job_document_requests (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id            uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  direction         text NOT NULL CHECK (direction IN ('to_client', 'from_manna')),
  source            text NOT NULL DEFAULT 'staff' CHECK (source IN ('staff', 'client')),
  title_en          text NOT NULL CHECK (char_length(btrim(title_en)) BETWEEN 1 AND 200),
  title_vi          text CHECK (title_vi IS NULL OR char_length(btrim(title_vi)) BETWEEN 1 AND 200),
  instructions      text CHECK (instructions IS NULL OR char_length(instructions) <= 2000),
  due_on            date,
  status            text NOT NULL DEFAULT 'required'
                    CHECK (status IN ('required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable')),
  review_note       text CHECK (review_note IS NULL OR char_length(review_note) <= 2000),
  internal_note     text CHECK (internal_note IS NULL OR char_length(internal_note) <= 2000),
  created_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  client_updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_document_requests_manna_shape CHECK (direction = 'to_client' OR source = 'staff')
);

CREATE INDEX job_document_requests_job_idx ON public.job_document_requests (job_id);
CREATE INDEX job_document_requests_created_by_idx ON public.job_document_requests (created_by);
CREATE INDEX job_document_requests_new_idx ON public.job_document_requests (job_id) WHERE status = 'uploaded';

CREATE FUNCTION public.job_document_requests_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
    NEW.client_updated_at := now();
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.job_id IS DISTINCT FROM OLD.job_id
     OR NEW.direction IS DISTINCT FROM OLD.direction
     OR NEW.source IS DISTINCT FROM OLD.source THEN
    RAISE EXCEPTION 'A document cannot move to another service or change direction.' USING ERRCODE = '23514';
  END IF;
  IF NEW.title_en IS DISTINCT FROM OLD.title_en
     OR NEW.title_vi IS DISTINCT FROM OLD.title_vi
     OR NEW.instructions IS DISTINCT FROM OLD.instructions
     OR NEW.due_on IS DISTINCT FROM OLD.due_on
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.review_note IS DISTINCT FROM OLD.review_note THEN
    NEW.client_updated_at := now();
  ELSE
    NEW.client_updated_at := OLD.client_updated_at;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.job_document_requests_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER job_document_requests_touch
  BEFORE INSERT OR UPDATE ON public.job_document_requests
  FOR EACH ROW EXECUTE FUNCTION public.job_document_requests_touch();

ALTER TABLE public.job_document_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.job_document_requests FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.job_document_requests TO authenticated;

CREATE POLICY "job_document_requests admin read" ON public.job_document_requests
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
CREATE POLICY "job_document_requests admin insert" ON public.job_document_requests
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "job_document_requests admin update" ON public.job_document_requests
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "job_document_requests admin delete" ON public.job_document_requests
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 2. file versions ─────────────────────────────────────────────────────
CREATE TABLE public.job_document_files (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id         uuid NOT NULL REFERENCES public.job_document_requests(id) ON DELETE CASCADE,
  storage_path       text NOT NULL UNIQUE
                     CHECK (storage_path ~ '^jobs/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'),
  file_name          text NOT NULL CHECK (char_length(btrim(file_name)) BETWEEN 1 AND 200),
  mime_type          text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes         integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  uploaded_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  uploaded_by_staff  boolean NOT NULL,
  comment            text CHECK (comment IS NULL OR char_length(comment) <= 1000),
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX job_document_files_request_idx ON public.job_document_files (request_id, created_at DESC);
CREATE INDEX job_document_files_uploaded_by_idx ON public.job_document_files (uploaded_by);

-- A file must sit in its own request's folder: jobs/<job>/<request>/...
CREATE FUNCTION public.job_document_files_check()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_job uuid;
BEGIN
  SELECT r.job_id INTO v_job FROM public.job_document_requests r WHERE r.id = NEW.request_id;
  IF v_job IS NULL OR NEW.storage_path NOT LIKE 'jobs/' || v_job || '/' || NEW.request_id || '/%' THEN
    RAISE EXCEPTION 'The file path does not match its document.' USING ERRCODE = '23514';
  END IF;
  NEW.uploaded_by := coalesce(NEW.uploaded_by, auth.uid());
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.job_document_files_check() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER job_document_files_check
  BEFORE INSERT ON public.job_document_files
  FOR EACH ROW EXECUTE FUNCTION public.job_document_files_check();

ALTER TABLE public.job_document_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.job_document_files FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.job_document_files TO authenticated;

CREATE POLICY "job_document_files admin read" ON public.job_document_files
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
CREATE POLICY "job_document_files admin insert" ON public.job_document_files
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "job_document_files admin delete" ON public.job_document_files
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 3. storage ───────────────────────────────────────────────────────────
-- The 019 staff policies, re-created with the same names: a jobs/ object needs
-- an admin; eb3/ objects keep staff access. The 019 admin delete policy stays as is.
DROP POLICY "documents bucket staff read" ON storage.objects;
CREATE POLICY "documents bucket staff read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND (SELECT public.is_staff_or_admin())
         AND (name NOT LIKE 'jobs/%' OR (SELECT public.is_admin())));

DROP POLICY "documents bucket staff upload" ON storage.objects;
CREATE POLICY "documents bucket staff upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND (SELECT public.is_staff_or_admin())
              AND (name NOT LIKE 'jobs/%' OR (SELECT public.is_admin())));

DROP POLICY "documents bucket staff update" ON storage.objects;
CREATE POLICY "documents bucket staff update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'documents' AND (SELECT public.is_staff_or_admin())
         AND (name NOT LIKE 'jobs/%' OR (SELECT public.is_admin())))
  WITH CHECK (bucket_id = 'documents' AND (SELECT public.is_staff_or_admin())
              AND (name NOT LIKE 'jobs/%' OR (SELECT public.is_admin())));

-- The caller's own job, an open to_client request, and a well-formed name.
-- Compared as text so a malformed name can never raise a cast error.
CREATE FUNCTION public.portal_can_upload_job_document(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT object_name ~ '^jobs/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'
     AND EXISTS (
       SELECT 1
         FROM public.job_document_requests r
         JOIN public.jobs j ON j.id = r.job_id
         JOIN public.clients c ON c.id = j.client_id
        WHERE c.user_id = auth.uid()
          AND r.direction = 'to_client'
          AND r.status IN ('required', 'uploaded', 'under_review', 'action_required')
          AND j.id::text = split_part(object_name, '/', 2)
          AND r.id::text = split_part(object_name, '/', 3)
     );
$$;
REVOKE ALL ON FUNCTION public.portal_can_upload_job_document(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_can_upload_job_document(text) TO authenticated;

-- A recorded file version (either direction) on one of the caller's own jobs.
CREATE FUNCTION public.portal_can_read_job_document(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.job_document_files f
      JOIN public.job_document_requests r ON r.id = f.request_id
      JOIN public.jobs j ON j.id = r.job_id
      JOIN public.clients c ON c.id = j.client_id
     WHERE f.storage_path = object_name
       AND c.user_id = auth.uid()
  );
$$;
REVOKE ALL ON FUNCTION public.portal_can_read_job_document(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_can_read_job_document(text) TO authenticated;

CREATE POLICY "documents bucket client upload job" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND public.portal_can_upload_job_document(name));
CREATE POLICY "documents bucket client read job" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND public.portal_can_read_job_document(name));

-- ── 4. client RPCs ───────────────────────────────────────────────────────
-- Requests the client owes first, then Manna's documents that have a file.
CREATE FUNCTION public.portal_my_job_documents(p_job_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.jobs j JOIN public.clients c ON c.id = j.client_id
     WHERE j.id = p_job_id AND c.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'job_id', p_job_id,
    'requests', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', r.id,
               'direction', r.direction,
               'source', r.source,
               'title_en', r.title_en,
               'title_vi', r.title_vi,
               'instructions', r.instructions,
               'due_on', r.due_on,
               'status', r.status,
               'review_note', r.review_note,
               'updated_at', r.client_updated_at,
               'files', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'id', f.id,
                          'file_name', f.file_name,
                          'mime_type', f.mime_type,
                          'size_bytes', f.size_bytes,
                          'storage_path', f.storage_path,
                          'uploaded_by_staff', f.uploaded_by_staff,
                          'comment', f.comment,
                          'created_at', f.created_at)
                        ORDER BY f.created_at DESC)
                   FROM public.job_document_files f
                  WHERE f.request_id = r.id), '[]'::jsonb))
             ORDER BY (r.direction = 'from_manna'), r.created_at)
        FROM public.job_document_requests r
       WHERE r.job_id = p_job_id
         AND (r.direction = 'to_client' OR EXISTS (SELECT 1 FROM public.job_document_files f WHERE f.request_id = r.id))
    ), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.portal_my_job_documents(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_job_documents(uuid) TO authenticated;

-- Called by the browser right after it uploaded the object itself.
CREATE FUNCTION public.portal_record_job_document_file(
  p_request_id uuid, p_storage_path text, p_file_name text, p_mime_type text, p_size_bytes integer, p_comment text
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_job  uuid;
  v_meta jsonb;
  v_id   uuid;
BEGIN
  SELECT r.job_id INTO v_job
    FROM public.job_document_requests r
    JOIN public.jobs j ON j.id = r.job_id
    JOIN public.clients c ON c.id = j.client_id
   WHERE r.id = p_request_id
     AND c.user_id = auth.uid()
     AND r.direction = 'to_client'
     AND r.status IN ('required', 'uploaded', 'under_review', 'action_required')
     FOR UPDATE OF r;
  IF v_job IS NULL THEN
    RAISE EXCEPTION 'This document is not open for upload.' USING ERRCODE = '42501';
  END IF;
  IF p_storage_path IS NULL OR p_storage_path NOT LIKE 'jobs/' || v_job || '/' || p_request_id || '/%' THEN
    RAISE EXCEPTION 'Wrong file path.' USING ERRCODE = '22023';
  END IF;

  SELECT o.metadata INTO v_meta
    FROM storage.objects o
   WHERE o.bucket_id = 'documents'
     AND o.name = p_storage_path
     AND o.owner_id = auth.uid()::text;
  IF NOT FOUND
     OR (v_meta->>'size' IS NOT NULL AND (v_meta->>'size')::bigint <> p_size_bytes)
     OR (v_meta->>'mimetype' IS NOT NULL AND v_meta->>'mimetype' <> p_mime_type) THEN
    RAISE EXCEPTION 'The file was not uploaded.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.job_document_files (request_id, storage_path, file_name, mime_type, size_bytes, uploaded_by, uploaded_by_staff, comment)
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

  UPDATE public.job_document_requests SET status = 'uploaded' WHERE id = p_request_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_record_job_document_file(uuid, text, text, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_record_job_document_file(uuid, text, text, text, integer, text) TO authenticated;

-- A document the client adds themself ("Add another document"); any job status.
CREATE FUNCTION public.portal_add_other_job_document(p_job_id uuid, p_title text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_title text := btrim(coalesce(p_title, ''));
  v_id    uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.jobs j JOIN public.clients c ON c.id = j.client_id
     WHERE j.id = p_job_id AND c.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_title) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Name the document (1 to 200 characters).' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.job_document_requests r
       WHERE r.job_id = p_job_id AND r.source = 'client') >= 50 THEN
    RAISE EXCEPTION 'Too many added documents on this service.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.job_document_requests (job_id, direction, source, title_en, title_vi, created_by)
  VALUES (p_job_id, 'to_client', 'client', v_title, v_title, auth.uid())
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_add_other_job_document(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_add_other_job_document(uuid, text) TO authenticated;

-- Documents the client still has to submit, per job (newest job first).
CREATE FUNCTION public.portal_job_document_counts()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'job_id', j.id,
           'due', (SELECT count(*) FROM public.job_document_requests r
                    WHERE r.job_id = j.id AND r.direction = 'to_client'
                      AND r.status IN ('required', 'action_required')))
         ORDER BY j.created_at DESC), '[]'::jsonb)
    FROM public.jobs j
    JOIN public.clients c ON c.id = j.client_id
   WHERE c.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.portal_job_document_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_job_document_counts() TO authenticated;

COMMIT;
```

- [ ] **Step 4: Run the test to see it pass**

Run: `npx jest __tests__/lib/jobs/migration-033.test.ts`
Expected: PASS (11 tests). If the "staff-only fields" check trips on a word inside a longer identifier, fix the SQL, not the test.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/033_job_documents.sql apps/internal_app/__tests__/lib/jobs/migration-033.test.ts
git commit -m "feat(db): migration 033 job documents (admin-only tables, client RPCs, storage)"
```

---

### Task 2: Staff job document rules and data layer

**Files:**
- Create: `apps/internal_app/src/lib/jobs/documents.ts`
- Create: `apps/internal_app/src/lib/jobs/documents-db.ts`
- Modify: `apps/internal_app/src/lib/eb3/document-upload.ts`
- Test: `apps/internal_app/__tests__/lib/jobs/documents.test.ts`, `apps/internal_app/__tests__/lib/jobs/documents-db.test.ts`, `apps/internal_app/__tests__/lib/eb3/document-upload.test.ts` (add one test)

**Interfaces:**
- Consumes: Task 1 tables. From `@/lib/eb3/documents`: `DocumentStatus`, `DocumentDirection`, `DocumentFile`, `FileMime`, `FILE_EXTENSIONS`, `ReviewInput`. From `@/lib/eb3/documents-db`: `signedFileUrl`, `StorageDb`, `StaffFile`.
- Produces:
  - `JobDocumentRequest` `{ id, job_id, direction, source, title_en, title_vi, instructions, due_on, status, review_note, internal_note, created_at, files: DocumentFile[] }`
  - `JobDocumentInput` `{ titleEn: string; titleVi: string | null; dueOn: string | null; instructions: string | null }`
  - `parseJobDocument(form: FieldReader): Result<JobDocumentInput>`
  - `jobStoragePath(jobId, requestId, fileId, mime): string` → `jobs/<job>/<request>/<file>.<ext>`
  - `newDocumentCount(rows: { status: string }[] | null | undefined): number`
  - `listJobDocuments(db, jobId): Promise<JobDocumentRequest[]>`
  - `insertJobDocument(db, jobId, input, direction): Promise<Result<{ id: string }>>`
  - `updateJobDocument(db, jobId, requestId, input): Promise<Result<null>>`
  - `reviewJobDocument(db, jobId, requestId, input: ReviewInput): Promise<Result<null>>`
  - `deleteJobDocument(db, jobId, requestId): Promise<Result<null>>`
  - `recordJobStaffFile(db, jobId, requestId, file: StaffFile): Promise<Result<null>>`
  - `StaffUploadDeps.pathFor?: (ownerId, requestId, fileId, mime) => string` (default EB-3 `storagePath`)

- [ ] **Step 1: Write the failing tests for the pure rules**

```ts
// apps/internal_app/__tests__/lib/jobs/documents.test.ts
import { jobStoragePath, newDocumentCount, parseJobDocument } from '@/lib/jobs/documents'

const form = (fields: Record<string, string>) => ({ get: (k: string) => fields[k] ?? null })

describe('parseJobDocument', () => {
  it('trims and keeps optional fields empty as null', () => {
    expect(parseJobDocument(form({ title_en: '  EIN letter ', title_vi: '', due_on: '', instructions: '  ' }))).toEqual({
      ok: true,
      value: { titleEn: 'EIN letter', titleVi: null, dueOn: null, instructions: null },
    })
    expect(parseJobDocument(form({ title_en: 'ID', title_vi: 'Giấy tờ', due_on: '2026-12-20', instructions: 'Both sides' }))).toEqual({
      ok: true,
      value: { titleEn: 'ID', titleVi: 'Giấy tờ', dueOn: '2026-12-20', instructions: 'Both sides' },
    })
  })

  it('refuses a missing name, long text and a fake date', () => {
    expect(parseJobDocument(form({ title_en: ' ' }))).toEqual({ ok: false, error: 'Document name is required.' })
    expect(parseJobDocument(form({ title_en: 'x'.repeat(201) }))).toEqual({ ok: false, error: 'Document name is too long (at most 200 characters).' })
    expect(parseJobDocument(form({ title_en: 'a', title_vi: 'x'.repeat(201) }))).toEqual({ ok: false, error: 'Vietnamese name is too long (at most 200 characters).' })
    expect(parseJobDocument(form({ title_en: 'a', instructions: 'x'.repeat(2001) }))).toEqual({ ok: false, error: 'Instructions are too long (at most 2000 characters).' })
    expect(parseJobDocument(form({ title_en: 'a', due_on: '2026-02-30' }))).toEqual({ ok: false, error: 'Due date must be a real date.' })
  })
})

describe('jobStoragePath and newDocumentCount', () => {
  it('builds an id-only path under jobs/', () => {
    expect(jobStoragePath('j', 'r', 'f', 'image/png')).toBe('jobs/j/r/f.png')
  })

  it('counts only uploaded documents and accepts a missing embed', () => {
    expect(newDocumentCount([{ status: 'uploaded' }, { status: 'approved' }, { status: 'uploaded' }])).toBe(2)
    expect(newDocumentCount(undefined)).toBe(0)
    expect(newDocumentCount(null)).toBe(0)
  })
})
```

(`parseDeadline` already rejects `2026-02-30`; check `src/lib/jobs/validation.ts` if this test disagrees, and use a date it rejects.)

- [ ] **Step 2: Run to see it fail**

Run: `npx jest __tests__/lib/jobs/documents.test.ts`
Expected: FAIL — cannot find module `@/lib/jobs/documents`.

- [ ] **Step 3: Write `src/lib/jobs/documents.ts`**

```ts
import type { Result } from '@/lib/jobs/types'
import { parseDeadline, type FieldReader } from '@/lib/jobs/validation'
import { FILE_EXTENSIONS, type DocumentDirection, type DocumentFile, type DocumentStatus, type FileMime } from '@/lib/eb3/documents'

// Pure rules for job (service) documents (migration 033). No database access here.
// Statuses, file checks and the review form are shared with EB-3 (src/lib/eb3/documents.ts).

export interface JobDocumentRequest {
  id: string
  job_id: string
  direction: DocumentDirection
  source: 'staff' | 'client'
  title_en: string
  title_vi: string | null
  instructions: string | null
  due_on: string | null
  status: DocumentStatus
  review_note: string | null
  internal_note: string | null
  created_at: string
  /** Newest first: files[0] is the current version. */
  files: DocumentFile[]
}

export interface JobDocumentInput {
  titleEn: string
  titleVi: string | null
  dueOn: string | null
  instructions: string | null
}

const MAX_TITLE = 200
const MAX_TEXT = 2000
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const text = (form: FieldReader, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

export function parseJobDocument(form: FieldReader): Result<JobDocumentInput> {
  const titleEn = text(form, 'title_en').trim()
  if (titleEn === '') return fail('Document name is required.')
  if (titleEn.length > MAX_TITLE) return fail(`Document name is too long (at most ${MAX_TITLE} characters).`)
  const titleVi = text(form, 'title_vi').trim()
  if (titleVi.length > MAX_TITLE) return fail(`Vietnamese name is too long (at most ${MAX_TITLE} characters).`)
  const due = parseDeadline(text(form, 'due_on'))
  if (!due.ok) return fail('Due date must be a real date.')
  const instructions = text(form, 'instructions').trim()
  if (instructions.length > MAX_TEXT) return fail(`Instructions are too long (at most ${MAX_TEXT} characters).`)
  return {
    ok: true,
    value: {
      titleEn,
      titleVi: titleVi === '' ? null : titleVi,
      dueOn: due.value,
      instructions: instructions === '' ? null : instructions,
    },
  }
}

/** jobs/<job>/<request>/<file id>.<ext> — never the uploader's own file name. */
export function jobStoragePath(jobId: string, requestId: string, fileId: string, mime: FileMime): string {
  return `jobs/${jobId}/${requestId}/${fileId}.${FILE_EXTENSIONS[mime]}`
}

/** Documents the client uploaded that staff have not reviewed yet. */
export function newDocumentCount(rows: { status: string }[] | null | undefined): number {
  return (rows ?? []).filter((r) => r.status === 'uploaded').length
}
```

- [ ] **Step 4: Run to see it pass**

Run: `npx jest __tests__/lib/jobs/documents.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing data-layer tests**

```ts
// apps/internal_app/__tests__/lib/jobs/documents-db.test.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  deleteJobDocument,
  insertJobDocument,
  listJobDocuments,
  recordJobStaffFile,
  reviewJobDocument,
  updateJobDocument,
} from '@/lib/jobs/documents-db'
import { fakeSupabase, has, type Op, type Reply } from '../deletion/fake-supabase'

const JOB = '11111111-1111-4111-8111-111111111111'
const REQ = '44444444-4444-4444-8444-444444444444'
const FILE = '55555555-5555-4555-8555-555555555555'
const input = { titleEn: 'EIN letter', titleVi: 'Thư EIN', dueOn: '2026-12-20', instructions: 'PDF please' }
const db = (reply: (op: Op) => Reply) => fakeSupabase(reply)
const write = (ops: Op[], action: Op['action']) => ops.find((o) => o.table === 'job_document_requests' && o.action === action)

describe('listJobDocuments', () => {
  it('reads one job, oldest request first, newest file first', async () => {
    const { client, ops } = db(() => ({
      data: [{
        id: REQ, job_id: JOB, direction: 'to_client', source: 'client', title_en: 'Lease', title_vi: null, instructions: null, due_on: null,
        status: 'uploaded', review_note: null, internal_note: 'x', created_at: '2026-12-07T00:00:00Z',
        files: [
          { id: 'f1', storage_path: 'p1', file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 10, uploaded_by_staff: false, comment: null, created_at: '2026-12-07T01:00:00Z', uploader: { full_name: 'Minh' } },
          { id: 'f2', storage_path: 'p2', file_name: 'b.pdf', mime_type: 'application/pdf', size_bytes: 20, uploaded_by_staff: false, comment: 'v2', created_at: '2026-12-07T02:00:00Z', uploader: null },
        ],
      }],
    }))
    const [doc] = await listJobDocuments(client, JOB)
    expect(ops[0].table).toBe('job_document_requests')
    expect(has(ops[0], 'eq', 'job_id', JOB)).toBe(true)
    expect(String(ops[0].calls.find((c) => c[0] === 'select')?.[1])).toContain('uploader:profiles!job_document_files_uploaded_by_fkey(full_name)')
    expect(doc.files.map((f) => f.id)).toEqual(['f2', 'f1'])
    expect(doc.files[1].uploader_name).toBe('Minh')
    expect(doc.source).toBe('client')
  })

  it('throws on a read error', async () => {
    const { client } = db(() => ({ error: { message: 'boom' } }))
    await expect(listJobDocuments(client, JOB)).rejects.toEqual({ message: 'boom' })
  })
})

describe('insertJobDocument', () => {
  it('asks the client: status required with the due date', async () => {
    const { client, ops } = db(() => ({ data: { id: REQ } }))
    expect(await insertJobDocument(client, JOB, input, 'to_client')).toEqual({ ok: true, value: { id: REQ } })
    expect(write(ops, 'insert')?.payload).toEqual({
      job_id: JOB, direction: 'to_client', source: 'staff', title_en: 'EIN letter', title_vi: 'Thư EIN',
      due_on: '2026-12-20', instructions: 'PDF please', status: 'required',
    })
  })

  it('a Manna document is approved and never due', async () => {
    const { client, ops } = db(() => ({ data: { id: REQ } }))
    await insertJobDocument(client, JOB, input, 'from_manna')
    expect(write(ops, 'insert')?.payload).toMatchObject({ direction: 'from_manna', due_on: null, status: 'approved' })
  })
})

describe('updateJobDocument and reviewJobDocument', () => {
  it('edits names, instructions and due date (none for Manna documents) on this job only', async () => {
    const { client, ops } = db((op) => (op.action === 'select' && op.table === 'job_document_requests' && !op.payload ? { data: { direction: 'from_manna' } } : { data: { id: REQ } }))
    expect(await updateJobDocument(client, JOB, REQ, input)).toEqual({ ok: true, value: null })
    const update = write(ops, 'update')
    expect(update?.payload).toEqual({ title_en: 'EIN letter', title_vi: 'Thư EIN', due_on: null, instructions: 'PDF please' })
    expect(has(update!, 'eq', 'id', REQ) && has(update!, 'eq', 'job_id', JOB)).toBe(true)
  })

  it('reports an unknown document', async () => {
    const { client } = db(() => ({ data: null }))
    expect(await updateJobDocument(client, JOB, REQ, input)).toEqual({ ok: false, error: 'Unknown document.' })
    expect(await reviewJobDocument(client, JOB, REQ, { status: 'approved', reviewNote: null, internalNote: null })).toEqual({ ok: false, error: 'Unknown document.' })
  })

  it('saves the review on this job', async () => {
    const { client, ops } = db(() => ({ data: { id: REQ } }))
    expect(await reviewJobDocument(client, JOB, REQ, { status: 'action_required', reviewNote: 'Blurry', internalNote: 'call' })).toEqual({ ok: true, value: null })
    const update = write(ops, 'update')
    expect(update?.payload).toEqual({ status: 'action_required', review_note: 'Blurry', internal_note: 'call' })
    expect(has(update!, 'eq', 'job_id', JOB)).toBe(true)
  })
})

describe('deleteJobDocument', () => {
  it('deletes a document without files', async () => {
    const { client, ops } = db((op) => (op.action === 'delete' ? { data: [{ id: REQ }] } : { data: { id: REQ, files: [] } }))
    expect(await deleteJobDocument(client, JOB, REQ)).toEqual({ ok: true, value: null })
    expect(has(write(ops, 'delete')!, 'eq', 'job_id', JOB)).toBe(true)
  })

  it('refuses a document that has files', async () => {
    const { client, ops } = db(() => ({ data: { id: REQ, files: [{ id: 'f1' }] } }))
    expect(await deleteJobDocument(client, JOB, REQ)).toEqual({ ok: false, error: 'A document with files cannot be deleted.' })
    expect(write(ops, 'delete')).toBeUndefined()
  })
})

describe('recordJobStaffFile', () => {
  const file = { fileId: FILE, mimeType: 'application/pdf' as const, fileName: ' Cert.pdf ', sizeBytes: 99 }

  it('records a Manna file under the job path and marks the document approved', async () => {
    const { client, ops } = db((op) => (op.action === 'select' ? { data: { job_id: JOB, direction: 'from_manna', status: 'required' } } : {}))
    expect(await recordJobStaffFile(client as unknown as SupabaseClient, JOB, REQ, file)).toEqual({ ok: true, value: null })
    expect(ops.find((o) => o.table === 'job_document_files')?.payload).toEqual({
      request_id: REQ, storage_path: `jobs/${JOB}/${REQ}/${FILE}.pdf`, file_name: 'Cert.pdf', mime_type: 'application/pdf', size_bytes: 99, uploaded_by_staff: true,
    })
    expect(write(ops, 'update')?.payload).toEqual({ status: 'approved' })
  })

  it('a staff upload on an open client request moves it to uploaded; a reviewed one keeps its status', async () => {
    const open = db((op) => (op.action === 'select' ? { data: { job_id: JOB, direction: 'to_client', status: 'action_required' } } : {}))
    await recordJobStaffFile(open.client as unknown as SupabaseClient, JOB, REQ, file)
    expect(write(open.ops, 'update')?.payload).toEqual({ status: 'uploaded' })
    const done = db((op) => (op.action === 'select' ? { data: { job_id: JOB, direction: 'to_client', status: 'approved' } } : {}))
    await recordJobStaffFile(done.client as unknown as SupabaseClient, JOB, REQ, file)
    expect(write(done.ops, 'update')).toBeUndefined()
  })

  it('refuses a document of another job', async () => {
    const { client } = db(() => ({ data: { job_id: 'other', direction: 'to_client', status: 'required' } }))
    expect(await recordJobStaffFile(client as unknown as SupabaseClient, JOB, REQ, file)).toEqual({ ok: false, error: 'Unknown document.' })
  })
})
```

Check `__tests__/lib/deletion/fake-supabase.ts` for the exact `has()` signature and how a chain without `maybeSingle` resolves; adapt the reply functions (not the assertions) if the fake distinguishes calls differently.

- [ ] **Step 6: Run to see them fail**

Run: `npx jest __tests__/lib/jobs/documents-db.test.ts`
Expected: FAIL — cannot find module `@/lib/jobs/documents-db`.

- [ ] **Step 7: Write `src/lib/jobs/documents-db.ts`**

```ts
import type { Result } from '@/lib/jobs/types'
import type { Db, StaffFile } from '@/lib/eb3/documents-db'
import type { DocumentDirection, DocumentFile, FileMime, ReviewInput } from '@/lib/eb3/documents'
import { jobStoragePath, type JobDocumentInput, type JobDocumentRequest } from './documents'

// All job document reads and writes. Access is decided by RLS (migration 033): admins only.
// Every write is scoped to its job id as well as its request id.

type Raw = Record<string, unknown>

const REQUEST_COLUMNS =
  'id, job_id, direction, source, title_en, title_vi, instructions, due_on, status, review_note, internal_note, created_at'
const FILE_EMBED =
  'files:job_document_files(id, storage_path, file_name, mime_type, size_bytes, uploaded_by_staff, comment, created_at, ' +
  'uploader:profiles!job_document_files_uploaded_by_fkey(full_name))'
const OPEN_FOR_STAFF_UPLOAD = new Set(['required', 'action_required'])

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const done = { ok: true as const, value: null }
const UNKNOWN = fail('Unknown document.')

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

function toRequest(raw: Raw): JobDocumentRequest {
  return {
    id: raw.id as string,
    job_id: raw.job_id as string,
    direction: raw.direction as DocumentDirection,
    source: raw.source as 'staff' | 'client',
    title_en: raw.title_en as string,
    title_vi: (raw.title_vi as string | null) ?? null,
    instructions: (raw.instructions as string | null) ?? null,
    due_on: (raw.due_on as string | null) ?? null,
    status: raw.status as JobDocumentRequest['status'],
    review_note: (raw.review_note as string | null) ?? null,
    internal_note: (raw.internal_note as string | null) ?? null,
    created_at: raw.created_at as string,
    files: ((raw.files as Raw[] | null) ?? []).map(toFile).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  }
}

export async function listJobDocuments(db: Db, jobId: string): Promise<JobDocumentRequest[]> {
  const { data, error } = await db
    .from('job_document_requests')
    .select(`${REQUEST_COLUMNS}, ${FILE_EMBED}`)
    .eq('job_id', jobId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return ((data as unknown as Raw[] | null) ?? []).map(toRequest)
}

export async function insertJobDocument(
  db: Db,
  jobId: string,
  input: JobDocumentInput,
  direction: DocumentDirection
): Promise<Result<{ id: string }>> {
  const toClient = direction === 'to_client'
  const { data, error } = await db
    .from('job_document_requests')
    .insert({
      job_id: jobId,
      direction,
      source: 'staff',
      title_en: input.titleEn,
      title_vi: input.titleVi,
      due_on: toClient ? input.dueOn : null,
      instructions: input.instructions,
      status: toClient ? 'required' : 'approved',
    })
    .select('id')
    .single()
  if (error) return fail(error.message)
  return { ok: true, value: { id: (data as { id: string }).id } }
}

export async function updateJobDocument(db: Db, jobId: string, requestId: string, input: JobDocumentInput): Promise<Result<null>> {
  const current = await db.from('job_document_requests').select('direction').eq('id', requestId).eq('job_id', jobId).maybeSingle()
  if (current.error) return fail(current.error.message)
  if (!current.data) return UNKNOWN
  // A document sent by Manna is never something the client owes, so it has no due date.
  const fromManna = (current.data as { direction: string }).direction === 'from_manna'
  const { data, error } = await db
    .from('job_document_requests')
    .update({ title_en: input.titleEn, title_vi: input.titleVi, due_on: fromManna ? null : input.dueOn, instructions: input.instructions })
    .eq('id', requestId)
    .eq('job_id', jobId)
    .select('id')
    .maybeSingle()
  if (error) return fail(error.message)
  return data ? done : UNKNOWN
}

export async function reviewJobDocument(db: Db, jobId: string, requestId: string, input: ReviewInput): Promise<Result<null>> {
  const { data, error } = await db
    .from('job_document_requests')
    .update({ status: input.status, review_note: input.reviewNote, internal_note: input.internalNote })
    .eq('id', requestId)
    .eq('job_id', jobId)
    .select('id')
    .maybeSingle()
  if (error) return fail(error.message)
  return data ? done : UNKNOWN
}

/** Only a document with no files may be deleted (spec F3 §3). */
export async function deleteJobDocument(db: Db, jobId: string, requestId: string): Promise<Result<null>> {
  const { data, error } = await db
    .from('job_document_requests')
    .select('id, files:job_document_files(id)')
    .eq('id', requestId)
    .eq('job_id', jobId)
    .maybeSingle()
  if (error) return fail(error.message)
  if (!data) return UNKNOWN
  if (((data as { files: unknown[] | null }).files ?? []).length > 0) return fail('A document with files cannot be deleted.')
  const { data: deleted, error: deleteError } = await db.from('job_document_requests').delete().eq('id', requestId).eq('job_id', jobId).select('id')
  if (deleteError) return fail(deleteError.message)
  return deleted && (deleted as unknown[]).length > 0 ? done : UNKNOWN
}

/** The browser already uploaded the object; record it as a new version. */
export async function recordJobStaffFile(db: Db, jobId: string, requestId: string, file: StaffFile): Promise<Result<null>> {
  const { data, error } = await db.from('job_document_requests').select('job_id, direction, status').eq('id', requestId).maybeSingle()
  if (error) return fail(error.message)
  const request = data as { job_id: string; direction: DocumentDirection; status: string } | null
  if (!request || request.job_id !== jobId) return UNKNOWN

  const { error: insertError } = await db.from('job_document_files').insert({
    request_id: requestId,
    storage_path: jobStoragePath(jobId, requestId, file.fileId, file.mimeType),
    file_name: file.fileName.trim().slice(0, 200) || 'document',
    mime_type: file.mimeType,
    size_bytes: file.sizeBytes,
    uploaded_by_staff: true,
  })
  if (insertError) return fail(insertError.message)

  const next =
    request.direction === 'from_manna' ? (request.status === 'approved' ? null : 'approved')
    : OPEN_FOR_STAFF_UPLOAD.has(request.status) ? 'uploaded'
    : null
  if (next) {
    const { error: statusError } = await db.from('job_document_requests').update({ status: next }).eq('id', requestId)
    if (statusError) return fail(statusError.message)
  }
  return done
}
```

`Db` and `StaffFile` are already exported from `src/lib/eb3/documents-db.ts` (`export type Db = Pick<SupabaseClient, 'from'>`, `export interface StaffFile`). Signed URLs reuse `signedFileUrl` from that file (Task 3).

- [ ] **Step 8: Add the `pathFor` option to the shared staff uploader**

Add this test to the end of `apps/internal_app/__tests__/lib/eb3/document-upload.test.ts`:

```ts
it('uploads to the path the caller builds (job documents)', async () => {
  const d = deps()
  const file = new File(['x'], 'cert.png', { type: 'image/png' })
  const pathFor = (owner: string, request: string, fileId: string) => `jobs/${owner}/${request}/${fileId}.png`
  expect(await uploadStaffFile({ ...d.deps, pathFor }, CASE, REQ, file)).toEqual({ ok: true, value: null })
  expect(d.upload).toHaveBeenCalledWith(`jobs/${CASE}/${REQ}/${FILE}.png`, file, { contentType: 'image/png', upsert: false })
})
```

Then in `src/lib/eb3/document-upload.ts`: import `type FileMime` from `./documents`, add `pathFor?: (ownerId: string, requestId: string, fileId: string, mime: FileMime) => string` to `StaffUploadDeps`, and replace the path line with:

```ts
  const path = (deps.pathFor ?? storagePath)(caseId, requestId, fileId, checked.value)
```

Update the comment above `uploadStaffFile` to: `/** Browser → private bucket (staff policy from 019/033), then the server records the version. EB-3 path by default. */`

- [ ] **Step 9: Run all three test files**

Run: `npx jest __tests__/lib/jobs/documents.test.ts __tests__/lib/jobs/documents-db.test.ts __tests__/lib/eb3/document-upload.test.ts`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add apps/internal_app/src/lib/jobs/documents.ts apps/internal_app/src/lib/jobs/documents-db.ts apps/internal_app/src/lib/eb3/document-upload.ts apps/internal_app/__tests__/lib/jobs/documents.test.ts apps/internal_app/__tests__/lib/jobs/documents-db.test.ts apps/internal_app/__tests__/lib/eb3/document-upload.test.ts
git commit -m "feat(jobs): job document rules and data layer"
```

---

### Task 3: Staff actions and the job page Documents card

**Files:**
- Create: `apps/internal_app/src/actions/job-documents.ts`
- Modify: `apps/internal_app/src/components/eb3/Eb3DocumentReview.tsx`, `apps/internal_app/src/components/eb3/Eb3Documents.tsx`
- Create: `apps/internal_app/src/components/jobs/JobDocuments.tsx`, `apps/internal_app/src/components/jobs/JobDocumentForm.tsx`
- Modify: `apps/internal_app/src/app/(app)/jobs/[id]/page.tsx`
- Test: `apps/internal_app/__tests__/actions/job-documents.test.ts`, `apps/internal_app/__tests__/components/jobs/job-documents.test.tsx`, `apps/internal_app/__tests__/app/jobs/job-page-messages.test.tsx` (add mock + test)

**Interfaces:**
- Consumes: Task 2 functions; `parseReview`, `checkFile` from `@/lib/eb3/documents`; `signedFileUrl` from `@/lib/eb3/documents-db`; `uploadStaffFile` with `pathFor`.
- Produces (server actions):
  - `getJobDocuments(jobId: string): Promise<JobDocumentRequest[]>`
  - `addJobDocument(jobId, direction: string, formData): Promise<Result<{ id: string }>>`
  - `editJobDocument(jobId, requestId, formData): Promise<Result<null>>`
  - `reviewJobDocument(jobId, requestId, formData): Promise<Result<null>>`
  - `removeJobDocument(jobId, requestId): Promise<Result<null>>`
  - `recordJobDocumentFile(jobId, requestId, file: { fileId; mimeType; fileName; sizeBytes }): Promise<Result<null>>`
  - `openJobDocumentFile(jobId, path, download: boolean): Promise<Result<string>>`
  - `<Eb3DocumentReview request save onDone />` where `request: Pick<DocumentRequest, 'id' | 'status' | 'review_note' | 'internal_note'>`, `save: (formData: FormData) => Promise<Result<null>>`.
  - `<JobDocuments jobId requests />`.

- [ ] **Step 1: Write the failing action tests**

```ts
// apps/internal_app/__tests__/actions/job-documents.test.ts
import {
  addJobDocument,
  editJobDocument,
  openJobDocumentFile,
  recordJobDocumentFile,
  removeJobDocument,
  reviewJobDocument,
} from '@/actions/job-documents'
import * as db from '@/lib/jobs/documents-db'
import { signedFileUrl } from '@/lib/eb3/documents-db'
import { revalidatePath } from 'next/cache'

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn(async () => ({})) }))
jest.mock('@/lib/jobs/documents-db', () => ({
  listJobDocuments: jest.fn(async () => []),
  insertJobDocument: jest.fn(async () => ({ ok: true, value: { id: 'r1' } })),
  updateJobDocument: jest.fn(async () => ({ ok: true, value: null })),
  reviewJobDocument: jest.fn(async () => ({ ok: true, value: null })),
  deleteJobDocument: jest.fn(async () => ({ ok: true, value: null })),
  recordJobStaffFile: jest.fn(async () => ({ ok: true, value: null })),
}))
jest.mock('@/lib/eb3/documents-db', () => ({ signedFileUrl: jest.fn(async () => ({ ok: true, value: 'https://s' })) }))

const JOB = '11111111-1111-4111-8111-111111111111'
const REQ = '44444444-4444-4444-8444-444444444444'
const FILE = '55555555-5555-4555-8555-555555555555'
const form = (fields: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

beforeEach(() => jest.clearAllMocks())

it('rejects bad ids and directions before touching the database', async () => {
  expect(await addJobDocument('nope', 'to_client', form({ title_en: 'a' }))).toEqual({ ok: false, error: 'Unknown document.' })
  expect(await addJobDocument(JOB, 'sideways', form({ title_en: 'a' }))).toEqual({ ok: false, error: 'Unknown direction.' })
  expect(await removeJobDocument(JOB, 'nope')).toEqual({ ok: false, error: 'Unknown document.' })
  expect(db.insertJobDocument).not.toHaveBeenCalled()
})

it('adds, edits, reviews and removes, then refreshes the job and the jobs list', async () => {
  expect(await addJobDocument(JOB, 'from_manna', form({ title_en: ' EIN ' }))).toEqual({ ok: true, value: { id: 'r1' } })
  expect(db.insertJobDocument).toHaveBeenCalledWith({}, JOB, { titleEn: 'EIN', titleVi: null, dueOn: null, instructions: null }, 'from_manna')
  await editJobDocument(JOB, REQ, form({ title_en: 'EIN letter' }))
  expect(db.updateJobDocument).toHaveBeenCalledWith({}, JOB, REQ, expect.objectContaining({ titleEn: 'EIN letter' }))
  expect(await reviewJobDocument(JOB, REQ, form({ status: 'action_required', review_note: '' }))).toEqual({ ok: false, error: 'Tell the client what to fix.' })
  await reviewJobDocument(JOB, REQ, form({ status: 'approved' }))
  expect(db.reviewJobDocument).toHaveBeenCalledWith({}, JOB, REQ, { status: 'approved', reviewNote: null, internalNote: null })
  await removeJobDocument(JOB, REQ)
  expect(db.deleteJobDocument).toHaveBeenCalledWith({}, JOB, REQ)
  expect(revalidatePath).toHaveBeenCalledWith(`/jobs/${JOB}`)
  expect(revalidatePath).toHaveBeenCalledWith('/jobs')
})

it('checks the file before recording it', async () => {
  expect(await recordJobDocumentFile(JOB, REQ, { fileId: FILE, mimeType: 'image/heic', fileName: 'a', sizeBytes: 1 })).toEqual({ ok: false, error: 'Only PDF, JPG or PNG files.' })
  await recordJobDocumentFile(JOB, REQ, { fileId: FILE, mimeType: 'application/pdf', fileName: 'a.pdf', sizeBytes: 5 })
  expect(db.recordJobStaffFile).toHaveBeenCalledWith({}, JOB, REQ, { fileId: FILE, mimeType: 'application/pdf', fileName: 'a.pdf', sizeBytes: 5 })
})

it('opens only a file of this job', async () => {
  expect(await openJobDocumentFile(JOB, `eb3/${JOB}/x.pdf`, false)).toEqual({ ok: false, error: 'Unknown document.' })
  expect(await openJobDocumentFile(JOB, `jobs/${REQ}/x.pdf`, false)).toEqual({ ok: false, error: 'Unknown document.' })
  expect(await openJobDocumentFile(JOB, `jobs/${JOB}/${REQ}/${FILE}.pdf`, true)).toEqual({ ok: true, value: 'https://s' })
  expect(signedFileUrl).toHaveBeenCalledWith({}, `jobs/${JOB}/${REQ}/${FILE}.pdf`, true)
})
```

- [ ] **Step 2: Run to see it fail**

Run: `npx jest __tests__/actions/job-documents.test.ts`
Expected: FAIL — cannot find module `@/actions/job-documents`.

- [ ] **Step 3: Write `src/actions/job-documents.ts`**

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as docs from '@/lib/jobs/documents-db'
import { signedFileUrl } from '@/lib/eb3/documents-db'
import { checkFile, parseReview } from '@/lib/eb3/documents'
import { parseJobDocument, type JobDocumentRequest } from '@/lib/jobs/documents'

// Thin Next.js boundary over src/lib/jobs/documents-db.ts. Access is decided by RLS (migration 033): admins only.

const UNKNOWN: { ok: false; error: string } = { ok: false, error: 'Unknown document.' }

async function after<T>(jobId: string, result: Result<T>): Promise<Result<T>> {
  if (result.ok) {
    revalidatePath(`/jobs/${jobId}`)
    revalidatePath('/jobs')
  }
  return result
}

export async function getJobDocuments(jobId: string): Promise<JobDocumentRequest[]> {
  if (!isUuid(jobId)) return []
  return docs.listJobDocuments(await createClient(), jobId)
}

export async function addJobDocument(jobId: string, direction: string, formData: FormData): Promise<Result<{ id: string }>> {
  if (!isUuid(jobId)) return UNKNOWN
  if (direction !== 'to_client' && direction !== 'from_manna') return { ok: false, error: 'Unknown direction.' }
  const parsed = parseJobDocument(formData)
  if (!parsed.ok) return parsed
  return after(jobId, await docs.insertJobDocument(await createClient(), jobId, parsed.value, direction))
}

export async function editJobDocument(jobId: string, requestId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(jobId) || !isUuid(requestId)) return UNKNOWN
  const parsed = parseJobDocument(formData)
  if (!parsed.ok) return parsed
  return after(jobId, await docs.updateJobDocument(await createClient(), jobId, requestId, parsed.value))
}

export async function reviewJobDocument(jobId: string, requestId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(jobId) || !isUuid(requestId)) return UNKNOWN
  const parsed = parseReview(formData)
  if (!parsed.ok) return parsed
  return after(jobId, await docs.reviewJobDocument(await createClient(), jobId, requestId, parsed.value))
}

export async function removeJobDocument(jobId: string, requestId: string): Promise<Result<null>> {
  if (!isUuid(jobId) || !isUuid(requestId)) return UNKNOWN
  return after(jobId, await docs.deleteJobDocument(await createClient(), jobId, requestId))
}

export async function recordJobDocumentFile(
  jobId: string,
  requestId: string,
  file: { fileId: string; mimeType: string; fileName: string; sizeBytes: number }
): Promise<Result<null>> {
  if (!isUuid(jobId) || !isUuid(requestId) || !isUuid(file.fileId)) return UNKNOWN
  const checked = checkFile({ type: file.mimeType, size: file.sizeBytes })
  if (!checked.ok) return checked
  return after(jobId, await docs.recordJobStaffFile(await createClient(), jobId, requestId, { ...file, mimeType: checked.value }))
}

/** A 5-minute link to one stored file of this job. */
export async function openJobDocumentFile(jobId: string, path: string, download: boolean): Promise<Result<string>> {
  if (!isUuid(jobId) || typeof path !== 'string' || !path.startsWith(`jobs/${jobId}/`)) return UNKNOWN
  return signedFileUrl(await createClient(), path, download)
}
```

- [ ] **Step 4: Run to see it pass**

Run: `npx jest __tests__/actions/job-documents.test.ts`
Expected: PASS.

- [ ] **Step 5: Make the review form take a `save` function**

In `src/components/eb3/Eb3DocumentReview.tsx`:
- Remove `import { reviewEb3Document } from '@/actions/eb3-documents'`; add `import type { Result } from '@/lib/jobs/types'`.
- Change the signature to:

```tsx
export function Eb3DocumentReview({
  request,
  save,
  onDone,
}: {
  request: Pick<DocumentRequest, 'id' | 'status' | 'review_note' | 'internal_note'>
  save: (formData: FormData) => Promise<Result<null>>
  onDone: () => void
}) {
```

- In `submit`, replace `const result = await reviewEb3Document(caseId, request.id, data)` with `const result = await save(data)`.

In `src/components/eb3/Eb3Documents.tsx`: add `reviewEb3Document` to the `@/actions/eb3-documents` import and change the review line to:

```tsx
{panel?.kind === 'review' && panel.id === r.id && (
  <Eb3DocumentReview request={r} save={(data) => reviewEb3Document(caseId, r.id, data)} onDone={() => setPanel(null)} />
)}
```

Run: `npx jest __tests__/components/eb3/documents.test.tsx`
Expected: PASS unchanged (it already asserts `reviewEb3Document` is called with `(CASE, REQ, formData)`).

- [ ] **Step 6: Write the failing component test**

```tsx
// apps/internal_app/__tests__/components/jobs/job-documents.test.tsx
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { JobDocuments } from '@/components/jobs/JobDocuments'
import { addJobDocument, openJobDocumentFile, recordJobDocumentFile, removeJobDocument, reviewJobDocument } from '@/actions/job-documents'
import type { JobDocumentRequest } from '@/lib/jobs/documents'

jest.mock('@/actions/job-documents', () => ({
  addJobDocument: jest.fn(async () => ({ ok: true, value: { id: '66666666-6666-4666-8666-666666666666' } })),
  editJobDocument: jest.fn(async () => ({ ok: true, value: null })),
  openJobDocumentFile: jest.fn(async () => ({ ok: true, value: 'https://s' })),
  recordJobDocumentFile: jest.fn(async () => ({ ok: true, value: null })),
  removeJobDocument: jest.fn(async () => ({ ok: true, value: null })),
  reviewJobDocument: jest.fn(async () => ({ ok: true, value: null })),
}))
const upload = jest.fn(async () => ({ error: null }))
jest.mock('@/lib/supabase/client', () => ({ createClient: () => ({ storage: { from: () => ({ upload }) } }) }))

const JOB = '11111111-1111-4111-8111-111111111111'
const req = (over: Partial<JobDocumentRequest>): JobDocumentRequest => ({
  id: '44444444-4444-4444-8444-444444444444', job_id: JOB, direction: 'to_client', source: 'staff', title_en: 'Passport', title_vi: null,
  instructions: null, due_on: null, status: 'required', review_note: null, internal_note: null, created_at: '2026-12-07T00:00:00Z', files: [], ...over,
})
const file = { id: 'f1', storage_path: `jobs/${JOB}/r/f.pdf`, file_name: 'lease.pdf', mime_type: 'application/pdf' as const, size_bytes: 2048, uploaded_by_staff: false, comment: 'page 2', created_at: '2026-12-07T01:00:00Z', uploader_name: 'Minh' }

beforeAll(() => {
  // jsdom has no crypto.randomUUID; the upload helper needs one (same stub as __tests__/components/eb3/documents.test.tsx).
  if (!globalThis.crypto?.randomUUID) {
    Object.defineProperty(globalThis, 'crypto', { value: { randomUUID: () => '55555555-5555-4555-8555-555555555555' }, configurable: true })
  }
})
beforeEach(() => jest.clearAllMocks())

describe('JobDocuments', () => {
  it('shows the client and Manna groups with status, files and staff-only notes', () => {
    render(
      <JobDocuments
        jobId={JOB}
        requests={[
          req({ id: 'a', title_en: 'Lease', status: 'uploaded', source: 'client', internal_note: 'check date', files: [file] }),
          req({ id: 'b', title_en: 'Certificate of Filing', direction: 'from_manna', status: 'approved' }),
        ]}
      />
    )
    const fromClient = screen.getByRole('region', { name: 'From client' })
    expect(within(fromClient).getByText('Lease')).toBeTruthy()
    expect(within(fromClient).getByText(/Uploaded · Added by the client/)).toBeTruthy()
    expect(within(fromClient).getByText('Internal: check date')).toBeTruthy()
    expect(within(fromClient).getByText(/lease\.pdf · 2 KB/)).toBeTruthy()
    const fromManna = screen.getByRole('region', { name: 'From Manna' })
    expect(within(fromManna).getByText('Certificate of Filing')).toBeTruthy()
    expect(within(fromManna).queryByRole('button', { name: /Review/ })).toBeNull()
  })

  it('offers delete only when a document has no files', () => {
    render(<JobDocuments jobId={JOB} requests={[req({ id: 'a', title_en: 'Lease', files: [file] }), req({ id: 'b', title_en: 'ID' })]} />)
    expect(screen.queryByRole('button', { name: 'Delete Lease' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Delete ID' })).toBeTruthy()
  })

  it('reviews a client document through the job action', async () => {
    render(<JobDocuments jobId={JOB} requests={[req({ title_en: 'Lease', status: 'uploaded' })]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Review Lease' }))
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'approved' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save review' })))
    expect(reviewJobDocument).toHaveBeenCalledWith(JOB, '44444444-4444-4444-8444-444444444444', expect.any(FormData))
  })

  it('asks the client for a new document', async () => {
    render(<JobDocuments jobId={JOB} requests={[]} />)
    expect(screen.getByText('No documents yet.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Add document' }))
    fireEvent.change(screen.getByLabelText('Name (English)'), { target: { value: 'Lease' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
    expect(addJobDocument).toHaveBeenCalledWith(JOB, 'to_client', expect.any(FormData))
    expect((addJobDocument as jest.Mock).mock.calls[0][2].get('title_en')).toBe('Lease')
  })

  it('uploads a staff file under the job path and records it', async () => {
    render(<JobDocuments jobId={JOB} requests={[req({ direction: 'from_manna', status: 'approved', title_en: 'EIN letter' })]} />)
    const pdf = new File(['%PDF'], 'ein.pdf', { type: 'application/pdf' })
    await act(async () => fireEvent.change(screen.getByLabelText('Upload a file for EIN letter'), { target: { files: [pdf] } }))
    await waitFor(() => expect(recordJobDocumentFile).toHaveBeenCalled())
    expect(upload).toHaveBeenCalledWith(`jobs/${JOB}/44444444-4444-4444-8444-444444444444/55555555-5555-4555-8555-555555555555.pdf`, pdf, { contentType: 'application/pdf', upsert: false })
    expect(recordJobDocumentFile).toHaveBeenCalledWith(JOB, '44444444-4444-4444-8444-444444444444', { fileId: '55555555-5555-4555-8555-555555555555', mimeType: 'application/pdf', fileName: 'ein.pdf', sizeBytes: 4 })
  })

  it('deletes after confirming and opens a file', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    const open = jest.spyOn(window, 'open').mockImplementation(() => null)
    render(<JobDocuments jobId={JOB} requests={[req({ title_en: 'ID' }), req({ id: 'c', title_en: 'Lease', files: [file] })]} />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Delete ID' })))
    expect(removeJobDocument).toHaveBeenCalledWith(JOB, '44444444-4444-4444-8444-444444444444')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open lease.pdf' })))
    expect(openJobDocumentFile).toHaveBeenCalledWith(JOB, file.storage_path, false)
    expect(open).toHaveBeenCalledWith('https://s', '_blank', 'noopener')
  })
})
```

(If jsdom already has `crypto.randomUUID`, the stub is skipped and the exact-path assertion must use a mocked `crypto.randomUUID` instead — check how `__tests__/components/eb3/documents.test.tsx` lines 41–45 behave and mirror it.)

- [ ] **Step 7: Run to see it fail**

Run: `npx jest __tests__/components/jobs/job-documents.test.tsx`
Expected: FAIL — cannot find module `@/components/jobs/JobDocuments`.

- [ ] **Step 8: Write `src/components/jobs/JobDocumentForm.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { addJobDocument, editJobDocument, recordJobDocumentFile } from '@/actions/job-documents'
import { uploadStaffFile } from '@/lib/eb3/document-upload'
import { jobStoragePath, type JobDocumentRequest } from '@/lib/jobs/documents'
import { createClient } from '@/lib/supabase/client'
import { ACCEPT } from '@/components/eb3/Eb3DocumentForm'
import { FIELD } from '@/components/eb3/Eb3DocumentReview'

export type JobDocumentFormMode = 'add' | 'send' | 'edit'

/** The browser uploads a staff file under jobs/<job>/<request>/ and the server records it. */
export function uploadJobFile(jobId: string, requestId: string, file: File) {
  return uploadStaffFile({ storage: createClient(), record: recordJobDocumentFile, pathFor: jobStoragePath }, jobId, requestId, file)
}

/** Ask the client for a document, send one to the client (with its file), or edit one. */
export function JobDocumentForm({
  jobId,
  mode,
  request,
  onDone,
}: {
  jobId: string
  mode: JobDocumentFormMode
  request?: JobDocumentRequest
  onDone: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const toClient = mode === 'send' ? false : (request?.direction ?? 'to_client') === 'to_client'
  const key = request?.id ?? mode

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const file = data.get('file')
    setError(null)
    startTransition(async () => {
      try {
        if (mode === 'edit' && request) {
          const result = await editJobDocument(jobId, request.id, data)
          if (result.ok) onDone()
          else setError(result.error)
          return
        }
        if (mode === 'send' && !(file instanceof File && file.size > 0)) {
          setError('Choose the file to send.')
          return
        }
        const created = await addJobDocument(jobId, mode === 'send' ? 'from_manna' : 'to_client', data)
        if (!created.ok) {
          setError(created.error)
          return
        }
        if (mode === 'send' && file instanceof File) {
          const uploaded = await uploadJobFile(jobId, created.value.id, file)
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
          <label htmlFor={`job-title-en-${key}`} className="text-xs text-fg-secondary">Name (English)</label>
          <input id={`job-title-en-${key}`} name="title_en" defaultValue={request?.title_en ?? ''} className={FIELD} />
        </div>
        <div className="space-y-1">
          <label htmlFor={`job-title-vi-${key}`} className="text-xs text-fg-secondary">Name (Vietnamese, optional)</label>
          <input id={`job-title-vi-${key}`} name="title_vi" defaultValue={request?.title_vi ?? ''} className={FIELD} />
        </div>
        {toClient && (
          <div className="space-y-1">
            <label htmlFor={`job-due-${key}`} className="text-xs text-fg-secondary">Due date (optional)</label>
            <input id={`job-due-${key}`} name="due_on" type="date" defaultValue={request?.due_on ?? ''} className={FIELD} />
          </div>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor={`job-instructions-${key}`} className="text-xs text-fg-secondary">
          {toClient ? 'Instructions for the client (optional)' : 'Message for the client (optional)'}
        </label>
        <textarea id={`job-instructions-${key}`} name="instructions" rows={2} defaultValue={request?.instructions ?? ''} className={FIELD} />
      </div>
      {mode === 'send' && (
        <div className="space-y-1">
          <label htmlFor={`job-file-${key}`} className="text-xs text-fg-secondary">File (PDF, JPG or PNG, up to 10 MB)</label>
          <input id={`job-file-${key}`} name="file" type="file" accept={ACCEPT} className="text-sm" />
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

- [ ] **Step 9: Write `src/components/jobs/JobDocuments.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { openJobDocumentFile, removeJobDocument, reviewJobDocument } from '@/actions/job-documents'
import { DOCUMENT_STATUS_LABELS, formatBytes, type DocumentFile } from '@/lib/eb3/documents'
import type { JobDocumentRequest } from '@/lib/jobs/documents'
import { formatDate } from '@/lib/utils'
import { ACCEPT } from '@/components/eb3/Eb3DocumentForm'
import { Eb3DocumentReview } from '@/components/eb3/Eb3DocumentReview'
import { JobDocumentForm, uploadJobFile, type JobDocumentFormMode } from './JobDocumentForm'

type Panel = { kind: 'add' | 'send' } | { kind: 'edit' | 'review'; id: string } | null

function FileLine({ jobId, file }: { jobId: string; file: DocumentFile }) {
  const [error, setError] = useState<string | null>(null)
  async function open() {
    setError(null)
    const result = await openJobDocumentFile(jobId, file.storage_path, false)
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

function UploadInput({ jobId, request }: { jobId: string; request: JobDocumentRequest }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  function change(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    startTransition(async () => {
      const result = await uploadJobFile(jobId, request.id, file)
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

/** Documents of one service (admin-only). The client sees names, status, due date, instructions and the client note. */
export function JobDocuments({ jobId, requests }: { jobId: string; requests: JobDocumentRequest[] }) {
  const [panel, setPanel] = useState<Panel>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function remove(request: JobDocumentRequest) {
    if (!window.confirm(`Delete “${request.title_en}”?`)) return
    setMessage(null)
    startTransition(async () => {
      const result = await removeJobDocument(jobId, request.id)
      if (!result.ok) setMessage(result.error)
    })
  }

  const form = (mode: JobDocumentFormMode, request?: JobDocumentRequest) => (
    <JobDocumentForm jobId={jobId} mode={mode} request={request} onDone={() => setPanel(null)} />
  )

  const groups = [
    { label: 'From client', items: requests.filter((r) => r.direction === 'to_client') },
    { label: 'From Manna', items: requests.filter((r) => r.direction === 'from_manna') },
  ]

  return (
    <section aria-label="Documents" className="rounded-lg border border-line bg-background">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-2.5">
        <div>
          <h2 className="text-sm font-medium text-fg">Documents</h2>
          <p className="text-xs text-fg-tertiary">The client will be able to see this. Internal notes stay here.</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'add' })}>Add document</Button>
          <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'send' })}>Send document to client</Button>
        </div>
      </div>
      {message && <p className="px-4 pt-2 text-sm text-fg-secondary" role="status">{message}</p>}
      {panel && (panel.kind === 'add' || panel.kind === 'send') && <div className="px-4 pt-3">{form(panel.kind)}</div>}
      {requests.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-fg-tertiary">No documents yet.</p>
      ) : (
        groups.map(({ label, items }) =>
          items.length === 0 ? null : (
            <section key={label} aria-label={label} className="border-b border-line-light px-4 py-3 last:border-b-0">
              <h3 className="text-xs font-medium uppercase tracking-wide text-fg-secondary">{label}</h3>
              <ul className="mt-2 space-y-3">
                {items.map((r) => {
                  const meta = [
                    r.direction === 'from_manna' ? 'Sent by Manna' : DOCUMENT_STATUS_LABELS[r.status],
                    r.source === 'client' ? 'Added by the client' : null,
                    r.due_on ? `Due ${formatDate(r.due_on)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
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
                          <UploadInput jobId={jobId} request={r} />
                          {r.files.length === 0 && (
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
                            <FileLine key={f.id} jobId={jobId} file={f} />
                          ))}
                        </ul>
                      )}
                      {panel?.kind === 'review' && panel.id === r.id && (
                        <Eb3DocumentReview request={r} save={(data) => reviewJobDocument(jobId, r.id, data)} onDone={() => setPanel(null)} />
                      )}
                      {panel?.kind === 'edit' && panel.id === r.id && <div className="mt-3">{form('edit', r)}</div>}
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        )
      )}
    </section>
  )
}
```

- [ ] **Step 10: Run the component test**

Run: `npx jest __tests__/components/jobs/job-documents.test.tsx __tests__/components/eb3/documents.test.tsx`
Expected: PASS.

- [ ] **Step 11: Put the card on the job page**

Add to `__tests__/app/jobs/job-page-messages.test.tsx`, next to the other `jest.mock` lines:

```tsx
jest.mock('@/actions/job-documents', () => ({ getJobDocuments: jest.fn(async () => []) }))
jest.mock('@/components/jobs/JobDocuments', () => ({
  JobDocuments: (p: { jobId: string; requests: unknown[] }) => <p>documents {p.jobId} {p.requests.length}</p>,
}))
```

and, inside the `describe`, add (import `getJobDocuments` from `@/actions/job-documents` at the top):

```tsx
  it('shows the documents card, and says so when documents cannot be loaded', async () => {
    ;(getJob as jest.Mock).mockResolvedValue(job)
    render(await JobDetailPage({ params: Promise.resolve({ id: JOB }) }))
    expect(screen.getByText(`documents ${JOB} 0`)).toBeTruthy()
    expect(getJobDocuments).toHaveBeenCalledWith(JOB)
    ;(getJobDocuments as jest.Mock).mockRejectedValueOnce(new Error('db down'))
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    render(await JobDetailPage({ params: Promise.resolve({ id: JOB }) }))
    expect(screen.getByText('Could not load documents. Reload the page.')).toBeTruthy()
    spy.mockRestore()
  })
```

Then in `src/app/(app)/jobs/[id]/page.tsx`:
- Imports: `import { getJobDocuments } from '@/actions/job-documents'` and `import { JobDocuments } from '@/components/jobs/JobDocuments'`.
- Change the `Promise.all` to also load documents:

```tsx
  const [job, notifications, starred, messages, documents] = await Promise.all([
    getJob(id),
    getJobNotifications(id),
    getIsFavorite('job', id),
    getJobMessages(id).catch((error: unknown) => {
      console.error('[jobs] messages failed', error)
      return null
    }),
    getJobDocuments(id).catch((error: unknown) => {
      console.error('[jobs] documents failed', error)
      return null
    }),
  ])
```

- Between the Steps card's closing `</div>` and `{messages === null ? (`, insert:

```tsx
      {documents === null ? (
        <p role="alert" className="text-sm text-red-600">Could not load documents. Reload the page.</p>
      ) : (
        <JobDocuments jobId={id} requests={documents} />
      )}
```

The existing "says so when the messages cannot be loaded" test uses `getByRole('alert')`; it still finds exactly one alert because documents load fine there.

- [ ] **Step 12: Run the page tests, the whole suite, lint and types**

Run: `npx jest __tests__/app/jobs` then `npx jest` then `npx tsc --noEmit` then `npm run lint`
Expected: all PASS; tsc clean; lint still 77 problems.

- [ ] **Step 13: Commit**

```bash
git add apps/internal_app/src/actions/job-documents.ts apps/internal_app/src/components/jobs/JobDocuments.tsx apps/internal_app/src/components/jobs/JobDocumentForm.tsx apps/internal_app/src/components/eb3/Eb3DocumentReview.tsx apps/internal_app/src/components/eb3/Eb3Documents.tsx "apps/internal_app/src/app/(app)/jobs/[id]/page.tsx" apps/internal_app/__tests__/actions/job-documents.test.ts apps/internal_app/__tests__/components/jobs/job-documents.test.tsx apps/internal_app/__tests__/app/jobs/job-page-messages.test.tsx
git commit -m "feat(jobs): documents card on the job page"
```

---

### Task 4: "N new documents" chip on job lists

**Files:**
- Modify: `apps/internal_app/src/lib/jobs/types.ts` (`JobListRow`), `apps/internal_app/src/lib/jobs/jobs-db.ts` (`JOB_LIST_COLUMNS`)
- Create: `apps/internal_app/src/components/jobs/NewDocumentsChip.tsx`
- Modify: `apps/internal_app/src/app/(app)/jobs/page.tsx`, `apps/internal_app/src/app/(app)/clients/[id]/page.tsx`
- Test: `apps/internal_app/__tests__/lib/jobs/jobs-db.test.ts` (one test), `apps/internal_app/__tests__/components/jobs/new-documents-chip.test.tsx`

**Interfaces:**
- Consumes: `newDocumentCount` (Task 2).
- Produces: `JobListRow.documents?: Array<{ status: string }>`; `<NewDocumentsChip documents={job.documents} />` renders nothing for 0, else `1 new document` / `N new documents`.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/internal_app/__tests__/components/jobs/new-documents-chip.test.tsx
import { render, screen } from '@testing-library/react'
import { NewDocumentsChip } from '@/components/jobs/NewDocumentsChip'

it('counts documents waiting for review and hides when there are none', () => {
  const { container, rerender } = render(<NewDocumentsChip documents={[{ status: 'approved' }]} />)
  expect(container.textContent).toBe('')
  rerender(<NewDocumentsChip documents={undefined} />)
  expect(container.textContent).toBe('')
  rerender(<NewDocumentsChip documents={[{ status: 'uploaded' }]} />)
  expect(screen.getByText('1 new document')).toBeTruthy()
  rerender(<NewDocumentsChip documents={[{ status: 'uploaded' }, { status: 'uploaded' }]} />)
  expect(screen.getByText('2 new documents')).toBeTruthy()
})
```

Add to `__tests__/lib/jobs/jobs-db.test.ts` a test that `listJobs` selects the document statuses (follow the file's existing `listJobs` test helper; if none exists, use `fakeSupabase` from `../deletion/fake-supabase`):

```ts
it('listJobs reads each job’s document statuses for the new-documents chip', async () => {
  const { client, ops } = fakeSupabase(() => ({ data: [] }))
  await listJobs(client as never)
  expect(String(ops[0].calls.find((c) => c[0] === 'select')?.[1])).toContain('documents:job_document_requests(status)')
})
```

- [ ] **Step 2: Run to see them fail**

Run: `npx jest __tests__/components/jobs/new-documents-chip.test.tsx __tests__/lib/jobs/jobs-db.test.ts`
Expected: FAIL (module missing; select string lacks the embed).

- [ ] **Step 3: Implement**

In `src/lib/jobs/jobs-db.ts`, change `JOB_LIST_COLUMNS` to:

```ts
const JOB_LIST_COLUMNS =
  'id, service_type, description, status, fee, deadline, template_key, updated_at, client:clients(id, first_name, last_name), steps:job_steps(status), documents:job_document_requests(status)'
```

In `src/lib/jobs/types.ts`, add to `JobListRow` after `steps`:

```ts
  /** Statuses of the job's documents (migration 033); only used to count new uploads. */
  documents?: Array<{ status: string }>
```

Create `src/components/jobs/NewDocumentsChip.tsx`:

```tsx
import { Chip } from '@/components/ui/chip'
import { newDocumentCount } from '@/lib/jobs/documents'

/** "N new documents": client uploads that staff have not reviewed yet. */
export function NewDocumentsChip({ documents }: { documents: { status: string }[] | null | undefined }) {
  const n = newDocumentCount(documents)
  if (n === 0) return null
  return <Chip tone="amber">{n === 1 ? '1 new document' : `${n} new documents`}</Chip>
}
```

In `src/app/(app)/jobs/page.tsx`: import it and add `<NewDocumentsChip documents={job.documents} />` right after `<Chip>{SERVICE_LABELS[job.service_type]}</Chip>`.

In `src/app/(app)/clients/[id]/page.tsx`: import it and change the job title block to:

```tsx
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-semibold text-fg">
                      <span className="truncate">{job.description || 'Untitled job'}</span>
                      <NewDocumentsChip documents={job.documents} />
                    </p>
                    <p className="text-[11px] text-fg-tertiary">Updated {timeAgo(job.updated_at)}</p>
                  </div>
```

- [ ] **Step 4: Run tests, types and lint**

Run: `npx jest __tests__/components/jobs __tests__/lib/jobs __tests__/app` then `npx tsc --noEmit` then `npm run lint`
Expected: PASS; tsc clean; lint 77.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/jobs/jobs-db.ts apps/internal_app/src/lib/jobs/types.ts apps/internal_app/src/components/jobs/NewDocumentsChip.tsx "apps/internal_app/src/app/(app)/jobs/page.tsx" "apps/internal_app/src/app/(app)/clients/[id]/page.tsx" apps/internal_app/__tests__/components/jobs/new-documents-chip.test.tsx apps/internal_app/__tests__/lib/jobs/jobs-db.test.ts
git commit -m "feat(jobs): new documents chip on job lists"
```

---

### Task 5: Portal job document data (website lib)

**Files:**
- Modify: `apps/website/src/lib/portal/documents.ts`
- Create: `apps/website/src/lib/portal/job-documents.ts`
- Modify: `apps/website/src/lib/portal/document-upload.ts`
- Test: `apps/website/src/lib/portal/job-documents.test.ts`, `apps/website/src/lib/portal/document-upload.test.ts` (add tests)

**Interfaces:**
- Consumes: Task 1 RPCs.
- Produces:
  - `documents.ts`: `export function parseDocFile(v: unknown): PortalDocFile[]` (the existing `parseFile`, renamed and exported); `docTitle(r: Pick<PortalDocRequest, 'title_en' | 'title_vi'>, locale)`; `canUpload(r: Pick<PortalDocRequest, 'direction' | 'status'>)`.
  - `job-documents.ts`:
    - `interface PortalJobDocRequest { id; direction: 'to_client' | 'from_manna'; source: 'staff' | 'client'; title_en; title_vi: string | null; instructions: string | null; due_on: string | null; status: DocumentStatus; review_note: string | null; updated_at: string; files: PortalDocFile[] }`
    - `interface PortalJobDocuments { job_id: string; requests: PortalJobDocRequest[] }`
    - `parseJobDocuments(raw: unknown): PortalJobDocuments | null`
    - `parseDocCounts(raw: unknown): Record<string, number>`
    - `loadJobDocuments(jobId: string): Promise<PortalJobDocuments | null>` (null on any failure)
    - `loadJobDocsDue(): Promise<Record<string, number> | null>`
    - `jobDocsToSubmit(doc: PortalJobDocuments): PortalJobDocRequest[]` — `to_client`, not approved / not_applicable, action_required first, then due date, then title
    - `jobDocsFromManna(doc: PortalJobDocuments): PortalJobDocRequest[]` — `from_manna` with at least one file
  - `document-upload.ts`: `uploadJobDocument(client, { jobId, requestId, file, comment }, newId?)`, `addOtherJobDocument(client, { jobId, title }): Promise<string | null>`; `uploadDocument` behaves exactly as before.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/website/src/lib/portal/job-documents.test.ts
import { afterEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { jobDocsFromManna, jobDocsToSubmit, loadJobDocsDue, loadJobDocuments, parseDocCounts, parseJobDocuments, type PortalJobDocRequest } from './job-documents';

afterEach(() => rpc.mockReset());

const file = { id: 'f1', storage_path: 'jobs/j/r/f.pdf', file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 10, uploaded_by_staff: true, comment: null, created_at: '2026-12-07T00:00:00Z' };
const row = (over: Record<string, unknown> = {}) => ({
  id: 'r1', direction: 'to_client', source: 'staff', title_en: 'ID', title_vi: 'Giấy tờ', instructions: null, due_on: null,
  status: 'required', review_note: null, updated_at: '2026-12-07T00:00:00Z', files: [], ...over,
});

describe('parseJobDocuments', () => {
  it('copies known fields only and drops broken rows and files', () => {
    const doc = parseJobDocuments({
      job_id: 'j1',
      requests: [row({ internal_note: 'secret', files: [file, { id: 'bad' }] }), { id: 'x' }, row({ id: 'r2', status: 'weird' })],
    });
    expect(doc?.job_id).toBe('j1');
    expect(doc?.requests).toHaveLength(1);
    expect(doc?.requests[0].files).toHaveLength(1);
    expect(JSON.stringify(doc)).not.toContain('secret');
    expect(parseJobDocuments(null)).toBeNull();
    expect(parseJobDocuments({ requests: [] })).toBeNull();
  });
});

describe('groups', () => {
  const r = (over: Partial<PortalJobDocRequest>): PortalJobDocRequest => ({
    id: 'r', direction: 'to_client', source: 'staff', title_en: 'B', title_vi: null, instructions: null, due_on: null,
    status: 'required', review_note: null, updated_at: '', files: [], ...over,
  });
  it('lists what the client still has to deal with, fixes first, then soonest due', () => {
    const doc = { job_id: 'j', requests: [
      r({ id: 'a', title_en: 'A', due_on: '2026-12-20' }),
      r({ id: 'b', due_on: '2026-12-10' }),
      r({ id: 'c', status: 'action_required' }),
      r({ id: 'd', status: 'approved' }),
      r({ id: 'e', status: 'not_applicable' }),
      r({ id: 'f', status: 'uploaded' }),
      r({ id: 'm', direction: 'from_manna', status: 'approved', files: [{ ...file, mime_type: 'application/pdf' as const }] }),
    ] };
    expect(jobDocsToSubmit(doc).map((x) => x.id)).toEqual(['c', 'b', 'a', 'f']);
    expect(jobDocsFromManna(doc).map((x) => x.id)).toEqual(['m']);
  });
});

describe('loaders', () => {
  it('loads one job and returns null on an error', async () => {
    rpc.mockResolvedValueOnce({ data: { job_id: 'j1', requests: [] }, error: null });
    expect(await loadJobDocuments('j1')).toEqual({ job_id: 'j1', requests: [] });
    expect(rpc).toHaveBeenCalledWith('portal_my_job_documents', { p_job_id: 'j1' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Unknown service.' } });
    expect(await loadJobDocuments('j1')).toBeNull();
    rpc.mockRejectedValueOnce(new Error('offline'));
    expect(await loadJobDocuments('j1')).toBeNull();
  });

  it('loads due counts per job', async () => {
    expect(parseDocCounts([{ job_id: 'j1', due: 2 }, { job_id: 'j2', due: '1' }, { due: 3 }, 'x'])).toEqual({ j1: 2, j2: 0 });
    rpc.mockResolvedValueOnce({ data: [{ job_id: 'j1', due: 1 }], error: null });
    expect(await loadJobDocsDue()).toEqual({ j1: 1 });
    expect(rpc).toHaveBeenCalledWith('portal_job_document_counts');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    expect(await loadJobDocsDue()).toBeNull();
  });
});
```

Add to `apps/website/src/lib/portal/document-upload.test.ts` (extend the import with `addOtherJobDocument, uploadJobDocument`):

```ts
describe('job documents', () => {
  it('uploads under jobs/ and records through the job RPC', async () => {
    const k = client();
    const file = new File(['%PDF'], 'lease.pdf', { type: 'application/pdf' });
    expect(await uploadJobDocument(k.c, { jobId: 'j1', requestId: 'r1', file, comment: ' p2 ' }, () => ID)).toEqual({ ok: true });
    expect(k.upload).toHaveBeenCalledWith(`jobs/j1/r1/${ID}.pdf`, file, { contentType: 'application/pdf', upsert: false });
    expect(k.rpc).toHaveBeenCalledWith('portal_record_job_document_file', {
      p_request_id: 'r1', p_storage_path: `jobs/j1/r1/${ID}.pdf`, p_file_name: 'lease.pdf', p_mime_type: 'application/pdf', p_size_bytes: 4, p_comment: 'p2',
    });
  });

  it('reports a closed request as a record failure', async () => {
    const k = client({ rpcError: 'This document is not open for upload.' });
    const png = new File(['x'], 'a.png', { type: 'image/png' });
    expect(await uploadJobDocument(k.c, { jobId: 'j1', requestId: 'r1', file: png, comment: '' }, () => ID)).toEqual({ ok: false, reason: 'record' });
  });

  it('adds a client document to a job', async () => {
    const ok = client({ rpcData: 'r9' });
    expect(await addOtherJobDocument(ok.c, { jobId: 'j1', title: ' Lease ' })).toBe('r9');
    expect(ok.rpc).toHaveBeenCalledWith('portal_add_other_job_document', { p_job_id: 'j1', p_title: 'Lease' });
    expect(await addOtherJobDocument(client({ rpcError: 'x' }).c, { jobId: 'j1', title: 'a' })).toBeNull();
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run (from `apps/website`): `npx vitest run src/lib/portal/job-documents.test.ts src/lib/portal/document-upload.test.ts`
Expected: FAIL — missing module / missing exports.

- [ ] **Step 3: Small changes in `documents.ts`**

- Rename `function parseFile(v: unknown): PortalDocFile[]` to `export function parseDocFile(v: unknown): PortalDocFile[]` and update its one use in `parseRequest` (`files: list(v.files).flatMap(parseDocFile)`).
- Change the two helpers to accept only the fields they read:

```ts
export const docTitle = (r: Pick<PortalDocRequest, 'title_en' | 'title_vi'>, locale: PortalLocale) => (locale === 'vi' ? r.title_vi ?? r.title_en : r.title_en);
export const canUpload = (r: Pick<PortalDocRequest, 'direction' | 'status'>) => r.direction === 'to_client' && OPEN.includes(r.status);
```

- [ ] **Step 4: Write `src/lib/portal/job-documents.ts`**

```ts
import { supabase } from '@/lib/supabase';
import { DOCUMENT_STATUSES, parseDocFile, type DocumentStatus, type PortalDocFile } from './documents';

// Client-safe documents of one service, from portal_my_job_documents() (migration 033).
// Parsing copies known keys only: there is deliberately no internal_note here.

export interface PortalJobDocRequest {
  id: string;
  direction: 'to_client' | 'from_manna';
  source: 'staff' | 'client';
  title_en: string;
  title_vi: string | null;
  instructions: string | null;
  due_on: string | null;
  status: DocumentStatus;
  review_note: string | null;
  updated_at: string;
  /** Newest first: files[0] is the current version. */
  files: PortalDocFile[];
}

export interface PortalJobDocuments { job_id: string; requests: PortalJobDocRequest[] }

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function parseRequest(v: unknown): PortalJobDocRequest[] {
  if (!isObj(v)) return [];
  const id = str(v.id), title = str(v.title_en), status = str(v.status);
  if (!id || !title || !status || !(DOCUMENT_STATUSES as readonly string[]).includes(status)) return [];
  if (v.direction !== 'to_client' && v.direction !== 'from_manna') return [];
  return [{
    id,
    direction: v.direction,
    source: v.source === 'client' ? 'client' : 'staff',
    title_en: title,
    title_vi: str(v.title_vi),
    instructions: str(v.instructions),
    due_on: str(v.due_on),
    status: status as DocumentStatus,
    review_note: str(v.review_note),
    updated_at: str(v.updated_at) ?? '',
    files: list(v.files).flatMap(parseDocFile),
  }];
}

export function parseJobDocuments(raw: unknown): PortalJobDocuments | null {
  if (!isObj(raw)) return null;
  const jobId = str(raw.job_id);
  if (!jobId) return null;
  return { job_id: jobId, requests: list(raw.requests).flatMap(parseRequest) };
}

export function parseDocCounts(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of list(raw)) {
    if (!isObj(row)) continue;
    const id = str(row.job_id);
    if (id) out[id] = typeof row.due === 'number' && Number.isFinite(row.due) ? row.due : 0;
  }
  return out;
}

/** One service's documents, or null on any failure (the section shows a retry). */
export async function loadJobDocuments(jobId: string): Promise<PortalJobDocuments | null> {
  try {
    const res = await supabase.rpc('portal_my_job_documents', { p_job_id: jobId });
    if (res.error) {
      console.error('portal_my_job_documents failed', res.error);
      return null;
    }
    return parseJobDocuments(res.data);
  } catch (error) {
    console.error('portal_my_job_documents failed', error);
    return null;
  }
}

/** Documents still to submit per job; null on failure so the caller keeps its last counts. */
export async function loadJobDocsDue(): Promise<Record<string, number> | null> {
  try {
    const res = await supabase.rpc('portal_job_document_counts');
    if (res.error) {
      console.error('portal_job_document_counts failed', res.error);
      return null;
    }
    return parseDocCounts(res.data);
  } catch (error) {
    console.error('portal_job_document_counts failed', error);
    return null;
  }
}

const byUrgency = (a: PortalJobDocRequest, b: PortalJobDocRequest) =>
  Number(b.status === 'action_required') - Number(a.status === 'action_required') ||
  (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31') ||
  a.title_en.localeCompare(b.title_en);

/** Documents the client asked for and still has to deal with (incl. waiting for review). */
export function jobDocsToSubmit(doc: PortalJobDocuments): PortalJobDocRequest[] {
  return doc.requests
    .filter((r) => r.direction === 'to_client' && r.status !== 'approved' && r.status !== 'not_applicable')
    .sort(byUrgency);
}

/** Approved / closed client documents still worth showing (with files), after the open ones. */
export function jobDocsDone(doc: PortalJobDocuments): PortalJobDocRequest[] {
  return doc.requests.filter((r) => r.direction === 'to_client' && (r.status === 'approved' || r.status === 'not_applicable') && r.files.length > 0);
}

export function jobDocsFromManna(doc: PortalJobDocuments): PortalJobDocRequest[] {
  return doc.requests.filter((r) => r.direction === 'from_manna' && r.files.length > 0);
}
```

Add one more test for `jobDocsDone` in the `groups` describe:

```ts
  it('keeps approved client documents that have files, so they stay downloadable', () => {
    const f = { ...file, mime_type: 'application/pdf' as const };
    const doc = { job_id: 'j', requests: [r({ id: 'a', status: 'approved', files: [f] }), r({ id: 'b', status: 'approved' }), r({ id: 'c' })] };
    expect(jobDocsDone(doc).map((x) => x.id)).toEqual(['a']);
  });
```

(and add `jobDocsDone` to the import).

- [ ] **Step 5: Refactor `document-upload.ts` around one upload core**

Replace the body of `document-upload.ts` above `signedDocumentUrl` with:

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkUpload, FILE_TYPES } from './documents';

// The browser uploads straight to the private bucket with the client's own session
// (Storage policies from migrations 027 and 033), then an RPC records the version.

export type UploadFailure = 'type' | 'size' | 'empty' | 'upload' | 'record';
type Client = Pick<SupabaseClient, 'storage' | 'rpc'>;
type UploadResult = { ok: true } | { ok: false; reason: UploadFailure };

const BUCKET = 'documents';
const SIGNED_URL_SECONDS = 300;

async function uploadAndRecord(
  client: Client,
  folder: string,
  recordFn: 'portal_record_document_file' | 'portal_record_job_document_file',
  args: { requestId: string; file: File; comment: string },
  newId: () => string,
): Promise<UploadResult> {
  const checked = checkUpload(args.file);
  if (!checked.ok) return checked;
  const path = `${folder}/${args.requestId}/${newId()}.${FILE_TYPES[checked.mime]}`;
  const { error: uploadError } = await client.storage.from(BUCKET).upload(path, args.file, { contentType: checked.mime, upsert: false });
  if (uploadError) {
    console.error('document upload failed', uploadError);
    return { ok: false, reason: 'upload' };
  }
  const { error } = await client.rpc(recordFn, {
    p_request_id: args.requestId,
    p_storage_path: path,
    p_file_name: args.file.name,
    p_mime_type: checked.mime,
    p_size_bytes: args.file.size,
    p_comment: args.comment.trim(),
  });
  if (error) {
    console.error(`${recordFn} failed`, error);
    return { ok: false, reason: 'record' };
  }
  return { ok: true };
}

export function uploadDocument(
  client: Client,
  args: { caseId: string; requestId: string; file: File; comment: string },
  newId: () => string = () => crypto.randomUUID(),
): Promise<UploadResult> {
  return uploadAndRecord(client, `eb3/${args.caseId}`, 'portal_record_document_file', args, newId);
}

export function uploadJobDocument(
  client: Client,
  args: { jobId: string; requestId: string; file: File; comment: string },
  newId: () => string = () => crypto.randomUUID(),
): Promise<UploadResult> {
  return uploadAndRecord(client, `jobs/${args.jobId}`, 'portal_record_job_document_file', args, newId);
}

async function addOther(client: Pick<SupabaseClient, 'rpc'>, fn: string, params: Record<string, unknown>): Promise<string | null> {
  const { data, error } = await client.rpc(fn, params);
  if (error || typeof data !== 'string') {
    if (error) console.error(`${fn} failed`, error);
    return null;
  }
  return data;
}

export function addOtherDocument(
  client: Pick<SupabaseClient, 'rpc'>,
  args: { caseId: string; dependentId: string | null; title: string },
): Promise<string | null> {
  return addOther(client, 'portal_add_other_document', { p_eb3_case_id: args.caseId, p_dependent_id: args.dependentId, p_title: args.title.trim() });
}

export function addOtherJobDocument(client: Pick<SupabaseClient, 'rpc'>, args: { jobId: string; title: string }): Promise<string | null> {
  return addOther(client, 'portal_add_other_job_document', { p_job_id: args.jobId, p_title: args.title.trim() });
}
```

Keep `signedDocumentUrl` unchanged below it.

- [ ] **Step 6: Run the portal lib tests**

Run: `npx vitest run src/lib/portal`
Expected: PASS (all existing EB-3 tests unchanged).

- [ ] **Step 7: Commit**

```bash
git add apps/website/src/lib/portal/documents.ts apps/website/src/lib/portal/job-documents.ts apps/website/src/lib/portal/job-documents.test.ts apps/website/src/lib/portal/document-upload.ts apps/website/src/lib/portal/document-upload.test.ts
git commit -m "feat(portal): job document loaders, counts and uploads"
```

---

### Task 6: Service page Documents section (shared upload dialog)

**Files:**
- Modify: `apps/website/src/components/portal/documents/UploadDialog.tsx`, `DocumentCenter.tsx`, `ReceivedList.tsx`, `UploadDialog.test.tsx`
- Create: `apps/website/src/components/portal/services/JobDocuments.tsx`, `apps/website/src/components/portal/services/JobDocuments.test.tsx`
- Modify: `apps/website/src/components/portal/services/ServiceDetail.tsx`, `ServiceDetail.test.tsx`, `apps/website/src/app/[locale]/portal/(main)/services/[id]/page.tsx`
- Modify: `apps/website/src/lib/portal/services-copy.ts` (+ `services-copy.test.ts` if it checks key parity)

**Interfaces:**
- Consumes: Task 5 (`loadJobDocuments`, `jobDocsToSubmit`, `jobDocsDone`, `jobDocsFromManna`, `uploadJobDocument`, `addOtherJobDocument`, `canUpload`, `docTitle`).
- Produces:
  - `type UploadTarget = { kind: 'eb3'; caseId: string; people: PortalPerson[] } | { kind: 'job'; jobId: string }` exported from `UploadDialog.tsx`.
  - `UploadDialog` props: `{ target: UploadTarget; request: Pick<PortalDocRequest, 'id' | 'title_en' | 'title_vi'> | null; locale; onClose; onUploaded }`.
  - `export function FileActions(...)` from `ReceivedList.tsx` (unchanged body).
  - `<JobDocuments jobId locale copy onChanged />` where `copy: PortalCopy`; `onChanged()` is called after an upload / added document (the page passes the provider's `reloadJobDocsDue`).
  - `ServiceDetail` gains prop `onDocsChanged: () => void`.
  - `ServicesPageCopy` new keys: `documentsHeading`, `docsToSubmit`, `docsDone`, `docsFromManna`, `docsEmpty`, `addDocument`, `docsDue(n)`.

- [ ] **Step 1: Add the copy**

In `services-copy.ts`, add to the interface:

```ts
  documentsHeading: string;
  docsToSubmit: string;
  docsDone: string;
  docsFromManna: string;
  docsEmpty: string;
  addDocument: string;
  docsDue: (n: number) => string;
```

`vi` values:

```ts
    documentsHeading: 'Giấy tờ',
    docsToSubmit: 'Bạn cần nộp',
    docsDone: 'Đã xong',
    docsFromManna: 'Manna gửi bạn',
    docsEmpty: 'Manna chưa yêu cầu giấy tờ nào cho dịch vụ này.',
    addDocument: 'Thêm giấy tờ khác',
    docsDue: (n) => `${n} giấy tờ cần nộp`,
```

`en` values:

```ts
    documentsHeading: 'Documents',
    docsToSubmit: 'For you to submit',
    docsDone: 'Done',
    docsFromManna: 'From Manna',
    docsEmpty: 'Manna has not asked for any documents for this service.',
    addDocument: 'Add another document',
    docsDue: (n) => (n === 1 ? '1 document to submit' : `${n} documents to submit`),
```

- [ ] **Step 2: Generalize the upload dialog (EB-3 unchanged)**

In `UploadDialog.tsx`:
- Imports: add `uploadJobDocument, addOtherJobDocument` to the `@/lib/portal/document-upload` import.
- Add above the component:

```tsx
export type UploadTarget = { kind: 'eb3'; caseId: string; people: PortalPerson[] } | { kind: 'job'; jobId: string };
```

- Props become `{ target, request, locale, onClose, onUploaded }` with `target: UploadTarget; request: Pick<PortalDocRequest, 'id' | 'title_en' | 'title_vi'> | null;` (drop `caseId` and `people`).
- In `submit`, replace the person read with `person = target.kind === 'eb3' ? String(form.get('person') ?? '') : '';` and the two calls with:

```tsx
        requestId =
          target.kind === 'eb3'
            ? await addOtherDocument(supabase, { caseId: target.caseId, dependentId: person === '' ? null : person, title: name })
            : await addOtherJobDocument(supabase, { jobId: target.jobId, title: name });
```

```tsx
      const comment = String(form.get('comment') ?? '');
      const result =
        target.kind === 'eb3'
          ? await uploadDocument(supabase, { caseId: target.caseId, requestId, file, comment })
          : await uploadJobDocument(supabase, { jobId: target.jobId, requestId, file, comment });
```

- Render the "For" (person) select only when `target.kind === 'eb3'`, mapping over `target.people`.

In `DocumentCenter.tsx`, change the `<UploadDialog …>` call to pass `target={{ kind: 'eb3', caseId: <the same case id expression it passes today>, people: <the same people expression> }}` instead of `caseId=` / `people=`.

In `UploadDialog.test.tsx`, change every render from `caseId="…" people={…}` to `target={{ kind: 'eb3', caseId: '…', people: … }}` (same values), and add:

```tsx
  it('adds and uploads a job document without asking for a person', async () => {
    // reuse this file's existing supabase mock helpers: rpc returns 'r9' for portal_add_other_job_document, upload ok, record ok
    render(<UploadDialog target={{ kind: 'job', jobId: 'j1' }} request={null} locale="en" onClose={() => {}} onUploaded={onUploaded} />);
    expect(screen.queryByLabelText('For')).toBeNull();
    fireEvent.change(screen.getByLabelText('Document name'), { target: { value: 'Lease' } });
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [new File(['%PDF'], 'lease.pdf', { type: 'application/pdf' })] } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Upload' })));
    expect(rpc).toHaveBeenCalledWith('portal_add_other_job_document', { p_job_id: 'j1', p_title: 'Lease' });
    expect(rpc).toHaveBeenCalledWith('portal_record_job_document_file', expect.objectContaining({ p_request_id: 'r9' }));
  });
```

Adapt variable names (`rpc`, `onUploaded`, how `rpc` returns data) to the mocks already in `UploadDialog.test.tsx`; keep the assertions.

In `ReceivedList.tsx`, change `function FileActions(` to `export function FileActions(`.

Run: `npx vitest run src/components/portal/documents`
Expected: PASS.

- [ ] **Step 3: Write the failing section test**

```tsx
// apps/website/src/components/portal/services/JobDocuments.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalJobDocuments } from '@/lib/portal/job-documents';

const load = vi.fn<(id: string) => Promise<PortalJobDocuments | null>>();
vi.mock('@/lib/portal/job-documents', async (orig) => ({ ...(await orig<typeof import('@/lib/portal/job-documents')>()), loadJobDocuments: (id: string) => load(id) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('../documents/UploadDialog', () => ({
  UploadDialog: (p: { target: { kind: string; jobId: string }; request: { id: string } | null; onClose: () => void; onUploaded: () => void }) => (
    <div role="dialog">
      dialog {p.target.kind} {p.target.jobId} {p.request?.id ?? 'other'}
      <button onClick={p.onUploaded}>finish</button>
      <button onClick={p.onClose}>close</button>
    </div>
  ),
}));

import { JobDocuments } from './JobDocuments';

afterEach(() => {
  cleanup();
  load.mockReset();
});

const file = { id: 'f1', storage_path: 'jobs/j1/m/f.pdf', file_name: 'ein.pdf', mime_type: 'application/pdf' as const, size_bytes: 2048, uploaded_by_staff: true, comment: null, created_at: '2026-12-07T00:00:00Z' };
const doc: PortalJobDocuments = {
  job_id: 'j1',
  requests: [
    { id: 'a', direction: 'to_client', source: 'staff', title_en: 'Passport', title_vi: 'Hộ chiếu', instructions: 'Both pages', due_on: '2026-01-01', status: 'action_required', review_note: 'Too blurry', updated_at: '', files: [] },
    { id: 'b', direction: 'to_client', source: 'client', title_en: 'Lease', title_vi: 'Lease', instructions: null, due_on: null, status: 'approved', review_note: null, updated_at: '', files: [{ ...file, id: 'f2', uploaded_by_staff: false, file_name: 'lease.pdf' }] },
    { id: 'm', direction: 'from_manna', source: 'staff', title_en: 'EIN letter', title_vi: 'Thư EIN', instructions: null, due_on: null, status: 'approved', review_note: null, updated_at: '', files: [file] },
  ],
};

describe('JobDocuments', () => {
  it('shows what to submit with the fix note, done documents and Manna files', async () => {
    load.mockResolvedValue(doc);
    render(<JobDocuments jobId="j1" locale="vi" copy={PORTAL_COPY.vi} onChanged={() => {}} />);
    const submit = await screen.findByRole('region', { name: 'Bạn cần nộp' });
    expect(within(submit).getByText('Hộ chiếu')).toBeTruthy();
    expect(within(submit).getByText('Cần làm lại')).toBeTruthy();
    expect(within(submit).getByText(/Too blurry/)).toBeTruthy();
    expect(within(submit).getByText(/Both pages/)).toBeTruthy();
    expect(within(submit).getByText(/Quá hạn/)).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Đã xong' })).getByText('Lease')).toBeTruthy();
    const manna = screen.getByRole('region', { name: 'Manna gửi bạn' });
    expect(within(manna).getByText('Thư EIN')).toBeTruthy();
    expect(within(manna).getByRole('button', { name: 'Tải về: Thư EIN' })).toBeTruthy();
    expect(load).toHaveBeenCalledWith('j1');
  });

  it('uploads into a request and reloads the list and the counts after', async () => {
    load.mockResolvedValue(doc);
    const onChanged = vi.fn();
    render(<JobDocuments jobId="j1" locale="en" copy={PORTAL_COPY.en} onChanged={onChanged} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Upload: Passport' }));
    expect(screen.getByRole('dialog').textContent).toContain('dialog job j1 a');
    await act(async () => fireEvent.click(screen.getByText('finish')));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    expect(onChanged).toHaveBeenCalled();
  });

  it('adds another document; closing the dialog still refreshes', async () => {
    load.mockResolvedValue({ job_id: 'j1', requests: [] });
    render(<JobDocuments jobId="j1" locale="en" copy={PORTAL_COPY.en} onChanged={() => {}} />);
    expect(await screen.findByText('Manna has not asked for any documents for this service.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add another document' }));
    expect(screen.getByRole('dialog').textContent).toContain('dialog job j1 other');
    fireEvent.click(screen.getByText('close'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows a retry when loading fails', async () => {
    load.mockResolvedValueOnce(null).mockResolvedValueOnce({ job_id: 'j1', requests: [] });
    render(<JobDocuments jobId="j1" locale="en" copy={PORTAL_COPY.en} onChanged={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load your documents.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });
});
```

Review Focus 4 (an added document must appear after closing) is covered because the real `UploadDialog.close()` calls `onUploaded` when it created a request without uploading — the section reloads on `onUploaded`.

- [ ] **Step 4: Run to see it fail**

Run: `npx vitest run src/components/portal/services/JobDocuments.test.tsx`
Expected: FAIL — cannot find `./JobDocuments`.

- [ ] **Step 5: Write `src/components/portal/services/JobDocuments.tsx`**

```tsx
'use client';

import { useEffect, useState } from 'react';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { canUpload, docTitle, fileTypeLabel, formatFileSize, isOverdue, todayIso } from '@/lib/portal/documents';
import { jobDocsDone, jobDocsFromManna, jobDocsToSubmit, loadJobDocuments, type PortalJobDocRequest, type PortalJobDocuments } from '@/lib/portal/job-documents';
import { formatDay } from '@/lib/portal/model';
import { DocStatusBadge } from '../documents/DocStatusBadge';
import { FileActions } from '../documents/ReceivedList';
import { UploadDialog } from '../documents/UploadDialog';

type State = { status: 'loading' } | { status: 'ready'; doc: PortalJobDocuments } | { status: 'error' };
type Dialog = { request: PortalJobDocRequest | null } | null;

/** One service's documents: what the client owes, what is done, and what Manna sent. Loads itself, like Conversation. */
export function JobDocuments({ jobId, locale, copy, onChanged }: { jobId: string; locale: PortalLocale; copy: PortalCopy; onChanged: () => void }) {
  const text = copy.documents;
  const page = copy.servicesPage;
  const [state, setState] = useState<State>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [openError, setOpenError] = useState(false);
  const today = todayIso();

  useEffect(() => {
    let alive = true;
    loadJobDocuments(jobId).then((doc) => {
      if (!alive) return;
      setState((prev) => (doc ? { status: 'ready', doc } : prev.status === 'ready' ? prev : { status: 'error' }));
    });
    return () => {
      alive = false;
    };
  }, [jobId, tick]);

  function changed() {
    setTick((n) => n + 1);
    onChanged();
  }

  const meta = (r: PortalJobDocRequest) => {
    const f = r.files[0];
    return f ? [fileTypeLabel(f.mime_type), formatFileSize(f.size_bytes), text.uploadedOn(formatDay(f.created_at, locale) ?? f.created_at), f.uploaded_by_staff ? text.byManna : text.byYou].join(' · ') : null;
  };

  const row = (r: PortalJobDocRequest, upload: boolean) => {
    const title = docTitle(r, locale);
    const due = r.due_on ? formatDay(r.due_on, locale) : null;
    const late = isOverdue(r.due_on, today);
    return (
      <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-charcoal">{title}</p>
            {r.direction === 'from_manna' ? (
              <DocStatusBadge status="uploaded" label={text.sentByManna} />
            ) : (
              <DocStatusBadge status={r.status} label={text.status[r.status]} />
            )}
          </div>
          {due && r.direction === 'to_client' && upload && (
            <p className={`text-xs ${late ? 'font-medium text-red-600' : 'text-muted-foreground'}`}>{late ? text.overdue(due) : text.dueOn(due)}</p>
          )}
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
          {meta(r) && <p className="text-xs text-muted-foreground">{meta(r)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {r.files[0] && <FileActions file={r.files[0]} title={title} text={text} onError={() => setOpenError(true)} />}
          {upload && canUpload(r) && (
            <button
              type="button"
              onClick={() => setDialog({ request: r })}
              aria-label={`${r.files.length > 0 ? text.uploadNew : text.upload}: ${title}`}
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90"
            >
              {r.files.length > 0 ? text.uploadNew : text.upload}
            </button>
          )}
        </div>
      </li>
    );
  };

  const group = (label: string, items: PortalJobDocRequest[], upload: boolean) =>
    items.length === 0 ? null : (
      <section aria-label={label} className="space-y-1">
        <h3 className="text-sm font-semibold text-charcoal">{label}</h3>
        <ul className="divide-y divide-border">{items.map((r) => row(r, upload))}</ul>
      </section>
    );

  return (
    <div className="space-y-4">
      {state.status === 'loading' && <p role="status" className="text-sm text-muted-foreground">…</p>}
      {state.status === 'error' && (
        <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
          {text.loadError}{' '}
          <button
            type="button"
            onClick={() => {
              setState({ status: 'loading' });
              setTick((n) => n + 1);
            }}
            className="font-semibold underline"
          >
            {text.retry}
          </button>
        </div>
      )}
      {state.status === 'ready' && (
        <>
          {openError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{text.openError}</p>}
          {state.doc.requests.length === 0 && <p className="text-sm text-muted-foreground">{page.docsEmpty}</p>}
          {group(page.docsToSubmit, jobDocsToSubmit(state.doc), true)}
          {group(page.docsDone, jobDocsDone(state.doc), false)}
          {group(page.docsFromManna, jobDocsFromManna(state.doc), false)}
          <button type="button" onClick={() => setDialog({ request: null })} className="text-sm font-semibold text-primary">
            {page.addDocument}
          </button>
        </>
      )}
      {dialog && (
        <UploadDialog
          target={{ kind: 'job', jobId }}
          request={dialog.request}
          locale={locale}
          onClose={() => setDialog(null)}
          onUploaded={changed}
        />
      )}
    </div>
  );
}
```

The retry button sets state inside a click handler (allowed); the effect sets state only inside `.then` (lint rule). The loading text "…" is intentionally minimal; if `copy.messages.loading` reads well here, use it instead.

- [ ] **Step 6: Put the section on the service page**

`ServiceDetail.tsx`:
- Import `import { JobDocuments } from './JobDocuments';`.
- Props become `{ job, copy, locale, onRead, onDocsChanged }` with `onDocsChanged: () => void`.
- Between the steps `</section>` and the messages `<section …>`, add:

```tsx
      <section aria-label={text.documentsHeading} className="rounded-2xl border border-border bg-white p-5">
        <h2 className="text-lg font-semibold text-charcoal">{text.documentsHeading}</h2>
        <div className="mt-4">
          <JobDocuments key={job.id} jobId={job.id} locale={locale} copy={copy} onChanged={onDocsChanged} />
        </div>
      </section>
```

`ServiceDetail.test.tsx`: add a mock next to the Conversation mock and pass the new prop everywhere `<ServiceDetail` is rendered (`onDocsChanged={() => {}}`):

```tsx
vi.mock('./JobDocuments', () => ({ JobDocuments: (p: { jobId: string }) => <p>documents {p.jobId}</p> }));
```

and add a test:

```tsx
  it('shows the documents section between the steps and the messages', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    const regions = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'));
    expect(regions).toEqual(['Steps', 'Documents', 'Messages with Manna']);
    expect(screen.getByText('documents j1')).toBeTruthy();
  });
```

(The existing helper `items()` uses `within(screen.getByRole('list'))`; the mocked `JobDocuments` renders no list, so it still finds the single steps list.)

`app/[locale]/portal/(main)/services/[id]/page.tsx`: pass `onDocsChanged={() => {}}` for now. The provider gains `reloadJobDocsDue` in Task 7, which replaces this with `onDocsChanged={reloadJobDocsDue}`.

- [ ] **Step 7: Run the website suite, types and lint**

Run: `npx vitest run src/components/portal src/lib/portal` then `npx tsc --noEmit` then `npm run lint`
Expected: PASS; tsc clean; no new lint errors.

- [ ] **Step 8: Commit**

```bash
git add apps/website/src/lib/portal/services-copy.ts apps/website/src/components/portal/documents/UploadDialog.tsx apps/website/src/components/portal/documents/UploadDialog.test.tsx apps/website/src/components/portal/documents/DocumentCenter.tsx apps/website/src/components/portal/documents/ReceivedList.tsx apps/website/src/components/portal/services/JobDocuments.tsx apps/website/src/components/portal/services/JobDocuments.test.tsx apps/website/src/components/portal/services/ServiceDetail.tsx apps/website/src/components/portal/services/ServiceDetail.test.tsx "apps/website/src/app/[locale]/portal/(main)/services/[id]/page.tsx"
git commit -m "feat(portal): documents section on the service page"
```

(Include `services-copy.test.ts` if you changed it.)

---

### Task 7: "N documents to submit" pill and provider counts

**Files:**
- Modify: `apps/website/src/components/portal/PortalDataProvider.tsx`, `PortalDataProvider.test.tsx`
- Modify: `apps/website/src/components/portal/JobCard.tsx`, `JobCard.test.tsx`
- Modify: `apps/website/src/components/portal/services/ServicesList.tsx`, `overview/OtherServices.tsx`, `overview/Overview.tsx`, `PortalView.tsx`
- Modify: `apps/website/src/app/[locale]/portal/(main)/page.tsx`, `apps/website/src/app/[locale]/portal/(main)/services/page.tsx`, `apps/website/src/app/[locale]/portal/(main)/services/[id]/page.tsx`

**Interfaces:**
- Consumes: `loadJobDocsDue` (Task 5), `servicesPage.docsDue` (Task 6).
- Produces: `PortalContextValue.jobDocsDue: Record<string, number>`, `reloadJobDocsDue: () => void`; provider prop `jobDocsLoader?: () => Promise<Record<string, number> | null>` (default `loadJobDocsDue`); `JobCard` prop `docsDue?: number`; `ServicesList` prop `docsDue?: Record<string, number>`; `OtherServices`/`Overview`/`PortalView` prop `jobDocsDue?: Record<string, number>`.

- [ ] **Step 1: Write the failing tests**

In `PortalDataProvider.test.tsx`, add (reuse `withJobs`, `noDocs`, `noFamily`, `noUnread`, `noProfile`, `ready` from the file):

```tsx
describe('job document counts', () => {
  function DocsProbe() {
    const { jobDocsDue, reloadJobDocsDue } = usePortalData();
    return (
      <div>
        <p data-testid="docs-due">{JSON.stringify(jobDocsDue)}</p>
        <button onClick={reloadJobDocsDue}>reload docs</button>
      </div>
    );
  }
  const withJobs: PortalState = {
    status: 'ready',
    notice: null,
    data: { ...EMPTY_PORTAL, jobs: [{ id: 'j1', service_type: 'business', template_key: null, title_en: null, title_vi: null, status: 'open', updated_at: '2026-12-01T00:00:00Z', steps: [] }] },
  };
  const noJobUnread = async () => ({});

  it('loads counts for clients with jobs, reloads on request and keeps them when a reload fails', async () => {
    const loader = vi.fn<() => Promise<Record<string, number> | null>>().mockResolvedValueOnce({ j1: 2 }).mockResolvedValueOnce(null).mockResolvedValueOnce({ j1: 0 });
    render(<PortalDataProvider loader={async () => withJobs} documentsLoader={noDocs} familyLoader={noFamily} unreadLoader={noUnread} jobUnreadLoader={noJobUnread} jobDocsLoader={loader} profileLoader={noProfile}><DocsProbe /></PortalDataProvider>);
    await waitFor(() => expect(screen.getByTestId('docs-due').textContent).toBe('{"j1":2}'));
    fireEvent.click(screen.getByText('reload docs'));
    await waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('docs-due').textContent).toBe('{"j1":2}');
    fireEvent.click(screen.getByText('reload docs'));
    await waitFor(() => expect(screen.getByTestId('docs-due').textContent).toBe('{"j1":0}'));
  });

  it('does not ask when the client has no jobs', async () => {
    const loader = vi.fn(async () => ({}));
    render(<PortalDataProvider loader={async () => ready([])} documentsLoader={noDocs} familyLoader={noFamily} unreadLoader={noUnread} jobUnreadLoader={noJobUnread} jobDocsLoader={loader} profileLoader={noProfile}><DocsProbe /></PortalDataProvider>);
    await waitFor(() => expect(screen.getByTestId('docs-due').textContent).toBe('{}'));
    expect(loader).not.toHaveBeenCalled();
  });
});
```

(If `withJobs` is already defined at file scope by the existing job-unread describe, move it out and share it instead of duplicating.)

In `JobCard.test.tsx`, add:

```tsx
  it('shows how many documents the client still has to submit', () => {
    const { rerender } = render(<JobCard record={job} copy={PORTAL_COPY.en} locale="en" docsDue={0} />);
    expect(screen.queryByText(/to submit/)).toBeNull();
    rerender(<JobCard record={job} copy={PORTAL_COPY.en} locale="en" docsDue={2} />);
    expect(screen.getByText('2 documents to submit')).toBeTruthy();
    rerender(<JobCard record={job} copy={PORTAL_COPY.vi} locale="vi" docsDue={1} />);
    expect(screen.getByText('1 giấy tờ cần nộp')).toBeTruthy();
  });
```

(Use the job fixture name the file already defines.)

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/components/portal/PortalDataProvider.test.tsx src/components/portal/JobCard.test.tsx`
Expected: FAIL (unknown prop / missing context fields).

- [ ] **Step 3: Provider**

In `PortalDataProvider.tsx`:
- Import `import { loadJobDocsDue } from '@/lib/portal/job-documents';`.
- Add to `PortalContextValue`: `jobDocsDue: Record<string, number>;` and `reloadJobDocsDue: () => void;`.
- Add prop `jobDocsLoader = loadJobDocsDue,` typed `jobDocsLoader?: () => Promise<Record<string, number> | null>;`.
- State: `const [jobDocsDue, setJobDocsDue] = useState<Record<string, number>>({});` and `const [jobDocsAttempt, setJobDocsAttempt] = useState(0);`.
- Effect after the job-unread effect:

```tsx
  useEffect(() => {
    if (!hasJobs) return;
    let alive = true;
    jobDocsLoader().then((next) => {
      if (alive && next) setJobDocsDue(next);
    });
    return () => {
      alive = false;
    };
  }, [hasJobs, jobDocsLoader, jobDocsAttempt]);

  const reloadJobDocsDue = useCallback(() => setJobDocsAttempt((n) => n + 1), []);
```

- Add `jobDocsDue, reloadJobDocsDue` to the `useMemo` value object and its dependency array.

- [ ] **Step 4: Pill and plumbing**

`JobCard.tsx`: signature `{ record, copy, locale, unread = 0, docsDue = 0 }` with `docsDue?: number`; after the unread pill, add:

```tsx
        {docsDue > 0 && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{copy.servicesPage.docsDue(docsDue)}</span>
        )}
```

`ServicesList.tsx`: add prop `docsDue = {}` typed `docsDue?: Record<string, number>`, and pass `docsDue={docsDue[j.id]}` to both `JobCard` uses.

`OtherServices.tsx`, `PortalView.tsx`: add prop `jobDocsDue = {}` typed `jobDocsDue?: Record<string, number>`, pass `docsDue={jobDocsDue[j.id]}` to `JobCard`.

`Overview.tsx`: add prop `jobDocsDue = {}` (typed like `jobUnread`) and pass `jobDocsDue={jobDocsDue}` to `<OtherServices …>`.

`app/[locale]/portal/(main)/page.tsx`: read `jobDocsDue` from `usePortalData()`, pass `jobDocsDue={jobDocsDue}` to `<Overview …>` and `<PortalView …>`.

`app/[locale]/portal/(main)/services/page.tsx`: read `jobDocsDue`, pass `docsDue={jobDocsDue}` to `<ServicesList …>`.

`app/[locale]/portal/(main)/services/[id]/page.tsx`: read `reloadJobDocsDue` from `usePortalData()` and pass `onDocsChanged={reloadJobDocsDue}` (replacing the placeholder from Task 6).

- [ ] **Step 5: Run the website suite, types and lint**

Run: `npx vitest run` then `npx tsc --noEmit` then `npm run lint`
Expected: PASS; tsc clean; no new lint errors.

- [ ] **Step 6: Commit**

```bash
git add apps/website/src/components/portal/PortalDataProvider.tsx apps/website/src/components/portal/PortalDataProvider.test.tsx apps/website/src/components/portal/JobCard.tsx apps/website/src/components/portal/JobCard.test.tsx apps/website/src/components/portal/services/ServicesList.tsx apps/website/src/components/portal/overview/OtherServices.tsx apps/website/src/components/portal/overview/Overview.tsx apps/website/src/components/portal/PortalView.tsx "apps/website/src/app/[locale]/portal/(main)/page.tsx" "apps/website/src/app/[locale]/portal/(main)/services/page.tsx" "apps/website/src/app/[locale]/portal/(main)/services/[id]/page.tsx"
git commit -m "feat(portal): documents-to-submit pill on service cards"
```

---

## After the tasks (controller, not a subagent task)

1. Final whole-branch review (Opus), one fix wave, scoped re-review.
2. ROADMAP: add the F3 line (code done, migration 033 pending owner apply) in `docs/ROADMAP.md`; commit `docs(roadmap): portal slice F3 documents per service`.
3. Owner gate: send the full 033 SQL (code block + `pbcopy`), then a structure query, then the role matrix (rolled back; seed a foreign client; promote the plain user to staff inside the block; prove EB-3 staff storage still works, non-admin staff cannot touch `jobs/…`, client flows per spec §5), then a residue check including `storage.objects` under `jobs/`.
4. Merge + push only on the owner's yes; `git pull --ff-only`; memory note "next migration 034".

Deploy note: the jobs list query embeds `job_document_requests`, so the internal app must not deploy before 033 is applied — the merge happens after the apply, as above.
