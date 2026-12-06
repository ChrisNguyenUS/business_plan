# EB-3 Client Portal — Slice D: Messages & Activity (design)

Date: 2026-12-06 · Status: approved in chat, awaiting written-spec review

Parent request: "Manna One Solution — Client Portal UX/UI Upgrade" (owner prompt 2026-12-05), section 10 "Messages & Activity History". Slices A (shell, Overview, Case Details), B (Documents) and C (Family) are shipped (main e8f56cef; migrations 026–028 live). No support chat or messaging module exists to reuse; `eb3_events` (client-visible stage changes and notes) and the internal app's Resend mailer (`src/lib/jobs/mailer.ts`) do.

## 1. Decisions (owner, 2026-12-06)

- **One conversation per EB-3 case** (like Zalo/Messenger). No subjects or threads.
- **New-message signal:** unread badge in both apps; **email to the client** when Manna writes; no email to staff.
- **Text only.** No attachments; documents go through the Documents page (a hint under the composer links there).
- **Activity history** is the second tab of the portal Messages page ("Conversation" | "Activity"); the Overview keeps its 5-item Recent Activity, now fed by the same source, plus a "See all" link. Portal nav stays at the original six items (My Profile arrives in slice E).
- **Activity source:** one server function that reads the tables that already hold the facts (no duplicate event rows).

Out of scope: real-time push (pages reload on open, on tab focus and after sending), editing or deleting messages (admin delete only), staff email notifications, "important case date added" events (Case Details already shows dates), attachments, message search.

## 2. Data — migration `029_eb3_messages.sql`

### 2.1 `public.eb3_messages`

| column | type | notes |
|---|---|---|
| `id` | uuid PK default gen_random_uuid() | |
| `eb3_case_id` | uuid NOT NULL → eb3_cases ON DELETE CASCADE | |
| `sender` | text NOT NULL CHECK in ('client','staff') | |
| `author_id` | uuid → profiles ON DELETE SET NULL | set by trigger to `auth.uid()` on insert |
| `body` | text NOT NULL CHECK char_length(btrim(body)) BETWEEN 1 AND 4000 | stored trimmed |
| `created_at` | timestamptz NOT NULL default now() | |
| `client_read_at` | timestamptz | set when the client opens the conversation (staff messages only) |
| `staff_read_at` | timestamptz | set when any staff member opens the case's messages (client messages only) |
| `email_status` | text CHECK in ('sent','skipped','failed') | staff messages only; NULL until the send attempt finishes |
| `email_error` | text CHECK ≤ 500 | |

- Indexes: `(eb3_case_id, created_at DESC)`, `(author_id)`, partial `(eb3_case_id) WHERE sender='client' AND staff_read_at IS NULL` for the inbox.
- Trigger `eb3_messages_touch` (BEFORE INSERT): `author_id := auth.uid()`, `body := btrim(body)`, clears read/email columns on insert. BEFORE UPDATE: only `client_read_at`, `staff_read_at`, `email_status`, `email_error` may change (any other column change raises 23514). Trigger function REVOKEd from PUBLIC, anon, authenticated.
- RLS on; `REVOKE ALL … FROM anon, PUBLIC, authenticated`; `GRANT SELECT, INSERT, UPDATE, DELETE TO authenticated`. Policies (all `TO authenticated`): staff read `is_staff_or_admin()`; staff insert `is_staff_or_admin() AND sender='staff'`; staff update `is_staff_or_admin()`; admin delete `is_admin()`. Clients reach the table only through the RPCs below.

### 2.2 Events

`eb3_events` gets no new kind: messages are their own rows, and the activity function reads them directly.

### 2.3 Client RPCs (SECURITY DEFINER, `search_path=''`, REVOKE FROM PUBLIC, anon; GRANT EXECUTE TO authenticated)

Ownership rule everywhere: the case's `clients.user_id = auth.uid()`.

**`portal_my_messages(p_eb3_case_id uuid, p_before timestamptz DEFAULT NULL) → jsonb`**
`{ eb3_case_id, stage, unread, messages: [ { id, sender, author_name, body, created_at, read } ] }` — newest 100 before `p_before` (oldest-first in the array), `author_name` = staff member's `profiles.first_name` (fallback: first word of `profiles.full_name`, then 'Manna') or NULL for the client, `read` = the other side has read it (client sees whether Manna read theirs). Never returns `email_*` or `author_id`. Unknown/foreign case → `42501`.

**`portal_unread_messages() → jsonb`** `[ { eb3_case_id, unread } ]` for every case of the caller — powers the nav badge cheaply.

**`portal_send_message(p_eb3_case_id uuid, p_body text) → uuid`**
Owner check + `stage <> 'cancelled'` (else `42501 'Unknown case.'`); body 1–4000 after trim (else `22023`); at most **30 client messages per case in the last hour** (else `22023 'Too many messages. Please wait a little.'`). Inserts `sender='client'`.

**`portal_mark_messages_read(p_eb3_case_id uuid) → integer`**
Owner check (cancelled allowed); sets `client_read_at = now()` on the case's unread staff messages; returns the count.

**`portal_my_activity(p_eb3_case_id uuid, p_before timestamptz DEFAULT NULL) → jsonb`**
Owner check. Returns up to 50 items older than `p_before`, newest first: `{ kind, at, stage, title_en, title_vi, detail, link }`. Items (all from client-visible data only):

| kind | source | `at` | detail |
|---|---|---|---|
| `stage` | `eb3_events` kind `stage_change`, `client_visible` | created_at | `to_stage` |
| `note` | `eb3_events` kind `note`, `client_visible` | created_at | body |
| `milestone` | `eb3_milestones` with `client_note` or `completed_on` | client_updated_at | stage + client_note |
| `document_requested` | `eb3_document_requests` direction `to_client`, source `staff`, status ≠ `not_applicable` | created_at | title |
| `document_shared` | `eb3_document_files` uploaded_by_staff on a `from_manna` request | created_at | title |
| `document_uploaded` | `eb3_document_files` not uploaded_by_staff | created_at | title |
| `document_reviewed` | `eb3_document_requests` status in (`approved`,`action_required`) | client_updated_at | title + status |
| `family_resolved` | `eb3_family_change_requests` status `resolved` | resolved_at | person_label |
| `message` | `eb3_messages` sender `staff` | created_at | (none — "Manna sent you a message") |

Never selects `internal_note`, `review_note` is included only for `action_required` (it is client-facing in slice B), never `email_*`, `author_id`, `created_by`, `resolved_by`. `link` is a portal section key (`case`, `documents`, `family`, `messages`), not a URL.

### 2.4 Staff data (internal app)

Staff use the table directly under RLS: list a case's messages (newest 200, oldest-first), send (`sender='staff'`), mark the case's client messages read (`staff_read_at = now()` where NULL), set `email_status/email_error` after the send attempt, and an inbox query: cases with unread client messages (count + newest time + client name), newest first.

## 3. Screens

### 3.1 Portal — `/[locale]/portal/messages`

- Nav item **Messages** after Documents, with a red count of unread Manna messages (from `portal_unread_messages`, reloaded with the provider and after reading).
- **Conversation tab** (default): bubbles — client right (teal), Manna left (white, staff first name + "Manna"), time under each; "Seen" under the client's latest message when Manna has read it. Composer at the bottom: textarea (1–4000, counter near the limit), Send disabled while sending or empty; hint "Need to send a document? Go to Documents" with link. "Load older messages" when 100 were returned. Opening the tab calls `portal_mark_messages_read`. Reload on window focus and after sending. Errors: send failure keeps the typed text and shows a readable message (rate limit text included); load failure shows retry. Cancelled case: history visible, composer replaced by a short note. Empty: "Have a question? Message Manna here."
- **Activity tab:** list grouped by day, each row icon (stage/document/family/message/note), title, detail, link to the section. "Show more" pages with `p_before`. Empty: "No updates yet."
- Overview **Recent Activity** uses `portal_my_activity` (first 5) with a "See all" link to the Activity tab (`?tab=activity`); the existing client-side derivation in `case-info.ts` is retired.
- Multi-case clients: the page follows the selected case like Documents and Family.
- All strings EN + VI in a `messages-copy.ts` wired into `PORTAL_COPY`.

### 3.2 Internal app

- **EB-3 case page — "Messages" card:** the conversation (same left/right layout, client name on client messages), reply box (1–4000), each Manna message shows "Email sent" / "No email (client had unread messages)" / "Email failed: …" / "No email on file". Opening the case marks the client's messages read.
- **"Client messages" page** (`/eb3/messages`): cases with unread client messages — client name, unread count, last message time, first line of the newest message; click opens the case. Sidebar item with the total unread count.

## 4. Email to the client

- Sent by the internal app server action after a staff message is saved (Next `after()`), through the existing `sendWithResend`.
- **Only when this message is the client's only unread Manna message** (no earlier staff message on the case with `client_read_at IS NULL`). Otherwise `email_status='skipped'`.
- To: `clients.email` of the case's client. Missing → `skipped` with error "No email on file".
- Content: bilingual (Vietnamese first, then English), **no message text**, subject "Bạn có tin nhắn mới từ Manna / New message from Manna", one button to `${NEXT_PUBLIC_SITE_URL}/vi/portal/messages` (EN link below the English part). Sending failures set `email_status='failed'` + `email_error`; the message itself is never rolled back.

## 5. Security checks after apply (role matrix, same recipe as 028)

anon denied on table + all 5 RPCs; a signed-in non-client gets `[]`/42501 everywhere; the case client: cannot read/insert the table directly, reads own messages, sends (blocked on cancelled, empty, > 4000, 31st in an hour), marks read, sees no `email_*`/`author_id`/internal notes in messages or activity (seed `SECRET_NOTE_X` in `internal_note`s of an event, milestone, document request and assert it is absent); staff read/insert as `staff` only (insert as `client` refused), cannot change `body`/`sender` on update, cannot delete; admin deletes; activity contains each kind seeded.

## 6. Testing

- internal_app (Jest): migration-029 contract (grants, policies staff-only, staff insert sender check, trigger immutability, RPCs never select internal notes / email columns, table-before-use), messages data layer + actions, email decision rule (first-unread / skipped / no email / failed), Messages card + inbox components.
- website (Vitest): parsers for messages/unread/activity (drop unknown fields, tolerate nulls), conversation (send, busy, error keeps text, cancelled, empty, load older, mark read on open), activity tab (kinds, show more, empty), nav badge, Overview "See all".

## 7. Rollout

Owner yes → apply 029 (owner may run it in the SQL editor) → structure query → role matrix → residue check → merge/push → owner smoke: send a message from the portal on a phone, see it in "Client messages", reply from the internal app, receive the email, open the link, see the reply and "Seen", check the Activity tab.

## 8. Risks / accepted

- Email address comes from `clients.email`, which staff maintain; a wrong address sends the "new message" notice elsewhere — it carries no content.
- No real-time: a client sitting on the page sees new replies on focus/reload, not instantly.
- Activity for document review shows the current state dated by `client_updated_at`, not every past review step.
