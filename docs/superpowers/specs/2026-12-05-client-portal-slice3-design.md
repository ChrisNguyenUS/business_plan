# Business Progress Tracker Slice 3: Client Portal — Design

Date: 2026-12-05 · Apps: `apps/internal_app` (app.mannaos.com) and `apps/website` (mannaos.com) · Builds on slices 1–2 (`2026-10-15-business-progress-tracker-design.md`, section 7 sketched this slice; this spec replaces that sketch).

## Goal

A client signs in on mannaos.com and sees where each of their services stands — without calling Manna. Success: staff add an email to "doe, john", click **Invite to portal**, the client gets an email, sets a password, and lands on `/portal` showing their services, what they still have to do, and up to three related services they can book.

## Why the portal is empty today

- Nothing sets `clients.user_id`, so no account is ever linked to a client.
- The portal reads `jobs` directly, but `jobs` / `job_steps` are admin-only under RLS; EB-3 tables are staff-only; immigration cases are not read at all.

## Decisions (owner, 2026-12-05)

- The client sees only the record types they have (service jobs, EB-3, immigration cases); the others are hidden.
- A suggestions column shows related services from fixed rules: never a service the client already has, at most 3 cards, each with a Book button.
- Linking: auto-link on Google sign-in when the email matches; everyone else through a staff invite.
- **No default password.** The invite sends a one-time set-password link instead (a shared password like `111111` would let anyone who knows a client's email read their immigration file).
- The "Explore Services" tab on the portal is removed; the suggestions column replaces it.

## Part 1 — Linking accounts to clients

### Invite to portal (internal app)

On the client detail page (`/clients/[id]`), a **Portal access** block shows the state and actions. It is shown only when the client has an email.

| State | Shown | Actions |
|---|---|---|
| Not invited | "Not invited" | Invite to portal |
| Invited | "Invited <date>" | Resend |
| Connected | "Connected" | Disconnect (admin only) |

**Invite** is a server action (staff or admin; RLS-backed staff check as other actions). It uses the service-role client (`src/lib/supabase/admin.ts`):

1. Look up an auth user by the client's email (case-insensitive).
2. **No account:** create one (`email_confirm: true`, no password), set `clients.user_id` to it, generate a recovery link (`auth.admin.generateLink({ type: 'recovery' })`, using its `hashed_token`), and email a link to `https://mannaos.com/api/auth/callback?token_hash=…&type=recovery&next=/<locale>/reset-password?then=/portal`. The client sets a password on the existing reset-password page and lands on `/portal`. The link is one-time and expires with Supabase's email link expiry (at most 24 h); after that the client uses "Forgot password" or staff press Resend.
3. **Account exists:** never touch its password. Create a `client_portal_invites` row (random 32-byte token, only its SHA-256 hash stored, expires in 7 days, single use) and email `https://mannaos.com/<locale>/portal/claim?token=…`.
4. The account is a staff or admin account → refuse: "This email belongs to a staff account."

**Resend** repeats step 2's link (if the account was created by an invite and has never signed in) or issues a new claim token (older unused tokens for that client are marked used).

**Disconnect** (admin only) sets `clients.user_id = null` and marks open invites used. It never deletes the auth account.

The email is bilingual (Vietnamese first, English below), sent through the slice 2 Resend mailer (`src/lib/jobs/mailer.ts`). Locale for the link: Vietnamese.

### Claim page (website)

`/[locale]/portal/claim?token=…`:
- Not signed in → sign-in page, then back here.
- Signed in → calls `claim_portal_invite(p_token)` and redirects to `/portal` on success.
- Failure messages: expired or used → "This link has expired. Contact Manna or ask for a new invite."; signed in with a different email → "Sign in with the email this invite was sent to."

### Google auto-link (website)

When `/portal` loads, it calls `portal_link_by_google()` first. The function links only when all hold:
- the user has a Google identity in `auth.identities` whose email equals the account email;
- the user is not staff or admin;
- exactly **one** client has that email (case-insensitive) and `user_id is null`.

Two or more matches → no link; the portal shows "Contact Manna to connect your file." Email/password sign-ups never auto-link: mannaos.com does not confirm emails, so their email proves nothing.

### Data

Migration `025_client_portal.sql` (internal_app migrations dir; the owner runs it in the SQL editor):

```sql
CREATE TABLE public.client_portal_invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id   uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  email       text NOT NULL,
  token_hash  text NOT NULL UNIQUE,          -- hex sha256 of the token
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  used_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
```

- RLS on, no policies; `REVOKE ALL ... FROM PUBLIC, anon, authenticated`. Only the service role and the functions below touch it.
- One account may be linked to several clients (a couple sharing one email, each invited).
- Functions, all `SECURITY DEFINER`, `SET search_path = public`, `REVOKE EXECUTE FROM PUBLIC, anon`, `GRANT EXECUTE TO authenticated`:
  - `claim_portal_invite(p_token text) returns text` — `'ok' | 'invalid' | 'expired' | 'email_mismatch' | 'already_linked'`. Checks hash, unused, unexpired, `lower(auth email) = lower(invite email)`, client unlinked or already linked to this user; then sets `user_id`, `used_at`, `used_by` in one transaction.
  - `portal_link_by_google() returns text` — `'linked' | 'none' | 'ambiguous' | 'skipped'`, rules above.
  - `portal_my_services() returns jsonb` — Part 2.

### Errors

- `SUPABASE_SERVICE_ROLE_KEY` missing → Invite shows "Portal invites aren't set up yet." and does nothing.
- Email send fails after the link is made → the account stays linked / the invite row stays; the action reports "Invite saved but the email didn't send. Try Resend."
- Client has no email → no Portal access block.

## Part 2 — What the client sees

Page `/[locale]/portal` (vi/en). Desktop: two columns (main ~2/3, suggestions ~1/3). Phone: suggestions at the bottom.

### Main column

1. **Your to-dos** — job steps with `owner = 'client'`, `client_visible`, status `todo | in_progress | waiting_client`, across all the client's jobs that are not complete. Each: step title (vi/en), service name, `client_note`. Hidden when empty.
2. **Your services** — one card per record, only for types the client has:

| Type | Shown | Never shown |
|---|---|---|
| Service job (`jobs`, any `service_type`) | Service name (template title or service type), status, progress bar (done or skipped / visible steps), visible steps with status and `client_note` | `fee`, `notes`, `internal_note`, steps with `client_visible = false` |
| EB-3 (`eb3_cases`) | Stage on a stepper for its path (vi/en labels), priority date, employer name, job title, events with `client_visible = true` (date + text; stage changes as "Moved to <stage>") | `fee_total`, wage, internal notes, the partner's name |
| Immigration case (`cases`, where the client is primary **or** secondary) | Case type, status, each form: form type, receipt number, USCIS status, last checked date | `notes`, `package_type`, payments |

   Completed records (job `complete`, EB-3 `green_card` / `visa_issued` / `entered_us` / `cancelled`, case `approved` / `denied`) go under **Completed**, collapsed by default.
3. No linked client → "No file is connected to this account yet." with Manna's contact details.

### Suggestions column — "Other services you may need"

Pure function `suggestServices(owned: ServiceKey[]): ServiceKey[]` in the website. `owned` = the client's job service types, plus `immigration` when they have a case or an EB-3 case.

| Client has | Suggest, in order |
|---|---|
| business | tax, insurance, ai |
| immigration | personal-documents, tax, insurance |
| tax | business, insurance |
| insurance | tax, business |
| ai | business, tax |

Merge the lists in the order the client's services appear (immigration first, then by job count), drop owned services and duplicates, keep the first 3. Each card: name, one line, **Learn more** (the existing `/services/<key>` page) and **Book** (`NEXT_PUBLIC_CALENDLY_URL`, fallback as today). The insurance card says "Texas only".

### Data

`portal_my_services()` returns, for every client with `user_id = auth.uid()`:

```json
{ "clients": [{ "id", "first_name" }],
  "jobs":   [{ "id", "service_type", "template_key", "title_en", "title_vi", "status", "updated_at",
               "steps": [{ "id", "position", "title_en", "title_vi", "owner", "status", "client_note" }] }],
  "eb3":    [{ "id", "stage", "path", "priority_date", "employer_name", "job_title",
               "events": [{ "kind", "to_stage", "body", "created_at" }] }],
  "cases":  [{ "id", "case_type", "status", "forms": [{ "form_type", "receipt_number", "current_uscis_status", "last_checked_at" }] }] }
```

Only these fields, only visible steps and events. Stage and status labels in both languages live in website code; the function returns keys. A failed load shows "We couldn't load your file. Try again." with a retry button; the suggestions column still renders (it falls back to no owned services).

### Slice 2 email

The step-update email gains a **View progress** button to `https://mannaos.com/vi/portal`.

## Part 3 — Order and checks

1. **3a Database** — `025_client_portal.sql`; owner runs it. Verify on prod with read-only queries as four roles (anon, unlinked user, linked client, staff), then remove test data.
2. **3b Internal app** — Portal access block, invite / resend / disconnect actions, bilingual email.
3. **3c Website** — claim page, `next`/`then` handling for the set-password path, Google auto-link call, new portal UI, suggestions, Explore Services tab removed.
4. **3d** — View progress button in the slice 2 email.

### Prod checks after 3a

- anon cannot execute any of the three functions.
- Client A never sees client B's data.
- Output never contains `fee`, `fee_total`, `notes`, `internal_note`, wage fields.
- Claim rejects expired, used and email-mismatch tokens.
- Google link skips staff and ambiguous emails.
- Steps and events with `client_visible = false` are absent.

### Tests

- Internal app (Jest): invite for a new account and an existing one; staff-email refusal; missing service key; email failure keeps the link; resend; disconnect admin-only.
- Website (Vitest): `suggestServices` (owned removed, max 3, order); only owned types render; to-dos hidden when empty; Completed collapsed; claim page messages; every EB-3 stage has vi and en labels.
- Gates per app: `tsc --noEmit`, tests, `eslint` (internal app ≤ 77 problems), `next build`.
- Browser pass: test client with the owner's email → Invite → **the owner sets the password himself** → portal shows the right cards → Disconnect → delete test data.

### Owner steps

- Run `025_client_portal.sql` in the SQL editor.
- Set `SUPABASE_SERVICE_ROLE_KEY` on the internal app's Vercel project.

## Risks

- Accounts are shared with N400Ready; an invited client can also sign in there (they see an empty app of their own).
- The set-password link lasts at most 24 h; late clients need "Forgot password" or a resend.
- Website and internal app both change; 3b and 3c ship together or 3c's claim page waits for 3b's emails.
- The `ai` service page is suggested to business clients; confirm it is the page for websites before launch.
