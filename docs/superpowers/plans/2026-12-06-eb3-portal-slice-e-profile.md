# EB-3 Portal Slice E — My Profile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client "My profile" page in the portal (contact details, language, sign-in & security), backed by migration 030 and editable by staff in the internal app.

**Architecture:** Migration 030 adds two columns to `public.clients` and three SECURITY DEFINER RPCs (`portal_my_profile`, `portal_update_my_phone`, `portal_set_my_language`). The internal app gets a language select and a "updated by the client" note. The website gets a `profile.ts` lib, `profile-copy.ts`, profile state in `PortalDataProvider`, a `PortalLocaleSync` component, three cards and the page `/[locale]/portal/profile`.

**Tech Stack:** Postgres/Supabase (plpgsql), Next.js 16 (read `node_modules/next/dist/docs/` before using a Next API you are unsure of), React 19, internal_app Jest + Testing Library, website Vitest 2 + Testing Library (no jest-dom).

**Spec:** `docs/superpowers/specs/2026-12-06-eb3-portal-slice-e-profile-design.md`

## Global Constraints

- Migration file: `apps/internal_app/supabase/migrations/030_client_profile.sql`, one transaction (`BEGIN;` … `COMMIT;`), first line `-- 030_client_profile.sql`.
- Every RPC: `SECURITY DEFINER SET search_path = ''`, `REVOKE ALL ON FUNCTION … FROM PUBLIC, anon;`, `GRANT EXECUTE ON FUNCTION … TO authenticated;`.
- Ownership is `public.clients.user_id = auth.uid()`. `authenticated` is not staff; no new table grants or policies.
- `portal_my_profile()` returns exactly the keys `first_name, middle_name, last_name, email, phone, preferred_language`, or `null`. Never SSN, A-number, passport, address, notes or history.
- Phone rule (server and client identical): trimmed, ≤ 30 characters, only `0-9 + ( ) . space -`, 7–15 digits. Error `22023 'Enter a valid phone number.'`; no owned row → `42501 'No client record.'`.
- Language is `'vi'` or `'en'` (else `22023`); no owned row → `42501`.
- Do NOT touch `public.profiles.preferred_language`.
- Change-request text is 1–500 characters (counted with `[...text].length`), sent through the existing `sendMessage(caseId, body)` from `@/lib/portal/messages`.
- Locale redirect runs at most once per browser session, sessionStorage key `manna.portal.localeChecked`.
- All UI strings EN + VI in `apps/website/src/lib/portal/profile-copy.ts`, wired as `PORTAL_COPY[locale].profile`. VI nav label is **"Thông tin của tôi"** (the portal home title is already "Hồ sơ của tôi"); EN "My profile".
- Website: a synchronous `setState` inside `useEffect` is a lint error; tests start with `// @vitest-environment jsdom`; mock `@/lib/supabase` in any test that imports a module using it.
- Commits are atomic and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never stage `.claude/launch.json`, `handoff-tiktok-kenh-di-tru-2026-11-12.md` or `videos/`.
- Monorepo isolation: Task 1–2 touch only `apps/internal_app/`; Tasks 3–8 touch only `apps/website/`.

## Review Focus

- A phone like `" (713) 555-1234 "` (surrounding spaces) is accepted and stored trimmed; `"+1 713.555.1234"` is accepted — Task 1 contract test + Task 3 `checkPhone` test.
- Every portal case is cancelled, or the selected case is cancelled but another is not → the request goes to the non-cancelled one, or the "Please contact Manna" line shows — Task 3 `profileRequestCase` test.
- A double tap on "Send request" / "Save" sends once — Task 6 tests.
- The client manually switches language after the one automatic redirect → not redirected again in that session; the redirect keeps `?case=` query strings — Task 5 tests.
- A Google-only account must not see the reset button; an account with both identities sees both — Task 7 test.

---

### Task 1: Migration 030 and its contract test

**Files:**
- Create: `apps/internal_app/supabase/migrations/030_client_profile.sql`
- Test: `apps/internal_app/__tests__/lib/eb3/migration-030.test.ts`

**Interfaces:**
- Produces (DB): `clients.preferred_language text NULL CHECK ('vi','en')`, `clients.phone_updated_by_client_at timestamptz NULL`; RPCs `portal_my_profile() → jsonb`, `portal_update_my_phone(p_phone text) → text`, `portal_set_my_language(p_lang text) → text`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/eb3/migration-030.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/030_client_profile.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

const RPCS: [string, string][] = [
  ['portal_my_profile', ''],
  ['portal_update_my_phone', 'text'],
  ['portal_set_my_language', 'text'],
]

describe('migration 030 client profile', () => {
  it('is one transaction', () => {
    expect(sql.trimStart().startsWith('-- 030_client_profile.sql')).toBe(true)
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('adds the two client columns with the language check', () => {
    expect(sql).toMatch(/ADD COLUMN preferred_language text CHECK \(preferred_language IN \('vi', 'en'\)\)/)
    expect(sql).toContain('ADD COLUMN phone_updated_by_client_at timestamptz')
    expect(sql).not.toMatch(/public\.profiles/)
  })

  it('adds no table grants or policies', () => {
    expect(sql).not.toMatch(/GRANT [A-Z, ]+ ON TABLE/)
    expect(sql).not.toContain('CREATE POLICY')
  })

  it.each(RPCS)('hardens %s', (name, args) => {
    expect(sql).toMatch(new RegExp(`CREATE FUNCTION public\\.${name}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER SET search_path = ''`))
    expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${name}(${args}) FROM PUBLIC, anon;`)
    expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${name}(${args}) TO authenticated;`)
    expect(fnBody(name)).toContain('c.user_id = auth.uid()')
  })

  it('returns only the six profile keys from the newest owned row', () => {
    const body = fnBody('portal_my_profile')
    const keys = [...body.matchAll(/'([a-z_]+)', c\./g)].map((m) => m[1]).sort()
    expect(keys).toEqual(['email', 'first_name', 'last_name', 'middle_name', 'phone', 'preferred_language'])
    expect(body).toMatch(/ORDER BY c\.created_at DESC/)
    expect(body).toContain('LIMIT 1')
    for (const secret of ['ssn', 'a_number', 'passport', 'address', 'notes']) expect(body).not.toContain(secret)
  })

  it('validates the phone and stamps the client edit time', () => {
    const body = fnBody('portal_update_my_phone')
    expect(body).toContain("btrim(coalesce(p_phone, ''))")
    expect(body).toContain("'^[0-9+(). -]+$'")
    expect(body).toContain('char_length(v_phone) > 30')
    expect(body).toContain('NOT BETWEEN 7 AND 15')
    expect(body).toContain("RAISE EXCEPTION 'Enter a valid phone number.' USING ERRCODE = '22023'")
    expect(body).toContain("RAISE EXCEPTION 'No client record.' USING ERRCODE = '42501'")
    expect(body).toContain('phone_updated_by_client_at = now()')
  })

  it('accepts only vi or en as the language', () => {
    const body = fnBody('portal_set_my_language')
    expect(body).toContain("p_lang NOT IN ('vi', 'en')")
    expect(body).toContain("USING ERRCODE = '22023'")
    expect(body).toContain("RAISE EXCEPTION 'No client record.' USING ERRCODE = '42501'")
    expect(body).toContain('SET preferred_language = p_lang')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/migration-030.test.ts`
Expected: FAIL, ENOENT for `030_client_profile.sql`.

- [ ] **Step 3: Write the migration**

```sql
-- 030_client_profile.sql
-- EB-3 portal slice E (My Profile): the client sees their own name, email and
-- phone, edits the phone, and picks the portal language. Staff keep editing
-- everything in the internal app under the existing clients policies.
BEGIN;

ALTER TABLE public.clients
  ADD COLUMN preferred_language text CHECK (preferred_language IN ('vi', 'en')),
  ADD COLUMN phone_updated_by_client_at timestamptz;

COMMENT ON COLUMN public.clients.preferred_language IS 'Portal language chosen by the client or staff; NULL = never chosen. Not profiles.preferred_language.';
COMMENT ON COLUMN public.clients.phone_updated_by_client_at IS 'Set only by portal_update_my_phone; staff edits leave it alone.';

-- Newest owned row only; never any other clients column.
CREATE FUNCTION public.portal_my_profile()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN (
    SELECT jsonb_build_object(
             'first_name', c.first_name,
             'middle_name', c.middle_name,
             'last_name', c.last_name,
             'email', c.email,
             'phone', c.phone,
             'preferred_language', c.preferred_language)
      FROM public.clients c
     WHERE c.user_id = auth.uid()
     ORDER BY c.created_at DESC, c.id
     LIMIT 1
  );
END;
$$;
REVOKE ALL ON FUNCTION public.portal_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_profile() TO authenticated;

-- Every owned row describes the same person, so all of them get the new phone.
CREATE FUNCTION public.portal_update_my_phone(p_phone text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_phone text := btrim(coalesce(p_phone, ''));
BEGIN
  PERFORM 1 FROM public.clients c WHERE c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No client record.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_phone) > 30
     OR v_phone !~ '^[0-9+(). -]+$'
     OR char_length(regexp_replace(v_phone, '[^0-9]', '', 'g')) NOT BETWEEN 7 AND 15 THEN
    RAISE EXCEPTION 'Enter a valid phone number.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.clients c
     SET phone = v_phone, phone_updated_by_client_at = now()
   WHERE c.user_id = auth.uid();
  RETURN v_phone;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_update_my_phone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_update_my_phone(text) TO authenticated;

CREATE FUNCTION public.portal_set_my_language(p_lang text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.clients c WHERE c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No client record.' USING ERRCODE = '42501';
  END IF;
  IF p_lang IS NULL OR p_lang NOT IN ('vi', 'en') THEN
    RAISE EXCEPTION 'Choose vi or en.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.clients c
     SET preferred_language = p_lang
   WHERE c.user_id = auth.uid();
  RETURN p_lang;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_set_my_language(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_set_my_language(text) TO authenticated;

COMMIT;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/migration-030.test.ts`
Expected: PASS (all cases).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/030_client_profile.sql apps/internal_app/__tests__/lib/eb3/migration-030.test.ts
git commit -m "feat(db): 030 client profile columns and portal profile RPCs"
```

Do NOT apply the migration to any database; the owner applies it at rollout.

---

### Task 2: Internal app — preferred language select and "updated by the client" note

**Files:**
- Create: `apps/internal_app/src/lib/clients/profile-fields.ts`
- Modify: `apps/internal_app/src/actions/clients.ts` (both `createClient_` and `updateClient` row objects, next to `phone:`)
- Modify: `apps/internal_app/src/components/clients/ClientForm.tsx` (Contact Information section, after the Email field)
- Modify: `apps/internal_app/src/app/(app)/clients/[id]/page.tsx` (`InfoBlock` gets an optional `hint`; Phone block passes it)
- Test: `apps/internal_app/__tests__/lib/clients/profile-fields.test.ts`, `apps/internal_app/__tests__/components/clients/client-form-language.test.tsx`

**Interfaces:**
- Consumes: Task 1 columns `preferred_language`, `phone_updated_by_client_at` (the page reads them from `getClient`, which already does `select('*')`).
- Produces: `readPreferredLanguage(formData: FormData): 'vi' | 'en' | null`; `clientPhoneNote(at: string | null | undefined): string | null`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/internal_app/__tests__/lib/clients/profile-fields.test.ts
import { clientPhoneNote, readPreferredLanguage } from '@/lib/clients/profile-fields'

const fd = (values: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(values)) f.set(k, v)
  return f
}

describe('readPreferredLanguage', () => {
  it('keeps vi or en and turns anything else into null', () => {
    expect(readPreferredLanguage(fd({ preferred_language: 'vi' }))).toBe('vi')
    expect(readPreferredLanguage(fd({ preferred_language: 'en' }))).toBe('en')
    expect(readPreferredLanguage(fd({ preferred_language: '' }))).toBeNull()
    expect(readPreferredLanguage(fd({ preferred_language: 'fr' }))).toBeNull()
    expect(readPreferredLanguage(fd({}))).toBeNull()
  })
})

describe('clientPhoneNote', () => {
  it('says when the client changed the phone, in Texas time', () => {
    // 03:00 UTC on Dec 7 is still Dec 6 in Texas.
    expect(clientPhoneNote('2026-12-07T03:00:00Z')).toBe('Updated by the client on Dec 6, 2026')
  })

  it('is empty when the client never changed it', () => {
    expect(clientPhoneNote(null)).toBeNull()
    expect(clientPhoneNote(undefined)).toBeNull()
    expect(clientPhoneNote('not a date')).toBeNull()
  })
})
```

```tsx
// apps/internal_app/__tests__/components/clients/client-form-language.test.tsx
import { render } from '@testing-library/react'
import { ClientForm } from '@/components/clients/ClientForm'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/actions/clients', () => ({ createClient_: jest.fn(), updateClient: jest.fn() }))

describe('ClientForm preferred language', () => {
  it('offers none / Tiếng Việt / English and shows the saved value', () => {
    const { container } = render(<ClientForm defaultValues={{ preferred_language: 'en' }} clientId="c1" />)
    const select = container.querySelector('select[name="preferred_language"]') as HTMLSelectElement
    expect(select).not.toBeNull()
    expect([...select.options].map((o) => [o.value, o.textContent])).toEqual([
      ['', '—'],
      ['vi', 'Tiếng Việt'],
      ['en', 'English'],
    ])
    expect(select.value).toBe('en')
  })

  it('starts empty when the language was never chosen', () => {
    const { container } = render(<ClientForm defaultValues={{}} clientId="c1" />)
    expect((container.querySelector('select[name="preferred_language"]') as HTMLSelectElement).value).toBe('')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/internal_app && npx jest __tests__/lib/clients/profile-fields.test.ts __tests__/components/clients/client-form-language.test.tsx`
Expected: FAIL (module not found; no select).

- [ ] **Step 3: Implement**

```ts
// apps/internal_app/src/lib/clients/profile-fields.ts
const TEXAS = 'America/Chicago'

/** Portal language from the client form; blank or unknown means "never chosen". */
export function readPreferredLanguage(formData: FormData): 'vi' | 'en' | null {
  const v = formData.get('preferred_language')
  return v === 'vi' || v === 'en' ? v : null
}

/** Line under the phone when the client changed it in the portal. */
export function clientPhoneNote(at: string | null | undefined): string | null {
  if (!at) return null
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return null
  const day = new Intl.DateTimeFormat('en-US', { timeZone: TEXAS, month: 'short', day: 'numeric', year: 'numeric' }).format(date)
  return `Updated by the client on ${day}`
}
```

In `apps/internal_app/src/actions/clients.ts`, add the import and one line after `phone: …` in BOTH `createClient_` and `updateClient`:

```ts
import { readPreferredLanguage } from '@/lib/clients/profile-fields'
// …inside each row object, right after the phone line:
    preferred_language: readPreferredLanguage(formData),
```

Do not set `phone_updated_by_client_at` anywhere in the internal app.

In `ClientForm.tsx`, after the Email `<Field … />` in the Contact Information grid:

```tsx
          <SelectField
            label="Preferred language"
            name="preferred_language"
            defaultValue={d.preferred_language ?? ''}
            options={[
              { value: '', label: '—' },
              { value: 'vi', label: 'Tiếng Việt' },
              { value: 'en', label: 'English' },
            ]}
          />
```

If `defaultValues`' type does not allow `preferred_language`, add `preferred_language?: string | null` to it. If `SelectField` already renders its own empty option, drop the `''` entry from `options` and keep the test's expected list true (exactly one `''` option labelled `—`).

In `apps/internal_app/src/app/(app)/clients/[id]/page.tsx`:

```tsx
import { clientPhoneNote } from '@/lib/clients/profile-fields'

function InfoBlock({ label, value, hint }: { label: string; value?: string | null; hint?: string | null }) {
  return (
    <div className="bg-surface-secondary p-4 rounded-lg">
      <p className="text-xs text-fg-tertiary mb-1">{label}</p>
      <p className="text-sm font-medium text-fg">{value || '—'}</p>
      {hint && <p className="mt-1 text-xs text-fg-tertiary">{hint}</p>}
    </div>
  )
}
// …the Phone block becomes:
          <InfoBlock label="Phone" value={client.phone} hint={clientPhoneNote(client.phone_updated_by_client_at)} />
// …and add after the Email block:
          <InfoBlock label="Portal language" value={client.preferred_language === 'vi' ? 'Tiếng Việt' : client.preferred_language === 'en' ? 'English' : null} />
```

If the `client` type does not know the two new columns, widen it where it is declared (do not cast to `any`).

- [ ] **Step 4: Run tests, lint, types**

Run: `cd apps/internal_app && npx jest __tests__/lib/clients __tests__/components/clients && npx tsc --noEmit && npx eslint src/lib/clients src/actions/clients.ts src/components/clients/ClientForm.tsx "src/app/(app)/clients/[id]/page.tsx"`
Expected: PASS; tsc clean; no new lint problems (whole-app baseline is 77).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/clients/profile-fields.ts apps/internal_app/src/actions/clients.ts apps/internal_app/src/components/clients/ClientForm.tsx "apps/internal_app/src/app/(app)/clients/[id]/page.tsx" apps/internal_app/__tests__/lib/clients/profile-fields.test.ts apps/internal_app/__tests__/components/clients/client-form-language.test.tsx
git commit -m "feat(clients): staff edit the portal language and see client phone edits"
```

---

### Task 3: Website `profile.ts` lib

**Files:**
- Create: `apps/website/src/lib/portal/profile.ts`
- Test: `apps/website/src/lib/portal/profile.test.ts`

**Interfaces:**
- Consumes: `supabase` from `@/lib/supabase`; `PortalEb3` from `./types` (has `id`, `stage`).
- Produces:
  - `type PortalProfile = { first_name: string | null; middle_name: string | null; last_name: string | null; email: string | null; phone: string | null; preferred_language: 'vi' | 'en' | null }`
  - `type ProfileState = { status: 'loading' } | { status: 'ready'; profile: PortalProfile | null } | { status: 'error' }`
  - `parseProfile(raw: unknown): PortalProfile | null`
  - `fullName(p: PortalProfile): string`
  - `checkPhone(raw: string): { ok: true; value: string } | { ok: false }`
  - `loadProfile(): Promise<ProfileState>`
  - `savePhone(phone: string): Promise<{ ok: true; phone: string } | { ok: false; reason: 'invalid' | 'failed' }>`
  - `saveLanguage(lang: 'vi' | 'en'): Promise<boolean>`
  - `profileRequestCase(selected: PortalEb3 | null, list: PortalEb3[]): PortalEb3 | null`
  - `signInMethods(user: { identities?: { provider: string }[] | null } | null): { password: boolean; google: boolean }`
  - `sendPasswordReset(email: string, locale: string): Promise<{ ok: true } | { ok: false; message: string }>`
  - `swapLocale(pathname: string, locale: 'vi' | 'en'): string`
  - `LOCALE_CHECK_KEY = 'manna.portal.localeChecked'`, `REQUEST_MAX = 500`

- [ ] **Step 1: Write the failing test**

```ts
// apps/website/src/lib/portal/profile.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eb3Case } from './test-fixtures';

const rpc = vi.fn();
const resetPasswordForEmail = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), auth: { resetPasswordForEmail: (...a: unknown[]) => resetPasswordForEmail(...a) } } }));

import {
  checkPhone, fullName, loadProfile, parseProfile, profileRequestCase, saveLanguage, savePhone, sendPasswordReset, signInMethods, swapLocale,
} from './profile';

beforeEach(() => {
  rpc.mockReset();
  resetPasswordForEmail.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const row = { first_name: 'Bao', middle_name: null, last_name: 'Tran', email: 'b@x.com', phone: '713 555 1234', preferred_language: 'en' };

describe('parseProfile', () => {
  it('keeps the six fields and drops anything else', () => {
    expect(parseProfile({ ...row, ssn: '123', a_number: 'A1' })).toEqual(row);
  });
  it('returns null for null or non-objects and nulls bad values', () => {
    expect(parseProfile(null)).toBeNull();
    expect(parseProfile('x')).toBeNull();
    expect(parseProfile({ ...row, preferred_language: 'fr', phone: 5 })).toEqual({ ...row, preferred_language: null, phone: null });
  });
  it('joins the full name without gaps', () => {
    expect(fullName({ ...row, middle_name: 'Van' })).toBe('Bao Van Tran');
    expect(fullName(row)).toBe('Bao Tran');
  });
});

describe('checkPhone', () => {
  it('accepts common formats and trims', () => {
    expect(checkPhone(' (713) 555-1234 ')).toEqual({ ok: true, value: '(713) 555-1234' });
    expect(checkPhone('+1 713.555.1234')).toEqual({ ok: true, value: '+1 713.555.1234' });
    expect(checkPhone('5551234')).toEqual({ ok: true, value: '5551234' });
  });
  it('refuses letters, too few or too many digits, and over 30 characters', () => {
    expect(checkPhone('713-555-CALL').ok).toBe(false);
    expect(checkPhone('555123').ok).toBe(false);
    expect(checkPhone('1234567890123456').ok).toBe(false);
    // 31 characters but only 10 digits: refused for length alone.
    expect(checkPhone('713' + ' -'.repeat(10) + ' 5551234').ok).toBe(false);
    expect(checkPhone('').ok).toBe(false);
  });
});

describe('server calls', () => {
  it('loads the profile, null when there is no client record, error on failure', async () => {
    rpc.mockResolvedValueOnce({ data: row, error: null });
    expect(await loadProfile()).toEqual({ status: 'ready', profile: row });
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await loadProfile()).toEqual({ status: 'ready', profile: null });
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'X' } });
    expect(await loadProfile()).toEqual({ status: 'error' });
    expect(rpc).toHaveBeenCalledWith('portal_my_profile');
  });

  it('saves the phone and maps errors', async () => {
    rpc.mockResolvedValueOnce({ data: '713 555 1234', error: null });
    expect(await savePhone('713 555 1234')).toEqual({ ok: true, phone: '713 555 1234' });
    expect(rpc).toHaveBeenLastCalledWith('portal_update_my_phone', { p_phone: '713 555 1234' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '22023' } });
    expect(await savePhone('713 555 1234')).toEqual({ ok: false, reason: 'invalid' });
    rpc.mockRejectedValueOnce(new Error('net'));
    expect(await savePhone('713 555 1234')).toEqual({ ok: false, reason: 'failed' });
  });

  it('refuses an invalid phone without calling the server', async () => {
    expect(await savePhone('abc')).toEqual({ ok: false, reason: 'invalid' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('saves the language', async () => {
    rpc.mockResolvedValueOnce({ data: 'vi', error: null });
    expect(await saveLanguage('vi')).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith('portal_set_my_language', { p_lang: 'vi' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } });
    expect(await saveLanguage('en')).toBe(false);
  });

  it('sends the reset link through the existing callback', async () => {
    resetPasswordForEmail.mockResolvedValueOnce({ error: null });
    expect(await sendPasswordReset('b@x.com', 'vi')).toEqual({ ok: true });
    expect(resetPasswordForEmail).toHaveBeenCalledWith('b@x.com', {
      redirectTo: `${window.location.origin}/api/auth/callback?next=${encodeURIComponent('/vi/reset-password')}`,
    });
    resetPasswordForEmail.mockResolvedValueOnce({ error: { message: 'Too many requests' } });
    expect(await sendPasswordReset('b@x.com', 'en')).toEqual({ ok: false, message: 'Too many requests' });
  });
});

describe('profileRequestCase', () => {
  const a = eb3Case({ id: 'a', stage: 'contract' });
  const b = eb3Case({ id: 'b', stage: 'cancelled' });
  const c = eb3Case({ id: 'c', stage: 'nvc' });
  it('uses the selected case unless it is cancelled', () => {
    expect(profileRequestCase(c, [a, b, c])?.id).toBe('c');
    expect(profileRequestCase(b, [b, a, c])?.id).toBe('a');
  });
  it('is null when every case is cancelled or there is none', () => {
    expect(profileRequestCase(b, [b])).toBeNull();
    expect(profileRequestCase(null, [])).toBeNull();
  });
});

describe('signInMethods', () => {
  it('reads Google and password from the identities', () => {
    expect(signInMethods({ identities: [{ provider: 'google' }] })).toEqual({ password: false, google: true });
    expect(signInMethods({ identities: [{ provider: 'email' }] })).toEqual({ password: true, google: false });
    expect(signInMethods({ identities: [{ provider: 'google' }, { provider: 'email' }] })).toEqual({ password: true, google: true });
    expect(signInMethods({ identities: [] })).toEqual({ password: true, google: false });
    expect(signInMethods(null)).toEqual({ password: true, google: false });
  });
});

describe('swapLocale', () => {
  it('replaces only the first segment', () => {
    expect(swapLocale('/vi/portal/messages', 'en')).toBe('/en/portal/messages');
    expect(swapLocale('/en/portal', 'vi')).toBe('/vi/portal');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/website && npx vitest run src/lib/portal/profile.test.ts`
Expected: FAIL (cannot resolve `./profile`).

- [ ] **Step 3: Implement**

```ts
// apps/website/src/lib/portal/profile.ts
import { supabase } from '@/lib/supabase';
import type { PortalEb3 } from './types';

export type PortalLanguage = 'vi' | 'en';

export interface PortalProfile {
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  preferred_language: PortalLanguage | null;
}

export type ProfileState = { status: 'loading' } | { status: 'ready'; profile: PortalProfile | null } | { status: 'error' };

export const LOCALE_CHECK_KEY = 'manna.portal.localeChecked';
export const REQUEST_MAX = 500;

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Only the six fields the RPC promises; anything else is dropped. */
export function parseProfile(raw: unknown): PortalProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const lang = r.preferred_language;
  return {
    first_name: str(r.first_name),
    middle_name: str(r.middle_name),
    last_name: str(r.last_name),
    email: str(r.email),
    phone: str(r.phone),
    preferred_language: lang === 'vi' || lang === 'en' ? lang : null,
  };
}

export function fullName(p: PortalProfile): string {
  return [p.first_name, p.middle_name, p.last_name].map((s) => s?.trim()).filter(Boolean).join(' ');
}

/** Mirrors portal_update_my_phone (030): ≤ 30 chars, digits and + ( ) . space -, 7–15 digits. */
export function checkPhone(raw: string): { ok: true; value: string } | { ok: false } {
  const value = raw.trim();
  const digits = value.replace(/[^0-9]/g, '').length;
  if (value.length > 30 || !/^[0-9+(). -]+$/.test(value) || digits < 7 || digits > 15) return { ok: false };
  return { ok: true, value };
}

export async function loadProfile(): Promise<ProfileState> {
  try {
    const res = await supabase.rpc('portal_my_profile');
    if (res.error) {
      console.error('portal_my_profile failed', res.error);
      return { status: 'error' };
    }
    return { status: 'ready', profile: parseProfile(res.data) };
  } catch (error) {
    console.error('portal_my_profile failed', error);
    return { status: 'error' };
  }
}

export async function savePhone(phone: string): Promise<{ ok: true; phone: string } | { ok: false; reason: 'invalid' | 'failed' }> {
  const checked = checkPhone(phone);
  if (!checked.ok) return { ok: false, reason: 'invalid' };
  try {
    const res = await supabase.rpc('portal_update_my_phone', { p_phone: checked.value });
    if (res.error || typeof res.data !== 'string') {
      if (res.error) console.error('portal_update_my_phone failed', res.error);
      return { ok: false, reason: res.error?.code === '22023' ? 'invalid' : 'failed' };
    }
    return { ok: true, phone: res.data };
  } catch (error) {
    console.error('portal_update_my_phone failed', error);
    return { ok: false, reason: 'failed' };
  }
}

export async function saveLanguage(lang: PortalLanguage): Promise<boolean> {
  try {
    const res = await supabase.rpc('portal_set_my_language', { p_lang: lang });
    if (res.error) {
      console.error('portal_set_my_language failed', res.error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('portal_set_my_language failed', error);
    return false;
  }
}

/** Where a name/email change request goes: the picked case unless cancelled, else the newest open one. */
export function profileRequestCase(selected: PortalEb3 | null, list: PortalEb3[]): PortalEb3 | null {
  if (selected && selected.stage !== 'cancelled') return selected;
  return list.find((c) => c.stage !== 'cancelled') ?? null;
}

export function signInMethods(user: { identities?: { provider: string }[] | null } | null): { password: boolean; google: boolean } {
  const providers = (user?.identities ?? []).map((i) => i.provider);
  const google = providers.includes('google');
  return { google, password: providers.includes('email') || !google };
}

/** Same redirect as ForgotPasswordModal: the auth callback, then /<locale>/reset-password. */
export async function sendPasswordReset(email: string, locale: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const redirectTo = `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(`/${locale}/reset-password`)}`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) return { ok: false, message: error.message || '' };
    return { ok: true };
  } catch (error) {
    console.error('resetPasswordForEmail failed', error);
    return { ok: false, message: '' };
  }
}

export function swapLocale(pathname: string, locale: PortalLanguage): string {
  return pathname.replace(/^\/[^/]+/, `/${locale}`);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/website && npx vitest run src/lib/portal/profile.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/profile.ts apps/website/src/lib/portal/profile.test.ts
git commit -m "feat(portal): profile data helpers for slice E"
```

---

### Task 4: `profile-copy.ts` wired into `PORTAL_COPY`

**Files:**
- Create: `apps/website/src/lib/portal/profile-copy.ts`
- Modify: `apps/website/src/lib/portal/copy.ts` (import, `profile: ProfileCopy` in `PortalCopy`, add `'profile'` to both `Omit<…>` lists, spread `profile: PROFILE_COPY.vi/en` in `PORTAL_COPY`)
- Test: `apps/website/src/lib/portal/profile-copy.test.ts`

**Interfaces:**
- Produces: `ProfileCopy` (keys below) and `PROFILE_COPY: Record<'vi' | 'en', ProfileCopy>`; `PORTAL_COPY[locale].profile`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/website/src/lib/portal/profile-copy.test.ts
import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { PROFILE_COPY } from './profile-copy';

describe('PROFILE_COPY', () => {
  it('is wired into PORTAL_COPY for both locales', () => {
    expect(PORTAL_COPY.en.profile).toBe(PROFILE_COPY.en);
    expect(PORTAL_COPY.vi.profile).toBe(PROFILE_COPY.vi);
  });

  it('has the same keys in both locales', () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k])).sort();
    expect(keys(PROFILE_COPY.vi)).toEqual(keys(PROFILE_COPY.en));
  });

  it('does not reuse the portal home title as the nav label', () => {
    expect(PROFILE_COPY.vi.nav).toBe('Thông tin của tôi');
    expect(PROFILE_COPY.vi.nav).not.toBe(PORTAL_COPY.vi.title);
    expect(PROFILE_COPY.en.nav).toBe('My profile');
  });

  it('prefixes change requests so staff know what they are', () => {
    expect(PROFILE_COPY.en.requestBody('name', 'Bao Tran')).toBe('Name change request: Bao Tran');
    expect(PROFILE_COPY.en.requestBody('email', 'b@x.com')).toBe('Email change request: b@x.com');
    expect(PROFILE_COPY.vi.requestBody('name', 'Bao Tran')).toBe('Yêu cầu đổi tên: Bao Tran');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/website && npx vitest run src/lib/portal/profile-copy.test.ts`
Expected: FAIL (cannot resolve `./profile-copy`).

- [ ] **Step 3: Implement**

```ts
// apps/website/src/lib/portal/profile-copy.ts
export interface ProfileCopy {
  nav: string;
  title: string;
  notSetUp: string;
  contactTitle: string;
  nameLabel: string;
  emailLabel: string;
  phoneLabel: string;
  none: string;
  requestChange: string;
  requestLabel: string;
  requestSend: string;
  requestSending: string;
  cancel: string;
  requestSent: string;
  openMessages: string;
  contactManna: string;
  requestEmpty: string;
  requestTooLong: string;
  requestBody: (kind: 'name' | 'email', text: string) => string;
  edit: string;
  save: string;
  saving: string;
  saved: string;
  phoneInvalid: string;
  phoneFailed: string;
  languageTitle: string;
  languageHelp: string;
  languageNames: { vi: string; en: string };
  languageFailed: string;
  securityTitle: string;
  signInEmail: string;
  signInMethod: string;
  methodGoogle: string;
  methodPassword: string;
  sendReset: string;
  sendingReset: string;
  resetSent: string;
  resetFailed: string;
  googleNote: string;
  signOut: string;
}

export const PROFILE_COPY: Record<'vi' | 'en', ProfileCopy> = {
  vi: {
    nav: 'Thông tin của tôi',
    title: 'Thông tin của tôi',
    notSetUp: 'Thông tin của bạn chưa được tạo. Vui lòng liên hệ Manna.',
    contactTitle: 'Thông tin liên lạc',
    nameLabel: 'Họ và tên',
    emailLabel: 'Email',
    phoneLabel: 'Số điện thoại',
    none: 'Chưa có',
    requestChange: 'Yêu cầu sửa',
    requestLabel: 'Cần sửa thành gì?',
    requestSend: 'Gửi yêu cầu',
    requestSending: 'Đang gửi…',
    cancel: 'Hủy',
    requestSent: 'Đã gửi yêu cầu cho Manna.',
    openMessages: 'Xem tin nhắn',
    contactManna: 'Vui lòng liên hệ Manna để cập nhật.',
    requestEmpty: 'Hãy ghi thông tin mới.',
    requestTooLong: 'Tối đa 500 ký tự.',
    requestBody: (kind, text) => `${kind === 'name' ? 'Yêu cầu đổi tên' : 'Yêu cầu đổi email'}: ${text}`,
    edit: 'Sửa',
    save: 'Lưu',
    saving: 'Đang lưu…',
    saved: 'Đã lưu',
    phoneInvalid: 'Số điện thoại chưa đúng. Chỉ dùng số, khoảng trắng và + ( ) - . (7 đến 15 chữ số).',
    phoneFailed: 'Chưa lưu được. Vui lòng thử lại.',
    languageTitle: 'Ngôn ngữ',
    languageHelp: 'Trang khách hàng sẽ mở bằng ngôn ngữ này.',
    languageNames: { vi: 'Tiếng Việt', en: 'English' },
    languageFailed: 'Chưa đổi được ngôn ngữ. Vui lòng thử lại.',
    securityTitle: 'Đăng nhập và bảo mật',
    signInEmail: 'Email đăng nhập',
    signInMethod: 'Cách đăng nhập',
    methodGoogle: 'Google',
    methodPassword: 'Email và mật khẩu',
    sendReset: 'Gửi link đặt lại mật khẩu',
    sendingReset: 'Đang gửi…',
    resetSent: 'Hãy kiểm tra email của bạn.',
    resetFailed: 'Chưa gửi được email. Vui lòng thử lại.',
    googleNote: 'Bạn đăng nhập bằng Google. Mật khẩu được quản lý trong tài khoản Google của bạn.',
    signOut: 'Đăng xuất',
  },
  en: {
    nav: 'My profile',
    title: 'My profile',
    notSetUp: 'Your profile is not set up yet. Please contact Manna.',
    contactTitle: 'Contact details',
    nameLabel: 'Full name',
    emailLabel: 'Email',
    phoneLabel: 'Phone',
    none: 'Not set',
    requestChange: 'Request a change',
    requestLabel: 'What should it be?',
    requestSend: 'Send request',
    requestSending: 'Sending…',
    cancel: 'Cancel',
    requestSent: 'Your request was sent to Manna.',
    openMessages: 'Open messages',
    contactManna: 'Please contact Manna to update this.',
    requestEmpty: 'Write the new value.',
    requestTooLong: '500 characters at most.',
    requestBody: (kind, text) => `${kind === 'name' ? 'Name change request' : 'Email change request'}: ${text}`,
    edit: 'Edit',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved',
    phoneInvalid: 'Enter a valid phone number: digits, spaces and + ( ) - . only, 7 to 15 digits.',
    phoneFailed: "We couldn't save it. Please try again.",
    languageTitle: 'Language',
    languageHelp: 'Your portal opens in this language.',
    languageNames: { vi: 'Tiếng Việt', en: 'English' },
    languageFailed: "We couldn't change the language. Please try again.",
    securityTitle: 'Sign-in & security',
    signInEmail: 'Sign-in email',
    signInMethod: 'Sign-in method',
    methodGoogle: 'Google',
    methodPassword: 'Email and password',
    sendReset: 'Send me a password reset link',
    sendingReset: 'Sending…',
    resetSent: 'Check your email.',
    resetFailed: "We couldn't send the email. Please try again.",
    googleNote: 'You sign in with Google. Manage your password in your Google account.',
    signOut: 'Sign out',
  },
};
```

In `copy.ts`:

```ts
import { PROFILE_COPY, type ProfileCopy } from './profile-copy';
// in interface PortalCopy, after messages:
  profile: ProfileCopy;
// both base objects:
const vi: Omit<PortalCopy, 'eb3Portal' | 'documents' | 'family' | 'messages' | 'profile'> = { … };
const en: Omit<PortalCopy, 'eb3Portal' | 'documents' | 'family' | 'messages' | 'profile'> = { … };
// PORTAL_COPY:
  vi: { ...vi, eb3Portal: EB3_PORTAL_COPY.vi, documents: DOCUMENTS_COPY.vi, family: FAMILY_COPY.vi, messages: MESSAGES_COPY.vi, profile: PROFILE_COPY.vi },
  en: { ...en, eb3Portal: EB3_PORTAL_COPY.en, documents: DOCUMENTS_COPY.en, family: FAMILY_COPY.en, messages: MESSAGES_COPY.en, profile: PROFILE_COPY.en },
```

- [ ] **Step 4: Run tests**

Run: `cd apps/website && npx vitest run src/lib/portal/profile-copy.test.ts src/lib/portal/copy.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/profile-copy.ts apps/website/src/lib/portal/profile-copy.test.ts apps/website/src/lib/portal/copy.ts
git commit -m "feat(portal): profile page copy in Vietnamese and English"
```

---

### Task 5: Provider profile state and the once-per-session locale redirect

**Files:**
- Modify: `apps/website/src/components/portal/PortalDataProvider.tsx`
- Create: `apps/website/src/components/portal/PortalLocaleSync.tsx`
- Modify: `apps/website/src/app/[locale]/portal/(main)/layout.tsx` (render `<PortalLocaleSync />` inside the provider, before `PortalShell`)
- Modify (test contexts only, add the two new fields): `apps/website/src/components/portal/PortalShell.test.tsx`, `apps/website/src/app/[locale]/portal/(main)/page.test.tsx`, `apps/website/src/app/[locale]/portal/(main)/messages/page.test.tsx`, `apps/website/src/app/[locale]/portal/(main)/family/page.test.tsx`, and any other file `grep -rl "reloadUnread" apps/website/src` lists that builds a `PortalContextValue`
- Test: `apps/website/src/components/portal/PortalDataProvider.test.tsx` (extend), `apps/website/src/components/portal/PortalLocaleSync.test.tsx`

**Interfaces:**
- Consumes: Task 3 `loadProfile`, `ProfileState`, `LOCALE_CHECK_KEY`, `swapLocale`.
- Produces: `PortalContextValue.profile: ProfileState`, `PortalContextValue.reloadProfile: () => void`; provider prop `profileLoader?: () => Promise<ProfileState>` (default `loadProfile`); `PortalLocaleSync(): null`.

- [ ] **Step 1: Write the failing tests**

In `PortalDataProvider.test.tsx`: add `profileLoader` to `mount` (default `noProfile`) so no test reaches the real Supabase client, show `profile` in `Probe`, and add the tests below.

```tsx
// additions to apps/website/src/components/portal/PortalDataProvider.test.tsx
import type { ProfileState } from '@/lib/portal/profile';

const noProfile = async (): Promise<ProfileState> => ({ status: 'ready', profile: null });
// mount gets a 5th parameter and passes it on:
//   profileLoader: () => Promise<ProfileState> = noProfile,
//   … profileLoader={profileLoader}
// Probe adds:
//   const { profile, reloadProfile } = usePortalData();
//   <p data-testid="profile">{profile.status === 'ready' ? profile.profile?.phone ?? 'null' : profile.status}</p>
//   <button onClick={reloadProfile}>reload profile</button>

  it('loads the profile for every signed-in user, even without an EB-3 case', async () => {
    const profileLoader = vi.fn(async (): Promise<ProfileState> => ({
      status: 'ready',
      profile: { first_name: 'Bao', middle_name: null, last_name: 'Tran', email: null, phone: '5551234', preferred_language: null },
    }));
    mount(async () => ready([]), noDocs, noFamily, noUnread, profileLoader);
    await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('5551234'));
    expect(profileLoader).toHaveBeenCalledTimes(1);
  });

  it('keeps the shown profile while reloading and after a failed reload', async () => {
    const profileLoader = vi.fn<() => Promise<ProfileState>>()
      .mockResolvedValueOnce({ status: 'ready', profile: { first_name: null, middle_name: null, last_name: null, email: null, phone: '111 1111', preferred_language: null } })
      .mockResolvedValueOnce({ status: 'error' });
    mount(async () => ready([]), noDocs, noFamily, noUnread, profileLoader);
    await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('111 1111'));
    fireEvent.click(screen.getByText('reload profile'));
    await waitFor(() => expect(profileLoader).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('profile').textContent).toBe('111 1111');
  });
```

```tsx
// apps/website/src/components/portal/PortalLocaleSync.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { PortalLocaleSync } from './PortalLocaleSync';
import { LOCALE_CHECK_KEY, type ProfileState } from '@/lib/portal/profile';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
let profile: ProfileState = { status: 'loading' };
let locale = 'vi';
let path = '/vi/portal/messages';
const replace = vi.fn();
vi.mock('./PortalDataProvider', () => ({ usePortalData: () => ({ profile }) }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ locale }),
  usePathname: () => path,
  useRouter: () => ({ replace }),
}));

const withLang = (preferred_language: 'vi' | 'en' | null): ProfileState => ({
  status: 'ready',
  profile: { first_name: null, middle_name: null, last_name: null, email: null, phone: null, preferred_language },
});

beforeEach(() => {
  sessionStorage.clear();
  replace.mockReset();
  locale = 'vi';
  path = '/vi/portal/messages';
  window.history.replaceState(null, '', '/vi/portal/messages?case=e2');
});
afterEach(cleanup);

describe('PortalLocaleSync', () => {
  it('waits for the profile', () => {
    profile = { status: 'loading' };
    render(<PortalLocaleSync />);
    expect(replace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(LOCALE_CHECK_KEY)).toBeNull();
  });

  it('opens the portal in the saved language once, keeping the query', () => {
    profile = withLang('en');
    render(<PortalLocaleSync />);
    expect(replace).toHaveBeenCalledWith('/en/portal/messages?case=e2');
    expect(sessionStorage.getItem(LOCALE_CHECK_KEY)).toBe('1');
  });

  it('does not redirect again in the same session', () => {
    sessionStorage.setItem(LOCALE_CHECK_KEY, '1');
    profile = withLang('en');
    render(<PortalLocaleSync />);
    expect(replace).not.toHaveBeenCalled();
  });

  it('does nothing when the language matches or was never chosen, but marks the check done', () => {
    profile = withLang('vi');
    render(<PortalLocaleSync />);
    cleanup();
    sessionStorage.clear();
    profile = withLang(null);
    render(<PortalLocaleSync />);
    expect(replace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(LOCALE_CHECK_KEY)).toBe('1');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/website && npx vitest run src/components/portal/PortalDataProvider.test.tsx src/components/portal/PortalLocaleSync.test.tsx`
Expected: FAIL (`profile` missing; `./PortalLocaleSync` not found).

- [ ] **Step 3: Implement**

`PortalDataProvider.tsx` changes:

```tsx
import { loadProfile, type ProfileState } from '@/lib/portal/profile';
// interface PortalContextValue, after reloadUnread:
  profile: ProfileState;
  reloadProfile: () => void;
// props: add `profileLoader = loadProfile,` and type `profileLoader?: () => Promise<ProfileState>;`
// state:
  const [profile, setProfile] = useState<ProfileState>({ status: 'loading' });
  const [profileAttempt, setProfileAttempt] = useState(0);
// effect (every signed-in user, not only EB-3):
  useEffect(() => {
    if (!user) return;
    let alive = true;
    profileLoader().then((next) => {
      if (alive) setProfile((prev) => (next.status === 'error' && prev.status === 'ready' ? prev : next));
    });
    return () => {
      alive = false;
    };
  }, [user, profileLoader, profileAttempt]);

  const reloadProfile = useCallback(() => {
    setProfile((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    setProfileAttempt((n) => n + 1);
  }, []);
// add `profile, reloadProfile` to the value object and to the useMemo deps.
```

```tsx
// apps/website/src/components/portal/PortalLocaleSync.tsx
'use client';

import { useEffect } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { usePortalData } from './PortalDataProvider';
import { LOCALE_CHECK_KEY, swapLocale } from '@/lib/portal/profile';

/** Opens the portal in the client's saved language, at most once per browser session. */
export function PortalLocaleSync() {
  const { profile } = usePortalData();
  const params = useParams<{ locale: string }>();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (profile.status !== 'ready') return;
    try {
      if (sessionStorage.getItem(LOCALE_CHECK_KEY) === '1') return;
      sessionStorage.setItem(LOCALE_CHECK_KEY, '1');
    } catch {
      return; // storage blocked: never redirect rather than redirect on every page
    }
    const want = profile.profile?.preferred_language;
    if (want && want !== params.locale) router.replace(swapLocale(pathname, want) + window.location.search);
  }, [profile, params.locale, pathname, router]);

  return null;
}
```

Layout:

```tsx
import { PortalLocaleSync } from "@/components/portal/PortalLocaleSync";
// …
    <PortalDataProvider>
      <PortalLocaleSync />
      <PortalShell>{children}</PortalShell>
    </PortalDataProvider>
```

Every test helper that builds a full `PortalContextValue` gets `profile: { status: 'loading' }, reloadProfile: () => {},` added before `...over`.

- [ ] **Step 4: Run tests and types**

Run: `cd apps/website && npx vitest run src/components/portal "src/app/[locale]/portal" && npx tsc --noEmit`
Expected: PASS; tsc clean.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/PortalDataProvider.tsx apps/website/src/components/portal/PortalDataProvider.test.tsx apps/website/src/components/portal/PortalLocaleSync.tsx apps/website/src/components/portal/PortalLocaleSync.test.tsx "apps/website/src/app/[locale]/portal/(main)/layout.tsx" apps/website/src/components/portal/PortalShell.test.tsx "apps/website/src/app/[locale]/portal/(main)/page.test.tsx" "apps/website/src/app/[locale]/portal/(main)/messages/page.test.tsx" "apps/website/src/app/[locale]/portal/(main)/family/page.test.tsx"
git commit -m "feat(portal): load the client profile and open the portal in the saved language"
```

(Add any other test file you had to touch.)

---

### Task 6: Contact card (name/email requests, phone edit)

**Files:**
- Create: `apps/website/src/components/portal/profile/ContactCard.tsx`
- Test: `apps/website/src/components/portal/profile/ContactCard.test.tsx`

**Interfaces:**
- Consumes: Task 3 `PortalProfile`, `fullName`, `checkPhone`, `savePhone`, `REQUEST_MAX`; Task 4 `ProfileCopy`; `sendMessage` from `@/lib/portal/messages`; `MessagesCopy['errors']` from `@/lib/portal/messages-copy`; `PortalEb3`.
- Produces: `ContactCard({ profile, target, locale, text, sendErrors, onSaved }: { profile: PortalProfile; target: PortalEb3 | null; locale: 'vi' | 'en'; text: ProfileCopy; sendErrors: MessagesCopy['errors']; onSaved: () => void })`.

- [ ] **Step 1: Write the failing test**

```tsx
// apps/website/src/components/portal/profile/ContactCard.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ContactCard } from './ContactCard';
import { PROFILE_COPY } from '@/lib/portal/profile-copy';
import { MESSAGES_COPY } from '@/lib/portal/messages-copy';
import { eb3Case } from '@/lib/portal/test-fixtures';
import type { PortalProfile } from '@/lib/portal/profile';

const sendMessage = vi.fn();
const savePhone = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/messages', async (orig) => ({ ...(await orig<typeof import('@/lib/portal/messages')>()), sendMessage: (...a: unknown[]) => sendMessage(...a) }));
vi.mock('@/lib/portal/profile', async (orig) => ({ ...(await orig<typeof import('@/lib/portal/profile')>()), savePhone: (...a: unknown[]) => savePhone(...a) }));

const text = PROFILE_COPY.en;
const profile: PortalProfile = { first_name: 'Bao', middle_name: null, last_name: 'Tran', email: 'b@x.com', phone: '713 555 1234', preferred_language: null };
const view = (over: Partial<Parameters<typeof ContactCard>[0]> = {}) =>
  render(<ContactCard profile={profile} target={eb3Case({ id: 'e1', stage: 'contract' })} locale="en" text={text} sendErrors={MESSAGES_COPY.en.errors} onSaved={() => {}} {...over} />);

beforeEach(() => {
  sendMessage.mockReset();
  savePhone.mockReset();
});
afterEach(cleanup);

const openRequest = (index: number) => fireEvent.click(screen.getAllByRole('button', { name: 'Request a change' })[index]);

describe('ContactCard', () => {
  it('shows name, email and phone read-only at first', () => {
    view();
    expect(screen.getByText('Bao Tran')).toBeTruthy();
    expect(screen.getByText('b@x.com')).toBeTruthy();
    expect(screen.getByText('713 555 1234')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('sends a name change request to the target case once, then links to messages', async () => {
    let resolve: (v: unknown) => void = () => {};
    sendMessage.mockReturnValue(new Promise((r) => { resolve = r; }));
    view();
    openRequest(0);
    fireEvent.change(screen.getByLabelText('What should it be?'), { target: { value: '  Bao Van Tran ' } });
    const send = screen.getByRole('button', { name: 'Send request' });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith('e1', 'Name change request: Bao Van Tran');
    await act(async () => resolve({ ok: true, id: 'm1' }));
    expect(await screen.findByText('Your request was sent to Manna.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open messages' }).getAttribute('href')).toBe('/en/portal/messages');
  });

  it('sends an email change request with the email prefix', async () => {
    sendMessage.mockResolvedValue({ ok: true, id: 'm1' });
    view();
    openRequest(1);
    fireEvent.change(screen.getByLabelText('What should it be?'), { target: { value: 'new@x.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(sendMessage).toHaveBeenCalledWith('e1', 'Email change request: new@x.com'));
  });

  it('keeps the typed text and shows the send error', async () => {
    sendMessage.mockResolvedValue({ ok: false, reason: 'rate' });
    view();
    openRequest(0);
    const box = screen.getByLabelText('What should it be?') as HTMLInputElement;
    fireEvent.change(box, { target: { value: 'Bao Van Tran' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect((await screen.findByRole('alert')).textContent).toBe(MESSAGES_COPY.en.errors.rate);
    expect(box.value).toBe('Bao Van Tran');
  });

  it('refuses an empty or too long request without sending', () => {
    view();
    openRequest(0);
    fireEvent.submit(screen.getByLabelText('What should it be?').closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe(text.requestEmpty);
    fireEvent.change(screen.getByLabelText('What should it be?'), { target: { value: 'a'.repeat(501) } });
    fireEvent.submit(screen.getByLabelText('What should it be?').closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe(text.requestTooLong);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('asks to contact Manna when there is no open case', () => {
    view({ target: null });
    expect(screen.queryByRole('button', { name: 'Request a change' })).toBeNull();
    expect(screen.getAllByText('Please contact Manna to update this.')).toHaveLength(2);
  });

  it('edits the phone: save once, show the stored value and Saved', async () => {
    const onSaved = vi.fn();
    let resolve: (v: unknown) => void = () => {};
    savePhone.mockReturnValue(new Promise((r) => { resolve = r; }));
    view({ onSaved });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const box = screen.getByLabelText('Phone') as HTMLInputElement;
    expect(box.value).toBe('713 555 1234');
    fireEvent.change(box, { target: { value: ' (832) 555-0000 ' } });
    const save = screen.getByRole('button', { name: 'Save' });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(savePhone).toHaveBeenCalledTimes(1);
    expect(savePhone).toHaveBeenCalledWith('(832) 555-0000');
    await act(async () => resolve({ ok: true, phone: '(832) 555-0000' }));
    expect(await screen.findByText('(832) 555-0000')).toBeTruthy();
    expect(screen.getByText('Saved')).toBeTruthy();
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('refuses a bad phone locally and shows the server failure', async () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '713-CALL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toBe(text.phoneInvalid);
    expect(savePhone).not.toHaveBeenCalled();
    savePhone.mockResolvedValue({ ok: false, reason: 'failed' });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '713 555 9999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.phoneFailed);
  });

  it('cancel restores the read-only phone', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('713 555 1234')).toBeTruthy();
    expect(screen.queryByLabelText('Phone')).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/website && npx vitest run src/components/portal/profile/ContactCard.test.tsx`
Expected: FAIL (cannot resolve `./ContactCard`).

- [ ] **Step 3: Implement**

```tsx
// apps/website/src/components/portal/profile/ContactCard.tsx
'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import type { ProfileCopy } from '@/lib/portal/profile-copy';
import type { MessagesCopy } from '@/lib/portal/messages-copy';
import { sendMessage } from '@/lib/portal/messages';
import { REQUEST_MAX, checkPhone, fullName, savePhone, type PortalProfile } from '@/lib/portal/profile';
import type { PortalEb3 } from '@/lib/portal/types';

const BUTTON = 'w-full rounded-lg px-4 py-2 text-sm font-semibold sm:w-auto disabled:opacity-50';

function RequestChange({ kind, target, locale, text, sendErrors }: {
  kind: 'name' | 'email'; target: PortalEb3 | null; locale: 'vi' | 'en'; text: ProfileCopy; sendErrors: MessagesCopy['errors'];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const sending = useRef(false);
  const inputId = `profile-request-${kind}`;

  if (!target) return <p className="mt-1 text-xs text-muted-foreground">{text.contactManna}</p>;
  if (sent) {
    return (
      <p role="status" className="mt-2 text-sm text-emerald-700">
        {text.requestSent}{' '}
        <Link href={`/${locale}/portal/messages`} className="font-semibold text-primary underline">{text.openMessages}</Link>
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-1 text-sm font-semibold text-primary">
        {text.requestChange}
      </button>
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || !target) return;
    const value = draft.trim();
    if (value === '') return setError(text.requestEmpty);
    if ([...value].length > REQUEST_MAX) return setError(text.requestTooLong);
    sending.current = true;
    setBusy(true);
    setError(null);
    const res = await sendMessage(target.id, text.requestBody(kind, value));
    sending.current = false;
    setBusy(false);
    if (!res.ok) return setError(sendErrors[res.reason]);
    setSent(true);
  }

  return (
    <form onSubmit={submit} className="mt-2 space-y-2">
      <label htmlFor={inputId} className="block text-xs font-medium text-muted-foreground">{text.requestLabel}</label>
      <input
        id={inputId}
        value={draft}
        onChange={(e) => { setDraft(e.target.value); setError(null); }}
        className="w-full rounded-lg border border-border px-3 py-2 text-sm text-charcoal"
      />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={busy} className={`${BUTTON} bg-primary text-white`}>{busy ? text.requestSending : text.requestSend}</button>
        <button type="button" onClick={() => { setOpen(false); setError(null); }} className={`${BUTTON} border border-border text-charcoal`}>{text.cancel}</button>
      </div>
    </form>
  );
}

export function ContactCard({ profile, target, locale, text, sendErrors, onSaved }: {
  profile: PortalProfile; target: PortalEb3 | null; locale: 'vi' | 'en'; text: ProfileCopy; sendErrors: MessagesCopy['errors']; onSaved: () => void;
}) {
  const [phone, setPhone] = useState(profile.phone);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const saving = useRef(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const checked = checkPhone(draft);
    if (!checked.ok) return setError(text.phoneInvalid);
    saving.current = true;
    setBusy(true);
    setError(null);
    const res = await savePhone(checked.value);
    saving.current = false;
    setBusy(false);
    if (!res.ok) return setError(res.reason === 'invalid' ? text.phoneInvalid : text.phoneFailed);
    setPhone(res.phone);
    setEditing(false);
    setSaved(true);
    onSaved();
  }

  return (
    <section className="rounded-2xl border border-border bg-white p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.contactTitle}</h2>
      <dl className="mt-4 space-y-4">
        <div>
          <dt className="text-xs font-medium text-muted-foreground">{text.nameLabel}</dt>
          <dd className="text-sm text-charcoal">{fullName(profile) || text.none}</dd>
          <RequestChange kind="name" target={target} locale={locale} text={text} sendErrors={sendErrors} />
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">{text.emailLabel}</dt>
          <dd className="break-all text-sm text-charcoal">{profile.email || text.none}</dd>
          <RequestChange kind="email" target={target} locale={locale} text={text} sendErrors={sendErrors} />
        </div>
        <div>
          {editing ? (
            <form onSubmit={save} className="space-y-2">
              <label htmlFor="profile-phone" className="block text-xs font-medium text-muted-foreground">{text.phoneLabel}</label>
              <input
                id="profile-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={30}
                value={draft}
                onChange={(e) => { setDraft(e.target.value); setError(null); }}
                className="w-full rounded-lg border border-border px-3 py-2 text-sm text-charcoal"
              />
              {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
              <div className="flex flex-col gap-2 sm:flex-row">
                <button type="submit" disabled={busy} className={`${BUTTON} bg-primary text-white`}>{busy ? text.saving : text.save}</button>
                <button type="button" onClick={() => { setEditing(false); setError(null); }} className={`${BUTTON} border border-border text-charcoal`}>{text.cancel}</button>
              </div>
            </form>
          ) : (
            <>
              <dt className="text-xs font-medium text-muted-foreground">{text.phoneLabel}</dt>
              <dd className="text-sm text-charcoal">
                {phone || text.none}
                {saved && <span role="status" className="ml-2 text-xs font-semibold text-emerald-700">{text.saved}</span>}
              </dd>
              <button
                type="button"
                onClick={() => { setDraft(phone ?? ''); setSaved(false); setEditing(true); }}
                className="mt-1 text-sm font-semibold text-primary"
              >
                {text.edit}
              </button>
            </>
          )}
        </div>
      </dl>
    </section>
  );
}
```

Note: `maxLength={30}` stops typing past 30; the over-30 rule is still enforced by `checkPhone` (pasted text can be trimmed to ≤ 30 only after spaces are removed).

- [ ] **Step 4: Run tests and lint**

Run: `cd apps/website && npx vitest run src/components/portal/profile/ContactCard.test.tsx && npx eslint src/components/portal/profile`
Expected: PASS; 0 lint errors.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/profile/ContactCard.tsx apps/website/src/components/portal/profile/ContactCard.test.tsx
git commit -m "feat(portal): contact card with change requests and phone edit"
```

---

### Task 7: Language and Security cards

**Files:**
- Create: `apps/website/src/components/portal/profile/LanguageCard.tsx`, `apps/website/src/components/portal/profile/SecurityCard.tsx`
- Test: `apps/website/src/components/portal/profile/LanguageCard.test.tsx`, `apps/website/src/components/portal/profile/SecurityCard.test.tsx`

**Interfaces:**
- Consumes: Task 3 `saveLanguage`, `swapLocale`, `sendPasswordReset`, `PortalLanguage`; Task 4 `ProfileCopy`.
- Produces:
  - `LanguageCard({ current, text, onSaved }: { current: 'vi' | 'en' | null; text: ProfileCopy; onSaved: () => void })` — uses `useRouter`, `usePathname` itself.
  - `SecurityCard({ email, methods, locale, text, onSignOut }: { email: string | null; methods: { password: boolean; google: boolean }; locale: 'vi' | 'en'; text: ProfileCopy; onSignOut: () => Promise<void> | void })`.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/website/src/components/portal/profile/LanguageCard.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LanguageCard } from './LanguageCard';
import { PROFILE_COPY } from '@/lib/portal/profile-copy';

const saveLanguage = vi.fn();
const push = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/profile', async (orig) => ({ ...(await orig<typeof import('@/lib/portal/profile')>()), saveLanguage: (...a: unknown[]) => saveLanguage(...a) }));
vi.mock('next/navigation', () => ({ usePathname: () => '/vi/portal/profile', useRouter: () => ({ push }) }));

const text = PROFILE_COPY.en;
beforeEach(() => {
  saveLanguage.mockReset();
  push.mockReset();
});
afterEach(cleanup);

describe('LanguageCard', () => {
  it('marks the saved language, none when never chosen', () => {
    render(<LanguageCard current="vi" text={text} onSaved={() => {}} />);
    expect(screen.getByRole('button', { name: 'Tiếng Việt' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('false');
    cleanup();
    render(<LanguageCard current={null} text={text} onSaved={() => {}} />);
    expect(screen.getByRole('button', { name: 'Tiếng Việt' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('saves, then opens the same page in the new language', async () => {
    const onSaved = vi.fn();
    saveLanguage.mockResolvedValue(true);
    render(<LanguageCard current="vi" text={text} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/en/portal/profile'));
    expect(saveLanguage).toHaveBeenCalledWith('en');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('shows an error and stays when saving fails', async () => {
    saveLanguage.mockResolvedValue(false);
    render(<LanguageCard current="vi" text={text} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.languageFailed);
    expect(push).not.toHaveBeenCalled();
  });

  it('saves the current locale when the stored choice is empty', async () => {
    saveLanguage.mockResolvedValue(true);
    render(<LanguageCard current={null} text={text} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếng Việt' }));
    await waitFor(() => expect(saveLanguage).toHaveBeenCalledWith('vi'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/vi/portal/profile'));
  });
});
```

```tsx
// apps/website/src/components/portal/profile/SecurityCard.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SecurityCard } from './SecurityCard';
import { PROFILE_COPY } from '@/lib/portal/profile-copy';

const sendPasswordReset = vi.fn();
const push = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/profile', async (orig) => ({ ...(await orig<typeof import('@/lib/portal/profile')>()), sendPasswordReset: (...a: unknown[]) => sendPasswordReset(...a) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const text = PROFILE_COPY.en;
const view = (methods: { password: boolean; google: boolean }, onSignOut = vi.fn()) =>
  render(<SecurityCard email="b@x.com" methods={methods} locale="en" text={text} onSignOut={onSignOut} />);

beforeEach(() => {
  sendPasswordReset.mockReset();
  push.mockReset();
});
afterEach(cleanup);

describe('SecurityCard', () => {
  it('shows the sign-in email and the password method with a reset button', () => {
    view({ password: true, google: false });
    expect(screen.getByText('b@x.com')).toBeTruthy();
    expect(screen.getByText('Email and password')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send me a password reset link' })).toBeTruthy();
    expect(screen.queryByText(text.googleNote)).toBeNull();
  });

  it('Google-only accounts get the note, not the button', () => {
    view({ password: false, google: true });
    expect(screen.getByText('Google')).toBeTruthy();
    expect(screen.getByText(text.googleNote)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send me a password reset link' })).toBeNull();
  });

  it('accounts with both show both methods and the button', () => {
    view({ password: true, google: true });
    expect(screen.getByText('Google, Email and password')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send me a password reset link' })).toBeTruthy();
  });

  it('sends the reset link once and confirms', async () => {
    let resolve: (v: unknown) => void = () => {};
    sendPasswordReset.mockReturnValue(new Promise((r) => { resolve = r; }));
    view({ password: true, google: false });
    const button = screen.getByRole('button', { name: 'Send me a password reset link' });
    fireEvent.click(button);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
    expect(sendPasswordReset).toHaveBeenCalledTimes(1);
    expect(sendPasswordReset).toHaveBeenCalledWith('b@x.com', 'en');
    await act(async () => resolve({ ok: true }));
    expect(await screen.findByText('Check your email.')).toBeTruthy();
  });

  it('shows the error from the reset call, or a readable fallback', async () => {
    sendPasswordReset.mockResolvedValueOnce({ ok: false, message: 'Too many requests' });
    view({ password: true, google: false });
    fireEvent.click(screen.getByRole('button', { name: 'Send me a password reset link' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Too many requests');
    sendPasswordReset.mockResolvedValueOnce({ ok: false, message: '' });
    fireEvent.click(screen.getByRole('button', { name: 'Send me a password reset link' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(text.resetFailed));
  });

  it('signs out and goes to the login page', async () => {
    const onSignOut = vi.fn(async () => {});
    view({ password: true, google: false }, onSignOut);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/en/login'));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/website && npx vitest run src/components/portal/profile/LanguageCard.test.tsx src/components/portal/profile/SecurityCard.test.tsx`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

```tsx
// apps/website/src/components/portal/profile/LanguageCard.tsx
'use client';

import { useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { ProfileCopy } from '@/lib/portal/profile-copy';
import { saveLanguage, swapLocale, type PortalLanguage } from '@/lib/portal/profile';

const LANGS: PortalLanguage[] = ['vi', 'en'];

export function LanguageCard({ current, text, onSaved }: { current: PortalLanguage | null; text: ProfileCopy; onSaved: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  async function choose(lang: PortalLanguage) {
    if (saving.current || lang === current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    const ok = await saveLanguage(lang);
    saving.current = false;
    setBusy(false);
    if (!ok) return setError(text.languageFailed);
    onSaved();
    router.push(swapLocale(pathname, lang));
  }

  return (
    <section className="rounded-2xl border border-border bg-white p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.languageTitle}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{text.languageHelp}</p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {LANGS.map((lang) => (
          <button
            key={lang}
            type="button"
            aria-pressed={current === lang}
            disabled={busy}
            onClick={() => choose(lang)}
            className={`w-full rounded-lg border px-4 py-2 text-sm font-semibold sm:w-auto disabled:opacity-50 ${current === lang ? 'border-primary bg-primary text-white' : 'border-border text-charcoal'}`}
          >
            {text.languageNames[lang]}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
```

```tsx
// apps/website/src/components/portal/profile/SecurityCard.tsx
'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ProfileCopy } from '@/lib/portal/profile-copy';
import { sendPasswordReset } from '@/lib/portal/profile';

const BUTTON = 'w-full rounded-lg px-4 py-2 text-sm font-semibold sm:w-auto disabled:opacity-50';

export function SecurityCard({ email, methods, locale, text, onSignOut }: {
  email: string | null; methods: { password: boolean; google: boolean }; locale: 'vi' | 'en'; text: ProfileCopy; onSignOut: () => Promise<void> | void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const methodLabel = [methods.google && text.methodGoogle, methods.password && text.methodPassword].filter(Boolean).join(', ');

  async function reset() {
    if (sending.current || !email) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const res = await sendPasswordReset(email, locale);
    sending.current = false;
    setBusy(false);
    if (!res.ok) return setError(res.message || text.resetFailed);
    setSent(true);
  }

  async function signOut() {
    await onSignOut();
    router.push(`/${locale}/login`);
  }

  return (
    <section className="rounded-2xl border border-border bg-white p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.securityTitle}</h2>
      <dl className="mt-4 space-y-4">
        <div>
          <dt className="text-xs font-medium text-muted-foreground">{text.signInEmail}</dt>
          <dd className="break-all text-sm text-charcoal">{email}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">{text.signInMethod}</dt>
          <dd className="text-sm text-charcoal">{methodLabel}</dd>
        </div>
      </dl>
      {methods.password && email ? (
        <div className="mt-4">
          <button type="button" onClick={reset} disabled={busy} className={`${BUTTON} border border-border text-charcoal`}>
            {busy ? text.sendingReset : text.sendReset}
          </button>
          {sent && <p role="status" className="mt-2 text-sm text-emerald-700">{text.resetSent}</p>}
          {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">{text.googleNote}</p>
      )}
      <button type="button" onClick={signOut} className={`${BUTTON} mt-6 bg-charcoal text-white`}>{text.signOut}</button>
    </section>
  );
}
```

- [ ] **Step 4: Run tests and lint**

Run: `cd apps/website && npx vitest run src/components/portal/profile && npx eslint src/components/portal/profile`
Expected: PASS; 0 lint errors.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/profile/LanguageCard.tsx apps/website/src/components/portal/profile/LanguageCard.test.tsx apps/website/src/components/portal/profile/SecurityCard.tsx apps/website/src/components/portal/profile/SecurityCard.test.tsx
git commit -m "feat(portal): language and sign-in security cards"
```

---

### Task 8: Profile page, nav item, home link

**Files:**
- Create: `apps/website/src/app/[locale]/portal/(main)/profile/page.tsx`
- Modify: `apps/website/src/components/portal/PortalShell.tsx` (seventh item after Messages)
- Modify: `apps/website/src/components/portal/PortalView.tsx` (link under the hello line, for clients without the EB-3 nav)
- Test: `apps/website/src/app/[locale]/portal/(main)/profile/page.test.tsx`, `apps/website/src/components/portal/PortalShell.test.tsx` (one new test)

**Interfaces:**
- Consumes: Task 5 `profile`, `reloadProfile` from `usePortalData()`; Task 3 `profileRequestCase`, `signInMethods`; Tasks 6–7 cards; `useAuth()` from `@/components/providers/AuthProvider` (`user`, `signOut`); `PortalSpinner`.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/website/src/app/[locale]/portal/(main)/profile/page.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ProfilePage from './page';
import type { PortalContextValue } from '@/components/portal/PortalDataProvider';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL } from '@/lib/portal/types';
import type { ProfileState } from '@/lib/portal/profile';

let ctx: PortalContextValue;
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('@/components/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { email: 'b@x.com', identities: [{ provider: 'google' }] }, signOut: vi.fn() }),
}));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }), usePathname: () => '/en/portal/profile', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

afterEach(cleanup);

const context = (profile: ProfileState, over: Partial<PortalContextValue> = {}): PortalContextValue => {
  const eb3List = [eb3Case({ id: 'e1', stage: 'contract' })];
  return { state: { status: 'ready', data: { ...EMPTY_PORTAL, eb3: eb3List }, notice: null }, retry: () => {}, eb3List, selected: eb3List[0], selectCase: () => {}, documents: { status: 'idle' }, selectedDocuments: null, reloadDocuments: () => {}, family: { status: 'idle' }, selectedFamily: null, reloadFamily: () => {}, unread: {}, reloadUnread: () => {}, profile, reloadProfile: () => {}, ...over };
};
const row = { first_name: 'Bao', middle_name: null, last_name: 'Tran', email: 'b@x.com', phone: null, preferred_language: 'en' as const };

describe('ProfilePage', () => {
  it('shows the three cards for a client', () => {
    ctx = context({ status: 'ready', profile: row });
    render(<ProfilePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'My profile' })).toBeTruthy();
    expect(screen.getByText('Contact details')).toBeTruthy();
    expect(screen.getByText('Language')).toBeTruthy();
    expect(screen.getByText('Sign-in & security')).toBeTruthy();
    expect(screen.getByText('You sign in with Google. Manage your password in your Google account.')).toBeTruthy();
  });

  it('says the profile is not set up when there is no client record, but keeps sign-in & security', () => {
    ctx = context({ status: 'ready', profile: null });
    render(<ProfilePage />);
    expect(screen.getByText('Your profile is not set up yet. Please contact Manna.')).toBeTruthy();
    expect(screen.queryByText('Contact details')).toBeNull();
    expect(screen.getByText('Sign-in & security')).toBeTruthy();
  });

  it('retries after a load error', () => {
    const reloadProfile = vi.fn();
    ctx = context({ status: 'error' }, { reloadProfile });
    render(<ProfilePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reloadProfile).toHaveBeenCalledTimes(1);
  });

  it('shows a spinner while loading', () => {
    ctx = context({ status: 'loading' });
    render(<ProfilePage />);
    expect(screen.queryByText('Contact details')).toBeNull();
  });
});
```

New test in `PortalShell.test.tsx`:

```tsx
  it('has a My profile item after Messages', () => {
    ctx = context(['e1']);
    path = '/en/portal/profile';
    render(<PortalShell><p>page</p></PortalShell>);
    const links = screen.getAllByRole('link').map((a) => a.textContent);
    expect(links.indexOf('My profile')).toBeGreaterThan(links.findIndex((t) => t?.startsWith('Messages')));
    expect(screen.getByRole('link', { name: 'My profile' }).getAttribute('href')).toBe('/en/portal/profile');
    expect(screen.getByRole('link', { name: 'My profile' }).getAttribute('aria-current')).toBe('page');
  });
```

(Before writing this test, read how `PortalShell` marks the active link; if it is not `aria-current="page"`, assert the same marker the existing tests use for the active item.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/website && npx vitest run "src/app/[locale]/portal/(main)/profile" src/components/portal/PortalShell.test.tsx`
Expected: FAIL (page missing; no My profile link).

- [ ] **Step 3: Implement**

```tsx
// apps/website/src/app/[locale]/portal/(main)/profile/page.tsx
"use client";

import { useParams } from "next/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { ContactCard } from "@/components/portal/profile/ContactCard";
import { LanguageCard } from "@/components/portal/profile/LanguageCard";
import { SecurityCard } from "@/components/portal/profile/SecurityCard";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";
import { profileRequestCase, signInMethods } from "@/lib/portal/profile";

export default function ProfilePage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const text = copy.profile;
  const { state, profile, reloadProfile, selected, eb3List } = usePortalData();
  const { user, signOut } = useAuth();

  if (profile.status === "loading" || state.status === "loading") return <PortalSpinner />;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold text-charcoal">{text.title}</h1>
      {profile.status === "error" ? (
        <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
          {copy.loadError}{" "}
          <button type="button" onClick={reloadProfile} className="font-semibold underline">{copy.retry}</button>
        </div>
      ) : profile.profile === null ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">{text.notSetUp}</p>
      ) : (
        <>
          <ContactCard
            profile={profile.profile}
            target={profileRequestCase(selected, eb3List)}
            locale={locale}
            text={text}
            sendErrors={copy.messages.errors}
            onSaved={reloadProfile}
          />
          <LanguageCard current={profile.profile.preferred_language} text={text} onSaved={reloadProfile} />
        </>
      )}
      <SecurityCard email={user?.email ?? null} methods={signInMethods(user)} locale={locale} text={text} onSignOut={signOut} />
    </div>
  );
}
```

If `useAuth().user`'s type does not fit `signInMethods`' parameter, map it: `signInMethods(user ? { identities: user.identities ?? [] } : null)`.

Note on `ContactCard` keying: it seeds its phone from `profile.phone` once; render it with `key={profile.profile.phone ?? ''}` only if a reviewer finds the shown phone going stale after a reload — not needed for the spec.

`PortalShell.tsx`, items array, after the messages entry:

```tsx
    { href: `${base}/profile`, label: copy.profile.nav, active: pathname.startsWith(`${base}/profile`) },
```

`PortalView.tsx`, right after the hello line:

```tsx
      <Link href={`/${locale}/portal/profile`} className="mt-2 inline-block text-sm font-semibold text-primary">{copy.profile.nav}</Link>
```

- [ ] **Step 4: Run all website checks**

Run: `cd apps/website && npx vitest run && npx tsc --noEmit && npx eslint src`
Expected: all tests pass (≥ 2185 + new); tsc clean; eslint 0 errors.

- [ ] **Step 5: Commit**

```bash
git add "apps/website/src/app/[locale]/portal/(main)/profile" apps/website/src/components/portal/PortalShell.tsx apps/website/src/components/portal/PortalShell.test.tsx apps/website/src/components/portal/PortalView.tsx
git commit -m "feat(portal): My profile page and nav item"
```

---

### Task 9: ROADMAP owner checklist

**Files:**
- Modify: `docs/ROADMAP.md` (add a line right after the "**Portal EB-3 lát D (Tin nhắn):**" bullet, in Vietnamese like its neighbours)

- [ ] **Step 1: Add the line**

```markdown
- [ ] **Portal EB-3 lát E (Thông tin của tôi):** (1) áp migration 030 (`apps/internal_app/supabase/migrations/030_client_profile.sql`) — chủ chạy SQL editor, rồi kiểm 4 vai trò; (2) trên điện thoại, khách thử → "Thông tin của tôi" → sửa số điện thoại → Internal App mở khách đó thấy số mới + dòng "Updated by the client on …"; (3) đổi sang English → đăng xuất, đăng nhập lại → portal mở bằng tiếng Anh, kể cả khi bấm link trong email tin nhắn (`/vi/portal/messages`); (4) bấm "Yêu cầu sửa" ở Họ tên → Internal App "Client messages" thấy "Yêu cầu đổi tên: …"; (5) tài khoản email + mật khẩu bấm "Gửi link đặt lại mật khẩu" → nhận email; (6) Internal App → sửa khách → ô "Preferred language".
```

- [ ] **Step 2: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs(roadmap): EB-3 portal slice E owner checklist"
```

---

## Rollout (controller + owner, after the final review — not a subagent task)

1. Owner yes → owner runs `030_client_profile.sql` in the Supabase SQL editor (copy with `LC_ALL=en_US.UTF-8 pbcopy`).
2. Structure query (read-only MCP is fine): the two columns exist; the three functions have `prosecdef = true`, `proconfig = {search_path=""}`; `has_function_privilege('anon', …, 'EXECUTE')` is false for all three.
3. Role matrix (rollback-only DO block ending `RAISE EXCEPTION 'RESULT %'`, same recipe as 029; owner runs it): anon denied on the 3 RPCs; plain user → profile null, phone/language 42501; the case client → exactly the 6 keys, no `ssn`/`a_number`/`passport`/`notes`/`address`; phone accepted for `(713) 555-1234`, refused for letters, 6 digits, 16 digits, 31 characters; `phone_updated_by_client_at` set; language `vi`/`en` ok, `fr` 22023; client still cannot `SELECT`/`UPDATE public.clients` directly; admin `UPDATE clients SET phone` leaves `phone_updated_by_client_at` unchanged.
4. Residue check (no leftover changes), then merge + push with owner approval, `git pull --ff-only` in the root folder, mark the ROADMAP item's step (1) done, update memory (next migration **031**).
