# Client Portal (Tracker Slice 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clients linked to their record (staff invite or Google sign-in) see their services, their to-dos and up to three related services on mannaos.com/portal.

**Architecture:** One migration (025) adds an invites table and four `SECURITY DEFINER` functions: an email lookup for the service role, claim, Google auto-link, and a read function that returns only client-safe fields. The internal app gets an invite/disconnect flow (pure core in `src/lib/portal/` with injected dependencies, thin server actions, one UI block). The website gets pure portal modules (types, copy, suggestions, model) rendered by small components, a claim page, and `?next=` support on sign-in.

**Tech Stack:** Next.js 16.4.5, React 19, Tailwind 4, Supabase (supabase-js 2.103), Resend. Internal app: Jest 29 + jsdom + Testing Library. Website: Vitest 2 (+ jsdom docblock) + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-05-client-portal-slice3-design.md`

## Global Constraints

- Branch `claude/client-portal-slice3` in the root folder (`/Users/anhnguyen/Obsidian/Business planning`), cut from `main`. Never merge or push without the owner's explicit yes.
- Prod DDL: the owner runs `025_client_portal.sql` in the Supabase SQL editor. Never apply it through the MCP tool. Read-only `execute_sql` SELECTs are allowed for verification.
- No default password, ever. New accounts get a one-time recovery link; existing accounts are never given a new password.
- The client never receives `fee`, `fee_total`, `notes`, `internal_note`, `wage_amount`, `wage_unit`, `package_type`, payments, steps or events that are not client-visible, or the EB-3 partner's name.
- `SECURITY DEFINER` functions: `SET search_path = ''`, `REVOKE ALL ... FROM PUBLIC, anon`; the email lookup is also revoked from `authenticated` and granted to `service_role` only.
- New tables: RLS on, `REVOKE ALL ... FROM PUBLIC, anon, authenticated`.
- Internal app UI copy: English. Website portal copy: Vietnamese and English (`vi` default for anything else). Emails: bilingual, Vietnamese first.
- Emails link to the website origin from `WEBSITE_URL` (default `https://mannaos.com`); `NEXT_PUBLIC_SITE_URL` in the internal app is the internal app's own URL, never use it for client links.
- Internal app gates, from `apps/internal_app`, run separately: `pnpm exec tsc --noEmit`, `pnpm exec jest`, `pnpm exec eslint` (≤ 77 problems), `pnpm exec next build`.
- Website gates, from `apps/website`, run separately: `pnpm exec tsc --noEmit`, `pnpm exec vitest run`, `pnpm exec eslint` (no more problems than the baseline recorded in Task 0), `pnpm exec next build`.
- setState called synchronously inside `useEffect` is a lint error; keep state updates after an `await` or in handlers.
- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next code (Suspense around `useSearchParams` for client pages).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; one logical change per commit.
- Never type a password or credential in the browser; the owner sets the test password himself.

## Review Focus

1. **Client email changed after an invite** — an old claim link must stop working once staff fix a mistyped email; claim checks the client's current email too (pinned in Task 1's migration test).
2. **Email with capitals or spaces** (`" John@Gmail.com "`) — lookup, invite record and claim all compare trimmed lower-case (Task 4 test).
3. **Double-click on Invite** — the button is disabled while the action runs, so one click creates one account and one email (Task 7 test).
4. **One account linked to two clients** (couple sharing an email) — the portal shows both clients' services and greets the first name (Task 10 test).
5. **EB-3 case on hold or cancelled** — the stepper shows no current step and the stage label still appears (Task 9 test).

---

### Task 0: Branch and baselines

**Files:** none.

- [ ] **Step 1: Create the branch**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning" && git switch main && git pull --ff-only && git switch -c claude/client-portal-slice3
```
Expected: `Switched to a new branch 'claude/client-portal-slice3'`.

- [ ] **Step 2: Record the website lint baseline**

Run: `cd apps/website && pnpm exec eslint 2>&1 | tail -3`
Expected: a "✖ N problems" line (or none). Write `Website eslint baseline: N` into the ledger.

---

### Task 1: Migration 025

**Files:**
- Create: `apps/internal_app/supabase/migrations/025_client_portal.sql`
- Test: `apps/internal_app/__tests__/lib/portal/migration.test.ts`

**Interfaces:**
- Produces (database): table `client_portal_invites(id, client_id, kind 'claim'|'set_password', email, token_hash text|null, expires_at, used_at, used_by, created_by, created_at)`; functions `portal_auth_user_for_email(p_email text) → table(user_id uuid, is_staff boolean, signed_in boolean)` (service_role only), `claim_portal_invite(p_token text) → text` (`'ok'|'invalid'|'expired'|'email_mismatch'|'already_linked'`), `portal_link_by_google() → text` (`'linked'|'none'|'ambiguous'|'skipped'`), `portal_my_services() → jsonb` (shape in spec Part 2, plus `job.steps` only client-visible).
- Token hash: lowercase hex SHA-256 of the UTF-8 token (matches Task 2's `hashInviteToken`).

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/portal/migration.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/025_client_portal.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

describe('migration 025 access rules', () => {
  it('locks the invites table away from every client role', () => {
    expect(sql).toMatch(/ALTER TABLE public\.client_portal_invites ENABLE ROW LEVEL SECURITY;/)
    expect(sql).toMatch(/REVOKE ALL ON public\.client_portal_invites FROM PUBLIC, anon, authenticated;/)
    expect(sql).not.toMatch(/CREATE POLICY/)
  })

  it('makes every function SECURITY DEFINER with an empty search_path', () => {
    const headers = sql.match(/CREATE FUNCTION[\s\S]*?AS \$\$/g) ?? []
    expect(headers).toHaveLength(4)
    for (const h of headers) {
      expect(h).toMatch(/SECURITY DEFINER/)
      expect(h).toMatch(/SET search_path = ''/)
    }
  })

  it('lets only the service role look up auth users by email', () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.portal_auth_user_for_email\(text\) FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.portal_auth_user_for_email\(text\) TO service_role;/)
  })

  it.each(['claim_portal_invite(text)', 'portal_link_by_google()', 'portal_my_services()'])(
    '%s runs for signed-in users only',
    (sig) => {
      const s = sig.replace(/[()]/g, (c) => `\\${c}`)
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${s} FROM PUBLIC, anon;`))
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${s} TO authenticated;`))
    }
  )
})

describe('migration 025 data rules', () => {
  it('never returns money, wages, packages or internal notes to the portal', () => {
    expect(fnBody('portal_my_services')).not.toMatch(/\b(fee|fee_total|notes|internal_note|wage_amount|wage_unit|package_type|description)\b/)
  })

  it('returns only client-visible steps and events', () => {
    const body = fnBody('portal_my_services')
    expect(body).toMatch(/s\.client_visible/)
    expect(body).toMatch(/e\.client_visible/)
  })

  it('claims only when the invite email still matches the signed-in user and the client', () => {
    const body = fnBody('claim_portal_invite')
    expect(body).toMatch(/lower\(v_inv\.email\)/)
    expect(body).toMatch(/lower\(btrim\(coalesce\(v_client_email, ''\)\)\) <> lower\(v_inv\.email\)/)
  })

  it('auto-links only Google identities and never staff', () => {
    const body = fnBody('portal_link_by_google')
    expect(body).toMatch(/i\.provider = 'google'/)
    expect(body).toMatch(/role IN \('admin', 'staff'\)/)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/portal/migration.test.ts`
Expected: FAIL with `ENOENT` for `025_client_portal.sql`.

- [ ] **Step 3: Write the migration**

```sql
-- 025_client_portal.sql — business progress tracker slice 3: client portal.
-- Spec: docs/superpowers/specs/2026-12-05-client-portal-slice3-design.md
-- The owner runs this in the Supabase SQL editor (never via the MCP tool).
--
-- client_portal_invites: one row per invite email sent (audit + claim tokens).
--   Nobody but the service role and the functions below can touch it.
-- portal_auth_user_for_email: service role only; the internal app's invite.
-- claim_portal_invite / portal_link_by_google / portal_my_services: signed-in
--   users only; each checks auth.uid() itself.

BEGIN;

CREATE TABLE public.client_portal_invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id   uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('claim', 'set_password')),
  email       text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 320),
  token_hash  text UNIQUE CHECK (token_hash IS NULL OR token_hash ~ '^[0-9a-f]{64}$'),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  used_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT client_portal_invites_claim_has_token CHECK ((kind = 'claim') = (token_hash IS NOT NULL))
);

CREATE INDEX client_portal_invites_client_idx     ON public.client_portal_invites (client_id, created_at DESC);
CREATE INDEX client_portal_invites_used_by_idx    ON public.client_portal_invites (used_by);
CREATE INDEX client_portal_invites_created_by_idx ON public.client_portal_invites (created_by);
CREATE INDEX clients_lower_email_idx              ON public.clients (lower(email));

ALTER TABLE public.client_portal_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_portal_invites FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.client_portal_invites TO service_role;

-- Internal app invite: is there an account for this email, is it staff,
-- has anyone ever signed in to it?
CREATE FUNCTION public.portal_auth_user_for_email(p_email text)
RETURNS TABLE (user_id uuid, is_staff boolean, signed_in boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.id,
         coalesce(p.role IN ('admin', 'staff'), false),
         u.last_sign_in_at IS NOT NULL
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  WHERE lower(u.email) = lower(btrim(p_email))
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.portal_auth_user_for_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_auth_user_for_email(text) TO service_role;

-- Website claim page: link the signed-in user to the invited client.
CREATE FUNCTION public.claim_portal_invite(p_token text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid          uuid := auth.uid();
  v_user_email   text;
  v_inv          public.client_portal_invites%ROWTYPE;
  v_owner        uuid;
  v_client_email text;
BEGIN
  IF v_uid IS NULL OR p_token IS NULL OR p_token !~ '^[A-Za-z0-9_-]{43}$' THEN
    RETURN 'invalid';
  END IF;

  SELECT * INTO v_inv FROM public.client_portal_invites
   WHERE kind = 'claim'
     AND token_hash = encode(pg_catalog.sha256(convert_to(p_token, 'UTF8')), 'hex')
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 'invalid'; END IF;
  IF v_inv.used_at IS NOT NULL OR v_inv.expires_at <= now() THEN RETURN 'expired'; END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_uid;
  IF lower(coalesce(v_user_email, '')) <> lower(v_inv.email) THEN RETURN 'email_mismatch'; END IF;

  SELECT user_id, email INTO v_owner, v_client_email FROM public.clients WHERE id = v_inv.client_id FOR UPDATE;
  -- Staff changed the client's email after this invite: the old link is dead.
  IF lower(btrim(coalesce(v_client_email, ''))) <> lower(v_inv.email) THEN RETURN 'expired'; END IF;
  IF v_owner IS NOT NULL AND v_owner <> v_uid THEN RETURN 'already_linked'; END IF;

  UPDATE public.clients SET user_id = v_uid WHERE id = v_inv.client_id;
  UPDATE public.client_portal_invites SET used_at = now(), used_by = v_uid WHERE id = v_inv.id;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.claim_portal_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_portal_invite(text) TO authenticated;

-- Website portal load: link a Google sign-in to the one client with its email.
CREATE FUNCTION public.portal_link_by_google()
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_email text;
  v_ids   uuid[];
BEGIN
  IF v_uid IS NULL THEN RETURN 'skipped'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid AND role IN ('admin', 'staff')) THEN
    RETURN 'skipped';
  END IF;

  SELECT u.email INTO v_email
    FROM auth.users u
   WHERE u.id = v_uid
     AND EXISTS (
       SELECT 1 FROM auth.identities i
        WHERE i.user_id = u.id
          AND i.provider = 'google'
          AND lower(i.identity_data ->> 'email') = lower(u.email)
     );
  IF v_email IS NULL THEN RETURN 'skipped'; END IF;

  SELECT array_agg(id) INTO v_ids
    FROM public.clients
   WHERE lower(btrim(email)) = lower(v_email) AND user_id IS NULL;
  IF v_ids IS NULL THEN RETURN 'none'; END IF;
  IF array_length(v_ids, 1) > 1 THEN RETURN 'ambiguous'; END IF;

  UPDATE public.clients SET user_id = v_uid WHERE id = v_ids[1] AND user_id IS NULL;
  RETURN 'linked';
END;
$$;
REVOKE ALL ON FUNCTION public.portal_link_by_google() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_link_by_google() TO authenticated;

-- Website portal: everything the signed-in client may see, safe fields only.
CREATE FUNCTION public.portal_my_services()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH mine AS (
    SELECT c.id, c.first_name FROM public.clients c WHERE c.user_id = auth.uid()
  )
  SELECT jsonb_build_object(
    'clients', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', m.id, 'first_name', m.first_name) ORDER BY m.first_name)
        FROM mine m), '[]'::jsonb),
    'jobs', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', j.id,
               'service_type', j.service_type,
               'template_key', j.template_key,
               'title_en', t.title_en,
               'title_vi', t.title_vi,
               'status', j.status,
               'updated_at', j.updated_at,
               'steps', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'id', s.id, 'position', s.position,
                          'title_en', s.title_en, 'title_vi', s.title_vi,
                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note)
                        ORDER BY s.position)
                   FROM public.job_steps s
                  WHERE s.job_id = j.id AND s.client_visible), '[]'::jsonb))
             ORDER BY j.updated_at DESC)
        FROM public.jobs j
        LEFT JOIN public.job_templates t ON t.key = j.template_key
       WHERE j.client_id IN (SELECT id FROM mine)), '[]'::jsonb),
    'eb3', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', x.id,
               'stage', x.stage,
               'path', x.path,
               'priority_date', x.priority_date,
               'employer_name', x.employer_name,
               'job_title', x.job_title,
               'events', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'kind', e.kind, 'to_stage', e.to_stage, 'body', e.body, 'created_at', e.created_at)
                        ORDER BY e.created_at DESC)
                   FROM public.eb3_events e
                  WHERE e.eb3_case_id = x.id AND e.client_visible), '[]'::jsonb))
             ORDER BY x.created_at DESC)
        FROM public.eb3_cases x
       WHERE x.client_id IN (SELECT id FROM mine)), '[]'::jsonb),
    'cases', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', k.id,
               'case_type', k.case_type,
               'status', k.status,
               'forms', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'form_type', f.form_type, 'receipt_number', f.receipt_number,
                          'current_uscis_status', f.current_uscis_status, 'last_checked_at', f.last_checked_at)
                        ORDER BY f.form_type)
                   FROM public.case_forms f
                  WHERE f.case_id = k.id), '[]'::jsonb))
             ORDER BY k.created_at DESC)
        FROM public.cases k
       WHERE k.primary_client_id IN (SELECT id FROM mine)
          OR k.secondary_client_id IN (SELECT id FROM mine)), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_services() TO authenticated;

COMMIT;
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/portal/migration.test.ts`
Expected: PASS (10 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/025_client_portal.sql apps/internal_app/__tests__/lib/portal/migration.test.ts
git commit -m "feat(db): client portal invites and portal functions (025)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Tokens and website links (internal app)

**Files:**
- Create: `apps/internal_app/src/lib/portal/tokens.ts`, `apps/internal_app/src/lib/portal/links.ts`
- Test: `apps/internal_app/__tests__/lib/portal/tokens.test.ts`, `apps/internal_app/__tests__/lib/portal/links.test.ts`

**Interfaces:**
- Note (deviation from spec, deliberate): the spec sketched `next=/<locale>/reset-password?then=/portal`. The reset-password page already signs the user out and sends them to login, and login already lands clients on `/<locale>/portal`, so no `then` parameter is needed.
- Produces: `newInviteToken(): string` (43-char base64url), `hashInviteToken(token: string): string` (64 hex), `DEFAULT_WEBSITE_URL = 'https://mannaos.com'`, `websiteOrigin(raw?: string): string`, `setPasswordLink(origin: string, hashedToken: string): string`, `claimLink(origin: string, token: string): string`, `portalLink(origin: string): string`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/internal_app/__tests__/lib/portal/tokens.test.ts
import { hashInviteToken, newInviteToken } from '@/lib/portal/tokens'

it('makes 43-character url-safe tokens that differ every time', () => {
  const a = newInviteToken()
  expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(newInviteToken()).not.toBe(a)
})

it('hashes like Postgres sha256(convert_to(token, UTF8)) in hex', () => {
  expect(hashInviteToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})
```

```ts
// apps/internal_app/__tests__/lib/portal/links.test.ts
import { claimLink, portalLink, setPasswordLink, websiteOrigin } from '@/lib/portal/links'

it('uses mannaos.com unless WEBSITE_URL is a valid http(s) origin', () => {
  expect(websiteOrigin(undefined)).toBe('https://mannaos.com')
  expect(websiteOrigin('javascript:alert(1)')).toBe('https://mannaos.com')
  expect(websiteOrigin('http://localhost:3000/')).toBe('http://localhost:3000')
})

it('sends the set-password link through the website auth callback to reset-password', () => {
  expect(setPasswordLink('https://mannaos.com', 'ab+c')).toBe(
    'https://mannaos.com/api/auth/callback?token_hash=ab%2Bc&type=recovery&next=%2Fvi%2Freset-password'
  )
})

it('builds the claim and portal links in Vietnamese', () => {
  expect(claimLink('https://mannaos.com', 'tok_-1')).toBe('https://mannaos.com/vi/portal/claim?token=tok_-1')
  expect(portalLink('https://mannaos.com')).toBe('https://mannaos.com/vi/portal')
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/portal/tokens.test.ts __tests__/lib/portal/links.test.ts`
Expected: FAIL, "Cannot find module '@/lib/portal/tokens'" (and links).

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/portal/tokens.ts
import { createHash, randomBytes } from 'node:crypto'

/** 32 random bytes, base64url: what a claim link carries. Only its hash is stored. */
export function newInviteToken(): string {
  return randomBytes(32).toString('base64url')
}

/** Same as Postgres encode(sha256(convert_to(token, 'UTF8')), 'hex') in migration 025. */
export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}
```

```ts
// apps/internal_app/src/lib/portal/links.ts
export const DEFAULT_WEBSITE_URL = 'https://mannaos.com'

/** The website's origin for links in client emails. NEXT_PUBLIC_SITE_URL is this app, not the website. */
export function websiteOrigin(raw: string | undefined = process.env.WEBSITE_URL): string {
  if (!raw) return DEFAULT_WEBSITE_URL
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return DEFAULT_WEBSITE_URL
    return url.origin
  } catch {
    return DEFAULT_WEBSITE_URL
  }
}

/** One-time recovery link: the website callback verifies it, then the client picks a password. */
export function setPasswordLink(origin: string, hashedToken: string): string {
  const q = new URLSearchParams({ token_hash: hashedToken, type: 'recovery', next: '/vi/reset-password' })
  return `${origin}/api/auth/callback?${q.toString()}`
}

export function claimLink(origin: string, token: string): string {
  return `${origin}/vi/portal/claim?token=${encodeURIComponent(token)}`
}

export function portalLink(origin: string): string {
  return `${origin}/vi/portal`
}
```

- [ ] **Step 4: Run them to verify they pass**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/portal/tokens.test.ts __tests__/lib/portal/links.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/portal/tokens.ts apps/internal_app/src/lib/portal/links.ts apps/internal_app/__tests__/lib/portal/tokens.test.ts apps/internal_app/__tests__/lib/portal/links.test.ts
git commit -m "feat(internal_app): portal invite tokens and website links

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Invite email (internal app)

**Files:**
- Create: `apps/internal_app/src/lib/portal/invite-email.ts`
- Test: `apps/internal_app/__tests__/lib/portal/invite-email.test.ts`

**Interfaces:**
- Consumes: `escapeHtml` from `@/lib/html`.
- Produces: `type InviteKind = 'set_password' | 'claim'`; `renderInviteEmail(input: { kind: InviteKind; clientName: string; link: string }): { subject: string; html: string; text: string }`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/portal/invite-email.test.ts
import { renderInviteEmail } from '@/lib/portal/invite-email'

const link = 'https://mannaos.com/vi/portal/claim?token=abc&x=1'

it('asks a new client to set a password, Vietnamese first', () => {
  const e = renderInviteEmail({ kind: 'set_password', clientName: 'John Doe', link })
  expect(e.subject).toBe('[Manna] Tài khoản của bạn đã sẵn sàng / Your account is ready')
  expect(e.text.indexOf('Đặt mật khẩu')).toBeLessThan(e.text.indexOf('Set your password'))
  expect(e.text).toContain(link)
  expect(e.text).toContain('24')
})

it('asks an existing account to open its file', () => {
  const e = renderInviteEmail({ kind: 'claim', clientName: 'John', link })
  expect(e.subject).toBe('[Manna] Xem hồ sơ của bạn / See your file')
  expect(e.text).toContain('7')
})

it('never contains a password and escapes what a person typed', () => {
  const e = renderInviteEmail({ kind: 'claim', clientName: '<b>x</b>', link })
  expect(e.html).toContain('&lt;b&gt;x&lt;/b&gt;')
  expect(e.html).toContain('href="https://mannaos.com/vi/portal/claim?token=abc&amp;x=1"')
  expect(`${e.html}${e.text}`.toLowerCase()).not.toMatch(/password:|mật khẩu:/)
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/portal/invite-email.test.ts`
Expected: FAIL, "Cannot find module '@/lib/portal/invite-email'".

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/portal/invite-email.ts
import { escapeHtml } from '@/lib/html'

export type InviteKind = 'set_password' | 'claim'

export interface InviteEmail {
  subject: string
  html: string
  text: string
}

const BUTTON =
  'display:inline-block;padding:10px 18px;border-radius:8px;background:#1e293b;color:#ffffff;text-decoration:none;font-weight:600'

const COPY = {
  set_password: {
    subject: '[Manna] Tài khoản của bạn đã sẵn sàng / Your account is ready',
    vi: {
      line: 'Manna đã tạo tài khoản để bạn theo dõi tiến độ hồ sơ trên mannaos.com.',
      button: 'Đặt mật khẩu',
      expiry: 'Link chỉ dùng được một lần và hết hạn sau 24 giờ. Nếu hết hạn, hãy dùng "Quên mật khẩu" ở trang đăng nhập.',
    },
    en: {
      line: 'Manna created an account for you to follow your file on mannaos.com.',
      button: 'Set your password',
      expiry: 'The link works once and expires in 24 hours. If it has expired, use "Forgot password" on the sign-in page.',
    },
  },
  claim: {
    subject: '[Manna] Xem hồ sơ của bạn / See your file',
    vi: {
      line: 'Hồ sơ của bạn tại Manna đã có trên mannaos.com. Đăng nhập bằng tài khoản dùng email này để xem.',
      button: 'Xem hồ sơ',
      expiry: 'Link chỉ dùng được một lần và hết hạn sau 7 ngày.',
    },
    en: {
      line: 'Your Manna file is now on mannaos.com. Sign in with the account that uses this email to see it.',
      button: 'See your file',
      expiry: 'The link works once and expires in 7 days.',
    },
  },
} as const

/** Bilingual, Vietnamese first. Pure, so it is tested without a mail provider. */
export function renderInviteEmail(input: { kind: InviteKind; clientName: string; link: string }): InviteEmail {
  const c = COPY[input.kind]
  const name = input.clientName.replace(/[\r\n]+/g, ' ').trim()
  const vi = { hello: `Xin chào ${name},`, ...c.vi }
  const en = { hello: `Hello ${name},`, ...c.en }
  const footer = 'Trả lời email này nếu bạn có câu hỏi. / Reply to this email if you have questions.'
  const sign = 'Manna One Solution'
  const href = escapeHtml(input.link)

  const htmlSection = (s: typeof vi | typeof en) =>
    [
      `<p>${escapeHtml(s.hello)}</p>`,
      `<p>${escapeHtml(s.line)}</p>`,
      `<p><a href="${href}" style="${BUTTON}">${escapeHtml(s.button)}</a></p>`,
      `<p style="color:#6b7785;font-size:13px">${escapeHtml(s.expiry)}</p>`,
    ].join('\n')

  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1f2933;max-width:560px">',
    htmlSection(vi),
    '<hr style="border:none;border-top:1px solid #e1e8ed;margin:20px 0">',
    htmlSection(en),
    `<p style="color:#6b7785;font-size:13px;margin-top:24px">${escapeHtml(footer)}<br>${escapeHtml(sign)}</p>`,
    '</div>',
  ].join('\n')

  const textSection = (s: typeof vi | typeof en) => [s.hello, '', s.line, '', `${s.button}: ${input.link}`, '', s.expiry].join('\n')
  const text = [textSection(vi), '', '---', '', textSection(en), '', footer, sign].join('\n')

  return { subject: c.subject, html, text }
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/portal/invite-email.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/portal/invite-email.ts apps/internal_app/__tests__/lib/portal/invite-email.test.ts
git commit -m "feat(internal_app): bilingual portal invite email

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Invite core and portal status (internal app)

**Files:**
- Create: `apps/internal_app/src/lib/portal/invite.ts`, `apps/internal_app/src/lib/portal/status.ts`
- Test: `apps/internal_app/__tests__/lib/portal/invite.test.ts`, `apps/internal_app/__tests__/lib/portal/status.test.ts`

**Interfaces:**
- Consumes: `Result<T>` from `@/lib/jobs/types`; `SendEmail` from `@/lib/jobs/mailer`; Task 2 `hashInviteToken`, `setPasswordLink`, `claimLink`; Task 3 `renderInviteEmail`, `InviteKind`.
- Produces:
  - `interface PortalAuthUser { user_id: string; is_staff: boolean; signed_in: boolean }`
  - `interface InviteClient { id: string; first_name: string; last_name: string; email: string | null; user_id: string | null }`
  - `interface InviteRecord { client_id: string; kind: InviteKind; email: string; token_hash: string | null; expires_at: string; created_by: string | null }`
  - `interface InviteDeps { findUser(email: string): Promise<Result<PortalAuthUser | null>>; createUser(email: string): Promise<Result<string>>; recoveryHash(email: string): Promise<Result<string>>; linkClient(clientId: string, userId: string): Promise<Result<null>>; closeOpenInvites(clientId: string): Promise<Result<null>>; recordInvite(row: InviteRecord): Promise<Result<null>>; send: SendEmail; newToken(): string; now(): Date; origin: string; actorId: string | null }`
  - `type InviteOutcome = 'set_password_sent' | 'claim_sent'`
  - `inviteClientToPortal(client: InviteClient, deps: InviteDeps): Promise<Result<InviteOutcome>>`
  - `normalizeEmail(raw: string | null): string | null`
  - `INVITE_MESSAGES` (the error strings below)
  - `type PortalStatus = { state: 'none' } | { state: 'invited'; since: string | null } | { state: 'connected' }`
  - `interface LatestInvite { kind: InviteKind; created_at: string; used_at: string | null; expires_at: string }`
  - `portalStatus(clientUserId: string | null, user: PortalAuthUser | null, latest: LatestInvite | null, now: Date): PortalStatus`

- [ ] **Step 1: Write the failing tests**

```ts
// apps/internal_app/__tests__/lib/portal/invite.test.ts
import { INVITE_MESSAGES, inviteClientToPortal, normalizeEmail, type InviteDeps } from '@/lib/portal/invite'
import { hashInviteToken } from '@/lib/portal/tokens'

const NOW = new Date('2026-12-05T12:00:00Z')
const client = { id: 'c1', first_name: 'John', last_name: 'Doe', email: ' John@Gmail.com ', user_id: null as string | null }

function deps(over: Partial<InviteDeps> = {}) {
  const calls: string[] = []
  const d: InviteDeps = {
    findUser: jest.fn(async (email) => { calls.push(`find ${email}`); return { ok: true, value: null } }),
    createUser: jest.fn(async (email) => { calls.push(`create ${email}`); return { ok: true, value: 'u-new' } }),
    recoveryHash: jest.fn(async () => ({ ok: true, value: 'hashed' })),
    linkClient: jest.fn(async (c, u) => { calls.push(`link ${c} ${u}`); return { ok: true, value: null } }),
    closeOpenInvites: jest.fn(async () => ({ ok: true, value: null })),
    recordInvite: jest.fn(async () => ({ ok: true, value: null })),
    send: jest.fn(async () => ({ ok: true, value: { id: 'm1' } })),
    newToken: () => 'T'.repeat(43),
    now: () => NOW,
    origin: 'https://mannaos.com',
    actorId: 'staff-1',
    ...over,
  }
  return { d, calls }
}

it('trims and lower-cases the email everywhere', async () => {
  expect(normalizeEmail(' John@Gmail.com ')).toBe('john@gmail.com')
  expect(normalizeEmail('not-an-email')).toBeNull()
  const { d, calls } = deps()
  await inviteClientToPortal(client, d)
  expect(calls).toEqual(['find john@gmail.com', 'create john@gmail.com', 'link c1 u-new'])
  expect((d.recordInvite as jest.Mock).mock.calls[0][0].email).toBe('john@gmail.com')
})

it('creates, links and emails a set-password link for a new email', async () => {
  const { d } = deps()
  expect(await inviteClientToPortal(client, d)).toEqual({ ok: true, value: 'set_password_sent' })
  expect(d.recordInvite).toHaveBeenCalledWith({
    client_id: 'c1', kind: 'set_password', email: 'john@gmail.com', token_hash: null,
    expires_at: '2026-12-06T12:00:00.000Z', created_by: 'staff-1',
  })
  const sent = (d.send as jest.Mock).mock.calls[0][0]
  expect(sent.to).toBe('john@gmail.com')
  expect(sent.text).toContain('token_hash=hashed&type=recovery')
})

it('never touches an existing signed-in account: sends a 7-day claim link instead', async () => {
  const { d } = deps({ findUser: jest.fn(async () => ({ ok: true, value: { user_id: 'u1', is_staff: false, signed_in: true } })) })
  expect(await inviteClientToPortal(client, d)).toEqual({ ok: true, value: 'claim_sent' })
  expect(d.createUser).not.toHaveBeenCalled()
  expect(d.linkClient).not.toHaveBeenCalled()
  expect(d.recoveryHash).not.toHaveBeenCalled()
  expect(d.closeOpenInvites).toHaveBeenCalledWith('c1')
  expect(d.recordInvite).toHaveBeenCalledWith(expect.objectContaining({
    kind: 'claim', token_hash: hashInviteToken('T'.repeat(43)), expires_at: '2026-12-12T12:00:00.000Z',
  }))
  expect((d.send as jest.Mock).mock.calls[0][0].text).toContain(`/vi/portal/claim?token=${'T'.repeat(43)}`)
})

it('resends the set-password link while the linked account was never used', async () => {
  const { d } = deps({ findUser: jest.fn(async () => ({ ok: true, value: { user_id: 'u1', is_staff: false, signed_in: false } })) })
  expect(await inviteClientToPortal({ ...client, user_id: 'u1' }, d)).toEqual({ ok: true, value: 'set_password_sent' })
  expect(d.createUser).not.toHaveBeenCalled()
  expect(d.linkClient).not.toHaveBeenCalled()
})

it('refuses staff emails, missing emails, a connected client and another account', async () => {
  const staff = deps({ findUser: jest.fn(async () => ({ ok: true, value: { user_id: 'u1', is_staff: true, signed_in: true } })) })
  expect(await inviteClientToPortal(client, staff.d)).toEqual({ ok: false, error: INVITE_MESSAGES.staff })
  expect(await inviteClientToPortal({ ...client, email: null }, deps().d)).toEqual({ ok: false, error: INVITE_MESSAGES.noEmail })

  const used = deps({ findUser: jest.fn(async () => ({ ok: true, value: { user_id: 'u1', is_staff: false, signed_in: true } })) })
  expect(await inviteClientToPortal({ ...client, user_id: 'u1' }, used.d)).toEqual({ ok: false, error: INVITE_MESSAGES.connected })
  expect(await inviteClientToPortal({ ...client, user_id: 'u-other' }, used.d)).toEqual({ ok: false, error: INVITE_MESSAGES.otherAccount })
  expect(used.d.send).not.toHaveBeenCalled()
})

it('keeps the link when the email fails, and says so', async () => {
  const { d } = deps({ send: jest.fn(async () => ({ ok: false as const, error: 'smtp down' })) })
  expect(await inviteClientToPortal(client, d)).toEqual({ ok: false, error: INVITE_MESSAGES.emailFailed })
  expect(d.linkClient).toHaveBeenCalled()
  expect(d.recordInvite).toHaveBeenCalled()
})

it('stops at the first failing step with a plain message', async () => {
  const { d } = deps({ createUser: jest.fn(async () => ({ ok: false as const, error: 'boom' })) })
  expect(await inviteClientToPortal(client, d)).toEqual({ ok: false, error: INVITE_MESSAGES.failed })
  expect(d.linkClient).not.toHaveBeenCalled()
  expect(d.send).not.toHaveBeenCalled()
})
```

```ts
// apps/internal_app/__tests__/lib/portal/status.test.ts
import { portalStatus } from '@/lib/portal/status'

const NOW = new Date('2026-12-05T12:00:00Z')
const invite = (o = {}) => ({ kind: 'claim' as const, created_at: '2026-12-04T00:00:00Z', used_at: null, expires_at: '2026-12-11T00:00:00Z', ...o })

it('is connected only when the linked account has signed in', () => {
  expect(portalStatus('u1', { user_id: 'u1', is_staff: false, signed_in: true }, null, NOW)).toEqual({ state: 'connected' })
  expect(portalStatus('u1', { user_id: 'u1', is_staff: false, signed_in: false }, invite({ kind: 'set_password' }), NOW))
    .toEqual({ state: 'invited', since: '2026-12-04T00:00:00Z' })
})

it('is invited while a claim link is open, otherwise none', () => {
  expect(portalStatus(null, null, invite(), NOW)).toEqual({ state: 'invited', since: '2026-12-04T00:00:00Z' })
  expect(portalStatus(null, null, invite({ used_at: '2026-12-04T01:00:00Z' }), NOW)).toEqual({ state: 'none' })
  expect(portalStatus(null, null, invite({ expires_at: '2026-12-05T11:00:00Z' }), NOW)).toEqual({ state: 'none' })
  expect(portalStatus(null, null, null, NOW)).toEqual({ state: 'none' })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/portal/invite.test.ts __tests__/lib/portal/status.test.ts`
Expected: FAIL, "Cannot find module '@/lib/portal/invite'" (and status).

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/portal/invite.ts
import type { Result } from '@/lib/jobs/types'
import type { SendEmail } from '@/lib/jobs/mailer'
import { renderInviteEmail, type InviteKind } from './invite-email'
import { claimLink, setPasswordLink } from './links'
import { hashInviteToken } from './tokens'

export interface PortalAuthUser { user_id: string; is_staff: boolean; signed_in: boolean }
export interface InviteClient { id: string; first_name: string; last_name: string; email: string | null; user_id: string | null }
export interface InviteRecord {
  client_id: string
  kind: InviteKind
  email: string
  token_hash: string | null
  expires_at: string
  created_by: string | null
}

export interface InviteDeps {
  findUser(email: string): Promise<Result<PortalAuthUser | null>>
  createUser(email: string): Promise<Result<string>>
  recoveryHash(email: string): Promise<Result<string>>
  linkClient(clientId: string, userId: string): Promise<Result<null>>
  closeOpenInvites(clientId: string): Promise<Result<null>>
  recordInvite(row: InviteRecord): Promise<Result<null>>
  send: SendEmail
  newToken(): string
  now(): Date
  origin: string
  actorId: string | null
}

export type InviteOutcome = 'set_password_sent' | 'claim_sent'

export const INVITE_MESSAGES = {
  noEmail: 'Add a valid email to this client first.',
  staff: 'This email belongs to a staff account.',
  connected: 'This client is already connected.',
  otherAccount: 'This client is connected to another account. Disconnect it first.',
  failed: "Couldn't send the invite. Try again.",
  emailFailed: "Invite saved but the email didn't send. Try Resend.",
} as const

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const HOUR = 60 * 60 * 1000
// Supabase email links last at most 24 h; the row only records when it was sent.
const SET_PASSWORD_TTL = 24 * HOUR
const CLAIM_TTL = 7 * 24 * HOUR

export function normalizeEmail(raw: string | null): string | null {
  const email = raw?.trim().toLowerCase() ?? ''
  return EMAIL_RE.test(email) ? email : null
}

const fail = (error: string): Result<never> => ({ ok: false, error })

/**
 * Staff "Invite to portal". New email → create the account, link it, email a
 * one-time set-password link. Existing, used account → never touch it; email
 * a claim link that only that inbox's owner can use.
 */
export async function inviteClientToPortal(client: InviteClient, deps: InviteDeps): Promise<Result<InviteOutcome>> {
  const email = normalizeEmail(client.email)
  if (!email) return fail(INVITE_MESSAGES.noEmail)

  const found = await deps.findUser(email)
  if (!found.ok) return fail(INVITE_MESSAGES.failed)
  let user = found.value
  if (user?.is_staff) return fail(INVITE_MESSAGES.staff)
  if (client.user_id && client.user_id !== user?.user_id) return fail(INVITE_MESSAGES.otherAccount)
  if (user && client.user_id === user.user_id && user.signed_in) return fail(INVITE_MESSAGES.connected)

  const name = `${client.first_name} ${client.last_name}`.trim()
  const now = deps.now().getTime()

  if (!user) {
    const created = await deps.createUser(email)
    if (!created.ok) return fail(INVITE_MESSAGES.failed)
    user = { user_id: created.value, is_staff: false, signed_in: false }
  }

  if (!user.signed_in) {
    // Nobody has ever signed in to this account, so only the inbox owner can
    // take it over through the recovery link: linking first is safe.
    if (client.user_id !== user.user_id) {
      const linked = await deps.linkClient(client.id, user.user_id)
      if (!linked.ok) return fail(INVITE_MESSAGES.failed)
    }
    const hash = await deps.recoveryHash(email)
    if (!hash.ok) return fail(INVITE_MESSAGES.failed)
    const closed = await deps.closeOpenInvites(client.id)
    if (!closed.ok) return fail(INVITE_MESSAGES.failed)
    const recorded = await deps.recordInvite({
      client_id: client.id, kind: 'set_password', email, token_hash: null,
      expires_at: new Date(now + SET_PASSWORD_TTL).toISOString(), created_by: deps.actorId,
    })
    if (!recorded.ok) return fail(INVITE_MESSAGES.failed)
    const sent = await deps.send({ to: email, ...renderInviteEmail({ kind: 'set_password', clientName: name, link: setPasswordLink(deps.origin, hash.value) }) })
    return sent.ok ? { ok: true, value: 'set_password_sent' } : fail(INVITE_MESSAGES.emailFailed)
  }

  const token = deps.newToken()
  const closed = await deps.closeOpenInvites(client.id)
  if (!closed.ok) return fail(INVITE_MESSAGES.failed)
  const recorded = await deps.recordInvite({
    client_id: client.id, kind: 'claim', email, token_hash: hashInviteToken(token),
    expires_at: new Date(now + CLAIM_TTL).toISOString(), created_by: deps.actorId,
  })
  if (!recorded.ok) return fail(INVITE_MESSAGES.failed)
  const sent = await deps.send({ to: email, ...renderInviteEmail({ kind: 'claim', clientName: name, link: claimLink(deps.origin, token) }) })
  return sent.ok ? { ok: true, value: 'claim_sent' } : fail(INVITE_MESSAGES.emailFailed)
}
```

```ts
// apps/internal_app/src/lib/portal/status.ts
import type { InviteKind } from './invite-email'
import type { PortalAuthUser } from './invite'

export type PortalStatus = { state: 'none' } | { state: 'invited'; since: string | null } | { state: 'connected' }

export interface LatestInvite { kind: InviteKind; created_at: string; used_at: string | null; expires_at: string }

/** What the client page's Portal access block shows. Pure. */
export function portalStatus(
  clientUserId: string | null,
  user: PortalAuthUser | null,
  latest: LatestInvite | null,
  now: Date
): PortalStatus {
  if (clientUserId) {
    if (user && user.user_id === clientUserId && user.signed_in) return { state: 'connected' }
    return { state: 'invited', since: latest?.created_at ?? null }
  }
  if (latest && latest.kind === 'claim' && !latest.used_at && new Date(latest.expires_at) > now) {
    return { state: 'invited', since: latest.created_at }
  }
  return { state: 'none' }
}
```

- [ ] **Step 4: Run them to verify they pass**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/portal/invite.test.ts __tests__/lib/portal/status.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/portal/invite.ts apps/internal_app/src/lib/portal/status.ts apps/internal_app/__tests__/lib/portal/invite.test.ts apps/internal_app/__tests__/lib/portal/status.test.ts
git commit -m "feat(internal_app): portal invite flow and access status

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Supabase-backed invite dependencies (internal app)

**Files:**
- Create: `apps/internal_app/src/lib/portal/invite-deps.ts`
- Test: `apps/internal_app/__tests__/lib/portal/invite-deps.test.ts`

**Interfaces:**
- Consumes: Task 4 `InviteDeps`, `PortalAuthUser`, `LatestInvite`; `sendWithResend`; Task 2 `newInviteToken`, `websiteOrigin`.
- Produces:
  - `buildInviteDeps(db: SupabaseClient, admin: SupabaseClient, actorId: string | null): InviteDeps`
  - `findPortalUser(admin: SupabaseClient, email: string): Promise<Result<PortalAuthUser | null>>`
  - `latestInvite(admin: SupabaseClient, clientId: string): Promise<Result<LatestInvite | null>>`
  - `closeInvites(admin: SupabaseClient, clientId: string, now: Date): Promise<Result<null>>`

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/portal/invite-deps.test.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import { buildInviteDeps, findPortalUser, latestInvite } from '@/lib/portal/invite-deps'
import { fakeSupabase, has } from '../deletion/fake-supabase'

jest.mock('@/lib/jobs/mailer', () => ({ sendWithResend: jest.fn() }))

function adminWith(extra: Record<string, unknown>, reply = () => ({})) {
  const fake = fakeSupabase(reply)
  return { client: Object.assign(fake.client, extra) as unknown as SupabaseClient, ops: fake.ops }
}

it('reads the email lookup row, or null when there is none', async () => {
  const rpc = jest.fn().mockResolvedValueOnce({ data: [{ user_id: 'u1', is_staff: false, signed_in: true }], error: null })
    .mockResolvedValueOnce({ data: [], error: null })
    .mockResolvedValueOnce({ data: null, error: { message: 'x' } })
  const { client } = adminWith({ rpc })
  expect(await findPortalUser(client, 'a@b.co')).toEqual({ ok: true, value: { user_id: 'u1', is_staff: false, signed_in: true } })
  expect(rpc).toHaveBeenCalledWith('portal_auth_user_for_email', { p_email: 'a@b.co' })
  expect(await findPortalUser(client, 'a@b.co')).toEqual({ ok: true, value: null })
  expect((await findPortalUser(client, 'a@b.co')).ok).toBe(false)
})

it('creates a confirmed account without a password and reads the recovery hash', async () => {
  const createUser = jest.fn().mockResolvedValue({ data: { user: { id: 'u-new' } }, error: null })
  const generateLink = jest.fn().mockResolvedValue({ data: { properties: { hashed_token: 'h1' } }, error: null })
  const { client } = adminWith({ auth: { admin: { createUser, generateLink } } })
  const deps = buildInviteDeps(fakeSupabase().client, client, 'staff-1')
  expect(await deps.createUser('a@b.co')).toEqual({ ok: true, value: 'u-new' })
  expect(createUser).toHaveBeenCalledWith({ email: 'a@b.co', email_confirm: true })
  expect(await deps.recoveryHash('a@b.co')).toEqual({ ok: true, value: 'h1' })
  expect(generateLink).toHaveBeenCalledWith({ type: 'recovery', email: 'a@b.co' })
})

it('links through the staff session and fails when no row changed', async () => {
  const db = fakeSupabase((op) => ({ data: op.table === 'clients' ? [] : null }))
  const deps = buildInviteDeps(db.client, adminWith({}).client, null)
  expect((await deps.linkClient('c1', 'u1')).ok).toBe(false)
  expect(db.ops[0]).toMatchObject({ table: 'clients', action: 'update', payload: { user_id: 'u1' } })
  expect(has(db.ops[0], 'eq', 'id', 'c1')).toBe(true)
})

it('reads the newest invite of a client', async () => {
  const row = { kind: 'claim', created_at: 'c', used_at: null, expires_at: 'e' }
  const { client, ops } = adminWith({}, () => ({ data: row }))
  expect(await latestInvite(client, 'c1')).toEqual({ ok: true, value: row })
  expect(has(ops[0], 'order', 'created_at', { ascending: false })).toBe(true)
  expect(has(ops[0], 'limit', 1)).toBe(true)
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/portal/invite-deps.test.ts`
Expected: FAIL, "Cannot find module '@/lib/portal/invite-deps'".

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/portal/invite-deps.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import { sendWithResend } from '@/lib/jobs/mailer'
import type { InviteDeps, PortalAuthUser } from './invite'
import type { LatestInvite } from './status'
import { websiteOrigin } from './links'
import { newInviteToken } from './tokens'

const fail = (where: string, error: unknown): Result<never> => {
  console.error(`[portal] ${where} failed`, error)
  return { ok: false, error: where }
}

export async function findPortalUser(admin: SupabaseClient, email: string): Promise<Result<PortalAuthUser | null>> {
  const { data, error } = await admin.rpc('portal_auth_user_for_email', { p_email: email })
  if (error) return fail('find user', error)
  const row = Array.isArray(data) ? (data[0] as PortalAuthUser | undefined) : undefined
  return { ok: true, value: row ?? null }
}

export async function latestInvite(admin: SupabaseClient, clientId: string): Promise<Result<LatestInvite | null>> {
  const { data, error } = await admin
    .from('client_portal_invites')
    .select('kind, created_at, used_at, expires_at')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) return fail('latest invite', error)
  return { ok: true, value: (data as LatestInvite | null) ?? null }
}

/** Marks every unused invite of the client used, so only the newest link works. */
export async function closeInvites(admin: SupabaseClient, clientId: string, now: Date): Promise<Result<null>> {
  const { error } = await admin
    .from('client_portal_invites')
    .update({ used_at: now.toISOString() })
    .eq('client_id', clientId)
    .is('used_at', null)
  return error ? fail('close invites', error) : { ok: true, value: null }
}

/**
 * db: the signed-in staff session (RLS decides who may link a client).
 * admin: the service-role client, for auth accounts and the invites table only.
 */
export function buildInviteDeps(db: SupabaseClient, admin: SupabaseClient, actorId: string | null): InviteDeps {
  return {
    findUser: (email) => findPortalUser(admin, email),
    async createUser(email) {
      const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true })
      if (error || !data.user) return fail('create user', error)
      return { ok: true, value: data.user.id }
    },
    async recoveryHash(email) {
      const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email })
      const hash = data?.properties?.hashed_token
      if (error || !hash) return fail('recovery link', error)
      return { ok: true, value: hash }
    },
    async linkClient(clientId, userId) {
      const { data, error } = await db.from('clients').update({ user_id: userId }).eq('id', clientId).select('id')
      if (error || !data?.length) return fail('link client', error)
      return { ok: true, value: null }
    },
    closeOpenInvites: (clientId) => closeInvites(admin, clientId, new Date()),
    async recordInvite(row) {
      const { error } = await admin.from('client_portal_invites').insert(row)
      return error ? fail('record invite', error) : { ok: true, value: null }
    },
    send: sendWithResend,
    newToken: newInviteToken,
    now: () => new Date(),
    origin: websiteOrigin(),
    actorId,
  }
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/portal/invite-deps.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/portal/invite-deps.ts apps/internal_app/__tests__/lib/portal/invite-deps.test.ts
git commit -m "feat(internal_app): Supabase wiring for portal invites

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Portal server actions (internal app)

**Files:**
- Create: `apps/internal_app/src/actions/portal.ts`
- Test: `apps/internal_app/__tests__/actions/portal.test.ts`

**Interfaces:**
- Consumes: Task 4 `inviteClientToPortal`, `portalStatus`, `PortalStatus`, `InviteOutcome`; Task 5 `buildInviteDeps`, `findPortalUser`, `latestInvite`, `closeInvites`; `createAdminClient`; `createClient` (server); `getCurrentAdminId`; `isUuid` from `@/lib/jobs/validation`.
- Produces:
  - `NOT_SET_UP = "Portal invites aren't set up yet."`
  - `getPortalAccess(clientId: string): Promise<Result<PortalStatus>>`
  - `inviteToPortal(clientId: unknown): Promise<Result<InviteOutcome>>`
  - `disconnectPortal(clientId: unknown): Promise<Result<null>>`

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/actions/portal.test.ts
import { disconnectPortal, getPortalAccess, inviteToPortal, NOT_SET_UP } from '@/actions/portal'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import { inviteClientToPortal } from '@/lib/portal/invite'
import { closeInvites, findPortalUser, latestInvite } from '@/lib/portal/invite-deps'
import { revalidatePath } from 'next/cache'
import { fakeSupabase } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: jest.fn() }))
jest.mock('@/lib/auth/is-admin', () => ({ getCurrentAdminId: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/portal/invite', () => ({ ...jest.requireActual<typeof import('@/lib/portal/invite')>('@/lib/portal/invite'), inviteClientToPortal: jest.fn() }))
jest.mock('@/lib/portal/invite-deps', () => ({
  buildInviteDeps: jest.fn(() => ({})), findPortalUser: jest.fn(), latestInvite: jest.fn(), closeInvites: jest.fn(),
}))

const C = '11111111-1111-4111-8111-111111111111'
const clientRow = { id: C, first_name: 'John', last_name: 'Doe', email: 'j@d.co', user_id: null }

function useDb(rows: Record<string, unknown>) {
  const fake = fakeSupabase((op) => ({ data: rows[`${op.table}:${op.action}`] ?? null }))
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  ;(fake.client as unknown as { auth: unknown }).auth = { getUser: async () => ({ data: { user: { id: 'staff-1' } } }) }
  return fake
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(createAdminClient as jest.Mock).mockReturnValue({})
})

it('says invites are not set up when the service key is missing', async () => {
  ;(createAdminClient as jest.Mock).mockReturnValue(null)
  useDb({ 'clients:select': clientRow })
  expect(await inviteToPortal(C)).toEqual({ ok: false, error: NOT_SET_UP })
  expect(await getPortalAccess(C)).toEqual({ ok: false, error: NOT_SET_UP })
  expect(inviteClientToPortal).not.toHaveBeenCalled()
})

it('invites the client it can read and refreshes the page', async () => {
  useDb({ 'clients:select': clientRow })
  ;(inviteClientToPortal as jest.Mock).mockResolvedValue({ ok: true, value: 'claim_sent' })
  expect(await inviteToPortal(C)).toEqual({ ok: true, value: 'claim_sent' })
  expect((inviteClientToPortal as jest.Mock).mock.calls[0][0]).toEqual(clientRow)
  expect(revalidatePath).toHaveBeenCalledWith(`/clients/${C}`)
  expect(await inviteToPortal('nope')).toEqual({ ok: false, error: 'Unknown client.' })
})

it('builds the status from the account and the newest invite', async () => {
  useDb({ 'clients:select': { ...clientRow, user_id: 'u1' } })
  ;(findPortalUser as jest.Mock).mockResolvedValue({ ok: true, value: { user_id: 'u1', is_staff: false, signed_in: true } })
  ;(latestInvite as jest.Mock).mockResolvedValue({ ok: true, value: null })
  expect(await getPortalAccess(C)).toEqual({ ok: true, value: { state: 'connected' } })
})

it('lets only an admin disconnect, and closes open invites', async () => {
  ;(getCurrentAdminId as jest.Mock).mockResolvedValue(null)
  expect(await disconnectPortal(C)).toEqual({ ok: false, error: 'Only an admin can disconnect the portal.' })

  ;(getCurrentAdminId as jest.Mock).mockResolvedValue('admin-1')
  ;(closeInvites as jest.Mock).mockResolvedValue({ ok: true, value: null })
  const fake = useDb({ 'clients:update': [{ id: C }] })
  expect(await disconnectPortal(C)).toEqual({ ok: true, value: null })
  expect(fake.ops[0]).toMatchObject({ table: 'clients', action: 'update', payload: { user_id: null } })
  expect(closeInvites).toHaveBeenCalledWith({}, C, expect.any(Date))
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && pnpm exec jest __tests__/actions/portal.test.ts`
Expected: FAIL, "Cannot find module '@/actions/portal'".

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/actions/portal.ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { inviteClientToPortal, INVITE_MESSAGES, normalizeEmail, type InviteClient, type InviteOutcome } from '@/lib/portal/invite'
import { buildInviteDeps, closeInvites, findPortalUser, latestInvite } from '@/lib/portal/invite-deps'
import { portalStatus, type PortalStatus } from '@/lib/portal/status'

// Client portal access (tracker slice 3). Reads and the link itself go through
// the staff session, so RLS still decides who may touch a client; the service
// role is used only for auth accounts and the invites table.

export const NOT_SET_UP = "Portal invites aren't set up yet."
const UNKNOWN = 'Unknown client.'

async function readClient(id: string): Promise<InviteClient | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('clients')
    .select('id, first_name, last_name, email, user_id')
    .eq('id', id)
    .maybeSingle()
  return (data as InviteClient | null) ?? null
}

export async function getPortalAccess(clientId: string): Promise<Result<PortalStatus>> {
  if (!isUuid(clientId)) return { ok: false, error: UNKNOWN }
  const admin = createAdminClient()
  if (!admin) return { ok: false, error: NOT_SET_UP }
  const client = await readClient(clientId)
  if (!client) return { ok: false, error: UNKNOWN }

  const email = normalizeEmail(client.email)
  const [user, latest] = await Promise.all([
    email ? findPortalUser(admin, email) : Promise.resolve({ ok: true as const, value: null }),
    latestInvite(admin, clientId),
  ])
  if (!user.ok || !latest.ok) return { ok: false, error: INVITE_MESSAGES.failed }
  return { ok: true, value: portalStatus(client.user_id, user.value, latest.value, new Date()) }
}

export async function inviteToPortal(clientId: unknown): Promise<Result<InviteOutcome>> {
  if (!isUuid(clientId)) return { ok: false, error: UNKNOWN }
  const admin = createAdminClient()
  if (!admin) return { ok: false, error: NOT_SET_UP }
  const client = await readClient(clientId)
  if (!client) return { ok: false, error: UNKNOWN }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const result = await inviteClientToPortal(client, buildInviteDeps(supabase, admin, user?.id ?? null))
  revalidatePath(`/clients/${clientId}`)
  return result
}

export async function disconnectPortal(clientId: unknown): Promise<Result<null>> {
  if (!isUuid(clientId)) return { ok: false, error: UNKNOWN }
  if (!(await getCurrentAdminId())) return { ok: false, error: 'Only an admin can disconnect the portal.' }
  const admin = createAdminClient()
  if (!admin) return { ok: false, error: NOT_SET_UP }

  const supabase = await createClient()
  const { data, error } = await supabase.from('clients').update({ user_id: null }).eq('id', clientId).select('id')
  if (error || !data?.length) return { ok: false, error: "Couldn't disconnect. Try again." }
  const closed = await closeInvites(admin, clientId, new Date())
  if (!closed.ok) return { ok: false, error: "Disconnected, but old invite links couldn't be closed. Try again." }
  revalidatePath(`/clients/${clientId}`)
  return { ok: true, value: null }
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd apps/internal_app && pnpm exec jest __tests__/actions/portal.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/actions/portal.ts apps/internal_app/__tests__/actions/portal.test.ts
git commit -m "feat(internal_app): invite, status and disconnect actions for the portal

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Portal access block on the client page (internal app)

**Files:**
- Create: `apps/internal_app/src/components/clients/PortalAccess.tsx`
- Modify: `apps/internal_app/src/app/(app)/clients/[id]/page.tsx` (fetch status beside the other `Promise.all` reads; render the block in the main column right after the EB-3 block)
- Test: `apps/internal_app/__tests__/components/clients/portal-access.test.tsx`

**Interfaces:**
- Consumes: Task 6 `inviteToPortal`, `disconnectPortal`, `getPortalAccess`; Task 4 `PortalStatus`; `Button` from `@/components/ui/button`; `formatDate` from `@/lib/utils`.
- Produces: `<PortalAccess clientId: string; status: Result<PortalStatus>; isAdmin: boolean />` (default export not used; named export `PortalAccess`).

- [ ] **Step 1: Write the failing test**

```tsx
// apps/internal_app/__tests__/components/clients/portal-access.test.tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { PortalAccess } from '@/components/clients/PortalAccess'
import { disconnectPortal, inviteToPortal } from '@/actions/portal'

jest.mock('@/actions/portal', () => ({ inviteToPortal: jest.fn(), disconnectPortal: jest.fn() }))

const C = '11111111-1111-4111-8111-111111111111'
beforeEach(() => jest.clearAllMocks())

it('invites once, with the button disabled while it runs', async () => {
  let finish: (v: unknown) => void = () => {}
  ;(inviteToPortal as jest.Mock).mockReturnValue(new Promise((r) => { finish = r }))
  render(<PortalAccess clientId={C} status={{ ok: true, value: { state: 'none' } }} isAdmin={false} />)
  expect(screen.getByText('Not invited')).toBeInTheDocument()
  const button = screen.getByRole('button', { name: 'Invite to portal' })
  await act(async () => fireEvent.click(button))
  expect(button).toBeDisabled()
  await act(async () => fireEvent.click(button))
  expect(inviteToPortal).toHaveBeenCalledTimes(1)
  await act(async () => finish({ ok: true, value: 'set_password_sent' }))
  expect(screen.getByRole('status')).toHaveTextContent('Invite sent. The client sets a password from the email.')
})

it('shows the invite date with Resend, and errors from the server', async () => {
  ;(inviteToPortal as jest.Mock).mockResolvedValue({ ok: false, error: 'This email belongs to a staff account.' })
  render(<PortalAccess clientId={C} status={{ ok: true, value: { state: 'invited', since: '2026-12-04T00:00:00Z' } }} isAdmin={false} />)
  expect(screen.getByText(/^Invited/)).toBeInTheDocument()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Resend' })))
  expect(screen.getByRole('alert')).toHaveTextContent('This email belongs to a staff account.')
})

it('lets only admins disconnect a connected client', async () => {
  ;(disconnectPortal as jest.Mock).mockResolvedValue({ ok: true, value: null })
  const { rerender } = render(<PortalAccess clientId={C} status={{ ok: true, value: { state: 'connected' } }} isAdmin={false} />)
  expect(screen.getByText('Connected')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull()
  rerender(<PortalAccess clientId={C} status={{ ok: true, value: { state: 'connected' } }} isAdmin />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Disconnect' })))
  expect(disconnectPortal).toHaveBeenCalledWith(C)
})

it('shows the setup message instead of buttons when invites are not set up', () => {
  render(<PortalAccess clientId={C} status={{ ok: false, error: "Portal invites aren't set up yet." }} isAdmin />)
  expect(screen.getByText("Portal invites aren't set up yet.")).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/clients/portal-access.test.tsx`
Expected: FAIL, "Cannot find module '@/components/clients/PortalAccess'".

- [ ] **Step 3: Implement the component**

```tsx
// apps/internal_app/src/components/clients/PortalAccess.tsx
'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { disconnectPortal, inviteToPortal } from '@/actions/portal'
import type { Result } from '@/lib/jobs/types'
import type { PortalStatus } from '@/lib/portal/status'
import { formatDate } from '@/lib/utils'

const SENT = {
  set_password_sent: 'Invite sent. The client sets a password from the email.',
  claim_sent: 'Invite sent. The client signs in from the email to see their file.',
} as const

export function PortalAccess({ clientId, status, isAdmin }: { clientId: string; status: Result<PortalStatus>; isAdmin: boolean }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  async function run(action: () => Promise<Result<string | null>>, ok: (value: string | null) => string) {
    if (busy) return
    setBusy(true)
    setMessage(null)
    const result = await action()
    setBusy(false)
    setMessage(result.ok ? { tone: 'ok', text: ok(result.value) } : { tone: 'error', text: result.error })
  }

  const invite = () => run(() => inviteToPortal(clientId), (v) => SENT[v as keyof typeof SENT] ?? 'Invite sent.')
  const disconnect = () => run(() => disconnectPortal(clientId), () => 'Disconnected.')

  return (
    <div className="rounded-lg border border-line bg-background px-4 py-3">
      <p className="mb-1.5 text-xs text-fg-tertiary">Portal access</p>
      {!status.ok ? (
        <p className="text-sm text-fg-secondary">{status.error}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium text-fg">
            {status.value.state === 'none' && 'Not invited'}
            {status.value.state === 'invited' &&
              `Invited${status.value.since ? ` ${formatDate(status.value.since)}` : ''}`}
            {status.value.state === 'connected' && 'Connected'}
          </span>
          {status.value.state === 'none' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={invite}>Invite to portal</Button>
          )}
          {status.value.state === 'invited' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={invite}>Resend</Button>
          )}
          {status.value.state !== 'none' && isAdmin && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={disconnect}>Disconnect</Button>
          )}
        </div>
      )}
      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`mt-2 text-xs ${message.tone === 'error' ? 'text-red-600' : 'text-fg-secondary'}`}>
          {message.text}
        </p>
      )}
    </div>
  )
}
```

Note for the implementer: an "Invited" client that is linked but has never signed in shows Disconnect for admins too (the account may be the wrong one); that is intended.

- [ ] **Step 4: Run it to verify it passes**

Run: `cd apps/internal_app && pnpm exec jest __tests__/components/clients/portal-access.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 5: Wire it into the client page**

In `apps/internal_app/src/app/(app)/clients/[id]/page.tsx`:

```tsx
// imports
import { PortalAccess } from '@/components/clients/PortalAccess'
import { getPortalAccess } from '@/actions/portal'
```

Extend the existing `Promise.all`:

```tsx
  const [isAdmin, pendingRequest, eb3Cases, starred, portal] = await Promise.all([
    isCurrentUserAdmin(),
    getPendingRequestFor('client', id),
    getEb3CasesForClient(id),
    getIsFavorite('client', id),
    client.email ? getPortalAccess(id) : Promise.resolve(null),
  ])
```

Render right after the `{eb3Cases.length > 0 && (...)}` block:

```tsx
      {portal && <PortalAccess clientId={id} status={portal} isAdmin={isAdmin} />}
```

- [ ] **Step 6: Run the gates**

Run each separately in `apps/internal_app`: `pnpm exec tsc --noEmit`, `pnpm exec jest`, `pnpm exec eslint`, `pnpm exec next build`.
Expected: tsc clean; jest all pass; eslint ≤ 77 problems; build succeeds.

- [ ] **Step 7: Commit**

```bash
git add apps/internal_app/src/components/clients/PortalAccess.tsx "apps/internal_app/src/app/(app)/clients/[id]/page.tsx" apps/internal_app/__tests__/components/clients/portal-access.test.tsx
git commit -m "feat(internal_app): portal access block on the client page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: View progress button in step emails (internal app)

**Files:**
- Modify: `apps/internal_app/src/lib/jobs/email.ts` (add `portalUrl?: string | null` to `ProgressEmailInput`; render it)
- Modify: `apps/internal_app/src/lib/jobs/notify.ts:39-50` (pass `portalUrl: portalLink(websiteOrigin())`)
- Test: `apps/internal_app/__tests__/lib/jobs/email.test.ts` (add cases)

**Interfaces:**
- Consumes: Task 2 `portalLink`, `websiteOrigin`.
- Produces: `renderProgressEmail` accepts `portalUrl`; when set, html contains a link labelled `Xem tiến độ / View progress` and text contains `Xem tiến độ / View progress: <url>`.

- [ ] **Step 1: Write the failing test** (append to `__tests__/lib/jobs/email.test.ts`, reusing that file's existing base input; if it has none, use this one)

```ts
import { renderProgressEmail } from '@/lib/jobs/email'

const portalBase = {
  kind: 'step_done' as const, clientName: 'John', serviceEn: 'LLC formation', serviceVi: 'Thành lập LLC',
  progressLabel: '3/8', stepTitleEn: 'File', stepTitleVi: 'Nộp', stepDescriptionEn: null, stepDescriptionVi: null, note: null,
}

it('adds a View progress link to the portal when given one', () => {
  const e = renderProgressEmail({ ...portalBase, portalUrl: 'https://mannaos.com/vi/portal' })
  expect(e.html).toContain('href="https://mannaos.com/vi/portal"')
  expect(e.html).toContain('Xem tiến độ / View progress')
  expect(e.text).toContain('Xem tiến độ / View progress: https://mannaos.com/vi/portal')
})

it('leaves the link out without a portal url', () => {
  expect(renderProgressEmail(portalBase).text).not.toContain('View progress')
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/jobs/email.test.ts`
Expected: FAIL on "adds a View progress link" (no `href`).

- [ ] **Step 3: Implement**

In `ProgressEmailInput` add:

```ts
  /** Link to the client portal; the button is left out when absent. */
  portalUrl?: string | null
```

In `renderProgressEmail`, before building `html`:

```ts
  const portalLabel = 'Xem tiến độ / View progress'
  const portal = input.portalUrl?.trim() || null
```

In the `html` array, right after the `note ? ... : ''` entry:

```ts
    portal
      ? `<p style="margin-top:20px"><a href="${escapeHtml(portal)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#1e293b;color:#ffffff;text-decoration:none;font-weight:600">${escapeHtml(portalLabel)}</a></p>`
      : '',
```

In the `text` array, right after `...(note ? [...] : []),`:

```ts
    ...(portal ? ['', `${portalLabel}: ${portal}`] : []),
```

In `notify.ts`, add `import { portalLink, websiteOrigin } from '@/lib/portal/links'` and the field `portalUrl: portalLink(websiteOrigin()),` to the `renderProgressEmail({...})` call.

- [ ] **Step 4: Run it to verify it passes**

Run: `cd apps/internal_app && pnpm exec jest __tests__/lib/jobs`
Expected: PASS (all jobs tests, including notify).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/jobs/email.ts apps/internal_app/src/lib/jobs/notify.ts apps/internal_app/__tests__/lib/jobs/email.test.ts
git commit -m "feat(internal_app): View progress link in step emails

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Portal data, copy, suggestions and model (website)

**Files:**
- Create: `apps/website/src/lib/portal/types.ts`, `copy.ts`, `suggest.ts`, `model.ts`
- Test: `apps/website/src/lib/portal/copy.test.ts`, `suggest.test.ts`, `model.test.ts`

**Interfaces:**
- Produces:
  - types.ts: `EB3_STAGES` (17 keys, same order as internal `stages.ts`), `EB3_SHARED`, `EB3_VN`, `EB3_US`, `type Eb3Stage`, `type Eb3Path = 'vn_consular' | 'us_aos'`, `CASE_STATUSES`, `type CaseStatus`, `type JobStatus = 'open'|'in_progress'|'complete'`, `type StepStatus`, `type StepOwner`, `type JobServiceType = 'immigration'|'tax'|'insurance'|'ai'|'business'`, `SERVICE_KEYS = ['immigration','tax','insurance','ai','business','personal-documents']`, `type ServiceKey`, interfaces `PortalStep`, `PortalJob`, `PortalEb3Event`, `PortalEb3`, `PortalForm`, `PortalCase`, `PortalData`, `EMPTY_PORTAL`, `parsePortalData(raw: unknown): PortalData`.
  - copy.ts: `type PortalLocale = 'vi' | 'en'`, `toPortalLocale(raw: string | undefined): PortalLocale`, `PORTAL_COPY: Record<PortalLocale, PortalCopy>`, `type PortalCopy`.
  - suggest.ts: `ownedServices(data: PortalData): ServiceKey[]`, `suggestServices(owned: ServiceKey[]): ServiceKey[]`.
  - model.ts: `clientTodos(jobs: PortalJob[]): { job: PortalJob; step: PortalStep }[]`, `jobProgress(steps: PortalStep[]): { done: number; total: number }`, `isJobDone`, `isEb3Done`, `isCaseDone` (each `(record) => boolean`), `eb3Track(path: Eb3Path, stage: Eb3Stage): { stage: Eb3Stage; state: 'done' | 'current' | 'upcoming' }[]`, `formatDay(value: string | null, locale: PortalLocale): string | null`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/website/src/lib/portal/copy.test.ts
import { describe, expect, it } from 'vitest';
import { PORTAL_COPY, toPortalLocale } from './copy';
import { CASE_STATUSES, EB3_STAGES, SERVICE_KEYS } from './types';

describe('portal copy', () => {
  it.each(['vi', 'en'] as const)('names every EB-3 stage, case status and service in %s', (loc) => {
    const c = PORTAL_COPY[loc];
    for (const s of EB3_STAGES) expect(c.eb3Stage[s]).toMatch(/\S/);
    for (const s of CASE_STATUSES) expect(c.caseStatus[s]).toMatch(/\S/);
    for (const k of SERVICE_KEYS) {
      expect(c.service[k].name).toMatch(/\S/);
      expect(c.service[k].line).toMatch(/\S/);
    }
  });

  it('falls back to Vietnamese for anything but en', () => {
    expect(toPortalLocale('en')).toBe('en');
    expect(toPortalLocale('fr')).toBe('vi');
    expect(toPortalLocale(undefined)).toBe('vi');
  });
});
```

```ts
// apps/website/src/lib/portal/suggest.test.ts
import { describe, expect, it } from 'vitest';
import { ownedServices, suggestServices } from './suggest';
import { EMPTY_PORTAL, type PortalJob } from './types';

const job = (service_type: PortalJob['service_type'], id = service_type): PortalJob => ({
  id, service_type, template_key: null, title_en: null, title_vi: null, status: 'open', updated_at: '2026-12-01T00:00:00Z', steps: [],
});

describe('ownedServices', () => {
  it('puts immigration first when there is a case or an EB-3 case, then job types by count', () => {
    const data = { ...EMPTY_PORTAL, jobs: [job('tax', 'a'), job('business', 'b'), job('business', 'c')], cases: [{ id: 'k', case_type: 'n400', status: 'submitted' as const, forms: [] }] };
    expect(ownedServices(data)).toEqual(['immigration', 'business', 'tax']);
  });
});

describe('suggestServices', () => {
  it('follows the rule table, skipping what the client has, at most three', () => {
    expect(suggestServices(['business'])).toEqual(['tax', 'insurance', 'ai']);
    expect(suggestServices(['immigration'])).toEqual(['personal-documents', 'tax', 'insurance']);
    expect(suggestServices(['immigration', 'tax'])).toEqual(['personal-documents', 'insurance', 'business']);
    expect(suggestServices(['business', 'tax', 'insurance', 'ai'])).toEqual([]);
  });

  it('suggests the core services when the client has nothing yet', () => {
    expect(suggestServices([])).toEqual(['immigration', 'tax', 'insurance']);
  });
});
```

```ts
// apps/website/src/lib/portal/model.test.ts
import { describe, expect, it } from 'vitest';
import { clientTodos, eb3Track, formatDay, isCaseDone, isEb3Done, isJobDone, jobProgress } from './model';
import { parsePortalData, type PortalJob, type PortalStep } from './types';

const step = (o: Partial<PortalStep>): PortalStep => ({
  id: 's', position: 1, title_en: 'Send passport', title_vi: 'Gửi passport', owner: 'client', status: 'todo', client_note: null, ...o,
});
const job = (o: Partial<PortalJob>): PortalJob => ({
  id: 'j', service_type: 'business', template_key: null, title_en: null, title_vi: null, status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [], ...o,
});

describe('clientTodos', () => {
  it('keeps unfinished client steps of unfinished jobs', () => {
    const j = job({ steps: [
      step({ id: 'a' }), step({ id: 'b', status: 'waiting_client' }), step({ id: 'c', status: 'done' }),
      step({ id: 'd', owner: 'manna' }), step({ id: 'e', status: 'in_progress' }),
    ] });
    expect(clientTodos([j, job({ id: 'k', status: 'complete', steps: [step({ id: 'z' })] })]).map((t) => t.step.id)).toEqual(['a', 'b', 'e']);
  });
});

describe('progress and completion', () => {
  it('counts done and skipped steps', () => {
    expect(jobProgress([step({ status: 'done' }), step({ status: 'skipped' }), step({})])).toEqual({ done: 2, total: 3 });
  });
  it('knows when each record type is finished', () => {
    expect(isJobDone(job({ status: 'complete' }))).toBe(true);
    expect(isEb3Done({ stage: 'green_card' })).toBe(true);
    expect(isEb3Done({ stage: 'on_hold' })).toBe(false);
    expect(isCaseDone({ status: 'denied' })).toBe(true);
    expect(isCaseDone({ status: 'rfe_issued' })).toBe(false);
  });
});

describe('eb3Track', () => {
  it('marks the stages of the path before, at and after the current one', () => {
    const t = eb3Track('us_aos', 'i140_filed');
    expect(t.map((s) => s.stage)).toEqual(['screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd', 'i485_filed', 'biometrics_interview', 'green_card']);
    expect(t[4].state).toBe('done');
    expect(t[5].state).toBe('current');
    expect(t[6].state).toBe('upcoming');
  });
  it('has no current step while on hold or cancelled', () => {
    expect(eb3Track('vn_consular', 'on_hold').some((s) => s.state === 'current')).toBe(false);
    expect(eb3Track('vn_consular', 'cancelled').some((s) => s.state === 'current')).toBe(false);
  });
});

describe('parsePortalData', () => {
  it('turns anything that is not the expected shape into empty lists', () => {
    expect(parsePortalData(null)).toEqual({ clients: [], jobs: [], eb3: [], cases: [] });
    expect(parsePortalData({ jobs: 'x', clients: [{ id: 'c', first_name: 'An' }] })).toEqual({ clients: [{ id: 'c', first_name: 'An' }], jobs: [], eb3: [], cases: [] });
  });
});

describe('formatDay', () => {
  it('shows a date-only value on the same calendar day in both languages', () => {
    expect(formatDay('2026-03-01', 'en')).toBe('Mar 1, 2026');
    expect(formatDay('2026-03-01', 'vi')).toBe('01/03/2026');
    expect(formatDay(null, 'en')).toBeNull();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/website && pnpm exec vitest run src/lib/portal`
Expected: FAIL, cannot resolve `./copy`, `./suggest`, `./model`.

- [ ] **Step 3: Implement types.ts**

```ts
// apps/website/src/lib/portal/types.ts
// What portal_my_services() (migration 025) returns. Keys mirror the internal
// app; labels live in copy.ts.

export const EB3_SHARED = ['screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd'] as const;
export const EB3_VN = ['nvc', 'consular_interview', 'visa_issued', 'entered_us'] as const;
export const EB3_US = ['i485_filed', 'biometrics_interview', 'green_card'] as const;
export const EB3_SIDE = ['on_hold', 'cancelled'] as const;
export const EB3_STAGES = [...EB3_SHARED, ...EB3_VN, ...EB3_US, ...EB3_SIDE] as const;
export type Eb3Stage = (typeof EB3_STAGES)[number];
export type Eb3Path = 'vn_consular' | 'us_aos';

export const CASE_STATUSES = ['documents_pending', 'ready_to_file', 'submitted', 'receipt_received', 'in_progress', 'rfe_issued', 'approved', 'denied'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export type JobStatus = 'open' | 'in_progress' | 'complete';
export type StepStatus = 'todo' | 'in_progress' | 'waiting_client' | 'done' | 'skipped';
export type StepOwner = 'manna' | 'client' | 'third_party';
export type JobServiceType = 'immigration' | 'tax' | 'insurance' | 'ai' | 'business';

/** Service pages under /[locale]/services/<key>. */
export const SERVICE_KEYS = ['immigration', 'tax', 'insurance', 'ai', 'business', 'personal-documents'] as const;
export type ServiceKey = (typeof SERVICE_KEYS)[number];

export interface PortalStep {
  id: string; position: number; title_en: string; title_vi: string;
  owner: StepOwner; status: StepStatus; client_note: string | null;
}
export interface PortalJob {
  id: string; service_type: JobServiceType; template_key: string | null;
  title_en: string | null; title_vi: string | null; status: JobStatus; updated_at: string; steps: PortalStep[];
}
export interface PortalEb3Event { kind: 'stage_change' | 'note'; to_stage: Eb3Stage | null; body: string | null; created_at: string }
export interface PortalEb3 {
  id: string; stage: Eb3Stage; path: Eb3Path; priority_date: string | null;
  employer_name: string | null; job_title: string | null; events: PortalEb3Event[];
}
export interface PortalForm { form_type: string; receipt_number: string | null; current_uscis_status: string | null; last_checked_at: string | null }
export interface PortalCase { id: string; case_type: string; status: CaseStatus; forms: PortalForm[] }
export interface PortalData {
  clients: { id: string; first_name: string }[];
  jobs: PortalJob[];
  eb3: PortalEb3[];
  cases: PortalCase[];
}

export const EMPTY_PORTAL: PortalData = { clients: [], jobs: [], eb3: [], cases: [] };

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

/** The function's jsonb, trusted for field shapes, never for being present. */
export function parsePortalData(raw: unknown): PortalData {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { clients: list(r.clients), jobs: list(r.jobs), eb3: list(r.eb3), cases: list(r.cases) };
}
```

- [ ] **Step 4: Implement copy.ts**

```ts
// apps/website/src/lib/portal/copy.ts
import type { CaseStatus, Eb3Stage, JobStatus, ServiceKey, StepStatus } from './types';

export type PortalLocale = 'vi' | 'en';

export function toPortalLocale(raw: string | undefined): PortalLocale {
  return raw === 'en' ? 'en' : 'vi';
}

export interface PortalCopy {
  title: string;
  hello: (name: string) => string;
  todos: string;
  services: string;
  completed: string;
  empty: string;
  emptyHelp: string;
  ambiguous: string;
  contact: string;
  loadError: string;
  retry: string;
  suggestions: string;
  learnMore: string;
  book: string;
  texasOnly: string;
  progress: (done: number, total: number) => string;
  priorityDate: string;
  employer: string;
  position: string;
  updates: string;
  movedTo: (stage: string) => string;
  receipt: string;
  uscisStatus: string;
  lastChecked: string;
  notYet: string;
  caseTitle: (type: string) => string;
  claim: { working: string; expired: string; mismatch: string; invalid: string; alreadyLinked: string; toPortal: string };
  jobStatus: Record<JobStatus, string>;
  stepStatus: Record<StepStatus, string>;
  caseStatus: Record<CaseStatus, string>;
  eb3Stage: Record<Eb3Stage, string>;
  service: Record<ServiceKey, { name: string; line: string }>;
}

const vi: PortalCopy = {
  title: 'Hồ sơ của tôi',
  hello: (name) => `Xin chào ${name}`,
  todos: 'Việc của bạn',
  services: 'Hồ sơ của bạn',
  completed: 'Đã hoàn tất',
  empty: 'Chưa có hồ sơ nào gắn với tài khoản này.',
  emptyHelp: 'Nếu bạn đang dùng dịch vụ của Manna, hãy liên hệ để được kết nối hồ sơ.',
  ambiguous: 'Liên hệ Manna để kết nối hồ sơ của bạn.',
  contact: 'Liên hệ Manna',
  loadError: 'Không tải được hồ sơ.',
  retry: 'Thử lại',
  suggestions: 'Dịch vụ khác bạn có thể cần',
  learnMore: 'Xem thêm',
  book: 'Đặt lịch',
  texasOnly: 'Chỉ ở Texas',
  progress: (d, t) => `${d}/${t} bước`,
  priorityDate: 'Priority date',
  employer: 'Chủ lao động',
  position: 'Vị trí',
  updates: 'Cập nhật',
  movedTo: (s) => `Chuyển sang: ${s}`,
  receipt: 'Số receipt',
  uscisStatus: 'Trạng thái USCIS',
  lastChecked: 'Kiểm tra lần cuối',
  notYet: 'Chưa có',
  caseTitle: (t) => `Hồ sơ di trú ${t.toUpperCase()}`,
  claim: {
    working: 'Đang kết nối hồ sơ…',
    expired: 'Link này đã hết hạn. Hãy liên hệ Manna hoặc nhờ gửi lời mời mới.',
    mismatch: 'Hãy đăng nhập bằng email đã nhận lời mời.',
    invalid: 'Link này không hợp lệ.',
    alreadyLinked: 'Hồ sơ này đã được kết nối với tài khoản khác. Hãy liên hệ Manna.',
    toPortal: 'Về trang hồ sơ',
  },
  jobStatus: { open: 'Đang chuẩn bị', in_progress: 'Đang thực hiện', complete: 'Hoàn tất' },
  stepStatus: { todo: 'Chưa làm', in_progress: 'Đang làm', waiting_client: 'Đang chờ bạn', done: 'Xong', skipped: 'Bỏ qua' },
  caseStatus: {
    documents_pending: 'Đang chờ giấy tờ', ready_to_file: 'Sẵn sàng nộp', submitted: 'Đã nộp',
    receipt_received: 'Đã có biên nhận', in_progress: 'USCIS đang xét', rfe_issued: 'Cần bổ sung (RFE)',
    approved: 'Được chấp thuận', denied: 'Bị từ chối',
  },
  eb3Stage: {
    screening: 'Sàng lọc hồ sơ', contract: 'Đã ký hợp đồng', employer_match: 'Đã có chủ lao động',
    perm_filed: 'Đã nộp PERM', perm_approved: 'PERM được duyệt', i140_filed: 'Đã nộp I-140',
    i140_approved: 'I-140 được duyệt', waiting_pd: 'Chờ đến priority date', nvc: 'NVC',
    consular_interview: 'Phỏng vấn lãnh sự', visa_issued: 'Đã cấp visa', entered_us: 'Đã nhập cảnh Mỹ',
    i485_filed: 'Đã nộp I-485', biometrics_interview: 'Lấy dấu vân tay / phỏng vấn', green_card: 'Có thẻ xanh',
    on_hold: 'Tạm dừng', cancelled: 'Đã hủy',
  },
  service: {
    immigration: { name: 'Di trú', line: 'Thẻ xanh, quốc tịch, giấy phép lao động, bảo lãnh gia đình.' },
    tax: { name: 'Thuế', line: 'Khai thuế cá nhân và doanh nghiệp, ITIN, sổ sách quanh năm.' },
    insurance: { name: 'Bảo hiểm', line: 'Bảo hiểm sức khỏe, Medicare, xe và nhân thọ.' },
    ai: { name: 'AI & tự động hóa', line: 'Website và công cụ AI giúp doanh nghiệp chạy gọn hơn.' },
    business: { name: 'Thành lập doanh nghiệp', line: 'LLC, EIN, tài khoản ngân hàng doanh nghiệp.' },
    'personal-documents': { name: 'Giấy tờ cá nhân', line: 'Dịch thuật, công chứng và các giấy tờ cá nhân khác.' },
  },
};

const en: PortalCopy = {
  title: 'My portal',
  hello: (name) => `Hello ${name}`,
  todos: 'Your to-dos',
  services: 'Your services',
  completed: 'Completed',
  empty: 'No file is connected to this account yet.',
  emptyHelp: 'If you are working with Manna, contact us to connect your file.',
  ambiguous: 'Contact Manna to connect your file.',
  contact: 'Contact Manna',
  loadError: "We couldn't load your file.",
  retry: 'Try again',
  suggestions: 'Other services you may need',
  learnMore: 'Learn more',
  book: 'Book',
  texasOnly: 'Texas only',
  progress: (d, t) => `${d}/${t} steps`,
  priorityDate: 'Priority date',
  employer: 'Employer',
  position: 'Position',
  updates: 'Updates',
  movedTo: (s) => `Moved to: ${s}`,
  receipt: 'Receipt #',
  uscisStatus: 'USCIS status',
  lastChecked: 'Last checked',
  notYet: 'Not yet',
  caseTitle: (t) => `Immigration case ${t.toUpperCase()}`,
  claim: {
    working: 'Connecting your file…',
    expired: 'This link has expired. Contact Manna or ask for a new invite.',
    mismatch: 'Sign in with the email this invite was sent to.',
    invalid: "This link isn't valid.",
    alreadyLinked: 'This file is connected to another account. Contact Manna.',
    toPortal: 'Go to my portal',
  },
  jobStatus: { open: 'Getting started', in_progress: 'In progress', complete: 'Complete' },
  stepStatus: { todo: 'To do', in_progress: 'In progress', waiting_client: 'Waiting on you', done: 'Done', skipped: 'Skipped' },
  caseStatus: {
    documents_pending: 'Documents pending', ready_to_file: 'Ready to file', submitted: 'Submitted',
    receipt_received: 'Receipt received', in_progress: 'In review', rfe_issued: 'Action required (RFE)',
    approved: 'Approved', denied: 'Denied',
  },
  eb3Stage: {
    screening: 'Screening', contract: 'Contract signed', employer_match: 'Employer matched',
    perm_filed: 'PERM filed', perm_approved: 'PERM approved', i140_filed: 'I-140 filed',
    i140_approved: 'I-140 approved', waiting_pd: 'Waiting for priority date', nvc: 'NVC',
    consular_interview: 'Consular interview', visa_issued: 'Visa issued', entered_us: 'Entered the US',
    i485_filed: 'I-485 filed', biometrics_interview: 'Biometrics / interview', green_card: 'Green card',
    on_hold: 'On hold', cancelled: 'Cancelled',
  },
  service: {
    immigration: { name: 'Immigration', line: 'Green cards, naturalization, work permits, family petitions.' },
    tax: { name: 'Tax', line: 'Personal and business tax filing, ITIN, year-round bookkeeping.' },
    insurance: { name: 'Insurance', line: 'Health, Medicare, auto and life insurance.' },
    ai: { name: 'AI & automation', line: 'Websites and AI tools that make your business run smoother.' },
    business: { name: 'Business setup', line: 'LLC, EIN and business bank accounts.' },
    'personal-documents': { name: 'Personal documents', line: 'Translations, notarizations and other personal paperwork.' },
  },
};

export const PORTAL_COPY: Record<PortalLocale, PortalCopy> = { vi, en };
```

- [ ] **Step 5: Implement suggest.ts and model.ts**

```ts
// apps/website/src/lib/portal/suggest.ts
import type { PortalData, ServiceKey } from './types';

// Fixed related-service rules (spec Part 2). Order matters: first is strongest.
const RULES: Partial<Record<ServiceKey, ServiceKey[]>> = {
  business: ['tax', 'insurance', 'ai'],
  immigration: ['personal-documents', 'tax', 'insurance'],
  tax: ['business', 'insurance'],
  insurance: ['tax', 'business'],
  ai: ['business', 'tax'],
};
// Nothing owned yet (or the file did not load): the core services.
const DEFAULT: ServiceKey[] = ['immigration', 'tax', 'insurance'];
const MAX = 3;

/** Immigration first when there is a case or EB-3 case, then job types by count. */
export function ownedServices(data: PortalData): ServiceKey[] {
  const counts = new Map<ServiceKey, number>();
  if (data.cases.length || data.eb3.length) counts.set('immigration', Number.MAX_SAFE_INTEGER);
  for (const j of data.jobs) counts.set(j.service_type, (counts.get(j.service_type) ?? 0) + 1);
  // Map keeps insertion order, and sort is stable, so ties keep first appearance.
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

export function suggestServices(owned: ServiceKey[]): ServiceKey[] {
  if (!owned.length) return DEFAULT.slice(0, MAX);
  const out: ServiceKey[] = [];
  for (const o of owned) {
    for (const s of RULES[o] ?? []) {
      if (!owned.includes(s) && !out.includes(s)) out.push(s);
    }
  }
  return out.slice(0, MAX);
}
```

```ts
// apps/website/src/lib/portal/model.ts
import type { PortalLocale } from './copy';
import { EB3_SHARED, EB3_US, EB3_VN, type Eb3Path, type Eb3Stage, type PortalCase, type PortalEb3, type PortalJob, type PortalStep } from './types';

const OPEN_FOR_CLIENT = new Set(['todo', 'in_progress', 'waiting_client']);

export function clientTodos(jobs: PortalJob[]): { job: PortalJob; step: PortalStep }[] {
  return jobs
    .filter((job) => job.status !== 'complete')
    .flatMap((job) => job.steps.filter((s) => s.owner === 'client' && OPEN_FOR_CLIENT.has(s.status)).map((step) => ({ job, step })));
}

export function jobProgress(steps: PortalStep[]): { done: number; total: number } {
  return { done: steps.filter((s) => s.status === 'done' || s.status === 'skipped').length, total: steps.length };
}

const EB3_DONE = new Set<Eb3Stage>(['green_card', 'visa_issued', 'entered_us', 'cancelled']);
export const isJobDone = (job: Pick<PortalJob, 'status'>) => job.status === 'complete';
export const isEb3Done = (eb3: Pick<PortalEb3, 'stage'>) => EB3_DONE.has(eb3.stage);
export const isCaseDone = (c: Pick<PortalCase, 'status'>) => c.status === 'approved' || c.status === 'denied';

/** The path's stages for the stepper; on hold / cancelled have no current step. */
export function eb3Track(path: Eb3Path, stage: Eb3Stage): { stage: Eb3Stage; state: 'done' | 'current' | 'upcoming' }[] {
  const stages: Eb3Stage[] = [...EB3_SHARED, ...(path === 'vn_consular' ? EB3_VN : EB3_US)];
  const at = stages.indexOf(stage);
  return stages.map((s, i) => ({ stage: s, state: at === -1 ? 'upcoming' : i < at ? 'done' : i === at ? 'current' : 'upcoming' }));
}

/** Dates as the client reads them; YYYY-MM-DD values stay on their calendar day. */
export function formatDay(value: string | null, locale: PortalLocale): string | null {
  if (!value) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = new Date(dateOnly ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
    timeZone: dateOnly ? 'UTC' : 'America/Chicago',
    ...(locale === 'vi' ? { day: '2-digit', month: '2-digit', year: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }),
  }).format(d);
}
```

- [ ] **Step 6: Run them to verify they pass**

Run: `cd apps/website && pnpm exec vitest run src/lib/portal`
Expected: PASS (copy 3, suggest 3, model 8).

- [ ] **Step 7: Commit**

```bash
git add apps/website/src/lib/portal
git commit -m "feat(website): portal data shape, bilingual copy, suggestions and model

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Portal UI (website)

**Files:**
- Create: `apps/website/src/components/portal/PortalTodos.tsx`, `JobCard.tsx`, `Eb3Card.tsx`, `CaseCard.tsx`, `SuggestionsColumn.tsx`, `PortalView.tsx`
- Modify (rewrite): `apps/website/src/app/[locale]/portal/page.tsx`
- Test: `apps/website/src/components/portal/PortalView.test.tsx`

**Interfaces:**
- Consumes: everything Task 9 produces; `useAuth` from `@/components/providers/AuthProvider`; `supabase` from `@/lib/supabase`.
- Produces: `PortalView(props: { data: PortalData; locale: PortalLocale; calendlyUrl: string; notice: 'ambiguous' | null; error: boolean; onRetry: () => void })`. Each card component takes `{ record; copy: PortalCopy; locale: PortalLocale }`; `PortalTodos` takes `{ todos; copy; locale }`; `SuggestionsColumn` takes `{ services: ServiceKey[]; copy; locale; calendlyUrl }`.

- [ ] **Step 1: Write the failing test**

```tsx
// apps/website/src/components/portal/PortalView.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { PortalView } from './PortalView';
import { EMPTY_PORTAL, type PortalData } from '@/lib/portal/types';

afterEach(cleanup);

const data: PortalData = {
  clients: [{ id: 'c1', first_name: 'An' }, { id: 'c2', first_name: 'Binh' }],
  jobs: [{
    id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC',
    status: 'in_progress', updated_at: '2026-12-01T00:00:00Z',
    steps: [
      { id: 's1', position: 1, title_en: 'Send passport', title_vi: 'Gửi passport', owner: 'client', status: 'waiting_client', client_note: 'Scan both pages' },
      { id: 's2', position: 2, title_en: 'File LLC', title_vi: 'Nộp LLC', owner: 'manna', status: 'done', client_note: null },
    ],
  }],
  eb3: [],
  cases: [{ id: 'k1', case_type: 'n400', status: 'approved', forms: [{ form_type: 'n400', receipt_number: 'IOE123', current_uscis_status: 'Approved', last_checked_at: null }] }],
};

const view = (over: Partial<Parameters<typeof PortalView>[0]> = {}) =>
  render(<PortalView data={data} locale="en" calendlyUrl="https://cal.example/x" notice={null} error={false} onRetry={() => {}} {...over} />);

describe('PortalView', () => {
  it('greets the first client and shows the services of every linked client', () => {
    view();
    expect(screen.getByText('Hello An')).toBeInTheDocument();
    expect(screen.getByText('LLC formation')).toBeInTheDocument();
    expect(screen.getByText('Immigration case N400')).toBeInTheDocument();
  });

  it('lists the client to-dos with the note from Manna', () => {
    view();
    const todos = screen.getByRole('region', { name: 'Your to-dos' });
    expect(within(todos).getByText('Send passport')).toBeInTheDocument();
    expect(within(todos).getByText('Scan both pages')).toBeInTheDocument();
    expect(within(todos).queryByText('File LLC')).toBeNull();
  });

  it('hides the to-dos when there are none and folds finished records away', () => {
    view({ data: { ...data, jobs: [] } });
    expect(screen.queryByRole('region', { name: 'Your to-dos' })).toBeNull();
    const done = screen.getByText('Completed').closest('details');
    expect(done).not.toBeNull();
    expect(done).not.toHaveAttribute('open');
  });

  it('never shows an EB-3 section to a client without one', () => {
    view();
    expect(screen.queryByText(/EB-3/)).toBeNull();
  });

  it('suggests at most three related services with Learn more and Book', () => {
    view();
    const column = screen.getByRole('complementary', { name: 'Other services you may need' });
    const cards = within(column).getAllByRole('article');
    expect(cards).toHaveLength(3);
    expect(within(column).queryByText('Business setup')).toBeNull();
    expect(within(cards[0]).getByRole('link', { name: 'Learn more' })).toHaveAttribute('href', '/en/services/personal-documents');
    expect(within(cards[0]).getByRole('link', { name: 'Book' }).getAttribute('href')).toContain('https://cal.example/x');
    expect(within(column).getByText('Texas only')).toBeInTheDocument();
  });

  it('shows the empty state, the ambiguous notice and a load error with retry', () => {
    const onRetry = vi.fn();
    view({ data: EMPTY_PORTAL, notice: 'ambiguous' });
    expect(screen.getByText('No file is connected to this account yet.')).toBeInTheDocument();
    expect(screen.getByText('Contact Manna to connect your file.')).toBeInTheDocument();
    cleanup();
    view({ data: EMPTY_PORTAL, error: true, onRetry });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByRole('complementary', { name: 'Other services you may need' })).toBeInTheDocument();
  });

  it('shows an on-hold EB-3 case with its stage and no current step', () => {
    view({ data: { ...EMPTY_PORTAL, clients: data.clients, eb3: [{ id: 'e1', stage: 'on_hold', path: 'vn_consular', priority_date: '2026-03-01', employer_name: 'Acme Farms', job_title: 'Packer', events: [] }] } });
    expect(screen.getByText('On hold')).toBeInTheDocument();
    expect(screen.getByText('Mar 1, 2026')).toBeInTheDocument();
    expect(document.querySelector('[aria-current="step"]')).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/website && pnpm exec vitest run src/components/portal`
Expected: FAIL, cannot resolve `./PortalView`.

- [ ] **Step 3: Implement the components**

```tsx
// apps/website/src/components/portal/PortalTodos.tsx
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import type { PortalJob, PortalStep } from '@/lib/portal/types';

export function jobTitle(job: PortalJob, copy: PortalCopy, locale: PortalLocale): string {
  const t = locale === 'vi' ? job.title_vi : job.title_en;
  return t || copy.service[job.service_type].name;
}

export function PortalTodos({ todos, copy, locale }: { todos: { job: PortalJob; step: PortalStep }[]; copy: PortalCopy; locale: PortalLocale }) {
  if (!todos.length) return null;
  return (
    <section aria-label={copy.todos} className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <h2 className="mb-3 text-lg font-semibold text-charcoal">{copy.todos}</h2>
      <ul className="space-y-3">
        {todos.map(({ job, step }) => (
          <li key={step.id} className="rounded-xl bg-white p-3">
            <p className="font-medium text-charcoal">{locale === 'vi' ? step.title_vi : step.title_en}</p>
            <p className="text-xs text-muted-foreground">{jobTitle(job, copy, locale)} · {copy.stepStatus[step.status]}</p>
            {step.client_note && <p className="mt-1 whitespace-pre-line text-sm text-charcoal">{step.client_note}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
```

```tsx
// apps/website/src/components/portal/JobCard.tsx
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { jobProgress } from '@/lib/portal/model';
import type { PortalJob } from '@/lib/portal/types';
import { jobTitle } from './PortalTodos';

export function JobCard({ record, copy, locale }: { record: PortalJob; copy: PortalCopy; locale: PortalLocale }) {
  const { done, total } = jobProgress(record.steps);
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <article className="rounded-2xl border border-border bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-charcoal">{jobTitle(record, copy, locale)}</h3>
        <span className="rounded-full bg-teal-light px-2.5 py-0.5 text-xs font-medium text-primary">{copy.jobStatus[record.status]}</span>
      </div>
      {total > 0 && (
        <div className="mt-3">
          <div className="h-2 rounded-full bg-muted" aria-hidden><div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-xs text-muted-foreground">{copy.progress(done, total)}</p>
        </div>
      )}
      <ol className="mt-3 space-y-2">
        {record.steps.map((s) => (
          <li key={s.id} className="text-sm">
            <span className="text-charcoal">{locale === 'vi' ? s.title_vi : s.title_en}</span>
            <span className="ml-2 text-xs text-muted-foreground">{copy.stepStatus[s.status]}</span>
            {s.client_note && <p className="whitespace-pre-line text-xs text-muted-foreground">{s.client_note}</p>}
          </li>
        ))}
      </ol>
    </article>
  );
}
```

```tsx
// apps/website/src/components/portal/Eb3Card.tsx
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { eb3Track, formatDay } from '@/lib/portal/model';
import type { PortalEb3 } from '@/lib/portal/types';

export function Eb3Card({ record, copy, locale }: { record: PortalEb3; copy: PortalCopy; locale: PortalLocale }) {
  const track = eb3Track(record.path, record.stage);
  const facts = [
    [copy.priorityDate, formatDay(record.priority_date, locale)],
    [copy.employer, record.employer_name],
    [copy.position, record.job_title],
  ].filter((f): f is [string, string] => !!f[1]);
  return (
    <article className="rounded-2xl border border-border bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-charcoal">EB-3</h3>
        <span className="rounded-full bg-teal-light px-2.5 py-0.5 text-xs font-medium text-primary">{copy.eb3Stage[record.stage]}</span>
      </div>
      <ol className="mt-3 flex flex-wrap gap-1.5">
        {track.map((t) => (
          <li
            key={t.stage}
            aria-current={t.state === 'current' ? 'step' : undefined}
            className={`rounded-full px-2 py-0.5 text-xs ${t.state === 'done' ? 'bg-primary/10 text-primary' : t.state === 'current' ? 'bg-primary text-white' : 'bg-muted text-muted-foreground'}`}
          >
            {copy.eb3Stage[t.stage]}
          </li>
        ))}
      </ol>
      {facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          {facts.map(([label, value]) => (
            <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-charcoal">{value}</dd></div>
          ))}
        </dl>
      )}
      {record.events.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-medium text-muted-foreground">{copy.updates}</p>
          <ul className="mt-1 space-y-1.5">
            {record.events.map((e, i) => (
              <li key={`${e.created_at}-${i}`} className="text-sm">
                <span className="text-xs text-muted-foreground">{formatDay(e.created_at, locale)} · </span>
                <span className="whitespace-pre-line text-charcoal">{e.kind === 'stage_change' && e.to_stage ? copy.movedTo(copy.eb3Stage[e.to_stage]) : e.body}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
```

```tsx
// apps/website/src/components/portal/CaseCard.tsx
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { formatDay } from '@/lib/portal/model';
import type { PortalCase } from '@/lib/portal/types';

export function CaseCard({ record, copy, locale }: { record: PortalCase; copy: PortalCopy; locale: PortalLocale }) {
  return (
    <article className="rounded-2xl border border-border bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-charcoal">{copy.caseTitle(record.case_type)}</h3>
        <span className="rounded-full bg-teal-light px-2.5 py-0.5 text-xs font-medium text-primary">{copy.caseStatus[record.status] ?? record.status}</span>
      </div>
      <ul className="mt-3 space-y-2">
        {record.forms.map((f) => (
          <li key={f.form_type} className="rounded-xl bg-muted/50 p-3 text-sm">
            <p className="font-medium text-charcoal">{f.form_type.toUpperCase()}</p>
            <p className="text-xs text-muted-foreground">{copy.receipt}: {f.receipt_number || copy.notYet}</p>
            {f.current_uscis_status && <p className="text-xs text-muted-foreground">{copy.uscisStatus}: {f.current_uscis_status}</p>}
            {f.last_checked_at && <p className="text-xs text-muted-foreground">{copy.lastChecked}: {formatDay(f.last_checked_at, locale)}</p>}
          </li>
        ))}
      </ul>
    </article>
  );
}
```

```tsx
// apps/website/src/components/portal/SuggestionsColumn.tsx
import Link from 'next/link';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import type { ServiceKey } from '@/lib/portal/types';

export function SuggestionsColumn({ services, copy, locale, calendlyUrl }: { services: ServiceKey[]; copy: PortalCopy; locale: PortalLocale; calendlyUrl: string }) {
  if (!services.length) return null;
  return (
    <aside aria-label={copy.suggestions} className="space-y-3">
      <h2 className="text-lg font-semibold text-charcoal">{copy.suggestions}</h2>
      {services.map((key) => (
        <article key={key} className="rounded-2xl border border-border bg-white p-4">
          <p className="font-semibold text-charcoal">{copy.service[key].name}</p>
          {key === 'insurance' && <p className="text-xs font-medium text-amber-700">{copy.texasOnly}</p>}
          <p className="mt-1 text-sm text-muted-foreground">{copy.service[key].line}</p>
          <div className="mt-3 flex gap-2">
            <Link href={`/${locale}/services/${key}`} className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-muted">{copy.learnMore}</Link>
            <a
              href={`${calendlyUrl}?utm_source=portal&utm_medium=suggestion&utm_campaign=${key}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-[#1e293b] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#0f172a]"
            >
              {copy.book}
            </a>
          </div>
        </article>
      ))}
    </aside>
  );
}
```

```tsx
// apps/website/src/components/portal/PortalView.tsx
import Link from 'next/link';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { clientTodos, isCaseDone, isEb3Done, isJobDone } from '@/lib/portal/model';
import { ownedServices, suggestServices } from '@/lib/portal/suggest';
import type { PortalData } from '@/lib/portal/types';
import { CaseCard } from './CaseCard';
import { Eb3Card } from './Eb3Card';
import { JobCard } from './JobCard';
import { PortalTodos } from './PortalTodos';
import { SuggestionsColumn } from './SuggestionsColumn';

export function PortalView({ data, locale, calendlyUrl, notice, error, onRetry }: {
  data: PortalData; locale: PortalLocale; calendlyUrl: string; notice: 'ambiguous' | null; error: boolean; onRetry: () => void;
}) {
  const copy = PORTAL_COPY[locale];
  const cards = [
    ...data.cases.map((c) => ({ key: `case-${c.id}`, done: isCaseDone(c), node: <CaseCard record={c} copy={copy} locale={locale} /> })),
    ...data.eb3.map((e) => ({ key: `eb3-${e.id}`, done: isEb3Done(e), node: <Eb3Card record={e} copy={copy} locale={locale} /> })),
    ...data.jobs.map((j) => ({ key: `job-${j.id}`, done: isJobDone(j), node: <JobCard record={j} copy={copy} locale={locale} /> })),
  ];
  const active = cards.filter((c) => !c.done);
  const finished = cards.filter((c) => c.done);
  const name = data.clients[0]?.first_name;

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <h1 className="text-3xl font-bold text-charcoal">{copy.title}</h1>
      {name && <p className="mt-1 text-muted-foreground">{copy.hello(name)}</p>}
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {error ? (
            <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
              {copy.loadError}{' '}
              <button type="button" onClick={onRetry} className="font-semibold underline">{copy.retry}</button>
            </div>
          ) : (
            <>
              {notice === 'ambiguous' && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{copy.ambiguous}</p>}
              <PortalTodos todos={clientTodos(data.jobs)} copy={copy} locale={locale} />
              {cards.length === 0 ? (
                <div className="rounded-2xl border border-border bg-white p-6 text-center">
                  <p className="font-medium text-charcoal">{copy.empty}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{copy.emptyHelp}</p>
                  <Link href={`/${locale}/contact`} className="mt-3 inline-block text-sm font-semibold text-primary">{copy.contact}</Link>
                </div>
              ) : (
                <section aria-label={copy.services} className="space-y-4">
                  {active.length > 0 && <h2 className="text-lg font-semibold text-charcoal">{copy.services}</h2>}
                  {active.map((c) => <div key={c.key}>{c.node}</div>)}
                  {finished.length > 0 && (
                    <details className="rounded-2xl border border-border bg-white p-4">
                      <summary className="cursor-pointer text-sm font-semibold text-charcoal">{copy.completed}</summary>
                      <div className="mt-3 space-y-4">{finished.map((c) => <div key={c.key}>{c.node}</div>)}</div>
                    </details>
                  )}
                </section>
              )}
            </>
          )}
        </div>
        <SuggestionsColumn services={suggestServices(error ? [] : ownedServices(data))} copy={copy} locale={locale} calendlyUrl={calendlyUrl} />
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Rewrite the portal page**

```tsx
// apps/website/src/app/[locale]/portal/page.tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { supabase } from "@/lib/supabase";
import { PortalView } from "@/components/portal/PortalView";
import { toPortalLocale } from "@/lib/portal/copy";
import { parsePortalData, type PortalData } from "@/lib/portal/types";

const CALENDLY_FALLBACK = "https://calendly.com/mannaonesolution";

type State =
  | { status: "loading" }
  | { status: "ready"; data: PortalData; notice: "ambiguous" | null }
  | { status: "error" };

export default function PortalPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const { user } = useAuth();
  const [state, setState] = useState<State>({ status: "loading" });

  // Every setState here runs after an await, never synchronously in the effect.
  const load = useCallback(async () => {
    // Links a Google sign-in to its client first; failure here never blocks the page.
    const link = await supabase.rpc("portal_link_by_google");
    const res = await supabase.rpc("portal_my_services");
    if (res.error) {
      console.error("portal_my_services failed", res.error);
      setState({ status: "error" });
      return;
    }
    setState({ status: "ready", data: parsePortalData(res.data), notice: link.data === "ambiguous" ? "ambiguous" : null });
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  if (state.status === "loading") {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
      </div>
    );
  }

  return (
    <PortalView
      data={state.status === "ready" ? state.data : { clients: [], jobs: [], eb3: [], cases: [] }}
      locale={locale}
      calendlyUrl={process.env.NEXT_PUBLIC_CALENDLY_URL ?? CALENDLY_FALLBACK}
      notice={state.status === "ready" ? state.notice : null}
      error={state.status === "error"}
      onRetry={() => {
        setState({ status: "loading" });
        void load();
      }}
    />
  );
}
```

- [ ] **Step 5: Run the tests**

Run: `cd apps/website && pnpm exec vitest run src/components/portal src/lib/portal`
Expected: PASS (PortalView 7 + Task 9's tests).

- [ ] **Step 6: Commit**

```bash
git add apps/website/src/components/portal "apps/website/src/app/[locale]/portal/page.tsx"
git commit -m "feat(website): client portal shows services, to-dos and suggestions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Claim page and sign-in return path (website)

**Files:**
- Create: `apps/website/src/lib/portal/claim.ts`, `apps/website/src/app/[locale]/portal/claim/page.tsx`, `apps/website/src/lib/auth/login-destination.ts`
- Modify: `apps/website/src/app/[locale]/portal/layout.tsx` (send signed-out visitors to login with `?next=`), `apps/website/src/app/[locale]/(auth)/login/page.tsx` (use `loginDestination`)
- Test: `apps/website/src/lib/portal/claim.test.ts`, `apps/website/src/lib/auth/login-destination.test.ts`

**Interfaces:**
- Consumes: Task 9 `PORTAL_COPY`, `PortalCopy`, `toPortalLocale`; `safeNextPath` from `@/lib/auth/safe-next`.
- Produces: `type ClaimResult = 'ok' | 'invalid' | 'expired' | 'email_mismatch' | 'already_linked'`; `toClaimResult(raw: unknown): ClaimResult`; `claimMessage(result: Exclude<ClaimResult, 'ok'>, copy: PortalCopy): string`; `loginDestination(role: string, locale: string, next: string | null): string`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/website/src/lib/portal/claim.test.ts
import { describe, expect, it } from 'vitest';
import { claimMessage, toClaimResult } from './claim';
import { PORTAL_COPY } from './copy';

describe('claim results', () => {
  it('accepts only the five known answers', () => {
    expect(toClaimResult('ok')).toBe('ok');
    expect(toClaimResult('expired')).toBe('expired');
    expect(toClaimResult('something else')).toBe('invalid');
    expect(toClaimResult(null)).toBe('invalid');
  });

  it('explains every failure in plain words', () => {
    const en = PORTAL_COPY.en;
    expect(claimMessage('expired', en)).toBe('This link has expired. Contact Manna or ask for a new invite.');
    expect(claimMessage('email_mismatch', en)).toBe('Sign in with the email this invite was sent to.');
    expect(claimMessage('already_linked', en)).toBe('This file is connected to another account. Contact Manna.');
    expect(claimMessage('invalid', en)).toBe("This link isn't valid.");
  });
});
```

```ts
// apps/website/src/lib/auth/login-destination.test.ts
import { describe, expect, it } from 'vitest';
import { loginDestination } from './login-destination';

describe('loginDestination', () => {
  it('sends admins to admin and clients to the portal', () => {
    expect(loginDestination('admin', 'vi', '/vi/portal/claim?token=x')).toBe('/vi/admin');
    expect(loginDestination('client', 'en', null)).toBe('/en/portal');
  });

  it('honors a same-site next for clients and refuses anything else', () => {
    expect(loginDestination('client', 'vi', '/vi/portal/claim?token=abc')).toBe('/vi/portal/claim?token=abc');
    expect(loginDestination('client', 'vi', '//evil.com')).toBe('/vi/portal');
    expect(loginDestination('client', 'vi', 'https://evil.com')).toBe('/vi/portal');
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/website && pnpm exec vitest run src/lib/portal/claim.test.ts src/lib/auth/login-destination.test.ts`
Expected: FAIL, cannot resolve `./claim` and `./login-destination`.

- [ ] **Step 3: Implement the two helpers**

```ts
// apps/website/src/lib/portal/claim.ts
import type { PortalCopy } from './copy';

export type ClaimResult = 'ok' | 'invalid' | 'expired' | 'email_mismatch' | 'already_linked';
const KNOWN: ClaimResult[] = ['ok', 'invalid', 'expired', 'email_mismatch', 'already_linked'];

/** claim_portal_invite (migration 025) answers; anything unexpected is "invalid". */
export function toClaimResult(raw: unknown): ClaimResult {
  return KNOWN.includes(raw as ClaimResult) ? (raw as ClaimResult) : 'invalid';
}

export function claimMessage(result: Exclude<ClaimResult, 'ok'>, copy: PortalCopy): string {
  return {
    invalid: copy.claim.invalid,
    expired: copy.claim.expired,
    email_mismatch: copy.claim.mismatch,
    already_linked: copy.claim.alreadyLinked,
  }[result];
}
```

```ts
// apps/website/src/lib/auth/login-destination.ts
import { safeNextPath } from './safe-next';

/** Where a password sign-in lands: admin → admin; anyone else → ?next on this site, else the portal. */
export function loginDestination(role: string, locale: string, next: string | null): string {
  if (role === 'admin') return `/${locale}/admin`;
  return safeNextPath(next) ?? `/${locale}/portal`;
}
```

- [ ] **Step 4: Run them to verify they pass**

Run: `cd apps/website && pnpm exec vitest run src/lib/portal/claim.test.ts src/lib/auth/login-destination.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Use them in the login page and the portal layout**

`apps/website/src/app/[locale]/(auth)/login/page.tsx`: add `import { loginDestination } from "@/lib/auth/login-destination";` and replace

```tsx
    window.location.href = role === 'admin' ? `/${locale}/admin` : `/${locale}/portal`;
```

with

```tsx
    window.location.href = loginDestination(role, locale, searchParams.get("next"));
```

`apps/website/src/app/[locale]/portal/layout.tsx`: replace the redirect inside the effect

```tsx
    if (!loading && !user) {
      router.push(`/${locale}/login`);
    }
```

with

```tsx
    if (!loading && !user) {
      // Come back here after sign-in (e.g. the claim link from an invite email).
      const here = `${window.location.pathname}${window.location.search}`;
      router.push(`/${locale}/login?next=${encodeURIComponent(here)}`);
    }
```

(The Google button already reads `?next` through `OAuthButtons`.)

- [ ] **Step 6: Write the claim page**

```tsx
// apps/website/src/app/[locale]/portal/claim/page.tsx
"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";
import { claimMessage, toClaimResult, type ClaimResult } from "@/lib/portal/claim";

function Claim() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [failed, setFailed] = useState<Exclude<ClaimResult, "ok"> | null>(null);

  useEffect(() => {
    let alive = true;
    supabase.rpc("claim_portal_invite", { p_token: token }).then(({ data, error }) => {
      if (!alive) return;
      const result = toClaimResult(error ? null : data);
      if (result === "ok") router.replace(`/${locale}/portal`);
      else setFailed(result);
    });
    return () => {
      alive = false;
    };
  }, [token, locale, router]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      {failed ? (
        <>
          <p role="alert" className="text-charcoal">{claimMessage(failed, copy)}</p>
          <Link href={`/${locale}/portal`} className="text-sm font-semibold text-primary">{copy.claim.toPortal}</Link>
        </>
      ) : (
        <p role="status" className="text-muted-foreground">{copy.claim.working}</p>
      )}
    </div>
  );
}

export default function ClaimPage() {
  return (
    <Suspense fallback={null}>
      <Claim />
    </Suspense>
  );
}
```

- [ ] **Step 7: Run the website gates**

Run each separately in `apps/website`: `pnpm exec tsc --noEmit`, `pnpm exec vitest run`, `pnpm exec eslint`, `pnpm exec next build`.
Expected: tsc clean; all vitest pass; eslint no more than the Task 0 baseline; build succeeds and lists `/[locale]/portal/claim`.

- [ ] **Step 8: Commit**

```bash
git add apps/website/src/lib/portal/claim.ts apps/website/src/lib/portal/claim.test.ts apps/website/src/lib/auth/login-destination.ts apps/website/src/lib/auth/login-destination.test.ts "apps/website/src/app/[locale]/portal/claim/page.tsx" "apps/website/src/app/[locale]/portal/layout.tsx" "apps/website/src/app/[locale]/(auth)/login/page.tsx"
git commit -m "feat(website): claim page for portal invites and sign-in return path

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Owner applies 025, prod verification

**Files:** none (prod database).

This task stops for the owner. Do not apply the migration yourself.

- [ ] **Step 1: Hand the SQL to the owner**

Copy the file to the clipboard (UTF-8 safe) and ask the owner to paste it into the Supabase SQL editor and run it:

```bash
cd "/Users/anhnguyen/Obsidian/Business planning" && LC_ALL=en_US.UTF-8 pbcopy < apps/internal_app/supabase/migrations/025_client_portal.sql
```
Expected: the owner says it ran with no error.

- [ ] **Step 2: Verify grants (read-only `execute_sql`)**

```sql
SELECT p.proname,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authed,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service,
       p.prosecdef AS definer
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('portal_auth_user_for_email', 'claim_portal_invite', 'portal_link_by_google', 'portal_my_services');
```
Expected: 4 rows, `definer` true; `anon` false everywhere; `authed` false only for `portal_auth_user_for_email`; `service` true for it.

```sql
SELECT grantee, privilege_type FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name = 'client_portal_invites' AND grantee IN ('anon', 'authenticated');
```
Expected: 0 rows.

- [ ] **Step 3: Role matrix for the read function (read-only, rolled back)**

Run as one `execute_sql` call (the transaction is rolled back; nothing persists):

```sql
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000000000', 'role', 'authenticated')::text, true);
SELECT public.portal_my_services() AS stranger_sees;
ROLLBACK;
```
Expected: `{"clients": [], "jobs": [], "eb3": [], "cases": []}`.

Then the same with `sub` = the staff owner's own `profiles.id` (look it up with `SELECT id FROM profiles WHERE role = 'admin' LIMIT 1`): expected the same empty object (staff are never clients). `SELECT public.portal_link_by_google()` with that `sub`: expected `skipped`.

- [ ] **Step 4: Ledger**

Write `Task 12: prod 025 applied by owner; grants + matrix as expected` with the outputs' key lines.

---

### Task 13: Browser pass, docs, cleanup

**Files:**
- Modify: `docs/ROADMAP.md` (tick slice 3 of the business progress tracker; add owner to-dos: `SUPABASE_SERVICE_ROLE_KEY` and optional `WEBSITE_URL` on the internal app's Vercel project)

- [ ] **Step 1: Internal app — invite a test client**

Start `preview_start {name:"internal_app"}` (port 3300; the owner signs in himself if needed). The local internal app needs `SUPABASE_SERVICE_ROLE_KEY` in `apps/internal_app/.env.local`; if it is missing, ask the owner to add it (never paste it into chat). Set `WEBSITE_URL=http://localhost:<website port>` in the same file for the local pass.

Create a client "Portal Test" with the owner's own email (ask him which address to use). Open it: expect "Portal access · Not invited" and an "Invite to portal" button. Click it; expect the status message and "Invited <today>" after the page refreshes.

- [ ] **Step 2: Website — the owner finishes the invite**

Start the website preview. The owner opens the email himself and follows the link (set-password link for a new email, claim link for an existing account). **The owner types the password himself.** After sign-in, expect `/vi/portal` to show "Xin chào Portal", the empty-services state (the test client has no jobs), and three suggestion cards with Xem thêm / Đặt lịch.

Add one job with a client step `waiting_client` and a note for the test client in the internal app (admin), reload the portal: expect "Việc của bạn" with the step and note, and a job card with the progress bar. Switch to `/en/portal`: same content in English.

- [ ] **Step 3: Disconnect and clean up**

In the internal app, Disconnect (admin): expect "Not invited" after refresh. Delete the test job and the test client. If the invite created a new auth account, ask the owner whether to delete it in the Supabase dashboard (Authentication → Users); do not delete it yourself. Verify with read-only SQL that no `clients` row named "Portal Test" remains and its `client_portal_invites` rows are gone (cascade).

- [ ] **Step 4: Update the roadmap and commit**

Tick the slice 3 line in `docs/ROADMAP.md` and add the two owner env to-dos under 📌 Việc cần làm.

```bash
git add docs/ROADMAP.md
git commit -m "docs: roadmap — tracker slice 3 (client portal) done

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 5: Final review and finish**

Run the whole-branch review per the chosen execution skill, then superpowers:finishing-a-development-branch. Merge and push only on the owner's explicit yes; after the push, `git pull --ff-only` in the root folder on `main`.
