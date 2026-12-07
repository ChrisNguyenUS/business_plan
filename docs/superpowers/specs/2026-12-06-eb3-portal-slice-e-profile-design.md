# EB-3 Client Portal — Slice E: My Profile (design)

Date: 2026-12-06 · Status: approved in chat, awaiting written-spec review

Parent request: "Manna One Solution — Client Portal UX/UI Upgrade" (owner prompt 2026-12-05), section 11 "My Profile": a simple account settings page with full name, email, phone, preferred language, account settings and password management if already supported; legal identity stays on the Family page. Slices A–D are shipped (main 4de9738c; migrations 026–029 live).

Existing facts this design builds on:
- Clients sign in with email + password or Google; `/[locale]/reset-password` and the "forgot password" email flow already exist (website).
- The client's name, email and phone live in `public.clients` (first_name, middle_name, last_name, email, phone), maintained by staff in the internal app (`src/components/clients/ClientForm.tsx`). Slice D's new-message email goes to `clients.email`.
- `public.profiles.preferred_language` is shared with the N400 app and internal app (DEFAULT 'en' NOT NULL); it is not touched here.
- Clients reach their data only through SECURITY DEFINER `portal_*` RPCs; `clients` reads are staff-only (migration 025).

## 1. Decisions (owner, 2026-12-06)

- **Phone:** the client edits it directly.
- **Name and email:** read-only; "Request a change" sends a message into the EB-3 conversation (slice D). No new request table.
- **Preferred language:** stored on the client record; the portal opens in it; staff see and edit it; the message email stays bilingual.
- **Password:** a "Send me a password reset link" button reusing the existing reset flow (no in-page password form).

Out of scope: changing the login email, in-page password change, avatar, account deletion, notification preferences.

## 2. Data — migration `030_client_profile.sql`

### 2.1 `public.clients` new columns

| column | type | notes |
|---|---|---|
| `preferred_language` | text, NULL, CHECK in ('vi','en') | NULL = never chosen |
| `phone_updated_by_client_at` | timestamptz, NULL | set only by `portal_update_my_phone` |

No new grants: staff already update `clients` under existing policies; the new columns follow them.

### 2.2 Client RPCs (SECURITY DEFINER, `SET search_path = ''`, REVOKE ALL FROM PUBLIC, anon; GRANT EXECUTE TO authenticated)

Ownership: rows where `clients.user_id = auth.uid()`. A user may own more than one client row; reads use the most recently created row, writes update every owned row (they describe one person).

**`portal_my_profile() → jsonb`**
`{ first_name, middle_name, last_name, email, phone, preferred_language }` from the caller's newest client row, or `null` when the caller has none. Never returns any other `clients` column (no SSN, A-number, passport, address, notes, history).

**`portal_update_my_phone(p_phone text) → text`**
Trims; must match `^[0-9+()\-. ]+$`, contain 7–15 digits, be ≤ 30 characters (else `22023 'Enter a valid phone number.'`). No owned row → `42501 'No client record.'`. Sets `phone` and `phone_updated_by_client_at = now()` on every owned row; returns the stored value.

**`portal_set_my_language(p_lang text) → text`**
`p_lang` in ('vi','en') (else `22023`); no owned row → `42501`. Sets `preferred_language` on every owned row; returns it.

### 2.3 Staff (internal app)

- `ClientForm`: a "Preferred language" select (— / Tiếng Việt / English) saving `clients.preferred_language`.
- Client detail page: under the phone, "Updated by the client on <date, Texas time>" when `phone_updated_by_client_at` is set. Staff editing the phone in the form does not touch that column.

## 3. Portal screen — `/[locale]/portal/profile`

- Nav: seventh item **My profile / Hồ sơ của tôi** after Messages.
- Loading, error (with retry) and "no client record" states (the last shows "Your profile is not set up yet. Please contact Manna.").

**Card 1 — Contact details**
- Full name (first + middle + last) and email, read-only, each with **Request a change**: a small inline form (one text field, 1–500 characters, "What should it be?") → sends `"Name change request: <text>"` / `"Email change request: <text>"` (localized prefix in the client's current language) through `portal_send_message` to the target EB-3 case, then shows a success line with a link to Messages.
  - Target case: the selected case if its stage is not `cancelled`; else the newest non-cancelled case. None → the button is replaced by "Please contact Manna to update this." Send errors reuse slice D's error copy (rate limit, closed, failed) and keep the typed text.
- Phone: shown with **Edit** → input + Save/Cancel; client-side check mirrors the RPC rule; server error text shown on failure; on success the new value shows with "Saved".

**Card 2 — Language**
- Two options (Tiếng Việt / English), the stored one selected (none selected when NULL). Choosing one calls `portal_set_my_language`, then navigates to the same page under the new locale.
- **Opening the portal in the saved language:** the portal provider, after loading the profile, replaces the URL locale with `preferred_language` when they differ — at most once per browser session (sessionStorage flag set after the first check), so a manual language switch afterwards is respected. Applies to every portal page, including email links (`/vi/portal/messages`).

**Card 3 — Sign-in & security**
- Sign-in email (from the auth session) and method: "Google" when the user's identities include google, otherwise "Email and password". Both may show.
- Email-and-password accounts: **Send me a password reset link** → the existing `resetPasswordForEmail` flow with the existing redirect to `/[locale]/reset-password`; success line "Check your email"; errors shown readably; button disabled while sending.
- Google-only accounts: "You sign in with Google. Manage your password in your Google account."
- **Sign out** button (existing auth sign-out, then to `/[locale]/login`).

All strings EN + VI in `profile-copy.ts` wired into `PORTAL_COPY`. Mobile: single column, cards stacked, buttons full-width under 640px.

## 4. Security checks after apply (role matrix, same recipe as 029)

anon denied on the 3 RPCs; a signed-in user with no client row: `portal_my_profile()` = null, updates refused 42501; the case client: profile returns exactly the 6 keys (assert no `ssn`, `a_number`, `passport`, `notes`, `address` keys), phone accepted/refused per rule (valid, letters, 6 digits, 16 digits, 31 chars) and `phone_updated_by_client_at` set, language accepted for vi/en and refused for 'fr'; the client still cannot select or update `clients` directly; staff update of phone leaves `phone_updated_by_client_at` unchanged.

## 5. Testing

- internal_app (Jest): migration-030 contract (columns, CHECKs, RPC hardening, only the 6 profile keys, ownership checks), ClientForm language select, client page "updated by the client" line.
- website (Vitest): profile parser (drops unknown keys, null), phone validator mirror, Contact card (request-change → message sent to the right case / no case / error keeps text; phone edit save/cancel/error), Language card (saves + navigates), session-once locale redirect, Security card (password vs Google vs both, reset link sent/error, sign out), nav item.

## 6. Rollout

Owner yes → apply 030 (SQL editor is fine) → structure query → role matrix → residue check → merge/push → owner smoke on a phone: open Profile, edit phone (see "Updated by the client" in the internal app), switch to English (portal reopens in English after sign-out/in and from the email link), request a name change (arrives in Client messages), send the password reset link.

## 7. Risks / accepted

- A client with two client rows has the phone/language written to both; reads show the newest row's name/email.
- The locale redirect runs once per session, so a client who prefers English but opens a `/vi` link in a new tab later in the same session stays in Vietnamese.
- Name/email change requests depend on an active EB-3 case; other-service clients contact Manna directly until slice F.
