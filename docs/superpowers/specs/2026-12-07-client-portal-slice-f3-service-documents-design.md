# Client Portal — Slice F3: documents per service (design)

Date: 2026-12-07 · Status: approved in chat, awaiting written-spec review · Apps: `internal_app` (migration 033 + staff UI) + `website` (portal)

Parent: slice F split (2026-12-07) — F1 services list/detail (shipped, 031), F2 messages per service (shipped, main 3147a9bd, 032), **F3 documents per service**. Next: **F4** — a staff "Email the client about documents" button for EB-3 cases and services (pre-filled with the outstanding documents, editable before sending); designed separately after F3.

Slice B (EB-3 documents, migration 027) is the model: requests with a status, file versions in the private `documents` bucket, client uploads straight to Storage and then records the file through an RPC.

## 1. Decisions (owner, 2026-12-07)

- **Both directions:** Manna asks the client for documents (client uploads, staff review), and Manna sends finished documents to the client (Certificate of Filing, EIN letter, Operating Agreement) for download.
- **Own section** on the service detail page (not attached to steps).
- **Own tables** (`job_document_requests`, `job_document_files`); the EB-3 document tables, functions and policies are not changed.
- **Clients may add their own documents** ("Add another document": name it, upload).
- **No automatic email** in F3 (F4 adds a staff-triggered, editable email).
- **Admin-only for staff**, like jobs (010) and job messages (032).

Out of scope: email (F4), documents tied to steps, auto-created requests from job templates, document categories/dependents/EB-3 templates, staff file deletion UI beyond deleting an empty request.

## 2. Data — migration `033_job_documents.sql` (internal_app, one transaction)

### 2.1 `public.job_document_requests`
| column | type / rule |
|---|---|
| id | uuid PK default gen_random_uuid() |
| job_id | uuid NOT NULL → jobs(id) ON DELETE CASCADE |
| direction | text NOT NULL CHECK in ('to_client', 'from_manna') |
| source | text NOT NULL default 'staff' CHECK in ('staff', 'client') |
| title_en | text NOT NULL, 1–200 chars after trim |
| title_vi | text NULL, 1–200 chars after trim when set |
| instructions | text NULL, ≤ 2000 |
| due_on | date NULL |
| status | text NOT NULL default 'required' CHECK in ('required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable') |
| review_note | text NULL, ≤ 2000 (shown to the client) |
| internal_note | text NULL, ≤ 2000 (staff only) |
| created_by | uuid NULL → profiles(id) ON DELETE SET NULL |
| created_at, updated_at, client_updated_at | timestamptz NOT NULL default now() |

- `CONSTRAINT job_document_requests_manna_shape CHECK (direction = 'to_client' OR source = 'staff')`.
- A `from_manna` request has status `approved` once a file exists (the staff UI sets it); the client only downloads it.
- Indexes: `(job_id)`, `(created_by)`, partial `(job_id) WHERE status = 'uploaded'` (staff "new documents" count).
- Trigger `job_document_requests_touch` (BEFORE INSERT OR UPDATE, `SET search_path = ''`): on insert sets created_by = auth.uid() (when null), timestamps; on update sets updated_at = now(), moves client_updated_at only when a client-visible field changes (title_en, title_vi, instructions, due_on, status, review_note), and refuses changing id, job_id, direction, source (23514). REVOKE EXECUTE from PUBLIC, anon, authenticated.

### 2.2 `public.job_document_files`
| column | type / rule |
|---|---|
| id | uuid PK |
| request_id | uuid NOT NULL → job_document_requests(id) ON DELETE CASCADE |
| storage_path | text NOT NULL UNIQUE CHECK `^jobs/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$` |
| file_name | text NOT NULL, 1–200 chars |
| mime_type | CHECK in ('application/pdf', 'image/jpeg', 'image/png') |
| size_bytes | integer 1–10485760 |
| uploaded_by | uuid NULL → profiles(id) ON DELETE SET NULL |
| uploaded_by_staff | boolean NOT NULL |
| comment | text NULL, ≤ 1000 |
| created_at | timestamptz NOT NULL default now() |

- Trigger `job_document_files_check` (BEFORE INSERT, `SET search_path = ''`): storage_path must start with `jobs/<request's job_id>/<request_id>/`, else 23514. Files are never updated (no UPDATE grant/policy).
- Indexes: `(request_id, created_at DESC)`, `(uploaded_by)`.

### 2.3 Access
- Both tables: RLS on; `REVOKE ALL … FROM anon, PUBLIC, authenticated`; `GRANT SELECT, INSERT, UPDATE, DELETE` (requests) / `SELECT, INSERT, DELETE` (files) `TO authenticated`; every policy is `(SELECT public.is_admin())`. Non-admin staff and clients read nothing directly.
- **Storage (bucket `documents`):** the four 019 staff policies are re-created so a path under `jobs/` needs an admin: staff read/upload/update gain `AND (name NOT LIKE 'jobs/%' OR (SELECT public.is_admin()))`; admin remove unchanged. EB-3 paths keep staff access. The 027 client policies are not changed.
- New client storage policies `documents bucket client upload job` (INSERT) and `documents bucket client read job` (SELECT) using two new SECURITY DEFINER helpers:
  - `portal_can_upload_job_document(object_name text)`: well-formed `jobs/<job>/<request>/<uuid>.(pdf|jpg|png)` name, the request belongs to that job, the job's client has `user_id = auth.uid()`, direction `to_client`, status in ('required', 'uploaded', 'under_review', 'action_required').
  - `portal_can_read_job_document(object_name text)`: a recorded `job_document_files` row with that path on one of the caller's jobs (either direction).

### 2.4 Client RPCs (SECURITY DEFINER, `SET search_path = ''`, REVOKE ALL FROM PUBLIC, anon; GRANT EXECUTE TO authenticated)
Ownership: the job's `clients.user_id = auth.uid()`; unknown/foreign → `42501 'Unknown service.'` (or `'This document is not open for upload.'` for a closed request).

| function | returns | rules |
|---|---|---|
| `portal_my_job_documents(p_job_id uuid)` | `{ job_id, requests: [ { id, direction, source, title_en, title_vi, instructions, due_on, status, review_note, updated_at (= client_updated_at), files: [ { id, file_name, mime_type, size_bytes, storage_path, uploaded_by_staff, comment, created_at } ] } ] }` | to_client requests first, then from_manna; within each, created_at; files newest first; `from_manna` requests only when they have at least one file; never internal_note, created_by, uploaded_by |
| `portal_record_job_document_file(p_request_id uuid, p_storage_path text, p_file_name text, p_mime_type text, p_size_bytes integer, p_comment text)` | `uuid` | request is the caller's, to_client, open status (else 42501); path prefix `jobs/<job>/<request>/` (else 22023 'Wrong file path.'); the object exists in storage with matching size and mime (else 22023 'The file was not uploaded.'); inserts the file (uploaded_by_staff false), sets request status 'uploaded' |
| `portal_add_other_job_document(p_job_id uuid, p_title text)` | `uuid` (request id) | caller's job (any status); title 1–200 after trim (22023); ≤ 50 client-added requests per job (22023 'Too many added documents on this service.'); inserts to_client, source client, status required |
| `portal_job_document_counts()` | `jsonb [ { job_id, due } ]` | every job of the caller, newest first; due = to_client requests with status in ('required', 'action_required') |

The existing `portal_my_services()` is not changed.

## 3. Internal app (staff, admin-only)

- **Job page** (`/jobs/[id]`): a **Documents** card between Steps and Messages, two groups:
  - *From client:* each request with title, status, due date, client's comment, file versions (open via signed URL), review actions **Approve**, **Needs changes** (requires a note shown to the client → `action_required`), **Not needed** (`not_applicable`); edit title/instructions/due date/internal note; delete only when the request has no files.
  - *From Manna:* each document with its files; **Upload** a new version (staff upload to `jobs/<job>/<request>/<uuid>.<ext>`, insert file row with uploaded_by_staff true, set status `approved`).
  - **Add document** form: direction, title EN (required), title VI, instructions, due date; for from_manna the file upload follows on the new row.
  - Opening the page does not change status (status changes only by staff action).
- **Jobs list** (`/jobs`): a "N new documents" chip on jobs with requests in status `uploaded`; the client detail page's job list shows the same chip.
- Server actions read/write the tables under RLS (admin-only); the code follows the EB-3 document modules' patterns in separate job modules (EB-3 has dependents, categories and templates that jobs do not).

## 4. Portal (website)

- **Service detail page:** a **Documents / Giấy tờ** section between the steps and "Messages with Manna":
  - *For you to submit:* to_client requests with title (VI title when VI and set), instructions, due date, status badge, Manna's review note when action is needed, file versions; **Upload** (PDF/JPG/PNG ≤ 10 MB, optional comment) while the status is open; **Add another document** (name, then upload).
  - *From Manna:* from_manna documents with a download link per file (signed URL).
  - Completed services still show and download documents; upload stays possible for open requests.
- Reuse the EB-3 portal document components (status badge, upload dialog, lists) by making them accept a thread kind (`'eb3' | 'job'`), as F2 did with `Conversation`; the EB-3 Documents page behaves exactly as today.
- **Counts:** `PortalDataProvider` loads `portal_job_document_counts()` (`jobDocsDue: Record<jobId, number>`) for clients with jobs, reloaded after an upload; `JobCard` shows "N documents to submit / N giấy tờ cần nộp" next to the unread-message pill.
- Copy EN + VI in `services-copy.ts` (documents strings) reusing `documents-copy.ts` where the EB-3 wording fits.

## 5. Security checks after apply
Structure query (new tables RLS on and no anon/PUBLIC grants; new functions definer, `search_path=""`, anon cannot execute; trigger functions not executable by clients; storage policies). Role matrix (rolled back), with a seeded foreign client and the plain user promoted to staff inside the block:
- anon denied on the 4 RPCs and 2 helpers;
- plain user: 42501 on a job, `[]` counts, no direct rows;
- client: reads only own job documents (no internal_note/created_by/uploaded_by in payload), adds a document (51st refused), records a file only for an open to_client request on own job with a matching storage object, cannot record on a from_manna or approved request, cannot read/upload a foreign job's path, no direct table access;
- non-admin staff: no job document rows, no read/upload of `jobs/…` objects, EB-3 document rows and `eb3/…` objects still allowed;
- admin: full access; path check trigger rejects a file path under another job; job_id/direction cannot change.
Residue check after (including storage objects).

## 6. Testing
- internal_app (Jest): migration-033 contract (tables, CHECKs, triggers, admin-only policies, storage policy rewrite keeps EB-3 staff access, RPC hardening and ownership, payload never includes staff-only fields); job documents data layer and actions (create, review transitions, from_manna upload sets approved, delete only without files); job page Documents card; jobs list chip.
- website (Vitest): job document loaders/parsers, upload and add-other flows for jobs, shared components with both kinds (EB-3 unchanged), service detail section, JobCard due pill, provider counts.

## 7. Rollout
Owner yes → apply 033 (SQL editor) → structure query → role matrix → residue check → merge/push → owner smoke: on the test client's LLC job add a to_client request and a from_manna document with a file; as the client upload a file, add another document, download Manna's file; staff sees "1 new document", approves / asks for changes; the client sees the note and the counts change.

## 8. Risks / accepted
- Staff storage policies are re-created (019 names kept); a mistake there would affect EB-3 uploads — the role matrix checks EB-3 staff access explicitly.
- Client uploads first and records second (as in 027): an upload whose record call fails leaves an orphan object; same accepted behaviour as EB-3.
- `uploaded` status is the staff "new" signal; there is no separate seen flag.
