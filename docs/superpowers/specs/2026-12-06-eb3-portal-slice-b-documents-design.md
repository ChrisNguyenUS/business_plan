# EB-3 Client Portal — Slice B: Document Center

Date: 2026-12-06 · Status: draft for owner review · Apps: `website` (portal) + `internal_app` (staff screens, migration 027)

Parent request: "Manna One Solution — Client Portal UX/UI Upgrade" (owner prompt 2026-12-05), section 9 "Document Center". Slice A (shell, Overview, Case Details, migration 026) shipped 2026-12-06 (main 7f501fc3); spec `2026-12-06-eb3-portal-slice-a-design.md`.

## 1. Understanding (agreed with owner 2026-12-06)

- **Goal:** an EB-3 client sees which documents Manna needs from each family member, uploads them, re-uploads when asked, and downloads documents Manna provides. Staff request, review (approve / action required with a reason), add client-visible and internal notes, upload for the client, and send documents to the client.
- **Constraint (owner 2026-12-05):** database stays in sync with the internal app — migration `027` in `apps/internal_app/supabase/migrations/`; every portal-visible field has a staff editor in the same slice.
- **Owner decisions:**
  - Requests come from a **standard EB-3 checklist** staff generate with one click, then edit (add, remove, rename).
  - Clients may upload an **unrequested "Other" document** (choose person, name it); staff review it like any other.
  - **10 MB** per file; **PDF, JPG/JPEG, PNG** only.
  - **Categories are editable by staff (admin)** in the internal app.
- **Assumptions:** EB-3 only (other services → slice F). No email notifications (→ slice D). Reuse the existing private `documents` bucket (0 objects). The old `public.documents` table belongs to `cases` (N-400 style) and is not touched.
- **Out of scope:** emails, in-page file preview (files open via a short-lived signed URL in a new tab), non-EB-3 documents, orphan-object cleanup.

## 2. Upload approach

The browser uploads straight to the private `documents` bucket with the client's own session; Storage RLS only lets a client **insert** into an open request of their own case, never update or delete. A SECURITY DEFINER RPC then records the file. Chosen over a Next.js API route with the service-role key because Vercel caps request bodies at 4.5 MB (10 MB files would fail), it needs no service-role key on the website, and it matches how the portal already reads data (browser client + RPC).

Known gap: if the upload succeeds but the record RPC fails, the object stays orphaned and invisible. Accepted for slice B; listed as a follow-up.

## 3. Data model (migration 027)

### 3.1 `document_categories`

| Column | Notes |
|---|---|
| `id` | uuid PK |
| `name_en`, `name_vi` | text, 1–80 chars |
| `position` | int, display order |
| `archived` | bool default false (hidden from new requests; existing requests keep it) |
| `system_key` | nullable, unique: `personal_identity` (checklist items) or `other` (client "Other" uploads); a system category cannot be archived |
| `created_at` | timestamptz |

Seed: Personal Identity / Nhân thân · Immigration / Di trú · Agreements & Forms / Thỏa thuận & biểu mẫu · Supporting Evidence / Bằng chứng bổ sung · Manna Correspondence / Thư từ Manna · Other / Khác. A category used by any request cannot be deleted (FK `ON DELETE RESTRICT`); admins archive it instead.

RLS: staff + admin SELECT; admin INSERT/UPDATE. No DELETE (archive instead). Clients get category names only through the RPC.

### 3.2 `eb3_document_requests` (one row per document)

| Column | Notes |
|---|---|
| `id` | uuid PK |
| `eb3_case_id` | FK `eb3_cases` ON DELETE CASCADE |
| `dependent_id` | nullable FK `eb3_dependents` ON DELETE CASCADE; NULL = principal |
| `category_id` | FK `document_categories` ON DELETE RESTRICT |
| `direction` | `to_client` (client must submit) / `from_manna` (Manna provides) |
| `source` | `staff` / `client` (client's "Other" upload) |
| `template_key` | nullable text; set for checklist items so regeneration skips existing ones; partial unique index on `(eb3_case_id, coalesce(dependent_id, '00000000-0000-0000-0000-000000000000'), template_key) WHERE template_key IS NOT NULL` |
| `title_en`, `title_vi` | text 1–200; `title_vi` nullable (falls back to `title_en`) |
| `required` | bool default true |
| `requested_on` | date default today |
| `due_on` | nullable date |
| `instructions` | nullable ≤ 2000, client-visible |
| `status` | `required`, `uploaded`, `under_review`, `approved`, `action_required`, `not_applicable` |
| `review_note` | nullable ≤ 2000, client-visible (reason for action required, or any note to the client) |
| `internal_note` | nullable ≤ 2000, never leaves the database |
| `created_by`, `created_at`, `updated_at` | audit |
| `client_updated_at` | moves only when a client-visible field changes (same rule as `eb3_milestones` in 026) |

- `from_manna` rows are created with status `approved` and need no client action.
- Status flow: `required → uploaded → under_review → approved`; `under_review/uploaded → action_required → uploaded …`; staff can set `not_applicable` any time and reset to `required`.
- A `dependent_id` must belong to the same case (trigger check).

### 3.3 `eb3_document_files` (one row per uploaded version)

| Column | Notes |
|---|---|
| `id` | uuid PK |
| `request_id` | FK `eb3_document_requests` ON DELETE CASCADE |
| `storage_path` | text UNIQUE, `eb3/<case_id>/<request_id>/<uuid>.<ext>` |
| `file_name` | original name ≤ 200 |
| `mime_type` | `application/pdf`, `image/jpeg`, `image/png` |
| `size_bytes` | 1 – 10 485 760 |
| `uploaded_by` | FK `profiles` |
| `uploaded_by_staff` | bool |
| `comment` | nullable ≤ 1000 (client's optional comment) |
| `created_at` | timestamptz |

Versions are never overwritten: every upload is a new row and a new object. The newest row is the current version. Only admins may delete a file row (and its object).

### 3.4 Audit

`eb3_events` gains kind `document_update` (staff-only, `client_visible` always false, body describes the change without note text), plus nullable `document_request_id`. The `eb3_events_kind_check` and `eb3_events_shape` CHECKs are extended. Written by the staff actions, and by the client record RPC ("client uploaded …").

### 3.5 Storage (`documents` bucket)

- Bucket: `file_size_limit = 10485760`, `allowed_mime_types = {application/pdf, image/jpeg, image/png}` (Storage enforces both server-side; staff uploads follow the same limits).
- Staff policies from 019 stay (staff read/upload/update, admin remove).
- New client policies, both through SECURITY DEFINER helpers (`REVOKE … FROM PUBLIC, anon`, `GRANT EXECUTE … TO authenticated`, `search_path = ''`):
  - **INSERT** when `portal_can_upload_document(name)`: path is `eb3/<case>/<request>/<file>`, the case belongs to the caller (`clients.user_id = auth.uid()`), the request belongs to that case, `direction = 'to_client'`, status in `required`, `uploaded`, `under_review`, `action_required`.
  - **SELECT** when `portal_can_read_document(name)`: a file row with that `storage_path` exists on a request of the caller's case.
  - No client UPDATE or DELETE.

### 3.6 Client RPCs

All SECURITY DEFINER, `search_path = ''`, `REVOKE ALL … FROM PUBLIC, anon`, `GRANT EXECUTE … TO authenticated`, explicit `jsonb_build_object` keys (never `to_jsonb`, never `internal_note`).

- `portal_my_documents()` → per EB-3 case of the caller: requests (id, person name + relation, category names, direction, source, titles, required, requested_on, due_on, instructions, status, review_note, client_updated_at) with their files (id, storage_path, file_name, mime_type, size_bytes, uploaded_by_staff, comment, created_at), plus the case's people (principal first name + dependents) for the "Other" picker.
- `portal_record_document_file(request_id, storage_path, file_name, mime_type, size_bytes, comment)` → checks ownership and open status, that `storage_path` starts with `eb3/<case>/<request>/`, and that `storage.objects` has that object in bucket `documents` with `owner = auth.uid()`; inserts the file row, sets status `uploaded`, writes the audit event. Returns the new file id. Mime type and size are taken from the Storage object's metadata when present (the browser's values are only a fallback), and the object must be owned by the caller (storage.objects.owner_id = auth.uid()).
- `portal_add_other_document(eb3_case_id, dependent_id, title)` → creates a `to_client`, `source = 'client'`, `required = false` request in category "Other" for the caller's own case; returns its id. Title 1–200 chars.

### 3.7 Standard EB-3 checklist (template in code, `internal_app/src/lib/eb3/document-checklist.ts`)

| Person | Items (template_key) |
|---|---|
| Principal | Passport (`passport`), Birth certificate (`birth_certificate`), Police clearance (`police_clearance`), 2×2 photo (`photo`), Marriage certificate (`marriage_certificate`, only if a spouse exists) |
| Spouse | Passport, Birth certificate, Police clearance |
| Child | Passport, Birth certificate, Police clearance if age ≥ 16 (from `date_of_birth`; unknown DOB → included) |

All "Personal Identity", required, bilingual titles. "Generate" inserts only missing `(person, template_key)` pairs; it never touches existing rows.

## 4. Portal UI (website)

Route `/[locale]/portal/documents` inside the existing `portal/(main)` group. Nav item "Documents / Giấy tờ" after Case Details, shown only with ≥ 1 EB-3 case (same rule as slice A). `PortalDataProvider` calls `portal_my_documents()` alongside `portal_my_services()` (once, for EB-3 clients only) because both Overview and the Documents page use it; a documents failure shows an error on the Documents page and simply omits document items on Overview. The provider exposes a `reloadDocuments()` used after an upload.

- **Summary counts:** To submit, Received, Under review (`uploaded` + `under_review`), Approved, Action required (accented when > 0). `not_applicable` and `from_manna` rows are excluded from "To submit".
- **Tab "To submit":** `to_client` requests not approved / not applicable, grouped by person (principal, spouse, children). Row: title, person, Required/Optional, requested date, due date (overdue in red), status badge (shared `StatusBadge`), Manna's instructions, the action-required reason, button **Upload** or **Upload new version**. Footer button **+ Upload another document**.
- **Tab "Received":** every file (client uploads and Manna documents), newest first. Row: title, person, category, upload date, file type, size, review status, actions **View** (signed URL, new tab), **Download** (signed URL with download), **Upload new version** (when the request is still open). Older versions behind an expander.
- **Upload modal:** document name (editable + person picker only for "Other"), drag-and-drop or file picker, "PDF, JPG, PNG · up to 10 MB", optional comment, progress state, clear success / error. Type and size are checked in the browser before upload; Storage enforces them again. Object name = random uuid + extension (never the client's file name).
- Signed URLs: `createSignedUrl(path, 300)`; never public URLs.
- States: skeleton, error with retry, empty ("Manna has not requested any documents yet."). All copy in `copy.ts` (vi + en). Mobile: single column, no horizontal overflow.

### Overview integration (slice A)

- Stat card **Documents received** (count of requests with ≥ 1 file, `to_client`) — slice A left its place empty on purpose.
- **Next actions** add required `to_client` requests in `required` or `action_required`, soonest due date first, each linking to the Documents page.
- **Recent activity** adds document lines from client-visible changes ("Passport (John) approved", "Manna sent: Service agreement") using `client_updated_at`; never note text from staff-only fields.

## 5. Internal app

- **Case page card "Documents"** (with the "The client will be able to see this" note): buttons **Generate standard checklist**, **+ Add document**, **+ Send document to client** (`from_manna`: pick category, title, upload file). List grouped by person; per request: status, file versions (signed URL view), actions **Under review**, **Approve**, **Action required** (reason required), **Not applicable**, client note (`review_note`), internal note, **Upload for client**, edit, delete (only when no files; with files admin only).
- Every staff change writes a `document_update` event (staff-only).
- **Settings → Document categories** (admin): add, rename vi/en, reorder, archive.
- Validation in `lib/eb3/validation.ts`-style pure functions; DB access in `eb3-db.ts`-style module; server actions in `src/actions/`.

## 6. Security

- Clients touch the new tables only through the three RPCs; ownership is `clients.user_id = auth.uid()` (as 025/026).
- `internal_note` never appears in RPC output; staff-only events never reach the client.
- Every new table: RLS on, `REVOKE ALL … FROM anon, PUBLIC, authenticated`, then grant only what the policies use; every policy uses `is_staff_or_admin()` / `is_admin()` (`authenticated` is not staff).
- Clients can never update or delete storage objects or file rows.

## 7. Testing and verification

- Unit: status counts, grouping by person, checklist generation (missing-only, spouse → marriage certificate, child age 16 boundary, unknown DOB), browser file checks (type, 10 MB boundary), next-action ordering by due date, activity lines.
- Migration contract tests (`migration-027.test.ts`): new kind/CHECKs, RLS + REVOKE on every table, bucket limits, client storage policies have INSERT + SELECT only, RPCs never select `internal_note`, no `to_jsonb`.
- Component tests: Documents page with full data, empty, action required, upload modal errors; Overview with document actions; staff Documents card and categories page.
- Prod: owner approval, apply 027, then a rolled-back role matrix — client uploads only into an open request of their own case, cannot write into another case or a closed request, cannot update/delete objects, reads only own files; stranger and anon see nothing; staff reviews; `internal_note` absent. Zero residue.
- `pnpm build` both apps; ROADMAP entry + owner to-dos (test upload from a phone).

## 8. Risks

- Orphaned objects if the record RPC fails after upload (accepted, follow-up).
- Bucket limits also bind staff uploads (staff can only send PDF/JPG/PNG ≤ 10 MB).
- Storage RLS helper functions run on every object access in the bucket; they are small indexed lookups.
