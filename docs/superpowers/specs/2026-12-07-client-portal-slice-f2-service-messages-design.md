# Client Portal — Slice F2: messages per service (design)

Date: 2026-12-07 · Status: approved in chat, awaiting written-spec review · Apps: `internal_app` (migration 032 + staff UI) + `website` (portal)

Parent: slice F split (2026-12-07) — F1 services list/detail (shipped, main 5f12defb, migration 031 live), **F2 messages per service**, F3 documents per service. Slice D (EB-3 messages, migration 029) is the model: one conversation per EB-3 case, text only, unread badge, first-unread email to the client, staff "Client messages" inbox.

## 1. Decisions (owner, 2026-12-07)

- **One conversation per service (job).** The chat lives on the service detail page (`/[locale]/portal/services/[id]`); staff reply on the job page.
- **Completed services stay open for messages** (clients ask follow-ups after an LLC is formed).
- **Merge with EB-3:** job messages go in the existing `public.eb3_messages` table (new `job_id` column), not a new table. The table keeps its name (renaming touches live code for no gain).
- Same behaviour as slice D: text only (1–4000 chars), unread badge, email to the client only for the first unread Manna message and never with the text, no staff email, 30 client messages per conversation per hour.
- **Name/email change requests** (slice E Profile card) now work for clients without an EB-3 case: they go to the conversation of the newest service that is not complete, else the newest service. Clients with a non-cancelled EB-3 case keep today's routing (EB-3 first).

Out of scope: attachments, real-time push, an Activity feed for services, message edit/delete by clients, staff email notifications, renaming `eb3_messages`.

## 2. Data — migration `032_job_messages.sql` (internal_app, one transaction)

### 2.1 `public.eb3_messages` changes
- `ADD COLUMN job_id uuid REFERENCES public.jobs(id) ON DELETE CASCADE`.
- `ALTER COLUMN eb3_case_id DROP NOT NULL`.
- `ADD CONSTRAINT eb3_messages_one_thread CHECK (num_nonnulls(eb3_case_id, job_id) = 1)` — every message belongs to exactly one EB-3 case or one job.
- Indexes: `eb3_messages_job_created_idx (job_id, created_at DESC) WHERE job_id IS NOT NULL`; `eb3_messages_unread_client_job_idx (job_id) WHERE job_id IS NOT NULL AND sender = 'client' AND staff_read_at IS NULL`.
- `CREATE OR REPLACE FUNCTION public.eb3_messages_touch()`: same body as 029 plus `OR NEW.job_id IS DISTINCT FROM OLD.job_id` in the "cannot be changed" check. REVOKE EXECUTE from PUBLIC, anon, authenticated re-stated.
- The three staff policies (read, insert, update) are dropped and re-created so job rows are admin-only (jobs are admin-only since 010); EB-3 rows keep staff access. The admin delete policy is unchanged. Clients still reach the table only through RPCs. No new grants.

### 2.2 EB-3 RPCs
`portal_my_messages`, `portal_send_message`, `portal_mark_messages_read`, `portal_my_activity` are **not changed**: they filter by `eb3_case_id = p_eb3_case_id`, so job rows never match.

`portal_unread_messages()` is also left unchanged (same array of `{ eb3_case_id, unread }`), so the live website keeps working while 032 is applied before the new website deploys. Job counts come from a new function, `portal_unread_job_messages()` (2.3). (In chat this was described as "extend the unread function"; a separate function gives the same result without changing a live function's output.)

### 2.3 New client RPCs (SECURITY DEFINER, `SET search_path = ''`, REVOKE ALL FROM PUBLIC, anon; GRANT EXECUTE TO authenticated)
Ownership: `jobs.client_id` belongs to a `clients` row with `user_id = auth.uid()`. Unknown or foreign job → `42501 'Unknown service.'`.

| function | returns | rules |
|---|---|---|
| `portal_my_job_messages(p_job_id uuid, p_before timestamptz DEFAULT NULL)` | `{ job_id, unread, messages: [ { id, sender, author_name, body, created_at, read } ] }` | same shape and rules as `portal_my_messages` (newest 100 before `p_before`, oldest-first; author first name / 'Manna'); never `email_*`, `author_id` |
| `portal_send_job_message(p_job_id uuid, p_body text)` | `uuid` | owner check (any job status); body 1–4000 after trim else `22023`; ≤ 30 client messages for that job in the last hour else `22023 'Too many messages. Please wait a little.'`; inserts `sender='client', job_id` |
| `portal_mark_job_messages_read(p_job_id uuid)` | `integer` | owner check; sets `client_read_at = now()` on the job's unread staff messages; returns the count |
| `portal_unread_job_messages()` | `jsonb [ { job_id, unread } ]` | every job of the caller, newest job first |

### 2.4 Staff (internal app)
Staff use the table directly under RLS, as for EB-3:
- Job page (`/jobs/[id]`): **Messages** card — newest 200 oldest-first, send box (`sender='staff', job_id`), opening the page marks the job's client messages read (`staff_read_at = now()`), each Manna message shows its email status.
- Email: after a staff job message is inserted, the same first-unread rule as EB-3 decides; the email (VI + EN, no message text) links to `/vi|en/portal/services/<job_id>`; outcome saved in `email_status/email_error`. The EB-3 email keeps its `/portal/messages` link.
- **Client messages** page (`/eb3/messages`): lists EB-3 and job conversations with unread client messages, newest first; each row shows the client name, a label ("EB-3" or the job's template title / service name), unread count, newest time, and links to the EB-3 case or the job page. The sidebar count covers both.
- Every query that today assumes `eb3_case_id` is set (inbox, unread count, notify) filters or branches on the thread kind.

## 3. Portal (website)

- **Service detail page:** a "Messages with Manna / Tin nhắn với Manna" section under the steps, using the existing slice D `Conversation` component made thread-agnostic (it takes `{ kind: 'eb3' | 'job', id }`; the EB-3 Messages page passes `kind: 'eb3'`). Opening it marks Manna's messages read and refreshes the badges. Completed jobs are not closed.
- **Unread badges:** `PortalDataProvider` also loads `portal_unread_job_messages()` (`jobUnread: Record<jobId, number>`, reloaded with the EB-3 counts). The **Services** nav item shows the total; each `JobCard` shows its count next to "View details". The **Messages** nav item keeps counting EB-3 only.
- **Profile change requests:** target = non-cancelled EB-3 case as today; else the newest not-complete job; else the newest job; else "Please contact Manna". Sending uses the EB-3 or job send function accordingly; the success line links to the Messages page (EB-3) or the service detail page (job).
- Copy EN + VI in the existing copy files (services/messages copy).

## 4. Security checks after apply
Structure query (new functions definer, `search_path=""`, anon cannot execute; trigger function not executable by clients). Role matrix (rolled back): anon denied on the 4 new RPCs; a user with no client gets `42501` on a job id and `[]` from `portal_unread_job_messages`; the client reads/sends/marks only their own job (another client's job → 42501), a message with both or neither thread is rejected (23514), the rate limit trips at 31, the client cannot select or insert the table directly; EB-3 messages still list, send and count as before; admin staff insert/read job messages and cannot change `job_id`; a non-admin staff user cannot read, insert or update job messages but still can for EB-3. Residue check after.

## 5. Testing
- internal_app (Jest): migration-032 contract (column, CHECK, indexes, trigger includes `job_id`, 4 RPCs hardened with ownership via `jobs`→`clients.user_id`, EB-3 RPCs untouched, no new grants/policies); messages-db job functions; inbox merges both kinds; notify picks the job link; job page Messages card.
- website (Vitest): job message loaders/parsers, Conversation with both thread kinds, detail page section, badge totals (Services nav, JobCard), profile request routing (EB-3 / open job / completed job / none).

## 6. Rollout
Owner yes → apply 032 (SQL editor) → structure query → role matrix → residue check → merge/push → owner smoke: on the test client's LLC job send a staff message (email arrives with the services link), reply from the portal, see unread counts in both apps clear on open, send a name-change request from a client with jobs only.

## 7. Risks / accepted
- The table name `eb3_messages` now also holds job messages; comments in 032 say so.
- During deploy, the old website keeps working (EB-3 RPCs unchanged, unread shape unchanged).
- Rate limit and unread counts are per conversation (per EB-3 case or per job).
