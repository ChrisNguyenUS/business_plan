# Client Portal — Slice F4: email the client about documents (design)

Date: 2026-12-07 · Status: approved in chat, awaiting written-spec review · App: `internal_app` only (migration 034 + staff UI). The website/portal is not changed.

Parent: slice F (F1 services, F2 messages per service, F3 documents per service — all shipped, 031–033). F4 lets staff send the client a reminder about outstanding documents, for an EB-3 case and for a service (job).

## 1. Decisions (owner, 2026-12-07)

- **Fully editable draft:** subject and body are plain-text fields pre-filled from the outstanding documents; staff may change or delete anything.
- **Language chosen when sending:** a Tiếng Việt / English switch, default Tiếng Việt; one language per email (not bilingual).
- **History kept:** every send (sent or failed) is logged; the Documents card shows the last reminder and the earlier ones.
- Who may send: EB-3 — any staff who can open the case (same as today's EB-3 access); jobs — admins only (jobs are admin-only since 010).

Out of scope: scheduled/automatic reminders, copying the reminder into portal messages, attachments, emailing dependents, any portal change.

## 2. Data — migration `034_document_reminders.sql` (internal_app, one transaction)

### 2.1 `public.document_reminders`
| column | type / rule |
|---|---|
| id | uuid PK default gen_random_uuid() |
| eb3_case_id | uuid NULL → eb3_cases(id) ON DELETE CASCADE |
| job_id | uuid NULL → jobs(id) ON DELETE CASCADE |
| to_email | text NOT NULL, 3–320 chars |
| language | text NOT NULL CHECK in ('vi', 'en') |
| subject | text NOT NULL, 1–200 chars after trim |
| body | text NOT NULL, 1–10000 chars after trim |
| status | text NOT NULL CHECK in ('sent', 'failed') |
| error | text NULL, ≤ 500 |
| created_by | uuid NULL → profiles(id) ON DELETE SET NULL |
| created_at | timestamptz NOT NULL default now() |

- `CONSTRAINT document_reminders_one_thread CHECK (num_nonnulls(eb3_case_id, job_id) = 1)`.
- Indexes: `(eb3_case_id, created_at DESC)`, `(job_id, created_at DESC)`, `(created_by)`.
- A BEFORE INSERT trigger (`SET search_path = ''`, EXECUTE revoked from PUBLIC, anon, authenticated) sets `created_by = auth.uid()` when null and `created_at = now()`.

### 2.2 Access
- RLS on; `REVOKE ALL … FROM anon, PUBLIC, authenticated`; `GRANT SELECT, INSERT … TO authenticated`. No UPDATE/DELETE grant or policy: the log is append-only (rows go away only with their case/job).
- Policies (`TO authenticated`):
  - read: `(eb3_case_id IS NOT NULL AND (SELECT public.is_staff_or_admin())) OR (job_id IS NOT NULL AND (SELECT public.is_admin()))`
  - insert (WITH CHECK): the same expression.
- No portal RPC; clients never read this table.

## 3. Internal app

### 3.1 Draft (pure module, `src/lib/documents/reminder.ts`)
- `outstanding(requests)`: requests the client still owes = direction `to_client` (jobs) / every EB-3 request, with status in ('required', 'action_required'); order: due date ascending (no date last), then created_at.
- `renderReminderDraft({ kind: 'eb3' | 'job', language, clientName, serviceName, items })` → `{ subject, body }`:
  - **vi** subject: `[Manna] Giấy tờ cần nộp — {serviceName}`; **en**: `[Manna] Documents we need — {serviceName}`. serviceName = "hồ sơ EB-3"/"your EB-3 case" or the job description (VI: template title_vi when set).
  - body: greeting with the client's name; one intro line; one bullet per item: title (VI title when vi and set), ` ({person})` for an EB-3 dependent's document (dependent full_name), `— hạn {dd/mm/yyyy}` / `— due {Mon D, YYYY}` when due_on is set, and on a second line `Cần sửa: {review_note}` / `Needs changes: {review_note}` when action_required and a note exists; a closing line asking them to upload in the client portal and to reply with questions; signature `Manna One Solution`.
- `renderReminderEmail({ subject, body, language, portalUrl })` → `{ subject, html, text }`: subject on one line; html = escaped body paragraphs with line breaks + an "Mở portal" / "Open the portal" button to portalUrl; text = body + blank line + portalUrl.
- Portal URL: EB-3 `{website}/{vi|en}/portal/documents`; job `{website}/{vi|en}/portal/services/{jobId}` (website origin from `websiteOrigin()`).

### 3.2 Server actions (`src/actions/document-reminders.ts`)
- `getReminderDraft(kind, id, language)` → `{ to, subject, body, lastReminders }` or an error: reads the case/job, client email, and requests under RLS (so a non-admin gets "not found" for a job); refuses when there is nothing outstanding ("Nothing is outstanding.") or no valid client email ("This client has no email address on file." / "The client email address looks invalid.").
- `sendReminder(kind, id, { language, subject, body })`: validates lengths (subject 1–200, body 1–10000 after trim), re-reads the case/job and client email from the database (never from the browser), sends through `sendWithResend`, inserts a `document_reminders` row (sent or failed with the provider error trimmed to 500), revalidates the page. Returns ok / the send error. A failed log insert after a successful send is reported to the console, not to the user (the email has left).
- `listReminders(kind, id)` → last 20, newest first: created_at, created_by name, to_email, language, subject, body, status, error.

### 3.3 UI
- `DocumentReminder` component on the Documents card of the EB-3 case page (`Eb3Documents`) and the job page (`JobDocuments`):
  - Button **"Email client about documents"**; disabled with the reason shown when nothing is outstanding or the client has no valid email.
  - Next to it: **"Last reminder: {date} by {name}"** (and "failed" when the last one failed); a "History" disclosure lists earlier reminders (date, by, status, subject; expand to read the body).
  - Dialog: To (read-only), language switch (VI default), Subject input, Body textarea, Send / Cancel. Switching language reloads the template; when the staff member has edited the subject or body, it asks before replacing. Send is disabled while sending and when a field is empty; errors show inline; success closes the dialog and refreshes the history.
- English UI copy, like the rest of the internal app.

## 4. Security checks after apply
Structure query (RLS on, no anon/PUBLIC grants, only SELECT/INSERT for authenticated, trigger function not executable by clients, policies as above). Role matrix (rolled back; seed a foreign client + job, promote the plain user to staff inside the block): anon denied; plain user and client see/insert nothing; non-admin staff reads/inserts EB-3 reminders but not job reminders; admin reads/inserts both; a row with both or neither thread is rejected; UPDATE/DELETE denied for everyone. Residue check after.

## 5. Testing
- Jest: migration-034 contract; `reminder.ts` (outstanding filter/order, vi/en drafts with dependents, due dates, review notes, html escaping, one-line subject, portal URLs); actions (permission via RLS read, no-email/nothing-outstanding refusals, length validation, re-read of the address, log row on sent and failed); `DocumentReminder` component (disabled reasons, language switch confirm, send flow, history).

## 6. Rollout
Owner yes → apply 034 (SQL editor) → structure query → role matrix → residue → merge/push → owner smoke: on the test client's EB-3 case and LLC job, open the dialog, switch language, edit, send to the test client's address; check the inbox (link opens the right portal page) and the "Last reminder" line.

## 7. Risks / accepted
- Staff can rewrite the whole body, so the email may not match the current document list — accepted (owner chose full editing); the log keeps exactly what was sent.
- No send limit beyond disabling the button while sending; the history line shows a recent reminder before a second send.
