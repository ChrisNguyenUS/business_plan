# EB-3 Portal Slice D (Messages & Activity) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each EB-3 client gets one conversation with Manna and a full activity history on a new portal Messages page (Conversation + Activity tabs, unread badge, "Seen"). Staff read and answer the conversation on the EB-3 case page and in a "Client messages" inbox. The client gets a content-free email when Manna writes.

**Architecture:**
- Migration 029 adds `eb3_messages`. Staff reach it under RLS. Clients reach it only through five SECURITY DEFINER RPCs.
- One of those RPCs, `portal_my_activity`, builds the activity feed from the tables that already hold the facts.
- Internal app: a pure data layer (`messages-db.ts`), an email renderer (`message-email.ts`) and an email decision step (`message-notify.ts`) that runs in `after()` once a staff message is saved.
- Website: one model and loader module (`messages.ts`), copy in `messages-copy.ts`, and the unread count in `PortalDataProvider`. The Conversation and Activity components load their own data.
- The Overview's Recent Activity now reads the RPC, and the old client-side derivation is deleted.

**Tech Stack:** Supabase Postgres (RLS, plpgsql), Next.js 16 (both apps; `after` from `next/server`), React 19, TypeScript, Jest (internal_app), Vitest + Testing Library without jest-dom (website), Tailwind, Resend through the existing `sendWithResend`, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-06-eb3-portal-slice-d-messages-design.md`

## Global Constraints

**Migration and database security**
- Migrations live in `apps/internal_app/supabase/migrations/`; this one is `029_eb3_messages.sql`. A statement that reads a table (policy subquery, FK, index) must come AFTER that table's CREATE.
- `authenticated` ≠ staff. Staff access goes only through `public.is_staff_or_admin()` / `public.is_admin()`. New table: `REVOKE ALL ... FROM anon, PUBLIC, authenticated`, then `GRANT SELECT, INSERT, UPDATE, DELETE ... TO authenticated`. Every policy is `TO authenticated` and staff/admin-gated.
- SECURITY DEFINER functions: `SET search_path = ''`, `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon`, `GRANT EXECUTE ... TO authenticated`. Trigger function: `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated`.
- Clients never receive `email_status`, `email_error`, `author_id`, `internal_note`, `created_by`, `resolved_by`. `review_note` appears in activity only when the request status is `action_required`.
- Ownership rule in every client RPC: `c.user_id = auth.uid()` on the case's client. A foreign or unknown case raises `42501 'Unknown case.'`.

**Message rules**
- Body is 1–4000 characters after trimming and is stored trimmed. The client cap is **30 messages per case in the last hour** (`22023 'Too many messages. Please wait a little.'`). Sending is blocked on `stage = 'cancelled'` (42501); reading and marking read are not.
- Page sizes: portal conversation **100** (newest 100 older than `p_before`, oldest-first in the array); portal activity **50**; staff case card **200**.

**Email to the client**
- Sent only when this staff message is the client's only unread Manna message. "Earlier" means an unread staff message created before this one; the tie-break is id order.
- Statuses and error texts: `sent` (error NULL); `skipped` with error `'Client had unread messages'`; `skipped` with error `'No email on file'`; `failed` with the provider error cut to 500 characters. A failure never rolls back the message.
- Subject: `Bạn có tin nhắn mới từ Manna / New message from Manna`. The email never contains the message text.
- Link: `${websiteOrigin()}/vi/portal/messages`, with the EN link `${websiteOrigin()}/en/portal/messages` under the English part. **Ruling (spec says `NEXT_PUBLIC_SITE_URL`):** in internal_app, `NEXT_PUBLIC_SITE_URL` is the internal app's own URL (see `src/lib/portal/links.ts`), so the website origin comes from `websiteOrigin()` (env `WEBSITE_URL`, default `https://mannaos.com`).

**Repo rules**
- Monorepo isolation: internal_app tasks touch only `apps/internal_app/`; website tasks touch only `apps/website/`. No shared package.
- Commits: one logical change per commit. The message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- internal_app lint baseline is 77 problems; do not add new ones. In the website, a synchronous setState inside useEffect is a lint ERROR. Set state only inside promise callbacks or event handlers, and reset per case with a React `key`, not an effect.
- Next 16: read `node_modules/next/dist/docs/` for `after` before using it (internal_app `AGENTS.md`).

**Copy**
- Plain words, EN + VI for every portal string, the same keys in both locales.
- No time promises or estimates (no "within", "weeks", "months", "khoảng", "tuần", "tháng", "dự kiến").

**Spec additions (rulings)**
- Activity items also carry `id` (for React keys and paging de-dup), `person` (the dependent's name on document items; NULL = principal) and `status` (`approved` | `action_required` on `document_reviewed`).
- `family_resolved` uses `title_en`/`title_vi` = `person_label` and `detail` = `staff_reply`, which is already client-facing in slice C.
- The staff card puts Manna's messages on the right (the reader's own side) and the client's on the left.

## Review Focus

1. **Two staff messages sent seconds apart before the client reads either.** Exactly one email goes out (for the first message); the second is `skipped`. A race must never leave both skipped. Test: Task 2 (`decideEmail` with an earlier and a later unread message).
2. **A staff member's profile is deleted.** `author_id ON DELETE SET NULL` runs an UPDATE on `eb3_messages`. The immutability trigger must allow `author_id` to become NULL, or deleting a profile fails. The portal then shows "Manna" as the name. Tests: Task 1 (contract: `NEW.author_id IS NOT NULL` clause) and Task 5 (parser falls back to `'Manna'`).
3. **The client double-taps Send on a phone.** Only one RPC call is made. A ref guard is needed because `busy` state is stale inside the same event loop. Test: Task 8.
4. **A message of only spaces or newlines, or longer than 4000 characters.** It is refused with readable text in both apps, never a raw DB error, and the client's typed text stays in the box. Tests: Task 2 (`checkBody`), Task 5 (`sendMessage` pre-checks), Task 8 (error keeps text).
5. **A body with `<script>`, HTML, or a 300-character unbroken word.** It shows as plain text that wraps (`whitespace-pre-wrap break-words`), never as HTML. The email body never contains it. Tests: Task 2 (email never includes the body), Task 3 (card renders the tag as text), Task 8 (bubble renders the tag as text).

## Files

**internal_app**
- Create `supabase/migrations/029_eb3_messages.sql` and `__tests__/lib/eb3/migration-029.test.ts` (Task 1)
- Create the following (Task 2):
  - `src/lib/eb3/messages-db.ts`, `src/lib/eb3/message-email.ts`, `src/lib/eb3/message-notify.ts`
  - tests `__tests__/lib/eb3/messages-db.test.ts`, `__tests__/lib/eb3/message-email.test.ts`, `__tests__/lib/eb3/message-notify.test.ts`
- Task 3:
  - Create `src/actions/eb3-messages.ts` and `src/components/eb3/Eb3Messages.tsx`
  - Modify `src/app/(app)/eb3/[id]/page.tsx`
  - Tests `__tests__/actions/eb3-messages.test.ts`, `__tests__/components/eb3/messages.test.tsx`
- Task 4:
  - Create `src/components/eb3/Eb3MessageInbox.tsx` and `src/app/(app)/eb3/messages/page.tsx`
  - Modify `src/components/layout/nav-config.ts`, `src/components/layout/AppSidebar.tsx`, `src/app/(app)/layout.tsx`
  - Tests `__tests__/components/eb3/message-inbox.test.tsx` and the existing `__tests__/components/layout/nav-config.test.ts`

**website** (all under `apps/website/src/`)
- Create `lib/portal/messages.ts` and `lib/portal/messages.test.ts` (Task 5)
- Create `lib/portal/messages-copy.ts` and `lib/portal/messages-copy.test.ts`; modify `lib/portal/copy.ts` (Task 6)
- Modify `components/portal/PortalDataProvider.tsx` and `components/portal/PortalShell.tsx`, and add `unread`/`reloadUnread` to the test context literals (Task 7). Tests: the existing `PortalDataProvider.test.tsx`, `PortalShell.test.tsx`, `app/[locale]/portal/(main)/page.test.tsx`, `app/[locale]/portal/(main)/family/page.test.tsx`
- Task 8:
  - Create `components/portal/messages/Conversation.tsx`, `ActivityList.tsx`, `MessagesCenter.tsx`, `app/[locale]/portal/(main)/messages/page.tsx`
  - Tests `components/portal/messages/Conversation.test.tsx`, `ActivityList.test.tsx`, `MessagesCenter.test.tsx`, `app/[locale]/portal/(main)/messages/page.test.tsx`
- Task 9:
  - Modify `components/portal/overview/RecentActivity.tsx`, `components/portal/overview/Overview.tsx`
  - Retire the derivation in `lib/portal/case-info.ts`, `lib/portal/documents.ts`, `lib/portal/eb3-copy.ts`, `lib/portal/documents-copy.ts`
  - Tests: `Overview.test.tsx`, `case-info.test.ts`, `documents.test.ts`, `eb3-copy.test.ts`

**docs**
- Modify `docs/ROADMAP.md` (Task 10)

Applying 029 to prod is **not** an implementer task. The controller does it after the owner says yes, right before merge/push (see Rollout).

---

### Task 1: Migration 029 + contract test

**Files:**
- Create: `apps/internal_app/supabase/migrations/029_eb3_messages.sql`
- Test: `apps/internal_app/__tests__/lib/eb3/migration-029.test.ts`

**Interfaces:**
- Produces (DB): table `public.eb3_messages(id, eb3_case_id, sender 'client'|'staff', author_id, body, created_at, client_read_at, staff_read_at, email_status 'sent'|'skipped'|'failed'|NULL, email_error)`. Its FK names are what PostgREST embeds use:
  - `eb3_messages_author_id_fkey` → `profiles`
  - `eb3_messages_eb3_case_id_fkey` → `eb3_cases`
- RPCs:
  - `portal_my_messages(p_eb3_case_id uuid, p_before timestamptz DEFAULT NULL) → jsonb` returns `{ eb3_case_id, stage, unread, messages: [{ id, sender, author_name, body, created_at, read }] }`
  - `portal_unread_messages() → jsonb` returns `[{ eb3_case_id, unread }]`
  - `portal_send_message(p_eb3_case_id uuid, p_body text) → uuid`
  - `portal_mark_messages_read(p_eb3_case_id uuid) → integer`
  - `portal_my_activity(p_eb3_case_id uuid, p_before timestamptz DEFAULT NULL) → jsonb` returns an array of `{ id, kind, at, stage, title_en, title_vi, person, status, detail, link }`, newest first, at most 50

- [ ] **Step 1: Write the failing contract test**

```ts
// apps/internal_app/__tests__/lib/eb3/migration-029.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/029_eb3_messages.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}
const policiesOn = (table: string) => (sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []).filter((p) => p.includes(` ON ${table}`))

const RPCS = ['portal_my_messages', 'portal_unread_messages', 'portal_send_message', 'portal_mark_messages_read', 'portal_my_activity']

describe('migration 029 messages', () => {
  it('is one transaction', () => {
    expect(sql.trimStart().startsWith('-- 029_eb3_messages.sql')).toBe(true)
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('creates the table before anything reads it', () => {
    const created = sql.indexOf('CREATE TABLE public.eb3_messages')
    expect(created).toBeGreaterThan(-1)
    expect(sql.search(/(FROM|INTO|ON|UPDATE) public\.eb3_messages\b/)).toBeGreaterThan(created)
  })

  it('locks the table down', () => {
    expect(sql).toContain('ALTER TABLE public.eb3_messages ENABLE ROW LEVEL SECURITY;')
    expect(sql).toContain('REVOKE ALL ON TABLE public.eb3_messages FROM anon, PUBLIC, authenticated;')
    expect(sql).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_messages TO authenticated;')
  })

  it('gives every policy to staff or admin; staff insert only as staff; delete is admin only', () => {
    const policies = policiesOn('public.eb3_messages')
    expect(policies).toHaveLength(4)
    for (const p of policies) {
      expect(p).toContain('TO authenticated')
      expect(p).toMatch(/public\.is_(staff_or_admin|admin)\(\)/)
    }
    expect(policies.find((p) => p.includes('FOR INSERT'))).toContain("sender = 'staff'")
    const del = policies.find((p) => p.includes('FOR DELETE')) ?? ''
    expect(del).toContain('public.is_admin()')
    expect(del).not.toContain('is_staff_or_admin')
  })

  it('keeps email columns on staff messages only', () => {
    expect(sql).toContain("CHECK (sender = 'staff' OR (email_status IS NULL AND email_error IS NULL))")
  })

  it('hardens every function', () => {
    for (const name of RPCS) {
      expect(sql).toMatch(new RegExp(`FUNCTION public\\.${name}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER SET search_path = ''`))
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon;`))
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO authenticated;`))
    }
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.eb3_messages_touch() FROM PUBLIC, anon, authenticated;')
  })

  it('sets author and trims on insert, freezes content on update, but lets a deleted author become NULL', () => {
    const body = fnBody('eb3_messages_touch')
    expect(body).toContain('NEW.author_id := auth.uid();')
    expect(body).toContain('NEW.body := btrim(NEW.body);')
    expect(body).toContain('NEW.body IS DISTINCT FROM OLD.body')
    expect(body).toContain('NEW.sender IS DISTINCT FROM OLD.sender')
    expect(body).toContain('NEW.eb3_case_id IS DISTINCT FROM OLD.eb3_case_id')
    expect(body).toContain('NEW.created_at IS DISTINCT FROM OLD.created_at')
    expect(body).toContain('(NEW.author_id IS DISTINCT FROM OLD.author_id AND NEW.author_id IS NOT NULL)')
    expect(body).toContain("ERRCODE = '23514'")
  })

  it('checks ownership in every client RPC', () => {
    for (const name of RPCS) expect(fnBody(name)).toContain('c.user_id = auth.uid()')
  })

  it('never hands a client email columns, the author id or staff-only notes', () => {
    for (const name of RPCS) {
      const body = fnBody(name)
      expect(body).not.toMatch(/email_/)
      expect(body).not.toContain("'author_id'")
      expect(body).not.toContain('internal_note')
      expect(body).not.toContain('created_by')
      expect(body).not.toContain('resolved_by')
    }
  })

  it('blocks cancelled cases, bad lengths and floods when the client sends', () => {
    const body = fnBody('portal_send_message')
    expect(body).toContain("x.stage <> 'cancelled'")
    expect(body).toContain('NOT BETWEEN 1 AND 4000')
    expect(body).toContain(">= 30")
    expect(body).toContain("interval '1 hour'")
    expect(body).toContain("'client'")
  })

  it('pages messages by 100 and activity by 50', () => {
    expect(fnBody('portal_my_messages')).toContain('LIMIT 100')
    expect(fnBody('portal_my_activity')).toContain('LIMIT 50')
  })

  it('shows a review note only when the document needs action, and only client-visible events', () => {
    const body = fnBody('portal_my_activity')
    expect(body).toContain("CASE WHEN r.status = 'action_required' THEN r.review_note END")
    expect(body.match(/review_note/g)).toHaveLength(1)
    expect(body).toContain('e.client_visible')
    expect(body).toContain("s.sender = 'staff'")
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/migration-029.test.ts`
Expected: FAIL with `ENOENT` (the file does not exist).

- [ ] **Step 3: Write the migration**

```sql
-- 029_eb3_messages.sql
-- EB-3 portal slice D: one conversation per EB-3 case, plus the client's activity feed.
--   staff + admin  read / insert (as staff) / update read+email columns
--   admin          delete
--   client         only through the portal_* RPCs below (ownership: clients.user_id = auth.uid())
-- Spec: docs/superpowers/specs/2026-12-06-eb3-portal-slice-d-messages-design.md

BEGIN;

-- ── 1. table ─────────────────────────────────────────────────────────────
CREATE TABLE public.eb3_messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id     uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  sender          text NOT NULL CHECK (sender IN ('client', 'staff')),
  author_id       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  body            text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  client_read_at  timestamptz,
  staff_read_at   timestamptz,
  email_status    text CHECK (email_status IS NULL OR email_status IN ('sent', 'skipped', 'failed')),
  email_error     text CHECK (email_error IS NULL OR char_length(email_error) <= 500),
  CONSTRAINT eb3_messages_email_staff_only CHECK (sender = 'staff' OR (email_status IS NULL AND email_error IS NULL))
);

CREATE INDEX eb3_messages_case_created_idx ON public.eb3_messages (eb3_case_id, created_at DESC);
CREATE INDEX eb3_messages_author_id_idx ON public.eb3_messages (author_id);
CREATE INDEX eb3_messages_unread_client_idx ON public.eb3_messages (eb3_case_id) WHERE sender = 'client' AND staff_read_at IS NULL;

-- Insert: author, trimmed body and server time are always set here. Update: only the
-- read and email columns may change; author_id may only become NULL (ON DELETE SET NULL
-- from profiles), otherwise deleting a staff profile would fail.
CREATE FUNCTION public.eb3_messages_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.author_id := auth.uid();
    NEW.body := btrim(NEW.body);
    NEW.created_at := now();
    NEW.client_read_at := NULL;
    NEW.staff_read_at := NULL;
    NEW.email_status := NULL;
    NEW.email_error := NULL;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.eb3_case_id IS DISTINCT FROM OLD.eb3_case_id
     OR NEW.sender IS DISTINCT FROM OLD.sender
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR (NEW.author_id IS DISTINCT FROM OLD.author_id AND NEW.author_id IS NOT NULL) THEN
    RAISE EXCEPTION 'A message cannot be changed.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_messages_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_messages_touch
  BEFORE INSERT OR UPDATE ON public.eb3_messages
  FOR EACH ROW EXECUTE FUNCTION public.eb3_messages_touch();

ALTER TABLE public.eb3_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eb3_messages FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_messages TO authenticated;

CREATE POLICY "eb3_messages staff read" ON public.eb3_messages
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_messages staff insert" ON public.eb3_messages
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()) AND sender = 'staff');
CREATE POLICY "eb3_messages staff update" ON public.eb3_messages
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_messages admin delete" ON public.eb3_messages
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 2. client RPCs ───────────────────────────────────────────────────────
CREATE FUNCTION public.portal_my_messages(p_eb3_case_id uuid, p_before timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_stage text;
BEGIN
  SELECT x.stage INTO v_stage
    FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
   WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'eb3_case_id', p_eb3_case_id,
    'stage', v_stage,
    'unread', (SELECT count(*) FROM public.eb3_messages m
                WHERE m.eb3_case_id = p_eb3_case_id AND m.sender = 'staff' AND m.client_read_at IS NULL),
    'messages', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', q.id,
               'sender', q.sender,
               'author_name', q.author_name,
               'body', q.body,
               'created_at', q.created_at,
               'read', q.is_read)
             ORDER BY q.created_at, q.id)
        FROM (SELECT m.id, m.sender, m.body, m.created_at,
                     CASE WHEN m.sender = 'staff' THEN
                       coalesce(nullif(btrim(p.first_name), ''), nullif(split_part(btrim(p.full_name), ' ', 1), ''), 'Manna')
                     END AS author_name,
                     CASE WHEN m.sender = 'staff' THEN m.client_read_at IS NOT NULL
                          ELSE m.staff_read_at IS NOT NULL END AS is_read
                FROM public.eb3_messages m
                LEFT JOIN public.profiles p ON p.id = m.author_id
               WHERE m.eb3_case_id = p_eb3_case_id
                 AND (p_before IS NULL OR m.created_at < p_before)
               ORDER BY m.created_at DESC, m.id DESC
               LIMIT 100) q), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.portal_my_messages(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_messages(uuid, timestamptz) TO authenticated;

CREATE FUNCTION public.portal_unread_messages()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'eb3_case_id', x.id,
           'unread', (SELECT count(*) FROM public.eb3_messages m
                       WHERE m.eb3_case_id = x.id AND m.sender = 'staff' AND m.client_read_at IS NULL))
         ORDER BY x.created_at DESC), '[]'::jsonb)
    FROM public.eb3_cases x
    JOIN public.clients c ON c.id = x.client_id
   WHERE c.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.portal_unread_messages() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_unread_messages() TO authenticated;

CREATE FUNCTION public.portal_send_message(p_eb3_case_id uuid, p_body text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_body text := btrim(coalesce(p_body, ''));
  v_id   uuid;
BEGIN
  PERFORM 1
     FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
    WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid() AND x.stage <> 'cancelled';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_body) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'Write a message (1 to 4000 characters).' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.eb3_messages m
       WHERE m.eb3_case_id = p_eb3_case_id AND m.sender = 'client'
         AND m.created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'Too many messages. Please wait a little.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.eb3_messages (eb3_case_id, sender, body)
  VALUES (p_eb3_case_id, 'client', v_body)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_send_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_send_message(uuid, text) TO authenticated;

CREATE FUNCTION public.portal_mark_messages_read(p_eb3_case_id uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM 1
     FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
    WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.eb3_messages m
     SET client_read_at = now()
   WHERE m.eb3_case_id = p_eb3_case_id AND m.sender = 'staff' AND m.client_read_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_mark_messages_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_mark_messages_read(uuid) TO authenticated;

-- Activity reads the tables that already hold the facts; nothing staff-only is selected.
CREATE FUNCTION public.portal_my_activity(p_eb3_case_id uuid, p_before timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1
     FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
    WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'id', a.id, 'kind', a.kind, 'at', a.at, 'stage', a.stage,
             'title_en', a.title_en, 'title_vi', a.title_vi, 'person', a.person,
             'status', a.status, 'detail', a.detail, 'link', a.link)
           ORDER BY a.at DESC, a.id DESC)
      FROM (
        SELECT u.*
          FROM (
            SELECT 'e-' || e.id AS id,
                   CASE e.kind WHEN 'stage_change' THEN 'stage' ELSE 'note' END AS kind,
                   e.created_at AS at,
                   CASE WHEN e.kind = 'stage_change' THEN e.to_stage END AS stage,
                   NULL::text AS title_en, NULL::text AS title_vi, NULL::text AS person, NULL::text AS status,
                   CASE WHEN e.kind = 'note' THEN e.body END AS detail,
                   'case'::text AS link
              FROM public.eb3_events e
             WHERE e.eb3_case_id = p_eb3_case_id AND e.client_visible AND e.kind IN ('stage_change', 'note')
            UNION ALL
            SELECT 'm-' || m.stage, 'milestone', m.client_updated_at, m.stage,
                   NULL, NULL, NULL, NULL, m.client_note, 'case'
              FROM public.eb3_milestones m
             WHERE m.eb3_case_id = p_eb3_case_id AND (m.client_note IS NOT NULL OR m.completed_on IS NOT NULL)
            UNION ALL
            SELECT 'rq-' || r.id, 'document_requested', r.created_at, NULL,
                   r.title_en, r.title_vi, d.full_name, NULL, NULL, 'documents'
              FROM public.eb3_document_requests r
              LEFT JOIN public.eb3_dependents d ON d.id = r.dependent_id
             WHERE r.eb3_case_id = p_eb3_case_id AND r.direction = 'to_client' AND r.source = 'staff'
               AND r.status <> 'not_applicable'
            UNION ALL
            SELECT 'f-' || f.id,
                   CASE WHEN f.uploaded_by_staff THEN 'document_shared' ELSE 'document_uploaded' END,
                   f.created_at, NULL, r.title_en, r.title_vi, d.full_name, NULL, NULL, 'documents'
              FROM public.eb3_document_files f
              JOIN public.eb3_document_requests r ON r.id = f.request_id
              LEFT JOIN public.eb3_dependents d ON d.id = r.dependent_id
             WHERE r.eb3_case_id = p_eb3_case_id AND r.status <> 'not_applicable'
               AND (NOT f.uploaded_by_staff OR r.direction = 'from_manna')
            UNION ALL
            SELECT 'rv-' || r.id, 'document_reviewed', r.client_updated_at, NULL,
                   r.title_en, r.title_vi, d.full_name, r.status,
                   CASE WHEN r.status = 'action_required' THEN r.review_note END, 'documents'
              FROM public.eb3_document_requests r
              LEFT JOIN public.eb3_dependents d ON d.id = r.dependent_id
             WHERE r.eb3_case_id = p_eb3_case_id AND r.status IN ('approved', 'action_required')
            UNION ALL
            SELECT 'fr-' || q.id, 'family_resolved', q.resolved_at, NULL,
                   q.person_label, q.person_label, NULL, NULL, q.staff_reply, 'family'
              FROM public.eb3_family_change_requests q
             WHERE q.eb3_case_id = p_eb3_case_id AND q.status = 'resolved' AND q.resolved_at IS NOT NULL
            UNION ALL
            SELECT 'ms-' || s.id, 'message', s.created_at, NULL,
                   NULL, NULL, NULL, NULL, NULL, 'messages'
              FROM public.eb3_messages s
             WHERE s.eb3_case_id = p_eb3_case_id AND s.sender = 'staff'
          ) u
         WHERE p_before IS NULL OR u.at < p_before
         ORDER BY u.at DESC, u.id DESC
         LIMIT 50
      ) a), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.portal_my_activity(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_activity(uuid, timestamptz) TO authenticated;

COMMIT;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/migration-029.test.ts`
Expected: PASS (12 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/029_eb3_messages.sql apps/internal_app/__tests__/lib/eb3/migration-029.test.ts
git commit -m "feat(eb3): migration 029 for case messages and the client activity feed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Internal messages data layer, email and email decision

**Files:**
- Create: `apps/internal_app/src/lib/eb3/messages-db.ts`
- Create: `apps/internal_app/src/lib/eb3/message-email.ts`
- Create: `apps/internal_app/src/lib/eb3/message-notify.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/messages-db.test.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/message-email.test.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/message-notify.test.ts`

**Interfaces:**
- Consumes (Task 1): table `eb3_messages`, FK names `eb3_messages_author_id_fkey` and `eb3_messages_eb3_case_id_fkey`. Existing code:
  - `eb3_cases_client_id_fkey`
  - `Result<T>` from `@/lib/jobs/types` (`{ ok: true; value: T } | { ok: false; error: string }`)
  - `SendEmail` from `@/lib/jobs/mailer`
  - `escapeHtml` from `@/lib/html`
  - `fakeSupabase` / `has` from `__tests__/lib/deletion/fake-supabase.ts`
- Produces:
  - `messages-db.ts`:
    - `MESSAGE_MAX = 4000`, `SKIP_UNREAD = 'Client had unread messages'`, `SKIP_NO_EMAIL = 'No email on file'`
    - `type EmailStatus = 'sent' | 'skipped' | 'failed'`
    - `interface Eb3Message { id; sender: 'client' | 'staff'; body; created_at; client_read_at: string | null; staff_read_at: string | null; email_status: EmailStatus | null; email_error: string | null; author_name: string | null }`
    - `interface InboxRow { caseId: string; clientName: string; unread: number; lastAt: string; preview: string }`
    - `checkBody(raw: unknown): Result<string>`
    - `listMessages(db, caseId): Promise<Eb3Message[]>`
    - `insertStaffMessage(db, caseId, body): Promise<Result<{ id: string; created_at: string }>>`
    - `markClientMessagesRead(db, caseId): Promise<Result<number>>`
    - `setEmailStatus(db, messageId, status: EmailStatus, error: string | null): Promise<Result<null>>`
    - `listInbox(db): Promise<InboxRow[]>`
    - `countUnreadClientMessages(db): Promise<number>`
  - `message-email.ts`: `MESSAGE_EMAIL_SUBJECT` and `renderMessageEmail({ clientName, origin }): { subject; html; text }`
  - `message-notify.ts`:
    - `interface NotifyDeps { db: SupabaseClient; send: SendEmail; origin: string }`
    - `interface NewStaffMessage { id: string; caseId: string; createdAt: string }`
    - `decideEmail(deps, msg): Promise<{ status: EmailStatus; error: string | null }>`
    - `notifyClientOfMessage(deps, msg): Promise<void>` (never throws)

- [ ] **Step 1: Write the failing data-layer test**

```ts
// apps/internal_app/__tests__/lib/eb3/messages-db.test.ts
import {
  checkBody, countUnreadClientMessages, insertStaffMessage, listInbox, listMessages, markClientMessagesRead, setEmailStatus,
} from '@/lib/eb3/messages-db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

const CASE = '11111111-1111-4111-8111-111111111111'
const CASE2 = '33333333-3333-4333-8333-333333333333'
const MSG = '44444444-4444-4444-8444-444444444444'

describe('checkBody', () => {
  it('trims and accepts 1 to 4000 characters', () => {
    expect(checkBody('  Hello  ')).toEqual({ ok: true, value: 'Hello' })
    expect(checkBody('x'.repeat(4000))).toEqual({ ok: true, value: 'x'.repeat(4000) })
  })

  it('refuses empty, whitespace-only, too long and non-text input with a readable message', () => {
    for (const bad of ['', '   \n\t ', null, 42]) expect(checkBody(bad)).toEqual({ ok: false, error: 'Write a message first.' })
    expect(checkBody('x'.repeat(4001))).toEqual({ ok: false, error: 'The message is too long (at most 4000 characters).' })
  })
})

describe('listMessages', () => {
  it('reads the newest 200, returns them oldest first with the staff first name', async () => {
    const rows = [
      { id: 'b', sender: 'staff', body: 'Reply', created_at: '2026-12-06T11:00:00Z', client_read_at: null, staff_read_at: null, email_status: 'sent', email_error: null, author: { first_name: 'Chris', full_name: 'Chris Nguyen' } },
      { id: 'a', sender: 'client', body: 'Hi', created_at: '2026-12-06T10:00:00Z', client_read_at: null, staff_read_at: null, email_status: null, email_error: null, author: { first_name: 'Lan', full_name: 'Lan Tran' } },
    ]
    const { client, ops } = fakeSupabase(() => ({ data: rows }))
    const list = await listMessages(client, CASE)
    expect(list.map((m) => m.id)).toEqual(['a', 'b'])
    expect(list[1].author_name).toBe('Chris')
    expect(list[0].author_name).toBeNull()
    expect(list[1]).not.toHaveProperty('author')
    expect(ops[0].table).toBe('eb3_messages')
    expect(has(ops[0], 'eq', 'eb3_case_id', CASE)).toBe(true)
    expect(has(ops[0], 'order', 'created_at', { ascending: false })).toBe(true)
    expect(has(ops[0], 'limit', 200)).toBe(true)
  })

  it('falls back to the first word of the full name, then to Manna', async () => {
    const base = { sender: 'staff', body: 'x', created_at: '2026-12-06T10:00:00Z', client_read_at: null, staff_read_at: null, email_status: null, email_error: null }
    const { client } = fakeSupabase(() => ({ data: [
      { ...base, id: '1', author: { first_name: ' ', full_name: 'Minh Le' } },
      { ...base, id: '2', author: null },
    ] }))
    expect((await listMessages(client, CASE)).map((m) => m.author_name)).toEqual(['Manna', 'Minh'])
  })

  it('throws when the read fails', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'boom' } }))
    await expect(listMessages(client, CASE)).rejects.toEqual({ message: 'boom' })
  })
})

describe('insertStaffMessage', () => {
  it('inserts as staff and returns id and time', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: { id: MSG, created_at: '2026-12-06T12:00:00Z' } }))
    expect(await insertStaffMessage(client, CASE, 'Hello')).toEqual({ ok: true, value: { id: MSG, created_at: '2026-12-06T12:00:00Z' } })
    expect(ops[0].action).toBe('insert')
    expect(ops[0].payload).toEqual({ eb3_case_id: CASE, sender: 'staff', body: 'Hello' })
  })

  it('returns the database error', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'denied' } }))
    expect(await insertStaffMessage(client, CASE, 'Hello')).toEqual({ ok: false, error: 'denied' })
  })
})

describe('markClientMessagesRead', () => {
  it('stamps only unread client messages of the case and returns the count', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: '1' }, { id: '2' }] }))
    expect(await markClientMessagesRead(client, CASE)).toEqual({ ok: true, value: 2 })
    expect(ops[0].action).toBe('update')
    expect(Object.keys(ops[0].payload as object)).toEqual(['staff_read_at'])
    expect(has(ops[0], 'eq', 'eb3_case_id', CASE)).toBe(true)
    expect(has(ops[0], 'eq', 'sender', 'client')).toBe(true)
    expect(has(ops[0], 'is', 'staff_read_at', null)).toBe(true)
  })
})

describe('setEmailStatus', () => {
  it('saves the status and cuts the error to 500 characters', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: MSG }] }))
    expect(await setEmailStatus(client, MSG, 'failed', 'e'.repeat(600))).toEqual({ ok: true, value: null })
    expect(ops[0].payload).toEqual({ email_status: 'failed', email_error: 'e'.repeat(500) })
    expect(has(ops[0], 'eq', 'id', MSG)).toBe(true)
  })

  it('reports a missing row', async () => {
    const { client } = fakeSupabase(() => ({ data: [] }))
    expect(await setEmailStatus(client, MSG, 'sent', null)).toEqual({ ok: false, error: 'Message not found.' })
  })
})

describe('listInbox', () => {
  it('groups unread client messages by case, newest case first, with a one-line preview', async () => {
    const lan = { case: { client: { first_name: 'Lan', last_name: 'Tran' } } }
    const rows = [
      { eb3_case_id: CASE2, body: 'Newest\nsecond line', created_at: '2026-12-06T12:00:00Z', case: { client: { first_name: 'Bao', last_name: 'Le' } } },
      { eb3_case_id: CASE, body: 'Later', created_at: '2026-12-06T11:00:00Z', ...lan },
      { eb3_case_id: CASE, body: 'Earlier', created_at: '2026-12-06T10:00:00Z', ...lan },
    ]
    const { client, ops } = fakeSupabase(() => ({ data: rows }))
    expect(await listInbox(client)).toEqual([
      { caseId: CASE2, clientName: 'Le, Bao', unread: 1, lastAt: '2026-12-06T12:00:00Z', preview: 'Newest' },
      { caseId: CASE, clientName: 'Tran, Lan', unread: 2, lastAt: '2026-12-06T11:00:00Z', preview: 'Later' },
    ])
    expect(has(ops[0], 'eq', 'sender', 'client')).toBe(true)
    expect(has(ops[0], 'is', 'staff_read_at', null)).toBe(true)
  })

  it('cuts a long preview and survives a missing client', async () => {
    const { client } = fakeSupabase(() => ({ data: [{ eb3_case_id: CASE, body: 'x'.repeat(300), created_at: '2026-12-06T10:00:00Z', case: null }] }))
    const [row] = await listInbox(client)
    expect(row.clientName).toBe('Unknown client')
    expect(row.preview).toHaveLength(121)
    expect(row.preview.endsWith('…')).toBe(true)
  })
})

describe('countUnreadClientMessages', () => {
  it('counts with a head request', async () => {
    const { client, ops } = fakeSupabase(() => ({ count: 7 }))
    expect(await countUnreadClientMessages(client)).toBe(7)
    expect(has(ops[0], 'select', 'id', { count: 'exact', head: true })).toBe(true)
  })

  it('throws on error so the layout can fall back to 0', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'boom' } }))
    await expect(countUnreadClientMessages(client)).rejects.toEqual({ message: 'boom' })
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/messages-db.test.ts`
Expected: FAIL with "Cannot find module '@/lib/eb3/messages-db'".

- [ ] **Step 3: Implement `messages-db.ts`**

```ts
// apps/internal_app/src/lib/eb3/messages-db.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'

// Staff side of eb3_messages (migration 029). Access is decided by RLS; clients never come here.

type Db = SupabaseClient
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

export const MESSAGE_MAX = 4000
export const SKIP_UNREAD = 'Client had unread messages'
export const SKIP_NO_EMAIL = 'No email on file'

export type EmailStatus = 'sent' | 'skipped' | 'failed'

export interface Eb3Message {
  id: string
  sender: 'client' | 'staff'
  body: string
  created_at: string
  client_read_at: string | null
  staff_read_at: string | null
  email_status: EmailStatus | null
  email_error: string | null
  /** Staff member's first name (fallback: first word of full name, then "Manna"); null on client messages. */
  author_name: string | null
}

export interface InboxRow {
  caseId: string
  clientName: string
  unread: number
  lastAt: string
  preview: string
}

type Author = { first_name: string | null; full_name: string | null } | null
type Row = Omit<Eb3Message, 'author_name'> & { author: Author }

const COLUMNS =
  'id, sender, body, created_at, client_read_at, staff_read_at, email_status, email_error, author:profiles!eb3_messages_author_id_fkey(first_name, full_name)'

function staffFirstName(author: Author): string {
  const first = author?.first_name?.trim()
  if (first) return first
  const word = author?.full_name?.trim().split(/\s+/)[0]
  return word || 'Manna'
}

export function checkBody(raw: unknown): Result<string> {
  const body = typeof raw === 'string' ? raw.trim() : ''
  if (body.length === 0) return fail('Write a message first.')
  if (body.length > MESSAGE_MAX) return fail(`The message is too long (at most ${MESSAGE_MAX} characters).`)
  return { ok: true, value: body }
}

/** Newest 200 messages of the case, oldest first. */
export async function listMessages(db: Db, caseId: string): Promise<Eb3Message[]> {
  const { data, error } = await db
    .from('eb3_messages')
    .select(COLUMNS)
    .eq('eb3_case_id', caseId)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw error
  return ((data ?? []) as unknown as Row[])
    .map(({ author, ...m }) => ({ ...m, author_name: m.sender === 'staff' ? staffFirstName(author) : null }))
    .reverse()
}

export async function insertStaffMessage(db: Db, caseId: string, body: string): Promise<Result<{ id: string; created_at: string }>> {
  const { data, error } = await db
    .from('eb3_messages')
    .insert({ eb3_case_id: caseId, sender: 'staff', body })
    .select('id, created_at')
    .single()
  if (error) return fail(error.message)
  const row = data as { id: string; created_at: string } | null
  if (!row) return fail('Could not save the message.')
  return { ok: true, value: row }
}

export async function markClientMessagesRead(db: Db, caseId: string): Promise<Result<number>> {
  const { data, error } = await db
    .from('eb3_messages')
    .update({ staff_read_at: new Date().toISOString() })
    .eq('eb3_case_id', caseId)
    .eq('sender', 'client')
    .is('staff_read_at', null)
    .select('id')
  if (error) return fail(error.message)
  return { ok: true, value: ((data ?? []) as unknown[]).length }
}

export async function setEmailStatus(db: Db, messageId: string, status: EmailStatus, error: string | null): Promise<Result<null>> {
  const { data, error: dbError } = await db
    .from('eb3_messages')
    .update({ email_status: status, email_error: error === null ? null : error.slice(0, 500) })
    .eq('id', messageId)
    .select('id')
  if (dbError) return fail(dbError.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Message not found.')
  return { ok: true, value: null }
}

type InboxSource = {
  eb3_case_id: string
  body: string
  created_at: string
  case: { client: { first_name: string; last_name: string } | null } | null
}

function preview(body: string): string {
  const line = body.split('\n').map((l) => l.trim()).find((l) => l !== '') ?? ''
  return line.length > 120 ? `${line.slice(0, 120)}…` : line
}

/** Cases with unread client messages, newest message first. */
export async function listInbox(db: Db): Promise<InboxRow[]> {
  const { data, error } = await db
    .from('eb3_messages')
    .select(
      'eb3_case_id, body, created_at, case:eb3_cases!eb3_messages_eb3_case_id_fkey(client:clients!eb3_cases_client_id_fkey(first_name, last_name))',
    )
    .eq('sender', 'client')
    .is('staff_read_at', null)
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) throw error
  const byCase = new Map<string, InboxRow>()
  for (const row of (data ?? []) as unknown as InboxSource[]) {
    const seen = byCase.get(row.eb3_case_id)
    if (seen) {
      seen.unread += 1
      continue
    }
    const client = row.case?.client ?? null
    byCase.set(row.eb3_case_id, {
      caseId: row.eb3_case_id,
      clientName: client ? `${client.last_name}, ${client.first_name}` : 'Unknown client',
      unread: 1,
      lastAt: row.created_at,
      preview: preview(row.body),
    })
  }
  return [...byCase.values()]
}

export async function countUnreadClientMessages(db: Db): Promise<number> {
  const { count, error } = await db
    .from('eb3_messages')
    .select('id', { count: 'exact', head: true })
    .eq('sender', 'client')
    .is('staff_read_at', null)
  if (error) throw error
  return count ?? 0
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/messages-db.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing email and decision tests**

```ts
// apps/internal_app/__tests__/lib/eb3/message-email.test.ts
import { MESSAGE_EMAIL_SUBJECT, renderMessageEmail } from '@/lib/eb3/message-email'

describe('renderMessageEmail', () => {
  const email = renderMessageEmail({ clientName: 'Lan <b>Tran</b>\r\nBcc: x', origin: 'https://mannaos.com' })

  it('uses the fixed bilingual subject', () => {
    expect(email.subject).toBe('Bạn có tin nhắn mới từ Manna / New message from Manna')
    expect(MESSAGE_EMAIL_SUBJECT).toBe(email.subject)
  })

  it('puts Vietnamese first and links both portal languages', () => {
    expect(email.text.indexOf('Xin chào')).toBeLessThan(email.text.indexOf('Hello'))
    expect(email.html).toContain('https://mannaos.com/vi/portal/messages')
    expect(email.html).toContain('https://mannaos.com/en/portal/messages')
    expect(email.text).toContain('https://mannaos.com/vi/portal/messages')
  })

  it('escapes the name and keeps it on one line', () => {
    expect(email.html).toContain('Lan &lt;b&gt;Tran&lt;/b&gt; Bcc: x')
    expect(email.html).not.toContain('<b>Tran</b>')
    expect(email.text).not.toMatch(/Tran<\/b>\r?\n/)
  })

  it('never carries message text (it only takes a name and an origin)', () => {
    expect(Object.keys(renderMessageEmail({ clientName: 'A', origin: 'https://x.test' }))).toEqual(['subject', 'html', 'text'])
    expect(email.text).toContain('not included')
  })
})
```

```ts
// apps/internal_app/__tests__/lib/eb3/message-notify.test.ts
import { decideEmail, notifyClientOfMessage, type NotifyDeps } from '@/lib/eb3/message-notify'
import { fakeSupabase, type Op, type Reply } from '../deletion/fake-supabase'

const CASE = '11111111-1111-4111-8111-111111111111'
const MSG = { id: 'm2', caseId: CASE, createdAt: '2026-12-06T10:00:05.5+00:00' }
const CLIENT = { client: { email: 'lan@example.com', first_name: 'Lan', last_name: 'Tran' } }

function deps(reply: (op: Op) => Reply, send = jest.fn().mockResolvedValue({ ok: true, value: { id: 'r1' } })) {
  const fake = fakeSupabase(reply)
  const d: NotifyDeps = { db: fake.client, send, origin: 'https://mannaos.com' }
  return { d, ops: fake.ops, send }
}

const route = (unread: unknown[], caseRow: unknown = CLIENT) => (op: Op): Reply => {
  if (op.table === 'eb3_messages' && op.action === 'select') return { data: unread }
  if (op.table === 'eb3_cases') return { data: caseRow }
  return { data: [{ id: MSG.id }] }
}

describe('decideEmail', () => {
  it('sends when this is the only unread Manna message', async () => {
    const { d, send } = deps(route([{ id: 'm2', created_at: MSG.createdAt }]))
    expect(await decideEmail(d, MSG)).toEqual({ status: 'sent', error: null })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0].to).toBe('lan@example.com')
  })

  it('skips when an EARLIER Manna message is still unread', async () => {
    const { d, send } = deps(route([{ id: 'm1', created_at: '2026-12-06T10:00:00+00:00' }, { id: 'm2', created_at: MSG.createdAt }]))
    expect(await decideEmail(d, MSG)).toEqual({ status: 'skipped', error: 'Client had unread messages' })
    expect(send).not.toHaveBeenCalled()
  })

  it('still sends for the first of two quick messages when the later one is already saved', async () => {
    const first = { id: 'm1', caseId: CASE, createdAt: '2026-12-06T10:00:00+00:00' }
    const { d, send } = deps(route([{ id: 'm1', created_at: first.createdAt }, { id: 'm2', created_at: MSG.createdAt }]))
    expect(await decideEmail(d, first)).toEqual({ status: 'sent', error: null })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('breaks a same-time tie by id so exactly one of the two sends', async () => {
    const at = '2026-12-06T10:00:00+00:00'
    const rows = [{ id: 'a', created_at: at }, { id: 'b', created_at: at }]
    expect((await decideEmail(deps(route(rows)).d, { id: 'a', caseId: CASE, createdAt: at })).status).toBe('sent')
    expect((await decideEmail(deps(route(rows)).d, { id: 'b', caseId: CASE, createdAt: at })).status).toBe('skipped')
  })

  it('skips with "No email on file" when the client has no usable email', async () => {
    for (const email of [null, '', '   ', 'not-an-email']) {
      const { d, send } = deps(route([], { client: { ...CLIENT.client, email } }))
      expect(await decideEmail(d, MSG)).toEqual({ status: 'skipped', error: 'No email on file' })
      expect(send).not.toHaveBeenCalled()
    }
  })

  it('reports a provider failure as failed', async () => {
    const { d } = deps(route([]), jest.fn().mockResolvedValue({ ok: false, error: 'Resend down' }))
    expect(await decideEmail(d, MSG)).toEqual({ status: 'failed', error: 'Resend down' })
  })

  it('reports a read failure as failed', async () => {
    const { d } = deps(() => ({ error: { message: 'db down' } }))
    expect(await decideEmail(d, MSG)).toEqual({ status: 'failed', error: 'db down' })
  })
})

describe('notifyClientOfMessage', () => {
  it('saves the outcome on the message', async () => {
    const { d, ops } = deps(route([]))
    await notifyClientOfMessage(d, MSG)
    const update = ops.find((o) => o.action === 'update')
    expect(update?.payload).toEqual({ email_status: 'sent', email_error: null })
  })

  it('never throws, even when the mailer throws', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    const { d, ops } = deps(route([]), jest.fn().mockRejectedValue(new Error('boom')))
    await expect(notifyClientOfMessage(d, MSG)).resolves.toBeUndefined()
    expect(ops.find((o) => o.action === 'update')?.payload).toEqual({ email_status: 'failed', email_error: 'boom' })
  })
})
```

- [ ] **Step 6: Run them to verify they fail**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/message-email.test.ts __tests__/lib/eb3/message-notify.test.ts`
Expected: FAIL with "Cannot find module".

- [ ] **Step 7: Implement the email and the decision**

```ts
// apps/internal_app/src/lib/eb3/message-email.ts
import { escapeHtml } from '@/lib/html'

export const MESSAGE_EMAIL_SUBJECT = 'Bạn có tin nhắn mới từ Manna / New message from Manna'

const BUTTON =
  'display:inline-block;padding:10px 18px;border-radius:8px;background:#1e293b;color:#ffffff;text-decoration:none;font-weight:600'

/** Bilingual, Vietnamese first. Never carries the message itself, only a link to read it. */
export function renderMessageEmail(input: { clientName: string; origin: string }): { subject: string; html: string; text: string } {
  const name = input.clientName.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
  const vi = {
    hello: `Xin chào ${name},`,
    line: 'Manna vừa gửi cho bạn một tin nhắn mới trong trang hồ sơ trên mannaos.com.',
    button: 'Xem tin nhắn',
    link: `${input.origin}/vi/portal/messages`,
  }
  const en = {
    hello: `Hello ${name},`,
    line: 'Manna sent you a new message in your portal on mannaos.com.',
    button: 'Read the message',
    link: `${input.origin}/en/portal/messages`,
  }
  const privacy =
    'Vì lý do bảo mật, nội dung tin nhắn không có trong email này. / For your privacy, the message itself is not included in this email.'
  const sign = 'Manna One Solution'

  const htmlSection = (s: typeof vi) =>
    [
      `<p>${escapeHtml(s.hello)}</p>`,
      `<p>${escapeHtml(s.line)}</p>`,
      `<p><a href="${escapeHtml(s.link)}" style="${BUTTON}">${escapeHtml(s.button)}</a></p>`,
    ].join('\n')

  const html = [
    htmlSection(vi),
    '<hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0" />',
    htmlSection(en),
    `<p style="color:#6b7785;font-size:13px">${escapeHtml(privacy)}</p>`,
    `<p>${escapeHtml(sign)}</p>`,
  ].join('\n')

  const textSection = (s: typeof vi) => [s.hello, s.line, `${s.button}: ${s.link}`].join('\n')
  const text = [textSection(vi), '', '---', '', textSection(en), '', privacy, '', sign].join('\n')

  return { subject: MESSAGE_EMAIL_SUBJECT, html, text }
}
```

```ts
// apps/internal_app/src/lib/eb3/message-notify.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { SendEmail } from '@/lib/jobs/mailer'
import { renderMessageEmail } from './message-email'
import { SKIP_NO_EMAIL, SKIP_UNREAD, setEmailStatus, type EmailStatus } from './messages-db'

export interface NotifyDeps {
  db: SupabaseClient
  send: SendEmail
  origin: string
}

export interface NewStaffMessage {
  id: string
  caseId: string
  createdAt: string
}

type Outcome = { status: EmailStatus; error: string | null }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// PostgREST timestamps share one format and Postgres drops trailing zeros, so string
// order matches time order ('+' < '.' < digits). Ties fall back to id order.
const isEarlier = (a: { id: string; created_at: string }, b: { id: string; createdAt: string }) =>
  a.created_at < b.createdAt || (a.created_at === b.createdAt && a.id < b.id)

/** Email only for the first unread Manna message; never the message text. */
export async function decideEmail(deps: NotifyDeps, msg: NewStaffMessage): Promise<Outcome> {
  const unread = await deps.db
    .from('eb3_messages')
    .select('id, created_at')
    .eq('eb3_case_id', msg.caseId)
    .eq('sender', 'staff')
    .is('client_read_at', null)
  if (unread.error) return { status: 'failed', error: unread.error.message }
  const rows = (unread.data ?? []) as { id: string; created_at: string }[]
  if (rows.some((r) => r.id !== msg.id && isEarlier(r, msg))) return { status: 'skipped', error: SKIP_UNREAD }

  const kase = await deps.db
    .from('eb3_cases')
    .select('client:clients!eb3_cases_client_id_fkey(email, first_name, last_name)')
    .eq('id', msg.caseId)
    .maybeSingle()
  if (kase.error) return { status: 'failed', error: kase.error.message }
  const client = (kase.data as { client: { email: string | null; first_name: string; last_name: string } | null } | null)?.client ?? null
  const to = client?.email?.trim() ?? ''
  if (!EMAIL.test(to)) return { status: 'skipped', error: SKIP_NO_EMAIL }

  const email = renderMessageEmail({ clientName: [client?.first_name, client?.last_name].filter(Boolean).join(' '), origin: deps.origin })
  const sent = await deps.send({ to, ...email })
  return sent.ok ? { status: 'sent', error: null } : { status: 'failed', error: sent.error }
}

/** Runs after the response; records the outcome and never throws. */
export async function notifyClientOfMessage(deps: NotifyDeps, msg: NewStaffMessage): Promise<void> {
  let outcome: Outcome
  try {
    outcome = await decideEmail(deps, msg)
  } catch (error) {
    outcome = { status: 'failed', error: error instanceof Error ? error.message : 'Unknown error while sending.' }
  }
  try {
    const saved = await setEmailStatus(deps.db, msg.id, outcome.status, outcome.error)
    if (!saved.ok) console.error('[eb3] saving message email status failed', saved.error)
  } catch (error) {
    console.error('[eb3] saving message email status failed', error)
  }
}
```

- [ ] **Step 8: Run all three test files and tsc**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/messages-db.test.ts __tests__/lib/eb3/message-email.test.ts __tests__/lib/eb3/message-notify.test.ts && npx tsc --noEmit`
Expected: PASS, tsc clean.

- [ ] **Step 9: Commit**

```bash
git add apps/internal_app/src/lib/eb3/messages-db.ts apps/internal_app/src/lib/eb3/message-email.ts apps/internal_app/src/lib/eb3/message-notify.ts apps/internal_app/__tests__/lib/eb3/messages-db.test.ts apps/internal_app/__tests__/lib/eb3/message-email.test.ts apps/internal_app/__tests__/lib/eb3/message-notify.test.ts
git commit -m "feat(eb3): staff message data layer and the new-message email

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Internal actions + Messages card on the EB-3 case page

**Files:**
- Create: `apps/internal_app/src/actions/eb3-messages.ts`
- Create: `apps/internal_app/src/components/eb3/Eb3Messages.tsx`
- Modify: `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`
- Test: `apps/internal_app/__tests__/actions/eb3-messages.test.ts`
- Test: `apps/internal_app/__tests__/components/eb3/messages.test.tsx`

**Interfaces:**
- Consumes (Task 2): `checkBody`, `listMessages`, `insertStaffMessage`, `markClientMessagesRead`, `listInbox`, `Eb3Message`, `InboxRow`, `SKIP_NO_EMAIL` from `@/lib/eb3/messages-db`; `notifyClientOfMessage` from `@/lib/eb3/message-notify`. Existing: `sendWithResend` (`@/lib/jobs/mailer`), `websiteOrigin()` (`@/lib/portal/links`), `isUuid` (`@/lib/jobs/validation`), `createClient` (`@/lib/supabase/server`), `clientName` (`@/lib/eb3/list`).
- Produces:
  - `getEb3Messages(caseId: string): Promise<Eb3Message[]>`: lists, then marks unread client messages read. The returned list shows the state from before marking.
  - `sendStaffMessage(caseId: string, formData: FormData): Promise<Result<null>>`: field `body`.
  - `getMessageInbox(): Promise<InboxRow[]>`, used by Task 4.
  - `<Eb3Messages caseId clientName messages />` and `emailLabel(m)`.

- [ ] **Step 1: Read the Next 16 `after` docs**

Run: `ls apps/internal_app/node_modules/next/dist/docs/ && grep -ril "unstable_after\|export function after\|\bafter(" apps/internal_app/node_modules/next/dist/docs | head`
Read the `after` page found. Confirm that `after` is imported from `next/server` and that a Server Action may call it. The Supabase client is created **before** `after` is called and passed in, so the callback never reads `cookies()` itself.

- [ ] **Step 2: Write the failing action test**

```ts
// apps/internal_app/__tests__/actions/eb3-messages.test.ts
import { getEb3Messages, getMessageInbox, sendStaffMessage } from '@/actions/eb3-messages'
import { createClient } from '@/lib/supabase/server'
import { notifyClientOfMessage } from '@/lib/eb3/message-notify'
import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { fakeSupabase, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/eb3/message-notify', () => ({ notifyClientOfMessage: jest.fn().mockResolvedValue(undefined) }))
jest.mock('next/server', () => ({ after: jest.fn((task: () => unknown) => { void task() }) }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))

const CASE = '11111111-1111-4111-8111-111111111111'
const MSG = '44444444-4444-4444-8444-444444444444'

function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}
const form = (body: string) => {
  const f = new FormData()
  f.set('body', body)
  return f
}

beforeEach(() => jest.clearAllMocks())

describe('sendStaffMessage', () => {
  it('refuses a bad case id or an empty body before touching the database', async () => {
    expect(await sendStaffMessage('nope', form('Hi'))).toEqual({ ok: false, error: 'Unknown case.' })
    expect(await sendStaffMessage(CASE, form('   '))).toEqual({ ok: false, error: 'Write a message first.' })
    expect(createClient).not.toHaveBeenCalled()
  })

  it('saves the trimmed message, then schedules the email with the saved time', async () => {
    const fake = useDb(() => ({ data: { id: MSG, created_at: '2026-12-06T12:00:00Z' } }))
    expect(await sendStaffMessage(CASE, form('  Hello  '))).toEqual({ ok: true, value: null })
    expect(fake.ops[0].payload).toEqual({ eb3_case_id: CASE, sender: 'staff', body: 'Hello' })
    expect(after).toHaveBeenCalledTimes(1)
    expect(notifyClientOfMessage).toHaveBeenCalledWith(
      expect.objectContaining({ db: fake.client, origin: expect.stringMatching(/^https?:\/\//) }),
      { id: MSG, caseId: CASE, createdAt: '2026-12-06T12:00:00Z' },
    )
    expect(revalidatePath).toHaveBeenCalledWith(`/eb3/${CASE}`)
    expect(revalidatePath).toHaveBeenCalledWith('/eb3/messages')
  })

  it('returns the save error and sends nothing', async () => {
    useDb(() => ({ error: { message: 'denied' } }))
    expect(await sendStaffMessage(CASE, form('Hello'))).toEqual({ ok: false, error: 'denied' })
    expect(after).not.toHaveBeenCalled()
  })
})

describe('getEb3Messages', () => {
  const row = (over: object) => ({ id: 'a', sender: 'client', body: 'Hi', created_at: '2026-12-06T10:00:00Z', client_read_at: null, staff_read_at: null, email_status: null, email_error: null, author: null, ...over })

  it('marks unread client messages read but returns them as they were', async () => {
    const fake = useDb((op) => (op.action === 'update' ? { data: [{ id: 'a' }] } : { data: [row({})] }))
    const list = await getEb3Messages(CASE)
    expect(list[0].staff_read_at).toBeNull()
    expect(fake.ops.some((o) => o.action === 'update')).toBe(true)
  })

  it('does not write when nothing is unread, and returns [] for a bad id', async () => {
    const fake = useDb(() => ({ data: [row({ staff_read_at: '2026-12-06T11:00:00Z' })] }))
    await getEb3Messages(CASE)
    expect(fake.ops.some((o) => o.action === 'update')).toBe(false)
    expect(await getEb3Messages('nope')).toEqual([])
  })
})

describe('getMessageInbox', () => {
  it('reads the inbox', async () => {
    useDb(() => ({ data: [] }))
    expect(await getMessageInbox()).toEqual([])
  })
})
```

- [ ] **Step 3: Run it to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/actions/eb3-messages.test.ts`
Expected: FAIL with "Cannot find module '@/actions/eb3-messages'".

- [ ] **Step 4: Implement the actions**

```ts
// apps/internal_app/src/actions/eb3-messages.ts
'use server'

import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import { sendWithResend } from '@/lib/jobs/mailer'
import { websiteOrigin } from '@/lib/portal/links'
import type { Result } from '@/lib/jobs/types'
import * as messages from '@/lib/eb3/messages-db'
import { notifyClientOfMessage } from '@/lib/eb3/message-notify'

// Thin Next.js boundary over src/lib/eb3/messages-db.ts. Access is decided by RLS (migration 029).

/** The case conversation; opening it marks the client's messages read (the list shows them as they were). */
export async function getEb3Messages(caseId: string): Promise<messages.Eb3Message[]> {
  if (!isUuid(caseId)) return []
  const db = await createClient()
  const list = await messages.listMessages(db, caseId)
  if (list.some((m) => m.sender === 'client' && m.staff_read_at === null)) {
    const marked = await messages.markClientMessagesRead(db, caseId)
    if (!marked.ok) console.error('[eb3] marking messages read failed', marked.error)
  }
  return list
}

export async function sendStaffMessage(caseId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId)) return { ok: false, error: 'Unknown case.' }
  const body = messages.checkBody(formData.get('body'))
  if (!body.ok) return body
  const db = await createClient()
  const saved = await messages.insertStaffMessage(db, caseId, body.value)
  if (!saved.ok) return saved
  // The client was created inside the request, so the email step never reads cookies after the response.
  after(() =>
    notifyClientOfMessage(
      { db, send: sendWithResend, origin: websiteOrigin() },
      { id: saved.value.id, caseId, createdAt: saved.value.created_at },
    ),
  )
  revalidatePath(`/eb3/${caseId}`)
  revalidatePath('/eb3/messages')
  return { ok: true, value: null }
}

export async function getMessageInbox(): Promise<messages.InboxRow[]> {
  return messages.listInbox(await createClient())
}
```

- [ ] **Step 5: Write the failing component test**

```tsx
// apps/internal_app/__tests__/components/eb3/messages.test.tsx
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Eb3Messages, emailLabel } from '@/components/eb3/Eb3Messages'
import { sendStaffMessage } from '@/actions/eb3-messages'
import type { Eb3Message } from '@/lib/eb3/messages-db'

jest.mock('@/actions/eb3-messages', () => ({ sendStaffMessage: jest.fn() }))

const msg = (over: Partial<Eb3Message>): Eb3Message => ({
  id: 'm', sender: 'client', body: 'Hi', created_at: '2026-12-06T16:00:00Z', client_read_at: null, staff_read_at: null,
  email_status: null, email_error: null, author_name: null, ...over,
})

describe('emailLabel', () => {
  it('names every email outcome on staff messages only', () => {
    expect(emailLabel(msg({ sender: 'client' }))).toBeNull()
    expect(emailLabel(msg({ sender: 'staff', email_status: 'sent' }))).toBe('Email sent')
    expect(emailLabel(msg({ sender: 'staff', email_status: 'skipped', email_error: 'Client had unread messages' }))).toBe('No email (client had unread messages)')
    expect(emailLabel(msg({ sender: 'staff', email_status: 'skipped', email_error: 'No email on file' }))).toBe('No email on file')
    expect(emailLabel(msg({ sender: 'staff', email_status: 'failed', email_error: 'Resend down' }))).toBe('Email failed: Resend down')
    expect(emailLabel(msg({ sender: 'staff', email_status: null }))).toBe('Email pending')
  })
})

describe('Eb3Messages', () => {
  beforeEach(() => jest.mocked(sendStaffMessage).mockResolvedValue({ ok: true, value: null }))

  it('shows the empty state', () => {
    render(<Eb3Messages caseId="c1" clientName="Tran, Lan" messages={[]} />)
    expect(screen.getByText(/No messages yet/)).toBeInTheDocument()
  })

  it('shows both sides with names, new marker, email status and seen', () => {
    render(
      <Eb3Messages
        caseId="c1"
        clientName="Tran, Lan"
        messages={[
          msg({ id: 'a', body: 'When is my interview?' }),
          msg({ id: 'b', sender: 'staff', body: 'Next month', author_name: 'Chris', email_status: 'sent', client_read_at: '2026-12-06T18:00:00Z' }),
        ]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Messages (1 new)' })).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Conversation' })
    expect(within(list).getByText('Tran, Lan · New')).toBeInTheDocument()
    expect(within(list).getByText('Chris · Manna')).toBeInTheDocument()
    expect(within(list).getByText(/Email sent · Seen by client/)).toBeInTheDocument()
  })

  it('renders markup in a message as plain text', () => {
    const { container } = render(<Eb3Messages caseId="c1" clientName="Tran, Lan" messages={[msg({ body: '<script>alert(1)</script>' })]} />)
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument()
    expect(container.querySelector('script')).toBeNull()
  })

  it('sends the reply and clears the box', async () => {
    render(<Eb3Messages caseId="c1" clientName="Tran, Lan" messages={[]} />)
    const box = screen.getByLabelText('Reply to the client') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: 'Hello Lan' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(sendStaffMessage).toHaveBeenCalledWith('c1', expect.any(FormData)))
    expect((jest.mocked(sendStaffMessage).mock.calls[0][1] as FormData).get('body')).toBe('Hello Lan')
    await waitFor(() => expect(box.value).toBe(''))
  })

  it('keeps the text and shows the error when sending fails', async () => {
    jest.mocked(sendStaffMessage).mockResolvedValue({ ok: false, error: 'Write a message first.' })
    render(<Eb3Messages caseId="c1" clientName="Tran, Lan" messages={[]} />)
    const box = screen.getByLabelText('Reply to the client') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: 'Draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Write a message first.')
    expect(box.value).toBe('Draft')
  })
})
```

- [ ] **Step 6: Run it to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/components/eb3/messages.test.tsx`
Expected: FAIL with "Cannot find module '@/components/eb3/Eb3Messages'".

- [ ] **Step 7: Implement the card**

```tsx
// apps/internal_app/src/components/eb3/Eb3Messages.tsx
'use client'

import { useRef, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { sendStaffMessage } from '@/actions/eb3-messages'
import { MESSAGE_MAX, SKIP_NO_EMAIL, type Eb3Message } from '@/lib/eb3/messages-db'

const AREA =
  'min-h-20 w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

const texasTime = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

/** What happened to the "new message" email for a staff message; null for client messages. */
export function emailLabel(m: Pick<Eb3Message, 'sender' | 'email_status' | 'email_error'>): string | null {
  if (m.sender !== 'staff') return null
  if (m.email_status === 'sent') return 'Email sent'
  if (m.email_status === 'failed') return `Email failed: ${m.email_error ?? 'unknown error'}`
  if (m.email_status === 'skipped') return m.email_error === SKIP_NO_EMAIL ? 'No email on file' : 'No email (client had unread messages)'
  return 'Email pending'
}

export function Eb3Messages({ caseId, clientName, messages }: { caseId: string; clientName: string; messages: Eb3Message[] }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)
  const unread = messages.filter((m) => m.sender === 'client' && m.staff_read_at === null).length

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await sendStaffMessage(caseId, data)
        if (result.ok) formRef.current?.reset()
        else setError(result.error)
      } catch {
        setError('Could not send. Try again.')
      }
    })
  }

  return (
    <section aria-label="Messages" className="rounded-lg border border-line bg-background">
      <div className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">Messages{unread > 0 ? ` (${unread} new)` : ''}</h2>
      </div>
      {messages.length === 0 ? (
        <p className="px-4 py-4 text-sm text-fg-tertiary">No messages yet. Write to the client below; they get an email that a message is waiting.</p>
      ) : (
        <ol aria-label="Conversation" className="max-h-[28rem] space-y-3 overflow-y-auto px-4 py-3">
          {messages.map((m) => {
            const staff = m.sender === 'staff'
            return (
              <li key={m.id} className={`flex flex-col ${staff ? 'items-end' : 'items-start'}`}>
                <p className="mb-1 text-xs text-fg-tertiary">
                  {staff ? `${m.author_name ?? 'Manna'} · Manna` : `${clientName}${m.staff_read_at === null ? ' · New' : ''}`}
                </p>
                <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${staff ? 'bg-primary text-primary-foreground' : 'border border-line bg-canvas text-fg'}`}>
                  {m.body}
                </p>
                <p className="mt-1 text-xs text-fg-tertiary">
                  {texasTime(m.created_at)}
                  {staff ? ` · ${emailLabel(m)}${m.client_read_at ? ' · Seen by client' : ''}` : ''}
                </p>
              </li>
            )
          })}
        </ol>
      )}
      {error && <p role="alert" className="px-4 text-sm text-red-600">{error}</p>}
      <form ref={formRef} onSubmit={submit} className="space-y-2 border-t border-line px-4 py-3">
        <label htmlFor={`message-${caseId}`} className="sr-only">Reply to the client</label>
        <textarea id={`message-${caseId}`} name="body" required maxLength={MESSAGE_MAX} placeholder="Write to the client (they will see this)" className={AREA} />
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={pending}>{pending ? 'Sending…' : 'Send'}</Button>
        </div>
      </form>
    </section>
  )
}
```

Note: `MESSAGE_MAX` and `SKIP_NO_EMAIL` are plain constants in `messages-db.ts`. That file imports only types at runtime, so importing it into a client component pulls in no server code.

- [ ] **Step 8: Wire the card into the case page**

In `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`:
- Add imports:

```tsx
import { Eb3Messages } from '@/components/eb3/Eb3Messages'
import { getEb3Messages } from '@/actions/eb3-messages'
```

- Replace the line `const tasks = await listTasksFor(await createClient(), { kind: 'eb3', id: eb3.id }).catch((error: unknown) => {` and its block (up to its closing `})`) with:

```tsx
  const [tasks, messages] = await Promise.all([
    listTasksFor(await createClient(), { kind: 'eb3', id: eb3.id }).catch((error: unknown) => {
      console.error('[eb3] tasks failed', error)
      return []
    }),
    getEb3Messages(eb3.id).catch((error: unknown) => {
      console.error('[eb3] messages failed', error)
      return []
    }),
  ])
```

- In the right column, put the card first:

```tsx
          <div className="space-y-4">
            <Eb3Messages caseId={eb3.id} clientName={clientName(eb3.client)} messages={messages} />
            <TasksPanel tasks={tasks} link={{ kind: 'eb3', id: eb3.id }} today={today} />
```

- [ ] **Step 9: Run the tests, tsc and lint**

Run: `cd apps/internal_app && npx jest __tests__/actions/eb3-messages.test.ts __tests__/components/eb3 && npx tsc --noEmit && npx eslint . 2>&1 | tail -3`
Expected: PASS, tsc clean, lint still `✖ 77 problems`.

- [ ] **Step 10: Commit**

```bash
git add apps/internal_app/src/actions/eb3-messages.ts apps/internal_app/src/components/eb3/Eb3Messages.tsx "apps/internal_app/src/app/(app)/eb3/[id]/page.tsx" apps/internal_app/__tests__/actions/eb3-messages.test.ts apps/internal_app/__tests__/components/eb3/messages.test.tsx
git commit -m "feat(eb3): Messages card on the case page with the client email

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Internal "Client messages" inbox + sidebar count

**Files:**
- Create: `apps/internal_app/src/components/eb3/Eb3MessageInbox.tsx`
- Create: `apps/internal_app/src/app/(app)/eb3/messages/page.tsx`
- Modify: `apps/internal_app/src/components/layout/nav-config.ts`
- Modify: `apps/internal_app/src/components/layout/AppSidebar.tsx`
- Modify: `apps/internal_app/src/app/(app)/layout.tsx`
- Test: `apps/internal_app/__tests__/components/eb3/message-inbox.test.tsx`
- Test: `apps/internal_app/__tests__/components/layout/nav-config.test.ts` (existing)

**Interfaces:**
- Consumes: `InboxRow` and `countUnreadClientMessages(db)` from Task 2; `getMessageInbox()` from Task 3; `PageHeader` (`icon`, `title`, `breadcrumb`).
- Produces: `buildNav({ isAdmin, pendingDeletions, dueTasks?, unreadMessages? })` adds `{ href: '/eb3/messages', label: 'Client messages' }` right after EB-3, with `badge` when > 0. `AppSidebar` gets the prop `unreadMessages: number`.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/internal_app/__tests__/components/eb3/message-inbox.test.tsx
import { render, screen, within } from '@testing-library/react'
import { Eb3MessageInbox } from '@/components/eb3/Eb3MessageInbox'

describe('Eb3MessageInbox', () => {
  it('shows the empty state', () => {
    render(<Eb3MessageInbox rows={[]} />)
    expect(screen.getByText('No unread messages from clients.')).toBeInTheDocument()
  })

  it('lists each case with name, count, preview and a link to the case', () => {
    render(<Eb3MessageInbox rows={[{ caseId: 'c1', clientName: 'Tran, Lan', unread: 2, lastAt: '2026-12-06T16:00:00Z', preview: 'When is my interview?' }]} />)
    const item = screen.getByRole('link', { name: /Tran, Lan/ })
    expect(item.getAttribute('href')).toBe('/eb3/c1')
    expect(within(item).getByText('2 new')).toBeInTheDocument()
    expect(within(item).getByText('When is my interview?')).toBeInTheDocument()
    expect(within(item).getByText(/Dec 6, 2026/)).toBeInTheDocument()
  })
})
```

Add to the existing `__tests__/components/layout/nav-config.test.ts`, inside `describe('buildNav', …)`:

```ts
  it('puts the unread client message count on Client messages, right after EB-3', () => {
    const items = buildNav({ isAdmin: false, pendingDeletions: 0, unreadMessages: 4 }).flatMap((g) => g.items)
    const at = items.findIndex((i) => i.href === '/eb3/messages')
    expect(items[at - 1].href).toBe('/eb3')
    expect(items[at].label).toBe('Client messages')
    expect(items[at].badge).toBe(4)
    expect(buildNav({ isAdmin: false, pendingDeletions: 0 }).flatMap((g) => g.items).find((i) => i.href === '/eb3/messages')?.badge).toBeUndefined()
  })
```

In the same file, update the expected list in `'shows every entry to admins, in menu order'` by inserting `'/eb3/messages',` right after `'/eb3',`.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/internal_app && npx jest __tests__/components/eb3/message-inbox.test.tsx __tests__/components/layout/nav-config.test.ts`
Expected: FAIL. The inbox module is not found and the nav entry is missing.

- [ ] **Step 3: Implement the inbox, page, nav, sidebar and layout**

```tsx
// apps/internal_app/src/components/eb3/Eb3MessageInbox.tsx
import Link from 'next/link'
import type { InboxRow } from '@/lib/eb3/messages-db'

const texasTime = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

export function Eb3MessageInbox({ rows }: { rows: InboxRow[] }) {
  if (rows.length === 0) {
    return <p className="rounded-lg border border-line bg-background px-4 py-6 text-sm text-fg-tertiary">No unread messages from clients.</p>
  }
  return (
    <ul aria-label="Unread client messages" className="divide-y divide-line-light rounded-lg border border-line bg-background">
      {rows.map((r) => (
        <li key={r.caseId}>
          <Link href={`/eb3/${r.caseId}`} className="block space-y-0.5 px-4 py-3 hover:bg-canvas">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium text-fg">{r.clientName}</span>
              <span className="shrink-0 text-xs text-fg-tertiary">{texasTime(r.lastAt)}</span>
            </div>
            <p className="text-xs font-medium text-primary">{r.unread} new</p>
            <p className="truncate text-sm text-fg-secondary">{r.preview}</p>
          </Link>
        </li>
      ))}
    </ul>
  )
}
```

```tsx
// apps/internal_app/src/app/(app)/eb3/messages/page.tsx
import { MessageSquare } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Eb3MessageInbox } from '@/components/eb3/Eb3MessageInbox'
import { getMessageInbox } from '@/actions/eb3-messages'

export const dynamic = 'force-dynamic'

export default async function Eb3MessagesPage() {
  const rows = await getMessageInbox().catch((error: unknown) => {
    console.error('[eb3] message inbox failed', error)
    return null
  })
  return (
    <>
      <PageHeader icon={MessageSquare} title="Client messages" breadcrumb={[{ label: 'EB-3', href: '/eb3' }]} />
      {rows === null ? (
        <p role="alert" className="text-sm text-red-600">Could not load messages. Reload the page.</p>
      ) : (
        <Eb3MessageInbox rows={rows} />
      )}
    </>
  )
}
```

Check `Crumb` in `src/components/layout/PageHeader.tsx`. If its fields are not `label`/`href`, use its real field names.

`nav-config.ts`:
- Add `MessageSquare` to the lucide import.
- In the Records group after the EB-3 item, add `{ href: '/eb3/messages', label: 'Client messages', icon: MessageSquare },`.
- Extend `buildNav`:

```ts
export function buildNav({
  isAdmin,
  pendingDeletions,
  dueTasks = 0,
  unreadMessages = 0,
}: {
  isAdmin: boolean
  pendingDeletions: number
  dueTasks?: number
  unreadMessages?: number
}): NavGroup[] {
```

and in the badge mapping add:

```ts
          if (item.href === '/eb3/messages' && unreadMessages > 0) return { ...entry, badge: unreadMessages }
```

`AppSidebar.tsx`:
- Add `unreadMessages: number` to `AppSidebarProps`.
- Destructure it.
- Pass `buildNav({ isAdmin, pendingDeletions, dueTasks, unreadMessages })`.

`src/app/(app)/layout.tsx`:
- Import `countUnreadClientMessages` from `@/lib/eb3/messages-db`.
- Extend the `Promise.all` to `[pendingDeletions, favorites, dueTasks, unreadMessages]` with a fourth entry:

```ts
    countUnreadClientMessages(supabase).catch((error: unknown) => {
      console.error('[layout] unread message count failed', error)
      return 0
    }),
```

- Pass `unreadMessages={unreadMessages}` to `<AppSidebar …>`.
- If `MobileNavBar` or `CommandMenu` also call `buildNav`, leave them; the badge defaults to 0.

Accepted: on `/eb3/messages` both "EB-3" and "Client messages" light up, because `isNavItemActive` matches prefixes. This is not changed in this slice.

- [ ] **Step 4: Run the tests, tsc and lint**

Run: `cd apps/internal_app && npx jest __tests__/components && npx tsc --noEmit && npx eslint . 2>&1 | tail -3`
Expected: PASS, tsc clean, lint `✖ 77 problems`.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/components/eb3/Eb3MessageInbox.tsx "apps/internal_app/src/app/(app)/eb3/messages/page.tsx" apps/internal_app/src/components/layout/nav-config.ts apps/internal_app/src/components/layout/AppSidebar.tsx "apps/internal_app/src/app/(app)/layout.tsx" apps/internal_app/__tests__/components/eb3/message-inbox.test.tsx apps/internal_app/__tests__/components/layout/nav-config.test.ts
git commit -m "feat(eb3): Client messages inbox with an unread count in the sidebar

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Website messages model, parsers and RPC calls

**Files:**
- Create: `apps/website/src/lib/portal/messages.ts`
- Test: `apps/website/src/lib/portal/messages.test.ts`

**Interfaces:**
- Consumes: the RPCs from Task 1; `supabase` from `@/lib/supabase`; `EB3_STAGES`, `Eb3Stage`, `Eb3Path` from `./types`; `milestoneStages(path)` from `./milestones`; `formatDay(value, locale)` from `./model`; `PortalLocale` from `./copy`.
- Produces (exact names; used by Tasks 6–9):
  - Constants: `MESSAGE_MAX = 4000`, `MESSAGES_PAGE = 100`, `ACTIVITY_PAGE = 50`
  - `interface PortalMessage { id: string; sender: 'client' | 'staff'; author_name: string | null; body: string; created_at: string; read: boolean }`
  - `interface PortalConversation { eb3_case_id: string; unread: number; messages: PortalMessage[] }`
  - `ACTIVITY_KINDS`, `type ActivityKind`, `type ActivityLink = 'case' | 'documents' | 'family' | 'messages'`
  - `interface PortalActivity { id; kind: ActivityKind; at; stage: Eb3Stage | null; title_en: string | null; title_vi: string | null; person: string | null; status: 'approved' | 'action_required' | null; detail: string | null; link: ActivityLink }`
  - `type Loaded<T> = { ok: true; value: T } | { ok: false }`
  - `type SendFailure = 'closed' | 'rate' | 'invalid' | 'failed'`
  - Parsers: `parseConversation(raw, caseId)`, `parseUnread(raw): Record<string, number>`, `parseActivity(raw): PortalActivity[]`
  - Loaders:
    - `loadConversation(caseId, before?): Promise<Loaded<PortalConversation>>`
    - `loadUnread(): Promise<Record<string, number> | null>`
    - `sendMessage(caseId, body): Promise<{ ok: true; id: string } | { ok: false; reason: SendFailure | 'empty' | 'tooLong' }>`
    - `markMessagesRead(caseId): Promise<boolean>`
    - `loadActivity(caseId, before?): Promise<Loaded<PortalActivity[]>>`
  - Helpers:
    - `mergeMessages(a, b)`: de-dup by id, oldest first
    - `mergeActivity(a, b)`: de-dup by id, newest first
    - `lastClientMessage(list)`
    - `formatMessageTime(iso, locale, timeZone?)`
    - `visibleActivity(items, path)`: drops milestone items whose stage is not on the path
    - `groupByDay(items, locale): { day: string; items: PortalActivity[] }[]`
    - `activityHref(link, locale)`
    - `activityLine(item, copy: ActivityLineCopy, stageLabels, locale): { title: string; detail: string | null }`
  - `interface ActivityLineCopy { stage(l); note; milestone(l); documentRequested(t); documentShared(t); documentUploaded(t); documentApproved(t); documentActionRequired(t); familyResolved(n); message }`

- [ ] **Step 1: Write the failing test**

```ts
// apps/website/src/lib/portal/messages.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import {
  activityHref, activityLine, formatMessageTime, groupByDay, lastClientMessage, loadActivity, loadConversation, loadUnread,
  markMessagesRead, mergeActivity, mergeMessages, parseActivity, parseConversation, parseUnread, sendMessage, visibleActivity,
  type ActivityLineCopy, type PortalActivity, type PortalMessage,
} from './messages';

const message = (over: Partial<PortalMessage>): PortalMessage => ({ id: 'm', sender: 'client', author_name: null, body: 'Hi', created_at: '2026-12-06T10:00:00Z', read: false, ...over });
const item = (over: Partial<PortalActivity>): PortalActivity => ({
  id: 'x', kind: 'message', at: '2026-12-06T10:00:00Z', stage: null, title_en: null, title_vi: null, person: null, status: null, detail: null, link: 'messages', ...over,
});

beforeEach(() => {
  rpc.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('parseConversation', () => {
  it('keeps known fields, drops bad rows and unknown fields, and names staff', () => {
    const c = parseConversation({
      eb3_case_id: 'c1', stage: 'nvc', unread: 2, email_status: 'sent',
      messages: [
        { id: 'a', sender: 'client', author_name: 'X', body: 'Hi', created_at: '2026-12-06T10:00:00Z', read: true, email_error: 'leak' },
        { id: 'b', sender: 'staff', author_name: null, body: 'Hello', created_at: '2026-12-06T11:00:00Z', read: false },
        { id: 'c', sender: 'robot', body: 'x', created_at: '2026-12-06T12:00:00Z' },
        { id: '', sender: 'staff', body: 'x', created_at: '2026-12-06T12:00:00Z' },
        null,
      ],
    }, 'c1');
    expect(c).toEqual({
      eb3_case_id: 'c1', unread: 2,
      messages: [
        { id: 'a', sender: 'client', author_name: null, body: 'Hi', created_at: '2026-12-06T10:00:00Z', read: true },
        { id: 'b', sender: 'staff', author_name: 'Manna', body: 'Hello', created_at: '2026-12-06T11:00:00Z', read: false },
      ],
    });
  });

  it('tolerates junk', () => {
    expect(parseConversation(null, 'c9')).toEqual({ eb3_case_id: 'c9', unread: 0, messages: [] });
    expect(parseConversation({ unread: -3, messages: 'x' }, 'c9').unread).toBe(0);
  });
});

describe('parseUnread', () => {
  it('maps case ids to counts and ignores junk', () => {
    expect(parseUnread([{ eb3_case_id: 'a', unread: 3 }, { eb3_case_id: 'b', unread: 0 }, { unread: 2 }, 'x'])).toEqual({ a: 3, b: 0 });
    expect(parseUnread(null)).toEqual({});
  });
});

describe('parseActivity', () => {
  it('keeps valid items and drops unknown kinds, links and stages', () => {
    const raw = [
      { id: 'e-1', kind: 'stage', at: '2026-12-06T10:00:00Z', stage: 'nvc', link: 'case', internal_note: 'leak' },
      { id: 'e-2', kind: 'stage', at: '2026-12-06T10:00:00Z', stage: 'bogus', link: 'case' },
      { id: 'z', kind: 'secret', at: '2026-12-06T10:00:00Z', link: 'case' },
      { id: 'y', kind: 'note', at: '2026-12-06T10:00:00Z', link: 'admin' },
      { id: 'rv-1', kind: 'document_reviewed', at: '2026-12-05T10:00:00Z', title_en: 'Passport', title_vi: null, person: 'Bao Tran', status: 'action_required', detail: 'Blurry', link: 'documents' },
    ];
    expect(parseActivity(raw)).toEqual([
      item({ id: 'e-1', kind: 'stage', stage: 'nvc', link: 'case' }),
      item({ id: 'rv-1', kind: 'document_reviewed', at: '2026-12-05T10:00:00Z', title_en: 'Passport', person: 'Bao Tran', status: 'action_required', detail: 'Blurry', link: 'documents' }),
    ]);
    expect(parseActivity('nope')).toEqual([]);
  });
});

describe('loaders', () => {
  it('loadConversation passes the cursor and parses', async () => {
    rpc.mockResolvedValue({ data: { eb3_case_id: 'c1', unread: 0, messages: [] }, error: null });
    expect(await loadConversation('c1', '2026-12-06T10:00:00Z')).toEqual({ ok: true, value: { eb3_case_id: 'c1', unread: 0, messages: [] } });
    expect(rpc).toHaveBeenCalledWith('portal_my_messages', { p_eb3_case_id: 'c1', p_before: '2026-12-06T10:00:00Z' });
  });

  it('loaders never throw', async () => {
    rpc.mockRejectedValue(new Error('offline'));
    expect(await loadConversation('c1')).toEqual({ ok: false });
    expect(await loadActivity('c1')).toEqual({ ok: false });
    expect(await loadUnread()).toBeNull();
    expect(await markMessagesRead('c1')).toBe(false);
    expect((await sendMessage('c1', 'Hi'))).toEqual({ ok: false, reason: 'failed' });
  });

  it('loadActivity and loadUnread call their RPCs', async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await loadActivity('c1')).toEqual({ ok: true, value: [] });
    expect(rpc).toHaveBeenLastCalledWith('portal_my_activity', { p_eb3_case_id: 'c1', p_before: null });
    rpc.mockResolvedValueOnce({ data: [{ eb3_case_id: 'c1', unread: 1 }], error: null });
    expect(await loadUnread()).toEqual({ c1: 1 });
    expect(rpc).toHaveBeenLastCalledWith('portal_unread_messages');
  });

  it('markMessagesRead reports success', async () => {
    rpc.mockResolvedValue({ data: 2, error: null });
    expect(await markMessagesRead('c1')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('portal_mark_messages_read', { p_eb3_case_id: 'c1' });
  });
});

describe('sendMessage', () => {
  it('refuses empty and too-long text without calling the server', async () => {
    expect(await sendMessage('c1', '  \n ')).toEqual({ ok: false, reason: 'empty' });
    expect(await sendMessage('c1', 'x'.repeat(4001))).toEqual({ ok: false, reason: 'tooLong' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('sends trimmed text and returns the id', async () => {
    rpc.mockResolvedValue({ data: 'new-id', error: null });
    expect(await sendMessage('c1', '  Hello ')).toEqual({ ok: true, id: 'new-id' });
    expect(rpc).toHaveBeenCalledWith('portal_send_message', { p_eb3_case_id: 'c1', p_body: 'Hello' });
  });

  it('maps server errors to readable reasons', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'Unknown case.' } });
    expect(await sendMessage('c1', 'Hi')).toEqual({ ok: false, reason: 'closed' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '22023', message: 'Too many messages. Please wait a little.' } });
    expect(await sendMessage('c1', 'Hi')).toEqual({ ok: false, reason: 'rate' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '22023', message: 'Write a message (1 to 4000 characters).' } });
    expect(await sendMessage('c1', 'Hi')).toEqual({ ok: false, reason: 'invalid' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '500', message: 'boom' } });
    expect(await sendMessage('c1', 'Hi')).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('helpers', () => {
  it('mergeMessages de-duplicates and sorts oldest first', () => {
    const a = message({ id: 'a', created_at: '2026-12-06T10:00:00Z' });
    const b = message({ id: 'b', created_at: '2026-12-06T11:00:00Z' });
    const bRead = { ...b, read: true };
    expect(mergeMessages([b], [a, bRead])).toEqual([a, bRead]);
  });

  it('mergeActivity de-duplicates and sorts newest first', () => {
    expect(mergeActivity([item({ id: '1', at: '2026-12-01T00:00:00Z' })], [item({ id: '2', at: '2026-12-02T00:00:00Z' }), item({ id: '1', at: '2026-12-01T00:00:00Z' })]).map((i) => i.id)).toEqual(['2', '1']);
  });

  it('lastClientMessage finds the newest client message', () => {
    expect(lastClientMessage([message({ id: 'a' }), message({ id: 'b' }), message({ id: 'c', sender: 'staff' })])?.id).toBe('b');
    expect(lastClientMessage([message({ sender: 'staff' })])).toBeNull();
  });

  it('formatMessageTime shows day and time in the given zone', () => {
    expect(formatMessageTime('2026-12-06T10:05:00Z', 'en', 'UTC')).toMatch(/Dec 6.*10:05/);
    expect(formatMessageTime('2026-12-06T10:05:00Z', 'vi', 'UTC')).toContain('10:05');
    expect(formatMessageTime('not a date', 'en')).toBe('');
  });

  it('visibleActivity drops milestone notes for stages not on this path', () => {
    const items = [item({ id: 'm-nvc', kind: 'milestone', stage: 'nvc' }), item({ id: 'ms-1' })];
    expect(visibleActivity(items, 'us_aos').map((i) => i.id)).toEqual(['ms-1']);
    expect(visibleActivity(items, 'vn_consular').map((i) => i.id)).toEqual(['m-nvc', 'ms-1']);
  });

  it('groupByDay groups by the Texas day in order', () => {
    const groups = groupByDay([
      item({ id: '1', at: '2026-12-06T18:00:00Z' }),
      item({ id: '2', at: '2026-12-06T15:00:00Z' }),
      item({ id: '3', at: '2026-12-05T15:00:00Z' }),
    ], 'en');
    expect(groups.map((g) => [g.day, g.items.map((i) => i.id)])).toEqual([['Dec 6, 2026', ['1', '2']], ['Dec 5, 2026', ['3']]]);
  });

  it('activityHref points at the portal section', () => {
    expect(activityHref('case', 'vi')).toBe('/vi/portal/case');
    expect(activityHref('messages', 'en')).toBe('/en/portal/messages');
  });

  it('activityLine builds a title per kind, in the right language, with the person', () => {
    const copy: ActivityLineCopy = {
      stage: (l) => `Stage ${l}`, note: 'Note', milestone: (l) => `Milestone ${l}`,
      documentRequested: (t) => `Asked ${t}`, documentShared: (t) => `Shared ${t}`, documentUploaded: (t) => `Uploaded ${t}`,
      documentApproved: (t) => `Approved ${t}`, documentActionRequired: (t) => `Fix ${t}`, familyResolved: (n) => `Fixed ${n}`, message: 'Msg',
    };
    const labels = { nvc: 'NVC' } as Record<string, string> as Parameters<typeof activityLine>[2];
    expect(activityLine(item({ kind: 'stage', stage: 'nvc' }), copy, labels, 'en')).toEqual({ title: 'Stage NVC', detail: null });
    expect(activityLine(item({ kind: 'note', detail: 'Hi' }), copy, labels, 'en')).toEqual({ title: 'Note', detail: 'Hi' });
    expect(activityLine(item({ kind: 'document_requested', title_en: 'Passport', title_vi: 'Hộ chiếu', person: 'Bao Tran' }), copy, labels, 'vi').title).toBe('Asked Hộ chiếu (Bao Tran)');
    expect(activityLine(item({ kind: 'document_shared', title_en: 'Agreement', title_vi: null }), copy, labels, 'vi').title).toBe('Shared Agreement');
    expect(activityLine(item({ kind: 'document_reviewed', title_en: 'Passport', status: 'action_required', detail: 'Blurry' }), copy, labels, 'en')).toEqual({ title: 'Fix Passport', detail: 'Blurry' });
    expect(activityLine(item({ kind: 'document_reviewed', title_en: 'Passport', status: 'approved', detail: 'ignored' }), copy, labels, 'en')).toEqual({ title: 'Approved Passport', detail: null });
    expect(activityLine(item({ kind: 'family_resolved', title_en: 'Bao Tran', detail: 'Done' }), copy, labels, 'en')).toEqual({ title: 'Fixed Bao Tran', detail: 'Done' });
    expect(activityLine(item({ kind: 'message' }), copy, labels, 'en')).toEqual({ title: 'Msg', detail: null });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/website && npx vitest run src/lib/portal/messages.test.ts`
Expected: FAIL with "Failed to resolve import './messages'".

- [ ] **Step 3: Implement `messages.ts`**

```ts
// apps/website/src/lib/portal/messages.ts
import { supabase } from '@/lib/supabase';
import type { PortalLocale } from './copy';
import { milestoneStages } from './milestones';
import { formatDay } from './model';
import { EB3_STAGES, type Eb3Path, type Eb3Stage } from './types';

export const MESSAGE_MAX = 4000;
export const MESSAGES_PAGE = 100;
export const ACTIVITY_PAGE = 50;

export interface PortalMessage {
  id: string;
  sender: 'client' | 'staff';
  /** Staff first name; null on the client's own messages. */
  author_name: string | null;
  body: string;
  created_at: string;
  /** The other side has read it. */
  read: boolean;
}

export interface PortalConversation { eb3_case_id: string; unread: number; messages: PortalMessage[] }

export const ACTIVITY_KINDS = [
  'stage', 'note', 'milestone', 'document_requested', 'document_shared', 'document_uploaded', 'document_reviewed', 'family_resolved', 'message',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export type ActivityLink = 'case' | 'documents' | 'family' | 'messages';
const LINKS: readonly ActivityLink[] = ['case', 'documents', 'family', 'messages'];

export interface PortalActivity {
  id: string;
  kind: ActivityKind;
  at: string;
  stage: Eb3Stage | null;
  title_en: string | null;
  title_vi: string | null;
  person: string | null;
  status: 'approved' | 'action_required' | null;
  detail: string | null;
  link: ActivityLink;
}

export type Loaded<T> = { ok: true; value: T } | { ok: false };
export type SendFailure = 'closed' | 'rate' | 'invalid' | 'failed';

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const isStage = (v: unknown): v is Eb3Stage => typeof v === 'string' && (EB3_STAGES as readonly string[]).includes(v);

function parseMessage(raw: unknown): PortalMessage | null {
  const o = obj(raw);
  if (!o) return null;
  const id = str(o.id);
  const created_at = str(o.created_at);
  if (!id || !created_at || typeof o.body !== 'string' || (o.sender !== 'client' && o.sender !== 'staff')) return null;
  return {
    id,
    sender: o.sender,
    author_name: o.sender === 'staff' ? str(o.author_name) ?? 'Manna' : null,
    body: o.body,
    created_at,
    read: o.read === true,
  };
}

export function parseConversation(raw: unknown, caseId: string): PortalConversation {
  const o = obj(raw) ?? {};
  const messages = Array.isArray(o.messages) ? o.messages.map(parseMessage).filter((m): m is PortalMessage => m !== null) : [];
  return { eb3_case_id: str(o.eb3_case_id) ?? caseId, unread: count(o.unread), messages };
}

export function parseUnread(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!Array.isArray(raw)) return out;
  for (const row of raw) {
    const o = obj(row);
    const id = o ? str(o.eb3_case_id) : null;
    if (o && id) out[id] = count(o.unread);
  }
  return out;
}

function parseItem(raw: unknown): PortalActivity | null {
  const o = obj(raw);
  if (!o) return null;
  const id = str(o.id);
  const at = str(o.at);
  const kind = (ACTIVITY_KINDS as readonly string[]).includes(o.kind as string) ? (o.kind as ActivityKind) : null;
  const link = LINKS.includes(o.link as ActivityLink) ? (o.link as ActivityLink) : null;
  if (!id || !at || !kind || !link) return null;
  const stage = isStage(o.stage) ? o.stage : null;
  if ((kind === 'stage' || kind === 'milestone') && !stage) return null;
  return {
    id, kind, at, stage, link,
    title_en: str(o.title_en),
    title_vi: str(o.title_vi),
    person: str(o.person),
    status: o.status === 'approved' || o.status === 'action_required' ? o.status : null,
    detail: str(o.detail),
  };
}

export function parseActivity(raw: unknown): PortalActivity[] {
  return Array.isArray(raw) ? raw.map(parseItem).filter((i): i is PortalActivity => i !== null) : [];
}

// ── server calls (never throw) ──────────────────────────────────────────
export async function loadConversation(caseId: string, before: string | null = null): Promise<Loaded<PortalConversation>> {
  try {
    const res = await supabase.rpc('portal_my_messages', { p_eb3_case_id: caseId, p_before: before });
    if (res.error) {
      console.error('portal_my_messages failed', res.error);
      return { ok: false };
    }
    return { ok: true, value: parseConversation(res.data, caseId) };
  } catch (error) {
    console.error('portal_my_messages failed', error);
    return { ok: false };
  }
}

export async function loadUnread(): Promise<Record<string, number> | null> {
  try {
    const res = await supabase.rpc('portal_unread_messages');
    if (res.error) {
      console.error('portal_unread_messages failed', res.error);
      return null;
    }
    return parseUnread(res.data);
  } catch (error) {
    console.error('portal_unread_messages failed', error);
    return null;
  }
}

export async function sendMessage(caseId: string, body: string): Promise<{ ok: true; id: string } | { ok: false; reason: SendFailure | 'empty' | 'tooLong' }> {
  const text = body.trim();
  if (text === '') return { ok: false, reason: 'empty' };
  if (text.length > MESSAGE_MAX) return { ok: false, reason: 'tooLong' };
  try {
    const res = await supabase.rpc('portal_send_message', { p_eb3_case_id: caseId, p_body: text });
    if (res.error || typeof res.data !== 'string') {
      if (res.error) console.error('portal_send_message failed', res.error);
      const code = res.error?.code;
      const message = res.error?.message ?? '';
      if (code === '42501') return { ok: false, reason: 'closed' };
      if (code === '22023') return { ok: false, reason: message.startsWith('Too many messages') ? 'rate' : 'invalid' };
      return { ok: false, reason: 'failed' };
    }
    return { ok: true, id: res.data };
  } catch (error) {
    console.error('portal_send_message failed', error);
    return { ok: false, reason: 'failed' };
  }
}

export async function markMessagesRead(caseId: string): Promise<boolean> {
  try {
    const res = await supabase.rpc('portal_mark_messages_read', { p_eb3_case_id: caseId });
    if (res.error) {
      console.error('portal_mark_messages_read failed', res.error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('portal_mark_messages_read failed', error);
    return false;
  }
}

export async function loadActivity(caseId: string, before: string | null = null): Promise<Loaded<PortalActivity[]>> {
  try {
    const res = await supabase.rpc('portal_my_activity', { p_eb3_case_id: caseId, p_before: before });
    if (res.error) {
      console.error('portal_my_activity failed', res.error);
      return { ok: false };
    }
    return { ok: true, value: parseActivity(res.data) };
  } catch (error) {
    console.error('portal_my_activity failed', error);
    return { ok: false };
  }
}

// ── pure helpers ────────────────────────────────────────────────────────
export function mergeMessages(a: PortalMessage[], b: PortalMessage[]): PortalMessage[] {
  const byId = new Map<string, PortalMessage>();
  for (const m of [...a, ...b]) byId.set(m.id, m);
  return [...byId.values()].sort((x, y) => x.created_at.localeCompare(y.created_at) || x.id.localeCompare(y.id));
}

export function mergeActivity(a: PortalActivity[], b: PortalActivity[]): PortalActivity[] {
  const byId = new Map<string, PortalActivity>();
  for (const i of [...a, ...b]) byId.set(i.id, i);
  return [...byId.values()].sort((x, y) => y.at.localeCompare(x.at) || y.id.localeCompare(x.id));
}

export function lastClientMessage(list: PortalMessage[]): PortalMessage | null {
  for (let i = list.length - 1; i >= 0; i -= 1) if (list[i].sender === 'client') return list[i];
  return null;
}

/** Day and time in the reader's own zone (tests pass one). */
export function formatMessageTime(iso: string, locale: PortalLocale, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', { timeZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
}

/** Milestone notes are validated against the path only when staff save them, so a path switch can leave stale ones. */
export function visibleActivity(items: PortalActivity[], path: Eb3Path): PortalActivity[] {
  const stages = milestoneStages(path);
  return items.filter((i) => i.kind !== 'milestone' || (i.stage !== null && stages.includes(i.stage)));
}

export function groupByDay(items: PortalActivity[], locale: PortalLocale): { day: string; items: PortalActivity[] }[] {
  const groups: { day: string; items: PortalActivity[] }[] = [];
  for (const i of items) {
    const day = formatDay(i.at, locale) ?? '';
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(i);
    else groups.push({ day, items: [i] });
  }
  return groups;
}

export const activityHref = (link: ActivityLink, locale: PortalLocale) => `/${locale}/portal/${link}`;

export interface ActivityLineCopy {
  stage: (label: string) => string;
  note: string;
  milestone: (label: string) => string;
  documentRequested: (title: string) => string;
  documentShared: (title: string) => string;
  documentUploaded: (title: string) => string;
  documentApproved: (title: string) => string;
  documentActionRequired: (title: string) => string;
  familyResolved: (name: string) => string;
  message: string;
}

export function activityLine(
  item: PortalActivity,
  copy: ActivityLineCopy,
  stageLabels: Record<Eb3Stage, string>,
  locale: PortalLocale,
): { title: string; detail: string | null } {
  const title = (locale === 'vi' ? item.title_vi ?? item.title_en : item.title_en ?? item.title_vi) ?? '';
  const doc = item.person ? `${title} (${item.person})` : title;
  const stage = item.stage ? stageLabels[item.stage] ?? item.stage : '';
  switch (item.kind) {
    case 'stage': return { title: copy.stage(stage), detail: null };
    case 'note': return { title: copy.note, detail: item.detail };
    case 'milestone': return { title: copy.milestone(stage), detail: item.detail };
    case 'document_requested': return { title: copy.documentRequested(doc), detail: null };
    case 'document_shared': return { title: copy.documentShared(doc), detail: null };
    case 'document_uploaded': return { title: copy.documentUploaded(doc), detail: null };
    case 'document_reviewed':
      return item.status === 'action_required'
        ? { title: copy.documentActionRequired(doc), detail: item.detail }
        : { title: copy.documentApproved(doc), detail: null };
    case 'family_resolved': return { title: copy.familyResolved(title), detail: item.detail };
    case 'message': return { title: copy.message, detail: null };
  }
}
```

- [ ] **Step 4: Run it to verify it passes, plus tsc**

Run: `cd apps/website && npx vitest run src/lib/portal/messages.test.ts && npx tsc --noEmit`
Expected: PASS, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/messages.ts apps/website/src/lib/portal/messages.test.ts
git commit -m "feat(portal): messages and activity model, parsers and RPC calls

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Website messages copy (EN + VI)

**Files:**
- Create: `apps/website/src/lib/portal/messages-copy.ts`
- Modify: `apps/website/src/lib/portal/copy.ts`
- Test: `apps/website/src/lib/portal/messages-copy.test.ts`

**Interfaces:**
- Consumes: `ActivityLineCopy` and `SendFailure` from `./messages` (Task 5).
- Produces: `interface MessagesCopy`, `MESSAGES_COPY: Record<PortalLocale, MessagesCopy>`, and `PORTAL_COPY[locale].messages`. Tasks 7–9 use exactly these keys.

- [ ] **Step 1: Write the failing test**

```ts
// apps/website/src/lib/portal/messages-copy.test.ts
import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { MESSAGES_COPY } from './messages-copy';

describe('MESSAGES_COPY', () => {
  it('is wired into PORTAL_COPY for both locales', () => {
    expect(PORTAL_COPY.en.messages).toBe(MESSAGES_COPY.en);
    expect(PORTAL_COPY.vi.messages).toBe(MESSAGES_COPY.vi);
  });

  it('has the same keys in both locales', () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k])).sort();
    expect(keys(MESSAGES_COPY.vi)).toEqual(keys(MESSAGES_COPY.en));
  });

  it('formats counts and titles', () => {
    expect(MESSAGES_COPY.en.unreadLabel(3)).toBe('3 unread');
    expect(MESSAGES_COPY.vi.unreadLabel(3)).toBe('3 tin chưa đọc');
    expect(MESSAGES_COPY.en.staffName('Chris')).toBe('Chris · Manna');
    expect(MESSAGES_COPY.en.charsLeft(12)).toBe('12 characters left');
    expect(MESSAGES_COPY.en.activity.documentApproved('Passport')).toBe('Passport approved');
    expect(MESSAGES_COPY.vi.activity.familyResolved('Bao Tran')).toBe('Manna đã cập nhật thông tin của Bao Tran');
  });

  it('never promises a time or an estimate', () => {
    const forbidden = /within|weeks?|months?|estimat|guarantee|khoảng|tuần|tháng|dự kiến|đảm bảo/i;
    for (const locale of ['vi', 'en'] as const) {
      const c = MESSAGES_COPY[locale];
      const a = c.activity;
      const samples = [
        JSON.stringify(c), c.unreadLabel(2), c.staffName('A'), c.charsLeft(5), a.stage('x'), a.milestone('x'), a.documentRequested('x'),
        a.documentShared('x'), a.documentUploaded('x'), a.documentApproved('x'), a.documentActionRequired('x'), a.familyResolved('x'),
      ];
      for (const s of samples) expect(s, `${locale}: ${s}`).not.toMatch(forbidden);
    }
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/website && npx vitest run src/lib/portal/messages-copy.test.ts`
Expected: FAIL with "Failed to resolve import './messages-copy'".

- [ ] **Step 3: Implement the copy**

```ts
// apps/website/src/lib/portal/messages-copy.ts
import type { PortalLocale } from './copy';
import type { ActivityLineCopy, SendFailure } from './messages';

export interface MessagesCopy {
  nav: string;
  title: string;
  intro: string;
  tabsLabel: string;
  tabConversation: string;
  tabActivity: string;
  unreadLabel: (n: number) => string;
  manna: string;
  staffName: (name: string) => string;
  conversationLabel: string;
  seen: string;
  loading: string;
  empty: string;
  loadError: string;
  retry: string;
  loadOlder: string;
  loadingOlder: string;
  composerLabel: string;
  placeholder: string;
  send: string;
  sending: string;
  charsLeft: (n: number) => string;
  docsHint: string;
  docsLink: string;
  closed: string;
  errors: Record<SendFailure | 'empty' | 'tooLong', string>;
  activity: ActivityLineCopy & {
    label: string;
    loading: string;
    empty: string;
    loadError: string;
    showMore: string;
    seeAll: string;
    open: string;
  };
}

const en: MessagesCopy = {
  nav: 'Messages',
  title: 'Messages',
  intro: 'Write to the Manna team about your case. Replies appear here.',
  tabsLabel: 'Messages sections',
  tabConversation: 'Conversation',
  tabActivity: 'Activity',
  unreadLabel: (n) => `${n} unread`,
  manna: 'Manna',
  staffName: (name) => `${name} · Manna`,
  conversationLabel: 'Conversation with Manna',
  seen: 'Seen',
  loading: 'Loading messages…',
  empty: 'Have a question? Message Manna here.',
  loadError: 'Could not load your messages.',
  retry: 'Try again',
  loadOlder: 'Load older messages',
  loadingOlder: 'Loading…',
  composerLabel: 'Your message',
  placeholder: 'Write your message…',
  send: 'Send',
  sending: 'Sending…',
  charsLeft: (n) => `${n} characters left`,
  docsHint: 'Need to send a document?',
  docsLink: 'Go to Documents',
  closed: 'This case has been closed. You can still read past messages, but new ones cannot be sent here.',
  errors: {
    empty: 'Write a message first.',
    tooLong: 'Please keep it under 4,000 characters.',
    closed: 'This case is closed, so the message was not sent.',
    rate: 'You have sent many messages in the last hour. Please wait a little and try again.',
    invalid: 'This message could not be sent. Check it and try again.',
    failed: 'Your message was not sent. Please try again.',
  },
  activity: {
    label: 'Case activity',
    loading: 'Loading updates…',
    empty: 'No updates yet.',
    loadError: 'Could not load updates.',
    showMore: 'Show more',
    seeAll: 'See all',
    open: 'View',
    stage: (label) => `Case status updated to ${label}`,
    note: 'Update from Manna',
    milestone: (label) => `${label}: update from Manna`,
    documentRequested: (title) => `Manna asked for: ${title}`,
    documentShared: (title) => `Manna sent you: ${title}`,
    documentUploaded: (title) => `You uploaded: ${title}`,
    documentApproved: (title) => `${title} approved`,
    documentActionRequired: (title) => `${title} needs changes`,
    familyResolved: (name) => `Manna updated the details for ${name}`,
    message: 'Manna sent you a message',
  },
};

const vi: MessagesCopy = {
  nav: 'Tin nhắn',
  title: 'Tin nhắn',
  intro: 'Nhắn cho đội ngũ Manna về hồ sơ của bạn. Câu trả lời sẽ hiện ở đây.',
  tabsLabel: 'Các mục của Tin nhắn',
  tabConversation: 'Trò chuyện',
  tabActivity: 'Hoạt động',
  unreadLabel: (n) => `${n} tin chưa đọc`,
  manna: 'Manna',
  staffName: (name) => `${name} · Manna`,
  conversationLabel: 'Trò chuyện với Manna',
  seen: 'Đã xem',
  loading: 'Đang tải tin nhắn…',
  empty: 'Bạn có câu hỏi? Nhắn cho Manna tại đây.',
  loadError: 'Chưa tải được tin nhắn.',
  retry: 'Thử lại',
  loadOlder: 'Xem tin nhắn cũ hơn',
  loadingOlder: 'Đang tải…',
  composerLabel: 'Tin nhắn của bạn',
  placeholder: 'Viết tin nhắn…',
  send: 'Gửi',
  sending: 'Đang gửi…',
  charsLeft: (n) => `Còn ${n} ký tự`,
  docsHint: 'Cần gửi giấy tờ?',
  docsLink: 'Vào trang Giấy tờ',
  closed: 'Hồ sơ này đã đóng. Bạn vẫn xem được tin nhắn cũ nhưng không gửi tin mới ở đây được nữa.',
  errors: {
    empty: 'Bạn hãy viết tin nhắn trước nhé.',
    tooLong: 'Bạn viết ngắn hơn 4.000 ký tự nhé.',
    closed: 'Hồ sơ đã đóng nên tin nhắn chưa được gửi.',
    rate: 'Bạn đã gửi nhiều tin trong một giờ qua. Bạn chờ một chút rồi gửi lại nhé.',
    invalid: 'Chưa gửi được tin nhắn này. Bạn kiểm tra lại rồi thử lại nhé.',
    failed: 'Tin nhắn chưa được gửi. Bạn thử lại nhé.',
  },
  activity: {
    label: 'Hoạt động của hồ sơ',
    loading: 'Đang tải cập nhật…',
    empty: 'Chưa có cập nhật nào.',
    loadError: 'Chưa tải được cập nhật.',
    showMore: 'Xem thêm',
    seeAll: 'Xem tất cả',
    open: 'Xem',
    stage: (label) => `Hồ sơ chuyển sang: ${label}`,
    note: 'Cập nhật từ Manna',
    milestone: (label) => `${label}: cập nhật từ Manna`,
    documentRequested: (title) => `Manna cần bạn gửi: ${title}`,
    documentShared: (title) => `Manna đã gửi bạn: ${title}`,
    documentUploaded: (title) => `Bạn đã tải lên: ${title}`,
    documentApproved: (title) => `${title} đã được duyệt`,
    documentActionRequired: (title) => `${title} cần sửa`,
    familyResolved: (name) => `Manna đã cập nhật thông tin của ${name}`,
    message: 'Manna đã gửi bạn một tin nhắn',
  },
};

export const MESSAGES_COPY: Record<PortalLocale, MessagesCopy> = { en, vi };
```

In `apps/website/src/lib/portal/copy.ts`:
- Add `import { MESSAGES_COPY, type MessagesCopy } from './messages-copy';`.
- Add `messages: MessagesCopy;` to `PortalCopy` after `family: FamilyCopy;`.
- Change both `Omit<PortalCopy, 'eb3Portal' | 'documents' | 'family'>` to `Omit<PortalCopy, 'eb3Portal' | 'documents' | 'family' | 'messages'>`.
- Add `messages: MESSAGES_COPY.vi` / `messages: MESSAGES_COPY.en` to the two `PORTAL_COPY` entries.

- [ ] **Step 4: Run the copy tests and tsc**

Run: `cd apps/website && npx vitest run src/lib/portal/messages-copy.test.ts src/lib/portal/copy.test.ts && npx tsc --noEmit`
Expected: PASS, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/messages-copy.ts apps/website/src/lib/portal/messages-copy.test.ts apps/website/src/lib/portal/copy.ts
git commit -m "feat(portal): messages and activity copy in English and Vietnamese

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Website unread count in the provider + Messages nav item with badge

**Files:**
- Modify: `apps/website/src/components/portal/PortalDataProvider.tsx`
- Modify: `apps/website/src/components/portal/PortalShell.tsx`
- Test: `apps/website/src/components/portal/PortalDataProvider.test.tsx`
- Test: `apps/website/src/components/portal/PortalShell.test.tsx`
- Modify (context literals only): `apps/website/src/app/[locale]/portal/(main)/page.test.tsx`, `apps/website/src/app/[locale]/portal/(main)/family/page.test.tsx`

**Interfaces:**
- Consumes: `loadUnread()` (Task 5); `PORTAL_COPY[locale].messages.nav` and `.unreadLabel(n)` (Task 6).
- Produces: `PortalContextValue` gains `unread: Record<string, number>` and `reloadUnread: () => void`. `PortalDataProvider` gains the prop `unreadLoader?: () => Promise<Record<string, number> | null>`; a `null` result keeps the previous counts.

- [ ] **Step 1: Write the failing tests**

In `PortalDataProvider.test.tsx`:
- In `Probe`, add `unread, reloadUnread` to the destructuring and render:

```tsx
      <p data-testid="unread">{JSON.stringify(unread)}</p>
      <button onClick={reloadUnread}>reload unread</button>
```

- Change `mount` to take a fourth loader and pass it:

```tsx
const noUnread = async (): Promise<Record<string, number> | null> => ({});
const mount = (
  loader: () => Promise<PortalState>,
  documentsLoader: () => Promise<DocumentsState> = noDocs,
  familyLoader: () => Promise<FamilyState> = noFamily,
  unreadLoader: () => Promise<Record<string, number> | null> = noUnread,
) =>
  render(<PortalDataProvider loader={loader} documentsLoader={documentsLoader} familyLoader={familyLoader} unreadLoader={unreadLoader}><Probe /></PortalDataProvider>);
```

- Add:

```tsx
  it('loads unread counts for EB-3 clients, reloads on demand and keeps counts when a reload fails', async () => {
    const unreadLoader = vi.fn<() => Promise<Record<string, number> | null>>()
      .mockResolvedValueOnce({ e1: 2 })
      .mockResolvedValueOnce(null);
    mount(async () => ready(['e1']), noDocs, noFamily, unreadLoader);
    await waitFor(() => expect(screen.getByTestId('unread').textContent).toBe('{"e1":2}'));
    fireEvent.click(screen.getByText('reload unread'));
    await waitFor(() => expect(unreadLoader).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('unread').textContent).toBe('{"e1":2}');
  });

  it('does not ask for unread counts without an EB-3 case', async () => {
    const unreadLoader = vi.fn(async () => ({}));
    mount(async () => ready([]), noDocs, noFamily, unreadLoader);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(unreadLoader).not.toHaveBeenCalled();
  });
```

In `PortalShell.test.tsx`, add `unread: {}, reloadUnread: () => {},` to the `context()` literal (before `...over`), then add:

```tsx
  it('adds Messages after Documents with the total unread count', () => {
    path = '/en/portal/messages';
    ctx = context(['e1', 'e2'], { unread: { e1: 2, e2: 1 } });
    render(<PortalShell><p>page</p></PortalShell>);
    const links = screen.getAllByRole('link');
    const names = links.map((l) => l.getAttribute('href'));
    expect(names.indexOf('/en/portal/messages')).toBe(names.indexOf('/en/portal/documents') + 1);
    const messages = screen.getByRole('link', { name: /Messages/ });
    expect(messages.getAttribute('aria-current')).toBe('page');
    expect(messages.textContent).toContain('3');
    expect(screen.getByLabelText('3 unread')).toBeTruthy();
  });

  it('shows no badge when nothing is unread', () => {
    ctx = context(['e1']);
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.queryByLabelText(/unread/)).toBeNull();
  });
```

In `app/[locale]/portal/(main)/page.test.tsx` and `app/[locale]/portal/(main)/family/page.test.tsx`, add `unread: {}, reloadUnread: () => {},` next to every `reloadFamily: () => {}` in a context literal so they still type-check.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/website && npx vitest run src/components/portal/PortalDataProvider.test.tsx src/components/portal/PortalShell.test.tsx`
Expected: FAIL. `unread` is undefined and there is no Messages link.

- [ ] **Step 3: Implement**

`PortalDataProvider.tsx`:
- Add `import { loadUnread } from '@/lib/portal/messages';`.
- Add to `PortalContextValue`:

```ts
  unread: Record<string, number>;
  reloadUnread: () => void;
```

- Add the prop and its default:
  - signature: `unreadLoader = loadUnread,`
  - type: `unreadLoader?: () => Promise<Record<string, number> | null>;`
- State, effect and callback (place after the family effect):

```tsx
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [unreadAttempt, setUnreadAttempt] = useState(0);

  useEffect(() => {
    if (!hasEb3) return;
    let alive = true;
    unreadLoader().then((next) => {
      if (alive && next) setUnread(next);
    });
    return () => {
      alive = false;
    };
  }, [hasEb3, unreadLoader, unreadAttempt]);

  const reloadUnread = useCallback(() => setUnreadAttempt((n) => n + 1), []);
```

Put the two `useState` lines with the other `useState` calls at the top.
- Add `unread, reloadUnread` to the `useMemo` value and to its dependency list.

`PortalShell.tsx`:
- Take `unread` from `usePortalData()`.
- Compute `const unreadTotal = Object.values(unread).reduce((a, b) => a + b, 0);`.
- Type the items as `{ href: string; label: string; active: boolean; badge?: number }[]` and add after Documents:

```tsx
    { href: `${base}/messages`, label: copy.messages.nav, active: pathname.startsWith(`${base}/messages`), badge: unreadTotal },
```

- Render the badge inside the `Link`, after `{item.label}`:

```tsx
              {item.badge ? (
                <span
                  aria-label={copy.messages.unreadLabel(item.badge)}
                  className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white"
                >
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : null}
```

- [ ] **Step 4: Run the portal tests, tsc and lint**

Run: `cd apps/website && npx vitest run src/components/portal "src/app/[locale]/portal" && npx tsc --noEmit && npx eslint src/components/portal src/lib/portal "src/app/[locale]/portal"`
Expected: PASS, tsc clean, eslint 0 errors.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/PortalDataProvider.tsx apps/website/src/components/portal/PortalShell.tsx apps/website/src/components/portal/PortalDataProvider.test.tsx apps/website/src/components/portal/PortalShell.test.tsx "apps/website/src/app/[locale]/portal/(main)/page.test.tsx" "apps/website/src/app/[locale]/portal/(main)/family/page.test.tsx"
git commit -m "feat(portal): Messages nav item with the unread count

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Website Messages page — Conversation and Activity tabs

**Files:**
- Create: `apps/website/src/components/portal/messages/Conversation.tsx`
- Create: `apps/website/src/components/portal/messages/ActivityList.tsx`
- Create: `apps/website/src/components/portal/messages/MessagesCenter.tsx`
- Create: `apps/website/src/app/[locale]/portal/(main)/messages/page.tsx`
- Test: `apps/website/src/components/portal/messages/Conversation.test.tsx`
- Test: `apps/website/src/components/portal/messages/ActivityList.test.tsx`
- Test: `apps/website/src/components/portal/messages/MessagesCenter.test.tsx`
- Test: `apps/website/src/app/[locale]/portal/(main)/messages/page.test.tsx`

**Interfaces:**
- Consumes:
  - Task 5: everything in `@/lib/portal/messages`.
  - Task 6: `MessagesCopy` (`PORTAL_COPY[locale].messages`) and `PORTAL_COPY[locale].eb3Stage`.
  - Task 7: `usePortalData()` with `state, retry, selected, reloadUnread`.
- Produces:
  - `<Conversation caseId closed locale text onRead />`
  - `<ActivityList caseId path locale text stageLabels />`
  - `<MessagesCenter caseId path closed tab locale onRead />`, where `tab: 'conversation' | 'activity'`
  - route `/[locale]/portal/messages` (`?tab=activity` opens Activity)

- [ ] **Step 1: Write the failing component tests**

```tsx
// apps/website/src/components/portal/messages/Conversation.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Conversation } from './Conversation';
import { MESSAGES_COPY } from '@/lib/portal/messages-copy';
import type { PortalMessage } from '@/lib/portal/messages';

const loadConversation = vi.fn();
const sendMessage = vi.fn();
const markMessagesRead = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/messages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/portal/messages')>()),
  loadConversation: (...a: unknown[]) => loadConversation(...a),
  sendMessage: (...a: unknown[]) => sendMessage(...a),
  markMessagesRead: (...a: unknown[]) => markMessagesRead(...a),
}));

const text = MESSAGES_COPY.en;
const msg = (over: Partial<PortalMessage>): PortalMessage => ({ id: 'm', sender: 'client', author_name: null, body: 'Hi', created_at: '2026-12-06T10:00:00Z', read: false, ...over });
const ok = (messages: PortalMessage[], unread = 0) => ({ ok: true, value: { eb3_case_id: 'c1', unread, messages } });
const view = (over: Partial<Parameters<typeof Conversation>[0]> = {}) =>
  render(<Conversation caseId="c1" closed={false} locale="en" text={text} onRead={() => {}} {...over} />);

beforeEach(() => {
  loadConversation.mockReset();
  sendMessage.mockReset();
  markMessagesRead.mockReset().mockResolvedValue(true);
});
afterEach(cleanup);

describe('Conversation', () => {
  it('shows the empty state and the documents hint', async () => {
    loadConversation.mockResolvedValue(ok([]));
    view();
    expect(await screen.findByText('Have a question? Message Manna here.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to Documents' }).getAttribute('href')).toBe('/en/portal/documents');
  });

  it('shows both sides, the staff name and Seen under my latest read message', async () => {
    loadConversation.mockResolvedValue(ok([
      msg({ id: 'a', body: 'When?', read: true }),
      msg({ id: 'b', sender: 'staff', author_name: 'Chris', body: 'Soon', created_at: '2026-12-06T11:00:00Z' }),
    ]));
    view();
    expect(await screen.findByText('When?')).toBeTruthy();
    expect(screen.getByText('Chris · Manna')).toBeTruthy();
    expect(screen.getByText(/· Seen$/)).toBeTruthy();
  });

  it('renders markup as text and wraps long words', async () => {
    loadConversation.mockResolvedValue(ok([msg({ body: '<img src=x onerror=alert(1)>' + 'a'.repeat(300) })]));
    const { container } = view();
    const bubble = await screen.findByText(/^<img src=x/);
    expect(container.querySelector('img')).toBeNull();
    expect(bubble.className).toContain('break-words');
    expect(bubble.className).toContain('whitespace-pre-wrap');
  });

  it('marks messages read when Manna wrote something new, then tells the provider', async () => {
    const onRead = vi.fn();
    loadConversation.mockResolvedValue(ok([msg({ sender: 'staff', author_name: 'Chris' })], 1));
    view({ onRead });
    await waitFor(() => expect(markMessagesRead).toHaveBeenCalledWith('c1'));
    await waitFor(() => expect(onRead).toHaveBeenCalledTimes(1));
  });

  it('does not mark read when nothing is unread', async () => {
    loadConversation.mockResolvedValue(ok([msg({})], 0));
    view();
    await screen.findByText('Hi');
    expect(markMessagesRead).not.toHaveBeenCalled();
  });

  it('sends once on a double tap, clears the box and reloads', async () => {
    loadConversation.mockResolvedValue(ok([]));
    let resolve: (v: unknown) => void = () => {};
    sendMessage.mockReturnValue(new Promise((r) => { resolve = r; }));
    view();
    await screen.findByText('Have a question? Message Manna here.');
    const box = screen.getByLabelText('Your message') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Hello' } });
    const send = screen.getByRole('button', { name: 'Send' });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ ok: true, id: 'n1' }));
    await waitFor(() => expect(box.value).toBe(''));
    await waitFor(() => expect(loadConversation).toHaveBeenCalledTimes(2));
  });

  it('keeps the typed text and shows the rate-limit message on failure', async () => {
    loadConversation.mockResolvedValue(ok([]));
    sendMessage.mockResolvedValue({ ok: false, reason: 'rate' });
    view();
    await screen.findByText('Have a question? Message Manna here.');
    const box = screen.getByLabelText('Your message') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Hello again' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.errors.rate);
    expect(box.value).toBe('Hello again');
  });

  it('refuses a whitespace-only message without calling the server', async () => {
    loadConversation.mockResolvedValue(ok([]));
    view();
    await screen.findByText('Have a question? Message Manna here.');
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: '   ' } });
    expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    expect(sendMessage).not.toHaveBeenCalled();
    expect((await screen.findByRole('alert')).textContent).toBe(text.errors.empty);
  });

  it('shows history but no composer on a closed case', async () => {
    loadConversation.mockResolvedValue(ok([msg({ body: 'Old' })]));
    view({ closed: true });
    expect(await screen.findByText('Old')).toBeTruthy();
    expect(screen.queryByLabelText('Your message')).toBeNull();
    expect(screen.getByText(text.closed)).toBeTruthy();
  });

  it('shows a retry when loading fails', async () => {
    loadConversation.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce(ok([msg({ body: 'Back' })]));
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Back')).toBeTruthy();
  });

  it('loads older messages with the oldest time as the cursor', async () => {
    const page = Array.from({ length: 100 }, (_, i) => msg({ id: `m${i}`, created_at: `2026-12-06T10:${String(i % 60).padStart(2, '0')}:00Z`, body: `n${i}` }));
    loadConversation.mockResolvedValueOnce(ok(page)).mockResolvedValueOnce(ok([msg({ id: 'old', body: 'Very old', created_at: '2026-12-01T00:00:00Z' })]));
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Load older messages' }));
    expect(await screen.findByText('Very old')).toBeTruthy();
    expect(loadConversation).toHaveBeenLastCalledWith('c1', page.map((m) => m.created_at).sort()[0]);
    expect(screen.queryByRole('button', { name: 'Load older messages' })).toBeNull();
  });

  it('reloads when the window gets focus', async () => {
    loadConversation.mockResolvedValue(ok([]));
    view();
    await screen.findByText('Have a question? Message Manna here.');
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(loadConversation).toHaveBeenCalledTimes(2));
  });
});
```

```tsx
// apps/website/src/components/portal/messages/ActivityList.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ActivityList } from './ActivityList';
import { MESSAGES_COPY } from '@/lib/portal/messages-copy';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalActivity } from '@/lib/portal/messages';

const loadActivity = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/messages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/portal/messages')>()),
  loadActivity: (...a: unknown[]) => loadActivity(...a),
}));

const item = (over: Partial<PortalActivity>): PortalActivity => ({
  id: 'x', kind: 'message', at: '2026-12-06T18:00:00Z', stage: null, title_en: null, title_vi: null, person: null, status: null, detail: null, link: 'messages', ...over,
});
const view = () => render(<ActivityList caseId="c1" path="vn_consular" locale="en" text={MESSAGES_COPY.en} stageLabels={PORTAL_COPY.en.eb3Stage} />);

beforeEach(() => loadActivity.mockReset());
afterEach(cleanup);

describe('ActivityList', () => {
  it('shows the empty state', async () => {
    loadActivity.mockResolvedValue({ ok: true, value: [] });
    view();
    expect(await screen.findByText('No updates yet.')).toBeTruthy();
  });

  it('groups by day with a title, detail and a link to the section', async () => {
    loadActivity.mockResolvedValue({ ok: true, value: [
      item({ id: 'ms-1' }),
      item({ id: 'rv-1', kind: 'document_reviewed', at: '2026-12-05T18:00:00Z', title_en: 'Passport', person: 'Bao Tran', status: 'action_required', detail: 'Blurry', link: 'documents' }),
    ] });
    view();
    expect(await screen.findByText('Manna sent you a message')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Dec 6, 2026' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Dec 5, 2026' })).toBeTruthy();
    expect(screen.getByText('Passport (Bao Tran) needs changes')).toBeTruthy();
    expect(screen.getByText('Blurry')).toBeTruthy();
    const links = screen.getAllByRole('link', { name: 'View' }).map((l) => l.getAttribute('href'));
    expect(links).toEqual(['/en/portal/messages', '/en/portal/documents']);
  });

  it('pages with Show more using the oldest time', async () => {
    const page = Array.from({ length: 50 }, (_, i) => item({ id: `i${i}`, at: `2026-12-06T${String(10 + (i % 10)).padStart(2, '0')}:00:00Z` }));
    loadActivity.mockResolvedValueOnce({ ok: true, value: page }).mockResolvedValueOnce({ ok: true, value: [item({ id: 'old', kind: 'note', detail: 'Oldest note', at: '2026-11-01T18:00:00Z' })] });
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Oldest note')).toBeTruthy();
    expect(loadActivity).toHaveBeenLastCalledWith('c1', page.map((i) => i.at).sort()[0]);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('shows a retry when loading fails', async () => {
    loadActivity.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, value: [] });
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No updates yet.')).toBeTruthy();
  });
});
```

```tsx
// apps/website/src/components/portal/messages/MessagesCenter.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MessagesCenter } from './MessagesCenter';

vi.mock('./Conversation', () => ({ Conversation: (p: { closed: boolean }) => <p>conversation closed={String(p.closed)}</p> }));
vi.mock('./ActivityList', () => ({ ActivityList: () => <p>activity list</p> }));
afterEach(cleanup);

describe('MessagesCenter', () => {
  it('shows the Conversation tab by default with tab links', () => {
    render(<MessagesCenter caseId="c1" path="vn_consular" closed={false} tab="conversation" locale="en" onRead={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeTruthy();
    expect(screen.getByText('conversation closed=false')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Conversation' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Activity' }).getAttribute('href')).toBe('/en/portal/messages?tab=activity');
  });

  it('shows the Activity tab', () => {
    render(<MessagesCenter caseId="c1" path="vn_consular" closed tab="activity" locale="vi" onRead={() => {}} />);
    expect(screen.getByText('activity list')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Hoạt động' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Trò chuyện' }).getAttribute('href')).toBe('/vi/portal/messages');
  });
});
```

```tsx
// apps/website/src/app/[locale]/portal/(main)/messages/page.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import MessagesPage from './page';
import type { PortalContextValue } from '@/components/portal/PortalDataProvider';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL } from '@/lib/portal/types';

let ctx: PortalContextValue;
let search = '';
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }), useSearchParams: () => new URLSearchParams(search) }));
vi.mock('@/components/portal/messages/MessagesCenter', () => ({
  MessagesCenter: (p: { caseId: string; tab: string; closed: boolean }) => <p>{`center ${p.caseId} ${p.tab} closed=${p.closed}`}</p>,
}));
afterEach(() => {
  cleanup();
  search = '';
});

const context = (over: Partial<PortalContextValue> = {}): PortalContextValue => {
  const eb3List = [eb3Case({ id: 'e1', stage: 'nvc' })];
  return {
    state: { status: 'ready', data: { ...EMPTY_PORTAL, eb3: eb3List }, notice: null }, retry: () => {}, eb3List, selected: eb3List[0], selectCase: () => {},
    documents: { status: 'idle' }, selectedDocuments: null, reloadDocuments: () => {}, family: { status: 'idle' }, selectedFamily: null, reloadFamily: () => {},
    unread: {}, reloadUnread: () => {}, ...over,
  };
};

describe('MessagesPage', () => {
  it('opens the conversation for the selected case', async () => {
    ctx = context();
    render(<MessagesPage />);
    expect(await screen.findByText('center e1 conversation closed=false')).toBeTruthy();
  });

  it('opens Activity from ?tab=activity and marks a cancelled case closed', async () => {
    search = 'tab=activity';
    const cancelled = eb3Case({ id: 'e2', stage: 'cancelled' });
    ctx = context({ eb3List: [cancelled], selected: cancelled });
    render(<MessagesPage />);
    expect(await screen.findByText('center e2 activity closed=true')).toBeTruthy();
  });

  it('shows the load error with retry', async () => {
    ctx = context({ state: { status: 'error' }, selected: null, eb3List: [] });
    render(<MessagesPage />);
    expect((await screen.findByRole('alert')).textContent).toContain('Try again');
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd apps/website && npx vitest run src/components/portal/messages "src/app/[locale]/portal/(main)/messages"`
Expected: FAIL with modules not found.

- [ ] **Step 3: Implement the components and the page**

```tsx
// apps/website/src/components/portal/messages/Conversation.tsx
'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { PortalLocale } from '@/lib/portal/copy';
import type { MessagesCopy } from '@/lib/portal/messages-copy';
import {
  MESSAGE_MAX, MESSAGES_PAGE, formatMessageTime, lastClientMessage, loadConversation, markMessagesRead, mergeMessages, sendMessage,
  type PortalMessage,
} from '@/lib/portal/messages';

type Status = 'loading' | 'ready' | 'error';

/** One conversation per case. Reloads on window focus and after sending; no live push. */
export function Conversation({
  caseId, closed, locale, text, onRead,
}: { caseId: string; closed: boolean; locale: PortalLocale; text: MessagesCopy; onRead: () => void }) {
  const [messages, setMessages] = useState<PortalMessage[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [hasOlder, setHasOlder] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const onReadRef = useRef(onRead);

  useEffect(() => {
    onReadRef.current = onRead;
  });

  useEffect(() => {
    let alive = true;
    loadConversation(caseId).then((res) => {
      if (!alive) return;
      if (!res.ok) {
        setStatus((prev) => (prev === 'ready' ? prev : 'error'));
        return;
      }
      setMessages((prev) => mergeMessages(prev, res.value.messages));
      setHasOlder((prev) => prev || res.value.messages.length >= MESSAGES_PAGE);
      setStatus('ready');
      if (res.value.unread > 0) {
        markMessagesRead(caseId).then((ok) => {
          if (ok && alive) onReadRef.current();
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [caseId, tick]);

  useEffect(() => {
    const onFocus = () => setTick((n) => n + 1);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  async function loadOlder() {
    if (olderBusy || messages.length === 0) return;
    setOlderBusy(true);
    const res = await loadConversation(caseId, messages[0].created_at);
    setOlderBusy(false);
    if (!res.ok) {
      setError(text.loadError);
      return;
    }
    setMessages((prev) => mergeMessages(prev, res.value.messages));
    setHasOlder(res.value.messages.length >= MESSAGES_PAGE);
  }

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const body = draft.trim();
    if (body === '') {
      setError(text.errors.empty);
      return;
    }
    if (body.length > MESSAGE_MAX) {
      setError(text.errors.tooLong);
      return;
    }
    sending.current = true;
    setBusy(true);
    setError(null);
    const res = await sendMessage(caseId, body);
    sending.current = false;
    setBusy(false);
    if (!res.ok) {
      setError(text.errors[res.reason]);
      return;
    }
    setDraft('');
    setTick((n) => n + 1);
  }

  const mine = lastClientMessage(messages);

  return (
    <div className="flex flex-col gap-4">
      {status === 'loading' && <p role="status" className="text-sm text-muted-foreground">{text.loading}</p>}
      {status === 'error' && (
        <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
          {text.loadError}{' '}
          <button
            type="button"
            onClick={() => {
              setStatus('loading');
              setTick((n) => n + 1);
            }}
            className="font-semibold underline"
          >
            {text.retry}
          </button>
        </div>
      )}
      {status === 'ready' && (
        <>
          {hasOlder && (
            <button type="button" onClick={loadOlder} disabled={olderBusy} className="self-center text-sm font-semibold text-primary disabled:opacity-50">
              {olderBusy ? text.loadingOlder : text.loadOlder}
            </button>
          )}
          {messages.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{text.empty}</p>
          ) : (
            <ol aria-label={text.conversationLabel} className="space-y-3">
              {messages.map((m) => {
                const client = m.sender === 'client';
                return (
                  <li key={m.id} className={`flex flex-col ${client ? 'items-end' : 'items-start'}`}>
                    {!client && <p className="mb-1 text-xs font-medium text-muted-foreground">{text.staffName(m.author_name ?? text.manna)}</p>}
                    <p
                      className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm ${client ? 'bg-primary text-white' : 'border border-border bg-white text-charcoal'}`}
                    >
                      {m.body}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatMessageTime(m.created_at, locale)}
                      {m.id === mine?.id && m.read ? ` · ${text.seen}` : ''}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
      {error && status !== 'error' && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {closed ? (
        <p className="rounded-2xl bg-muted p-4 text-sm text-muted-foreground">{text.closed}</p>
      ) : (
        <form onSubmit={send} className="space-y-2 rounded-2xl border border-border bg-white p-3">
          <label htmlFor="portal-message" className="sr-only">{text.composerLabel}</label>
          <textarea
            id="portal-message"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            maxLength={MESSAGE_MAX}
            rows={3}
            placeholder={text.placeholder}
            className="w-full resize-y rounded-lg border border-border px-3 py-2 text-sm text-charcoal"
          />
          {draft.length > MESSAGE_MAX - 200 && <p className="text-xs text-muted-foreground">{text.charsLeft(MESSAGE_MAX - draft.length)}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {text.docsHint}{' '}
              <Link href={`/${locale}/portal/documents`} className="font-semibold text-primary">{text.docsLink}</Link>
            </p>
            <button
              type="submit"
              disabled={busy || draft.trim() === ''}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? text.sending : text.send}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
```

```tsx
// apps/website/src/components/portal/messages/ActivityList.tsx
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CircleCheck, FileText, Flag, MessageSquare, StickyNote, Users, type LucideIcon } from 'lucide-react';
import type { PortalLocale } from '@/lib/portal/copy';
import type { MessagesCopy } from '@/lib/portal/messages-copy';
import {
  ACTIVITY_PAGE, activityHref, activityLine, groupByDay, loadActivity, mergeActivity, visibleActivity,
  type ActivityKind, type PortalActivity,
} from '@/lib/portal/messages';
import type { Eb3Path, Eb3Stage } from '@/lib/portal/types';

const ICONS: Record<ActivityKind, LucideIcon> = {
  stage: Flag,
  note: StickyNote,
  milestone: CircleCheck,
  document_requested: FileText,
  document_shared: FileText,
  document_uploaded: FileText,
  document_reviewed: FileText,
  family_resolved: Users,
  message: MessageSquare,
};

export function ActivityList({
  caseId, path, locale, text, stageLabels,
}: { caseId: string; path: Eb3Path; locale: PortalLocale; text: MessagesCopy; stageLabels: Record<Eb3Stage, string> }) {
  const [items, setItems] = useState<PortalActivity[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    loadActivity(caseId).then((res) => {
      if (!alive) return;
      if (!res.ok) {
        setStatus('error');
        return;
      }
      setItems(mergeActivity([], res.value));
      setMore(res.value.length >= ACTIVITY_PAGE);
      setStatus('ready');
    });
    return () => {
      alive = false;
    };
  }, [caseId, tick]);

  async function showMore() {
    if (busy || items.length === 0) return;
    setBusy(true);
    setMoreError(false);
    const res = await loadActivity(caseId, items[items.length - 1].at);
    setBusy(false);
    if (!res.ok) {
      setMoreError(true);
      return;
    }
    setItems((prev) => mergeActivity(prev, res.value));
    setMore(res.value.length >= ACTIVITY_PAGE);
  }

  if (status === 'loading') return <p role="status" className="text-sm text-muted-foreground">{text.activity.loading}</p>;
  if (status === 'error') {
    return (
      <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
        {text.activity.loadError}{' '}
        <button
          type="button"
          onClick={() => {
            setStatus('loading');
            setTick((n) => n + 1);
          }}
          className="font-semibold underline"
        >
          {text.retry}
        </button>
      </div>
    );
  }

  const groups = groupByDay(visibleActivity(items, path), locale);
  if (groups.length === 0) return <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{text.activity.empty}</p>;

  return (
    <div aria-label={text.activity.label} className="space-y-5">
      {groups.map((group) => (
        <section key={group.day} aria-label={group.day} className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.day}</h3>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
            {group.items.map((item) => {
              const line = activityLine(item, text.activity, stageLabels, locale);
              const Icon = ICONS[item.kind];
              return (
                <li key={item.id} className="flex items-start gap-3 px-4 py-3 text-sm">
                  <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-charcoal">{line.title}</p>
                    {line.detail && <p className="whitespace-pre-line break-words text-muted-foreground">{line.detail}</p>}
                  </div>
                  <Link href={activityHref(item.link, locale)} className="shrink-0 text-xs font-semibold text-primary">{text.activity.open}</Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {moreError && <p role="alert" className="text-sm text-red-700">{text.activity.loadError}</p>}
      {more && (
        <button type="button" onClick={showMore} disabled={busy} className="text-sm font-semibold text-primary disabled:opacity-50">
          {busy ? text.loadingOlder : text.activity.showMore}
        </button>
      )}
    </div>
  );
}
```

```tsx
// apps/website/src/components/portal/messages/MessagesCenter.tsx
'use client';

import Link from 'next/link';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import type { Eb3Path } from '@/lib/portal/types';
import { ActivityList } from './ActivityList';
import { Conversation } from './Conversation';

export function MessagesCenter({
  caseId, path, closed, tab, locale, onRead,
}: { caseId: string; path: Eb3Path; closed: boolean; tab: 'conversation' | 'activity'; locale: PortalLocale; onRead: () => void }) {
  const copy = PORTAL_COPY[locale];
  const text = copy.messages;
  const base = `/${locale}/portal/messages`;
  const tabClass = (active: boolean) =>
    `-mb-px border-b-2 px-3 py-2 text-sm font-medium ${active ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-charcoal'}`;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-charcoal sm:text-3xl">{text.title}</h1>
        <p className="text-muted-foreground">{text.intro}</p>
      </header>
      <nav aria-label={text.tabsLabel} className="flex gap-1 border-b border-border">
        <Link href={base} aria-current={tab === 'conversation' ? 'page' : undefined} className={tabClass(tab === 'conversation')}>
          {text.tabConversation}
        </Link>
        <Link href={`${base}?tab=activity`} aria-current={tab === 'activity' ? 'page' : undefined} className={tabClass(tab === 'activity')}>
          {text.tabActivity}
        </Link>
      </nav>
      {tab === 'conversation' ? (
        <Conversation caseId={caseId} closed={closed} locale={locale} text={text} onRead={onRead} />
      ) : (
        <ActivityList caseId={caseId} path={path} locale={locale} text={text} stageLabels={copy.eb3Stage} />
      )}
    </div>
  );
}
```

```tsx
// apps/website/src/app/[locale]/portal/(main)/messages/page.tsx
"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { MessagesCenter } from "@/components/portal/messages/MessagesCenter";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

function MessagesPageInner() {
  const params = useParams<{ locale: string }>();
  const search = useSearchParams();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry, selected, reloadUnread } = usePortalData();

  if (state.status === "loading") return <PortalSpinner />;
  if (state.status === "error" || !selected) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        {state.status === "error" ? (
          <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
            {copy.loadError}{" "}
            <button type="button" onClick={retry} className="font-semibold underline">{copy.retry}</button>
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-white p-6">
            <p className="font-medium text-charcoal">{copy.eb3Portal.notFound}</p>
            <Link href={`/${locale}/portal`} className="mt-3 inline-block text-sm font-semibold text-primary">{copy.eb3Portal.back}</Link>
          </div>
        )}
      </div>
    );
  }
  const tab = search.get("tab") === "activity" ? "activity" : "conversation";
  return (
    <MessagesCenter
      key={selected.id}
      caseId={selected.id}
      path={selected.path}
      closed={selected.stage === "cancelled"}
      tab={tab}
      locale={locale}
      onRead={reloadUnread}
    />
  );
}

/** useSearchParams needs a Suspense boundary for the build. */
export default function MessagesPage() {
  return (
    <Suspense fallback={<PortalSpinner />}>
      <MessagesPageInner />
    </Suspense>
  );
}
```

- [ ] **Step 4: Run the tests, tsc and lint**

Run: `cd apps/website && npx vitest run src/components/portal/messages "src/app/[locale]/portal/(main)/messages" && npx tsc --noEmit && npx eslint src/components/portal/messages "src/app/[locale]/portal/(main)/messages"`
Expected: PASS, tsc clean, eslint 0 errors. If eslint flags the `onReadRef.current = onRead` effect, keep the ref pattern: it is the documented "latest callback" pattern, and the write happens in an effect, not during render.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/messages "apps/website/src/app/[locale]/portal/(main)/messages"
git commit -m "feat(portal): Messages page with conversation and activity tabs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Overview Recent Activity from the RPC; retire the client-side derivation

**Files:**
- Modify: `apps/website/src/components/portal/overview/RecentActivity.tsx`
- Modify: `apps/website/src/components/portal/overview/Overview.tsx`
- Modify: `apps/website/src/lib/portal/case-info.ts` (remove `ActivityItem`, `ActivityCopy`, `recentActivity`; keep `lastUpdated`)
- Modify: `apps/website/src/lib/portal/documents.ts` (remove `DocumentActivityCopy`, `documentActivity` and the `ActivityItem` import)
- Modify: `apps/website/src/lib/portal/eb3-copy.ts` (keep only `activity.title` and `activity.empty`)
- Modify: `apps/website/src/lib/portal/documents-copy.ts` (remove the `activity` key from the interface and both locales)
- Test: `Overview.test.tsx`, `case-info.test.ts`, `documents.test.ts`, `eb3-copy.test.ts` (all existing, in their current folders)

**Interfaces:**
- Consumes: `loadActivity`, `visibleActivity`, `activityLine`, `PortalActivity` (Task 5); `PORTAL_COPY[locale].messages.activity` (Task 6).
- Produces: `<RecentActivity caseId path locale text={copy.eb3Portal} msg={copy.messages} stageLabels={copy.eb3Stage} />`. It shows the first 5 visible items and a "See all" link to `/${locale}/portal/messages?tab=activity`.

- [ ] **Step 1: Update the tests first**

In `Overview.test.tsx`, right after the imports, add:

```tsx
const loadActivity = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/messages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/portal/messages')>()),
  loadActivity: (...a: unknown[]) => loadActivity(...a),
}));
beforeEach(() => loadActivity.mockReset().mockResolvedValue({ ok: true, value: [] }));
```

Add `vi, beforeEach` to the vitest import.
- Delete the test `'shows document changes in recent activity, newest first'`.
- In any other test that asserts Recent Activity text built from `eb3.events` / `milestones`, delete only those activity assertions; other assertions stay.
- Add:

```tsx
describe('Overview recent activity', () => {
  const item = (id: string, at: string) => ({ id, kind: 'message', at, stage: null, title_en: null, title_vi: null, person: null, status: null, detail: null, link: 'messages' });

  it('shows the newest five updates from the activity feed and a See all link', async () => {
    loadActivity.mockResolvedValue({ ok: true, value: Array.from({ length: 7 }, (_, i) => item(`ms-${i}`, `2026-12-0${7 - i}T18:00:00Z`)) });
    view(full);
    const region = screen.getByRole('region', { name: 'Recent Activity' });
    await waitFor(() => expect(within(region).getAllByText('Manna sent you a message')).toHaveLength(5));
    expect(loadActivity).toHaveBeenCalledWith(full.id);
    expect(within(region).getByRole('link', { name: 'See all' }).getAttribute('href')).toBe('/en/portal/messages?tab=activity');
  });

  it('shows the empty text and the load error', async () => {
    view(full);
    expect(await within(screen.getByRole('region', { name: 'Recent Activity' })).findByText('No recent updates.')).toBeTruthy();
    cleanup();
    loadActivity.mockResolvedValue({ ok: false });
    view(full);
    expect(await within(screen.getByRole('region', { name: 'Recent Activity' })).findByText('Could not load updates.')).toBeTruthy();
  });
});
```

Add `waitFor` to the testing-library import.

In `case-info.test.ts`:
- Remove `recentActivity` from the import.
- Delete the whole `describe('recentActivity', …)` block.

In `documents.test.ts`:
- Remove `documentActivity` from the import.
- Delete the test `'turns client-visible changes into activity lines without staff-only text'`.
- Rename the describe to `'documentActions'`.

In `eb3-copy.test.ts`, change the samples line `hours, c.activity.stage('x'), c.activity.milestone('x'),` to `hours,`.

- [ ] **Step 2: Run them to verify the new tests fail**

Run: `cd apps/website && npx vitest run src/components/portal/overview/Overview.test.tsx`
Expected: FAIL. There is no "See all" link and `loadActivity` is never called.

- [ ] **Step 3: Implement**

```tsx
// apps/website/src/components/portal/overview/RecentActivity.tsx
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { MessagesCopy } from '@/lib/portal/messages-copy';
import { activityLine, loadActivity, visibleActivity, type PortalActivity } from '@/lib/portal/messages';
import { formatDay } from '@/lib/portal/model';
import type { Eb3Path, Eb3Stage } from '@/lib/portal/types';

type State = { status: 'loading' } | { status: 'ready'; items: PortalActivity[] } | { status: 'error' };

/** The newest five updates from the case activity feed; the Messages page has the full list. */
export function RecentActivity({
  caseId, path, locale, text, msg, stageLabels,
}: { caseId: string; path: Eb3Path; locale: PortalLocale; text: Eb3PortalCopy; msg: MessagesCopy; stageLabels: Record<Eb3Stage, string> }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    loadActivity(caseId).then((res) => {
      if (alive) setState(res.ok ? { status: 'ready', items: res.value } : { status: 'error' });
    });
    return () => {
      alive = false;
    };
  }, [caseId]);

  const items = state.status === 'ready' ? visibleActivity(state.items, path).slice(0, 5) : [];

  return (
    <section aria-label={text.activity.title} aria-busy={state.status === 'loading'} className="rounded-2xl border border-border bg-white p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-charcoal">{text.activity.title}</h2>
        <Link href={`/${locale}/portal/messages?tab=activity`} className="text-sm font-semibold text-primary">{msg.activity.seeAll}</Link>
      </div>
      {state.status === 'error' && <p className="mt-2 text-sm text-muted-foreground">{msg.activity.loadError}</p>}
      {state.status === 'ready' && items.length === 0 && <p className="mt-2 text-sm text-muted-foreground">{text.activity.empty}</p>}
      {items.length > 0 && (
        <ul className="mt-3 space-y-3">
          {items.map((item) => {
            const line = activityLine(item, msg.activity, stageLabels, locale);
            return (
              <li key={item.id} className="text-sm">
                <p className="text-xs text-muted-foreground">{formatDay(item.at, locale)}</p>
                <p className="font-medium text-charcoal">{line.title}</p>
                {line.detail && <p className="whitespace-pre-line break-words text-muted-foreground">{line.detail}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
```

`Overview.tsx`:
- Remove `recentActivity` from the `case-info` import (keep `lastUpdated`).
- Remove `documentActivity` from the `documents` import.
- Delete the `const activity = [...]` block.
- Replace the RecentActivity line with:

```tsx
      <RecentActivity caseId={eb3.id} path={eb3.path} locale={locale} text={text} msg={copy.messages} stageLabels={copy.eb3Stage} />
```

`case-info.ts`: delete `export interface ActivityItem …`, `interface ActivityCopy …` and the whole `recentActivity` function. Keep `lastUpdated` and drop imports that are now unused.

`documents.ts`:
- Delete `import type { ActivityItem } from './case-info';`, `export interface DocumentActivityCopy …` and the whole `documentActivity` function.
- If `personFor` or `docTitle` are now unused there, keep them only if something else in the file uses them; otherwise remove them.

`eb3-copy.ts`: change the interface member to `activity: { title: string; empty: string };`, and in both locales delete the `stage`, `note` and `milestone` entries inside `activity`.

`documents-copy.ts`: delete the `activity: { approved…; actionRequired…; sent… };` interface member and the `activity: { … }` objects in both locales.

- [ ] **Step 4: Run the whole website suite, tsc and lint**

Run: `cd apps/website && npx vitest run && npx tsc --noEmit && npx eslint src`
Expected: all test files pass (the count grows by the new files; none fail), tsc clean, eslint 0 errors. `grep -rn "recentActivity\|documentActivity\|ActivityItem" src` returns nothing.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/overview apps/website/src/lib/portal/case-info.ts apps/website/src/lib/portal/case-info.test.ts apps/website/src/lib/portal/documents.ts apps/website/src/lib/portal/documents.test.ts apps/website/src/lib/portal/eb3-copy.ts apps/website/src/lib/portal/eb3-copy.test.ts apps/website/src/lib/portal/documents-copy.ts
git commit -m "feat(portal): Overview recent activity reads the activity feed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: ROADMAP

**Files:**
- Modify: `docs/ROADMAP.md`

- [ ] **Step 1:** Under "📌 Việc cần làm", right after the "Portal EB-3 lát C (Gia đình)" owner to-do (line ~25), add:

```markdown
- [ ] **Portal EB-3 lát D (Tin nhắn):** (1) áp migration 029 TRƯỚC khi merge/deploy (chờ chủ duyệt); (2) Vercel internal app có `RESEND_API_KEY` (đã có từ lát 2 Tracker) — `WEBSITE_URL` không bắt buộc; (3) trên điện thoại, khách thử → Tin nhắn → gửi 1 câu hỏi; (4) Internal App → menu "Client messages" có số 1 → mở hồ sơ → trả lời; (5) hộp thư của khách nhận email "Bạn có tin nhắn mới từ Manna" (không có nội dung tin) → bấm link → thấy câu trả lời, tin của khách hiện "Đã xem"; (6) tab Hoạt động có dòng "Manna đã gửi bạn một tin nhắn"; Overview có "Xem tất cả".
```

and after the slice C entry (line ~143) add:

```markdown
- [x] **Portal EB-3 lát D (Tin nhắn & Hoạt động) — CODE XONG <date> (chờ áp migration 029 + deploy)** (spec `specs/2026-12-06-eb3-portal-slice-d-messages-design.md`, plan `plans/2026-12-06-eb3-portal-slice-d-messages.md`, nhánh `claude/eb3-portal-slice-d`): trang **Tin nhắn** trong portal có 2 tab — **Trò chuyện** (1 cuộc trò chuyện / hồ sơ, bong bóng 2 bên, "Đã xem", tải tin cũ, hồ sơ đã đóng chỉ xem; nhắc gửi giấy tờ qua trang Giấy tờ) và **Hoạt động** (theo ngày: đổi giai đoạn, ghi chú, mốc, giấy tờ yêu cầu/gửi/tải lên/duyệt, yêu cầu sửa gia đình đã xử lý, tin nhắn từ Manna); chấm đỏ số tin chưa đọc trên menu; "Hoạt động gần đây" ở Overview lấy từ cùng nguồn + "Xem tất cả". Internal app: thẻ **Messages** trên hồ sơ EB-3 (mở hồ sơ = đã đọc; mỗi tin của Manna ghi trạng thái email) + trang **Client messages** + số trên menu. Email báo khách chỉ khi đó là tin chưa đọc đầu tiên, không chứa nội dung. Migration 029 (`eb3_messages` + 5 RPC). Kiểm: <numbers>.
```

Replace `<date>` and `<numbers>` with the real date and the test counts from the final runs (internal_app Jest suites/tests, website Vitest files/tests, tsc, lint).

- [ ] **Step 2: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs(roadmap): EB-3 portal slice D code complete, owner to-dos

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Rollout (controller only, after owner yes)

1. **Pre-checks on prod:** there is no `eb3_messages` table and no `portal_my_messages`. `profiles.first_name` exists. The FK names `eb3_cases_client_id_fkey` and `eb3_document_files`/`eb3_document_requests` columns match 027.
2. **Apply `029_eb3_messages.sql`.** Use MCP `apply_migration` with the outer `BEGIN;`/`COMMIT;` stripped. If the owner declines, give the SQL in a code block and copy it with `LC_ALL=en_US.UTF-8 pbcopy` for the SQL editor.
3. **Structure query:** RLS on, table grants, the 4 policies, function ACLs (`anon` has no EXECUTE) and `proconfig` with `search_path=""`, the trigger present.
4. **Role-matrix DO block.** Start from `role-matrix-028.sql` and use the same ids. It is rollback-only: it ends with `RAISE EXCEPTION 'RESULT %'`. Write `o := o || text '…'`; coalesce before concatenating; set admin claims before changing `profiles.role`. Assertions:
   - **anon:** denied on the table and on all 5 RPCs.
   - **Plain user:**
     - table rows 0
     - `portal_unread_messages()` = `[]`
     - the other 4 RPCs raise 42501
   - **Case client:**
     - **Table and visibility:**
       - direct select 0 and direct insert denied
       - `portal_my_messages` has no `email_` and no `author_id`
       - seed `SECRET_NOTE_X` into the `internal_note` of an event, a milestone and a document request; assert it is absent from `portal_my_activity`
     - **Sending:**
       - send ok; empty and 4001 characters refused with 22023
       - 31st message in an hour refused (insert 29 more via the RPC in a loop)
       - cancelled case refused with 42501, but `portal_my_messages` still works on it
     - **Marking read:** `portal_mark_messages_read` returns the count of staff messages and `unread` drops to 0
     - **Activity:** shows at least the kinds seeded (stage, note, milestone, document_requested, document_uploaded, document_reviewed with the note only on action_required, family_resolved, message)
   - **Staff** (temporary role on the plain account):
     - reads all rows; inserts as `staff`; insert as `client` denied
     - updating `body` or `sender` raises 23514
     - updating `staff_read_at` or `email_status` works
     - delete affects 0 rows
   - **Trigger:** `author_id` set to `auth.uid()` on insert, body trimmed.
   - **Admin:** delete works.
   - **Profile deletion path:** inside the rollback, temporarily set a staff message's `author_id` to NULL via UPDATE; it is allowed.
5. **Residue check** (no test rows left), then merge/push with owner approval, then the owner smoke test (the ROADMAP item from Task 10).
6. **Memory:** the next migration is **030**; update `portal-redesign-db-sync-internal-app.md` and the MEMORY.md index line.
