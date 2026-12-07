# Client Portal — Slice F1: other services (menu, services list, service detail)

Date: 2026-12-07 · Status: approved in chat, awaiting written-spec review · Apps: `website` (portal) + `internal_app` (migration 031 only)

Parent request: "Manna One Solution — Client Portal UX/UI Upgrade" (owner prompt 2026-12-05), slice F "same tracking for other services (LLC, tax filing, bank, website)". Owner split F on 2026-12-07:

| Slice | Scope | Status |
|---|---|---|
| **F1** | Menu for clients with other services, Services list, one detail page per service | this spec |
| F2 | Messages per service (and name/email change requests for non-EB-3 clients) | later |
| F3 | Documents per service | later |

Slices A–E (EB-3 portal + My Profile) are shipped (main 01450fc9; migrations 026–030 live).

## 1. Understanding (owner, 2026-12-07)

- **Goal:** a client with a non-EB-3 service (LLC, website, business bank account; tax later) opens the portal and sees, like an EB-3 client, where each service stands, what Manna has done, and what is waiting on them. Staff keep updating job steps in the internal app exactly as today.
- **Approach A (owner choice):** migration 031 exposes two facts that already exist: each step's explanation (`job_steps.description_en/vi`, copied from the template) and its completion date (`job_steps.completed_at`, set when staff mark it done). No new table, no new column, no internal-app UI change: staff already see both on the job page.
- **Facts today (prod 2026-12-07):** templates `tx_llc` (9 steps), `business_website` (7), `business_bank_account` (6), all `service_type = business`; 0 jobs; 1 linked client. Clients without an EB-3 case see the one-page `PortalView` with no menu.
- **Never shown (unchanged rule):** `jobs.fee`, `jobs.notes`, `jobs.description`, `jobs.deadline`, `job_steps.internal_note`, steps with `client_visible = false`; no percentages, no time estimates.
- **Out of scope:** messages and documents for jobs (F2/F3); detail pages for legacy immigration `cases` (they stay as cards); any change to how staff edit jobs.

## 2. Data — migration `031_portal_job_details.sql`

`CREATE OR REPLACE FUNCTION public.portal_my_services()` with the body of the live version (026) unchanged except the step object, which gains:

| key | source | notes |
|---|---|---|
| `description_en` | `s.description_en` | template text, may be null |
| `description_vi` | `s.description_vi` | template text, may be null |
| `completed_at` | `CASE WHEN s.status = 'done' THEN s.completed_at END` | null unless the step is done |

Everything else (ownership `c.user_id = auth.uid()`, `client_visible` filter, SECURITY DEFINER, `SET search_path = ''`, LANGUAGE sql STABLE, the EB-3 and cases parts) stays byte-for-byte as in 026. The migration re-states `REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon; GRANT EXECUTE … TO authenticated;`. One transaction; first line `-- 031_portal_job_details.sql`.

Contract test (internal_app Jest): the 031 function body equals the 026 body except the three added keys; hardening lines present; no `fee`, `notes`, `internal_note`, `deadline`, `j.description` in the body.

## 3. Website

### 3.1 Types and parsing
`PortalStep` gains `description_en: string | null`, `description_vi: string | null`, `completed_at: string | null` (parser: strings only, else null). Old payloads without the keys still parse (all null).

### 3.2 Menu (PortalShell)
The shell shows the menu when the portal is ready and the client has **an EB-3 case or at least one job**.
- EB-3 clients: today's items + **Services / Dịch vụ** (after Messages, before My profile) when they have at least one job.
- Clients with jobs but no EB-3 case: **Overview · Services · My profile** (EB-3-only items hidden; no case picker).
- Clients with neither: no menu (today's page).

### 3.3 Overview for clients without EB-3
`PortalView` keeps its content (hello, to-dos, service cards, legacy case cards, Completed, suggestions). Each job card gets a **View details / Xem chi tiết** link to its detail page. The My-profile link added in slice E stays only for clients with no menu. EB-3 Overview's `OtherServices` job cards get the same link.

### 3.4 Services list — `/[locale]/portal/services`
Job cards (same `JobCard`, with the link), active first, then **Completed** collapsed (same rule as today: job `complete`). Empty → "You have no other services with Manna yet." Loading / error-with-retry states as other pages.

### 3.5 Service detail — `/[locale]/portal/services/[id]`
- Header: service title (template title, else service name), status badge, progress bar plus "4/9 steps" (done + skipped over visible steps, as JobCard does; no percentage number, no time estimate).
- Callout when any client-owned visible step is `todo | in_progress | waiting_client`: "Waiting on you: <step title>" (first such step).
- Steps as an ordered timeline. Each step: number, title, status label; explanation (`description_*` in the page language) under the title; "Done on <date>" (Texas date, `formatDay`) when `completed_at` is set; Manna's `client_note` in a note box; client-owned open steps highlighted.
- Unknown or not-owned id → "This service was not found." with a link back to Services.
- Back link to Services.

### 3.6 Copy
New strings EN + VI in `services-copy.ts`, wired as `PORTAL_COPY[locale].servicesPage` (`copy.services` already exists as the string "Your services" and stays). Nav label **Services / Dịch vụ**.

## 4. Security checks after apply
Structure query (function definer, `search_path=""`, anon cannot execute). Role matrix as before: anon denied; a user with no client gets empty lists; the case client (seed a job with two visible steps — one done, one client-owned waiting — and one hidden step, inside the rolled-back block) sees exactly the visible steps with `description_*` and `completed_at` only on the done step, and never `fee`, `notes`, `internal_note`, `deadline`, `description` of the job; staff edits unaffected. Residue check after.

## 5. Testing
- internal_app: migration-031 contract test.
- website (Vitest): parser (new keys, old payload), shell menu for the three client kinds, services list (active/completed/empty), detail (timeline order, descriptions per locale, done date only when set, waiting-on-you callout, not-found, client_note shown, hidden steps never arrive so nothing to filter), JobCard link, PortalView profile link only without menu.

## 6. Rollout
Owner yes → apply 031 (SQL editor) → structure query → role matrix → residue check → merge/push → owner smoke: create an LLC job for the test client in the internal app, mark a step done with a client note and set one client step to "waiting on client" → portal shows Services in the menu, the detail page shows the explanation, the done date and the note.

## 7. Risks / accepted
- Step explanations come from templates seeded by migrations; staff cannot edit them in the app (already true today). Wrong wording needs a migration or an admin template editor later.
- `completed_at` is the time staff marked the step done, not necessarily when the real-world event happened.
- Clients with only legacy immigration `cases` and no jobs keep the no-menu page.
