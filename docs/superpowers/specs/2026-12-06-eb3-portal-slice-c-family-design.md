# EB-3 Client Portal — Slice C: Family

Date: 2026-12-06 · Status: draft for owner review · Apps: `website` (portal) + `internal_app` (staff editors, migration 028)

Parent request: "Manna One Solution — Client Portal UX/UI Upgrade" (owner prompt 2026-12-05), section 8 "Family Information". Slices A (shell, Overview, Case Details) and B (Documents) are shipped (main 7f4ff20b; migrations 026 + 027 live).

## 1. Understanding (agreed with owner 2026-12-06)

- **Goal:** the principal applicant sees everyone on the EB-3 case (self, spouse, children) with relationship, age, applicant category and whether Manna has their details complete; can open each person's details; and can ask Manna to correct something. Staff keep all of it in the internal app.
- **Owner answers:**
  - Passport number in the portal = **last 4 characters only** (`••••1234`) plus expiry date. The full number never leaves the database for a client.
  - Corrections = **"Request a correction" button** per person: the client writes what is wrong; staff see it in the internal app, fix the data themselves, write a short reply and mark it handled; the client sees the status and reply. Clients never edit identity data.
  - "Profile status" = **computed Complete / Incomplete**, plus a **passport expiring** warning.
  - Data model = **approach A**: extend existing tables, no duplicate person table.
- **Constraints (carried from A/B):** migrations in `apps/internal_app/supabase/migrations/` (this one is **028**); every portal-visible field has a staff editor in the same slice; `authenticated` ≠ staff (end users share the project) — staff access only via `is_staff_or_admin()` / `is_admin()`; new tables `REVOKE ALL FROM anon, PUBLIC, authenticated`; SECURITY DEFINER functions `SET search_path = ''` and `REVOKE ... FROM PUBLIC, anon`; clients never see internal notes.
- **Decisions made by me (owner may override):**
  - "Passport expiring" = expires within **6 months** of today (or already expired → "Passport expired").
  - "Complete" = legal first + last name, date of birth, country of citizenship, passport number and a passport expiry date that is today or later. Anything missing → "Incomplete", with the list of missing items shown to staff and to the client.
  - Age = whole years from date of birth as of today ("38 years old" / "38 tuổi"); no date of birth → "—". **No CSPA logic anywhere.**
  - Notes split like slice A: `client_note` (client sees) and `internal_note` (staff only).
- **Out of scope:** CSPA, client self-editing, emergency/contact fields for dependents, email notifications (slice D), document links per person (slice B already groups documents by person).

## 2. Data model (migration 028)

### 2.1 Principal applicant → `public.clients` (new columns)

The principal's name, middle name, date of birth and country of birth already live on `clients`. Add:

| Column | Type | Rule |
|---|---|---|
| `citizenship_country` | text | NULL or 1–80 chars after trim |
| `passport_number` | text | NULL or `^[A-Z0-9]{5,20}$` (stored upper-case, no spaces) |
| `passport_expires_on` | date | NULL allowed |

`clients` RLS is already staff-only (since 025); nothing else changes on it. These columns are reusable by other services later.

The principal's applicant category is always "Principal"; the principal has no client/internal note in this slice (the case already has notes).

### 2.2 Dependents → `public.eb3_dependents` (new columns)

| Column | Type | Rule |
|---|---|---|
| `first_name` | text NOT NULL | 1–60 chars after trim (so the derived `full_name` fits its 200-char check) |
| `middle_name` | text | NULL or 1–60 chars |
| `last_name` | text NOT NULL | 1–60 chars after trim |
| `country_of_birth` | text | NULL or 1–80 chars |
| `citizenship_country` | text | NULL or 1–80 chars |
| `passport_number` | text | NULL or `^[A-Z0-9]{5,20}$` |
| `passport_expires_on` | date | |
| `applicant_status` | text NOT NULL DEFAULT `'included'` | `included` (derivative, processed with the principal) · `follow_to_join` · `other` |
| `client_note` | text | NULL or ≤ 1000 chars |
| `internal_note` | text | NULL or ≤ 2000 chars |
| `client_updated_at` | timestamptz NOT NULL DEFAULT now() | moves only when a client-visible field changes (same rule as `eb3_milestones` in 026 and document requests in 027) |

- **`full_name` stays** and becomes derived: a BEFORE INSERT/UPDATE trigger `eb3_dependents_touch` sets `full_name := concat_ws(' ', first_name, middle_name, last_name)` (so search, slice B's `portal_my_documents` and the internal case page keep working unchanged) and moves `client_updated_at` when any of `first_name, middle_name, last_name, relation, date_of_birth, country_of_birth, citizenship_country, passport_number, passport_expires_on, applicant_status, client_note` changes. Writers stop writing `full_name` directly.
- **Backfill** (prod has 0 dependents today; the rule exists for any other DB): split `full_name` on the last space — `first_name` = text before the last space (or the whole name if no space), `last_name` = the last word (or the whole name). Then set NOT NULL. Staff can fix names afterwards.
- Trigger function: `SECURITY INVOKER`, `SET search_path = ''`, `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated`.
- Existing policies (staff read/insert/update/delete) are unchanged; slice B's `ON DELETE NO ACTION` from document requests still blocks deleting a dependent who has documents.

### 2.3 Correction requests → new `public.eb3_family_change_requests`

| Column | Type | Rule |
|---|---|---|
| `id` | uuid PK default `gen_random_uuid()` | |
| `eb3_case_id` | uuid NOT NULL → `eb3_cases(id)` ON DELETE CASCADE | |
| `dependent_id` | uuid → `eb3_dependents(id)` ON DELETE SET NULL | NULL = the principal applicant |
| `person_label` | text NOT NULL | the person's name at the time of the request (so a later-removed dependent's request still reads correctly) |
| `message` | text NOT NULL | 1–1000 chars after trim |
| `status` | text NOT NULL DEFAULT `'open'` | `open` · `resolved` |
| `staff_reply` | text | NULL or ≤ 1000 chars; shown to the client |
| `created_by` | uuid → `profiles(id)` ON DELETE SET NULL | |
| `created_at` | timestamptz NOT NULL DEFAULT now() | |
| `resolved_at` | timestamptz | set by trigger when status becomes `resolved`, cleared if reopened |
| `resolved_by` | uuid → `profiles(id)` ON DELETE SET NULL | set by trigger to `auth.uid()` on resolve |

- Trigger checks `dependent_id` (when not NULL) belongs to `eb3_case_id` (same pattern as 027's request trigger).
- RLS on; `REVOKE ALL FROM anon, PUBLIC, authenticated`; `GRANT SELECT, UPDATE, DELETE TO authenticated`; policies: staff read, staff update, admin delete. **No INSERT grant** — clients create rows only through the RPC below; staff never need to create one.
- Indexes on `eb3_case_id`, `dependent_id`, `created_by`, `resolved_by`.

### 2.4 Audit

`eb3_events` gets a new staff-only kind `family_update` (`NOT client_visible`, `body` required, no stage fields), same shape rule as 027's `document_update`. The request RPC writes one event: `Client asked for a correction: <person_label>`. No new column on `eb3_events`.

### 2.5 Client RPCs (SECURITY DEFINER, `search_path = ''`, EXECUTE to `authenticated` only)

**`portal_my_family() → jsonb`** — one entry per EB-3 case of the caller (`clients.user_id = auth.uid()`), newest first:

```
{ eb3_case_id, stage,
  people: [ { id (null = principal), relation ('principal'|'spouse'|'child'),
              first_name, middle_name, last_name, date_of_birth,
              country_of_birth, citizenship_country,
              passport_last4 (null when no number), passport_expires_on,
              applicant_status ('principal'|'included'|'follow_to_join'|'other'),
              client_note, client_updated_at } ],
  requests: [ { id, dependent_id, person_label, message, status, staff_reply, created_at, resolved_at } ] }
```

- `passport_last4 = right(passport_number, 4)`; the full number is never selected into the result.
- Never returns `internal_note`, `created_by`, `resolved_by`, or anything from `clients` beyond the listed fields (no SSN, A-number, address, notes).
- People order: principal, spouse(s), children by date of birth (oldest first, unknown last), then name.
- Requests: newest first, at most the latest 50 per case.

**`portal_request_family_change(p_eb3_case_id uuid, p_dependent_id uuid, p_message text) → uuid`**

- Case must belong to the caller and not be `cancelled` → else `42501 'Unknown case.'`.
- `p_dependent_id` NULL (principal) or a dependent of that case → else `22023 'Unknown person.'`.
- Message 1–1000 chars after trim → else `22023`.
- At most **20 open** requests per case → else `22023 'Too many open requests on this case.'`.
- Inserts the request (`person_label` from the current name), writes the `family_update` event, returns the id.

### 2.6 Shared rules (pure TypeScript, one copy per app, same tests)

`family.ts` in each app (website `src/lib/portal/family.ts`, internal `src/lib/eb3/family.ts`): `ageOn(dob, today)`, `passportState(expiresOn, today) → 'ok'|'expiring'|'expired'|'missing'`, `missingFields(person) → string[]` (keys: `first_name, last_name, date_of_birth, citizenship_country, passport_number, passport_expires_on`; an expired passport counts as `passport_expires_on` missing), `isComplete(person)`. Duplicated rather than shared because the apps are isolated (monorepo rule); the test cases are identical so the two copies cannot drift unnoticed. Note: website cannot see the full passport number, so its `missingFields` uses `passport_last4` for "has a number".

## 3. Portal UI (website)

- **Nav:** add "Family" / "Gia đình" between Case Details and Documents in `PortalShell` (route `/[locale]/portal/family`). EB-3 clients only, like the other slice A/B pages.
- **Data:** `PortalDataProvider` fetches `portal_my_family` alongside services/documents (same loading/error/quiet-reload pattern as slice B); `selectedFamily` follows the selected case.
- **Family page:**
  - Header: "Family" + one line "Everyone included in your EB-3 case."
  - **Member list** (compact rows, not big cards): role label (Principal applicant / Spouse / Child), full legal name, age, applicant category badge, status badge (**Complete** green / **Incomplete** amber) and, when relevant, **Passport expiring** amber / **Passport expired** red.
  - Selecting a member shows **details** (side panel on desktop, stacked below on mobile): first / middle / last name, date of birth + age, country of birth, citizenship, passport `••••1234`, passport expiry, applicant category, note from Manna (`client_note`), "Last updated <client_updated_at>" for dependents. Missing items listed in plain words under an Incomplete badge ("Manna still needs: passport number, citizenship").
  - **Request a correction** button in the details → dialog: "What should we correct?" textarea (1–1000 chars), Send; success message "Sent. Manna will update your details and reply here." Busy/close/retry handling as in slice B's upload dialog (try/catch, ignore close while busy).
  - **Your correction requests** list under the details for that person: message, sent date, status badge (Waiting / Handled), Manna's reply.
  - Footnote: "Legal identity details can only be changed by Manna. Age is calculated from date of birth." No CSPA wording.
  - Empty dependents → only the principal row plus "No family members are listed on your case. If someone is missing, request a correction."
  - Cancelled case → page read-only, no request button (unlike slice B, controls are hidden up front).
- **Overview:** the "Family Members" stat card links to the Family page; count unchanged (`1 + dependents_count`).
- **Copy:** EN + VI in `lib/portal/family-copy.ts` (or a `.family` block in `copy.ts`, following slice B's pattern).
- Hub no-scroll rule does not apply (portal, not N400).

## 4. Internal app (staff)

- **Client form** (`ClientForm.tsx` + `actions/clients.ts`): three new fields — Citizenship, Passport number (normalised to upper-case, spaces removed, validated `^[A-Z0-9]{5,20}$`), Passport expiry. A small "EB-3 clients see the last 4 characters and the expiry" hint.
- **EB-3 case page → Dependents card** (`Eb3Dependents.tsx` + `parseDependent` + `insertDependent/updateDependent`):
  - Form fields: First / Middle / Last name, relation, DOB, country of birth, citizenship, passport number, passport expiry, applicant status, note to client (with "client will see this" hint), internal note.
  - Row display: name, relation, age, applicant status, Complete/Incomplete with missing list, passport expiring/expired badge.
  - Also shows the **principal** as the first row (read-only here, "Edit in client profile" link to `/clients/<id>`), with the same badges, so staff see the whole family in one place.
- **Correction requests section** on the case page ("Family correction requests"): open first, then resolved; each shows person, message, date; staff write a reply and click **Mark handled** (or **Reopen**); admin can delete. Open count shown in the card header.
- Server actions live in `actions/eb3-family.ts`; data access in `lib/eb3/family-db.ts`; pure rules in `lib/eb3/family.ts`. Every action re-checks staff via the existing helper and revalidates the case page.

## 5. Security

- Clients reach family data only via the two RPCs; no client policy on any table.
- Full passport numbers: staff-only (`clients` and `eb3_dependents` are staff-only tables); the portal RPC returns only the last 4.
- `internal_note`, `created_by`, `resolved_by` are never returned to clients.
- Role matrix after apply (rollback-only DO block, same recipe as 027, written with `o || text '…'`): anon denied on tables + RPCs; a signed-in non-client gets `[]` and cannot request; the case client sees their people, `passport_last4` only (assert the full test number does not appear in the JSON), no internal note, can create a request, cannot exceed 20 open, cannot request on a cancelled case or for another case's dependent; staff read/update requests, cannot insert directly; only admin deletes.

## 6. Testing and verification

- internal_app (Jest): migration-028 contract test (grants/revokes, policies staff-only, no INSERT grant on requests, RPC never selects `internal_note` or full `passport_number`, trigger REVOKEs, table-before-use ordering); `family.ts` rules; `parseDependent` / client parsing (passport normalisation, limits); `family-db` + actions; Dependents card and requests section component tests.
- website (Vitest): `family.ts` rules (same cases as internal); `fetchFamily` parsing (drops unknown fields, tolerates nulls); Family page (list, badges, details, missing list, request dialog success/error/throw, cancelled read-only, empty dependents); nav + Overview link.
- Both apps: `tsc`, lint (internal_app baseline 77), build.
- Prod: owner yes → apply 028 → structure query → role matrix → residue check → merge/push → owner smoke: add a spouse + child with passports in the internal app, see them in the portal with ages/badges, send a correction request from a phone, handle it in the internal app, see the reply.

## 7. Risks

- **Passport numbers stored in plain text** (staff-only RLS, no column encryption). Same exposure class as existing `clients.ssn`/`a_number`. Encryption is out of scope; flag to owner.
- **Name backfill** splits on the last space; Vietnamese name order may land the wrong way round. Prod has 0 dependents, so no real data is affected.
- **Two copies of `family.ts`** may drift; mitigated by identical test cases in both apps.
- Clients may use correction requests as general messaging until slice D; acceptable (staff read them).
