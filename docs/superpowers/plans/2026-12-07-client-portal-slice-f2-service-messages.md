# Client Portal Slice F2 — Messages per service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each non-EB-3 service (job) gets its own client↔Manna conversation: clients chat on the service detail page, staff reply on the job page, unread counts show in both apps, and the client gets the same "new message" email as EB-3.

**Architecture:** Job messages live in the existing `public.eb3_messages` table (new `job_id` column; exactly one of `eb3_case_id`/`job_id` per row). Four new SECURITY DEFINER portal functions serve job threads; the EB-3 functions are untouched. The internal app's message data layer, notify step, actions and components gain a thread kind (`'eb3' | 'job'`); the website's message library gets job variants, the slice D `Conversation` component takes a thread kind, and the provider loads job unread counts.

**Tech Stack:** Supabase Postgres (SQL migration, RLS, SECURITY DEFINER RPCs), Next.js 16 (internal_app server actions + `after()`, website client pages), React, Tailwind, Jest (internal_app), Vitest 2 + Testing Library (website), Resend email.

**Spec:** `docs/superpowers/specs/2026-12-07-client-portal-slice-f2-service-messages-design.md`

## Global Constraints

- Monorepo isolation: Task 1–3 touch only `apps/internal_app/`; Tasks 4–7 only `apps/website/`; Task 8 only `docs/ROADMAP.md`.
- Migration file `apps/internal_app/supabase/migrations/032_job_messages.sql`, first line `-- 032_job_messages.sql`, one transaction. Do NOT apply it to any database.
- `eb3_messages` keeps its name; every row has exactly one of `eb3_case_id`, `job_id` (`CHECK (num_nonnulls(eb3_case_id, job_id) = 1)`); `job_id` FK `ON DELETE CASCADE`.
- EB-3 portal functions (`portal_my_messages`, `portal_unread_messages`, `portal_send_message`, `portal_mark_messages_read`, `portal_my_activity`) are NOT re-created or changed.
- New functions: SECURITY DEFINER, `SET search_path = ''`, `REVOKE ALL … FROM PUBLIC, anon;`, `GRANT EXECUTE … TO authenticated;`; ownership = the job's `clients.user_id = auth.uid()`; unknown/foreign job → `42501 'Unknown service.'`. No new table grants or policies.
- Clients never receive `email_status`, `email_error`, `author_id`, job `fee/notes/description/deadline`, or step `internal_note`.
- Message rules (same as EB-3): body 1–4000 characters after trim; at most 30 client messages per conversation per hour (`22023 'Too many messages. Please wait a little.'`); completed jobs stay open for messages.
- Email to the client: only for the first unread Manna message, never the message text; EB-3 link `/vi|en/portal/messages`, job link `/vi|en/portal/services/<job_id>`.
- Website: Vitest default env is node — component/page tests start with `// @vitest-environment jsdom`; no jest-dom; mock `@/lib/supabase` where library code is imported. A synchronous setState inside useEffect is a lint ERROR.
- internal_app lint baseline is 77 problems — do not add any.
- Git: atomic commits ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; stage by path; never stage `.claude/launch.json`, `handoff-tiktok-kenh-di-tru-2026-11-12.md`, `videos/`.
- Commands: internal_app `cd apps/internal_app && npx jest <path>` / `npx tsc --noEmit` / `npx eslint <files>`; website `cd apps/website && npx vitest run <path>` / `npx tsc --noEmit` / `npx eslint <files>`.

## Review Focus

- **The staff Client messages inbox with a job message in it:** today's code keys rows by `eb3_case_id` and would group every job message under `null`; it must show one row per job with the job label and a `/jobs/<id>` link — pinned in Task 2.
- **A client opening someone else's job id** on the detail page or calling the job RPCs directly gets 42501 and never sees messages — pinned in Task 1 (contract) and the role matrix at rollout; website maps 42501 on a job send to the generic "failed" text, not "This case is closed" — pinned in Task 4.
- **A client with no EB-3 case and only completed services** sends a name-change request: it goes to the newest service's conversation, and the success link opens that service page — pinned in Task 4 (target) and Task 7 (card).
- **Opening the service page clears the badge:** reading a job conversation marks Manna's messages read and reloads both unread maps, so the Services nav badge and the card count drop — pinned in Task 5 (Conversation job calls) and Task 6 (badge sums).
- **EB-3 messaging unchanged:** EB-3 send/read/inbox/email still work with the same calls and link — pinned by the existing EB-3 tests, which must keep passing (only renamed props/fields are touched).

---

### Task 1: Migration 032 — job conversations in `eb3_messages`

**Files:**
- Create: `apps/internal_app/supabase/migrations/032_job_messages.sql`
- Test: `apps/internal_app/__tests__/lib/eb3/migration-032.test.ts`

**Interfaces:**
- Produces (DB): column `eb3_messages.job_id`; functions `portal_my_job_messages(uuid, timestamptz)`, `portal_send_job_message(uuid, text)`, `portal_mark_job_messages_read(uuid)`, `portal_unread_job_messages()`. FK name (auto): `eb3_messages_job_id_fkey`.
- `portal_my_job_messages` returns `{ job_id, unread, messages: [ { id, sender, author_name, body, created_at, read } ] }`; `portal_unread_job_messages` returns `[ { job_id, unread } ]`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/eb3/migration-032.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/032_job_messages.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

const RPCS: [string, string][] = [
  ['portal_my_job_messages', 'uuid, timestamptz'],
  ['portal_send_job_message', 'uuid, text'],
  ['portal_mark_job_messages_read', 'uuid'],
  ['portal_unread_job_messages', ''],
]

describe('migration 032 job messages', () => {
  it('is one transaction', () => {
    expect(sql.trimStart().startsWith('-- 032_job_messages.sql')).toBe(true)
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('adds job_id and makes every message belong to exactly one thread', () => {
    expect(sql).toContain('ADD COLUMN job_id uuid REFERENCES public.jobs(id) ON DELETE CASCADE')
    expect(sql).toContain('ALTER COLUMN eb3_case_id DROP NOT NULL')
    expect(sql).toContain('ADD CONSTRAINT eb3_messages_one_thread CHECK (num_nonnulls(eb3_case_id, job_id) = 1)')
    expect(sql).toContain('CREATE INDEX eb3_messages_job_created_idx ON public.eb3_messages (job_id, created_at DESC) WHERE job_id IS NOT NULL;')
    expect(sql).toContain("CREATE INDEX eb3_messages_unread_client_job_idx ON public.eb3_messages (job_id) WHERE job_id IS NOT NULL AND sender = 'client' AND staff_read_at IS NULL;")
  })

  it('keeps job_id immutable in the touch trigger and keeps the trigger function private', () => {
    const body = fnBody('eb3_messages_touch')
    expect(body).toContain('OR NEW.eb3_case_id IS DISTINCT FROM OLD.eb3_case_id')
    expect(body).toContain('OR NEW.job_id IS DISTINCT FROM OLD.job_id')
    expect(body).toContain('NEW.author_id := auth.uid();')
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.eb3_messages_touch() FROM PUBLIC, anon, authenticated;')
  })

  it.each(RPCS)('hardens %s and checks the job owner', (name, args) => {
    expect(sql).toMatch(new RegExp(`CREATE FUNCTION public\\.${name}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER SET search_path = ''`))
    expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${name}(${args}) FROM PUBLIC, anon;`)
    expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${name}(${args}) TO authenticated;`)
    expect(fnBody(name)).toMatch(/FROM public\.jobs j\s+JOIN public\.clients c ON c\.id = j\.client_id/)
    expect(fnBody(name)).toContain('c.user_id = auth.uid()')
  })

  it('refuses unknown jobs, validates the body and limits the rate', () => {
    for (const name of ['portal_my_job_messages', 'portal_send_job_message', 'portal_mark_job_messages_read']) {
      expect(fnBody(name)).toContain("RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';")
    }
    const send = fnBody('portal_send_job_message')
    expect(send).toContain('char_length(v_body) NOT BETWEEN 1 AND 4000')
    expect(send).toContain(">= 30 THEN")
    expect(send).toContain("RAISE EXCEPTION 'Too many messages. Please wait a little.' USING ERRCODE = '22023';")
    expect(send).toContain("INSERT INTO public.eb3_messages (job_id, sender, body)")
    expect(send).not.toContain('status')
  })

  it('never returns staff-only columns', () => {
    for (const [name] of RPCS) {
      const body = fnBody(name)
      expect(body).not.toContain('email_status')
      expect(body).not.toContain('email_error')
      expect(body).not.toMatch(/'author_id'/)
      expect(body).not.toMatch(/\bfee\b|\bnotes\b|internal_note|deadline/)
    }
  })

  it('leaves the EB-3 functions, grants and policies alone', () => {
    for (const name of ['portal_my_messages', 'portal_unread_messages', 'portal_send_message', 'portal_mark_messages_read', 'portal_my_activity']) {
      expect(sql).not.toMatch(new RegExp(`FUNCTION public\\.${name}\\(`))
    }
    expect(sql).not.toContain('CREATE POLICY')
    expect(sql).not.toMatch(/GRANT [A-Z, ]+ ON TABLE/)
    expect(sql).not.toContain('CREATE TABLE')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/migration-032.test.ts`
Expected: FAIL with `ENOENT`.

- [ ] **Step 3: Write the migration**

```sql
-- 032_job_messages.sql
-- Client portal slice F2: one conversation per service (job). Job messages live in
-- public.eb3_messages next to EB-3 messages (the table keeps its name): every row belongs to
-- exactly one EB-3 case (eb3_case_id) or one job (job_id). The EB-3 portal functions are not
-- changed (they filter by eb3_case_id); four new portal functions serve job conversations.
-- Table grants and RLS policies (staff-only, migration 029) are unchanged.
-- Spec: docs/superpowers/specs/2026-12-07-client-portal-slice-f2-service-messages-design.md

BEGIN;

-- ── 1. table ─────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_messages
  ADD COLUMN job_id uuid REFERENCES public.jobs(id) ON DELETE CASCADE,
  ALTER COLUMN eb3_case_id DROP NOT NULL,
  ADD CONSTRAINT eb3_messages_one_thread CHECK (num_nonnulls(eb3_case_id, job_id) = 1);

CREATE INDEX eb3_messages_job_created_idx ON public.eb3_messages (job_id, created_at DESC) WHERE job_id IS NOT NULL;
CREATE INDEX eb3_messages_unread_client_job_idx ON public.eb3_messages (job_id) WHERE job_id IS NOT NULL AND sender = 'client' AND staff_read_at IS NULL;

-- Same as 029 plus job_id in the "cannot be changed" list.
CREATE OR REPLACE FUNCTION public.eb3_messages_touch()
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
     OR NEW.job_id IS DISTINCT FROM OLD.job_id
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

-- ── 2. client RPCs for job conversations ─────────────────────────────────
CREATE FUNCTION public.portal_my_job_messages(p_job_id uuid, p_before timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1
     FROM public.jobs j
     JOIN public.clients c ON c.id = j.client_id
    WHERE j.id = p_job_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'job_id', p_job_id,
    'unread', (SELECT count(*) FROM public.eb3_messages m
                WHERE m.job_id = p_job_id AND m.sender = 'staff' AND m.client_read_at IS NULL),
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
               WHERE m.job_id = p_job_id
                 AND (p_before IS NULL OR m.created_at < p_before)
               ORDER BY m.created_at DESC, m.id DESC
               LIMIT 100) q), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.portal_my_job_messages(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_job_messages(uuid, timestamptz) TO authenticated;

CREATE FUNCTION public.portal_unread_job_messages()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'job_id', j.id,
           'unread', (SELECT count(*) FROM public.eb3_messages m
                       WHERE m.job_id = j.id AND m.sender = 'staff' AND m.client_read_at IS NULL))
         ORDER BY j.created_at DESC), '[]'::jsonb)
    FROM public.jobs j
    JOIN public.clients c ON c.id = j.client_id
   WHERE c.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.portal_unread_job_messages() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_unread_job_messages() TO authenticated;

-- Completed jobs stay open: there is no closed state for a service conversation.
CREATE FUNCTION public.portal_send_job_message(p_job_id uuid, p_body text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_body text := btrim(coalesce(p_body, ''));
  v_id   uuid;
BEGIN
  PERFORM 1
     FROM public.jobs j
     JOIN public.clients c ON c.id = j.client_id
    WHERE j.id = p_job_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_body) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'Write a message (1 to 4000 characters).' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.eb3_messages m
       WHERE m.job_id = p_job_id AND m.sender = 'client'
         AND m.created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'Too many messages. Please wait a little.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.eb3_messages (job_id, sender, body)
  VALUES (p_job_id, 'client', v_body)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_send_job_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_send_job_message(uuid, text) TO authenticated;

CREATE FUNCTION public.portal_mark_job_messages_read(p_job_id uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM 1
     FROM public.jobs j
     JOIN public.clients c ON c.id = j.client_id
    WHERE j.id = p_job_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.eb3_messages m
     SET client_read_at = now()
   WHERE m.job_id = p_job_id AND m.sender = 'staff' AND m.client_read_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_mark_job_messages_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_mark_job_messages_read(uuid) TO authenticated;

COMMIT;
```

Note for the implementer: the `send` test asserts the body has no `status` word — the send function must not check job status (completed jobs stay open). `v_body`/`v_id` are fine.

- [ ] **Step 4: Run tests**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/migration-032.test.ts __tests__/lib/eb3`
Expected: PASS (new file 9 tests; all other eb3 migration tests still pass).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/032_job_messages.sql apps/internal_app/__tests__/lib/eb3/migration-032.test.ts
git commit -m "feat(db): 032 job conversations in eb3_messages + portal job message functions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Staff data layer and email for job threads (internal_app lib)

**Files:**
- Modify: `apps/internal_app/src/lib/eb3/messages-db.ts`
- Modify: `apps/internal_app/src/lib/eb3/message-notify.ts`
- Modify: `apps/internal_app/src/lib/eb3/message-email.ts`
- Test: `apps/internal_app/__tests__/lib/eb3/messages-db.test.ts`, `__tests__/lib/eb3/message-notify.test.ts`, `__tests__/lib/eb3/message-email.test.ts`

**Interfaces:**
- Produces (messages-db):
  ```ts
  export type ThreadKind = 'eb3' | 'job'
  export function threadColumn(kind: ThreadKind): 'eb3_case_id' | 'job_id'
  export async function listMessages(db: Db, id: string, kind: ThreadKind = 'eb3'): Promise<Eb3Message[]>
  export async function insertStaffMessage(db: Db, id: string, body: string, kind: ThreadKind = 'eb3'): Promise<Result<{ id: string; created_at: string }>>
  export async function markClientMessagesRead(db: Db, id: string, kind: ThreadKind = 'eb3'): Promise<Result<number>>
  export interface InboxRow { key: string; kind: ThreadKind; href: string; label: string; clientName: string; unread: number; lastAt: string; preview: string }
  ```
- Produces (notify): `export interface NewStaffMessage { id: string; kind: ThreadKind; threadId: string; createdAt: string }` (replaces `caseId`).
- Produces (email): `renderMessageEmail(input: { clientName: string; origin: string; path?: string })` — `path` defaults to `'/portal/messages'`; links are `${origin}/vi${path}` and `${origin}/en${path}`.

- [ ] **Step 1: Write the failing tests**

In `messages-db.test.ts`:
1. Add `threadColumn` to the import.
2. Append inside `describe('listMessages', …)`:
```ts
  it('reads a job thread by job_id', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [] }))
    await listMessages(client, CASE2, 'job')
    expect(has(ops[0], 'eq', 'job_id', CASE2)).toBe(true)
  })
```
3. Add a new describe after `checkBody`:
```ts
describe('job threads', () => {
  it('maps the thread kind to its column', () => {
    expect(threadColumn('eb3')).toBe('eb3_case_id')
    expect(threadColumn('job')).toBe('job_id')
  })

  it('inserts a staff message into a job thread', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: { id: MSG, created_at: '2026-12-07T10:00:00Z' } }))
    expect(await insertStaffMessage(client, CASE2, 'Hello', 'job')).toEqual({ ok: true, value: { id: MSG, created_at: '2026-12-07T10:00:00Z' } })
    expect(ops[0].table).toBe('eb3_messages')
    expect(JSON.stringify(ops[0])).toContain(`"job_id":"${CASE2}"`)
    expect(JSON.stringify(ops[0])).not.toContain('eb3_case_id')
  })

  it('marks a job thread read by job_id', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: 'x' }] }))
    expect(await markClientMessagesRead(client, CASE2, 'job')).toEqual({ ok: true, value: 1 })
    expect(has(ops[0], 'eq', 'job_id', CASE2)).toBe(true)
  })
})
```
(If `JSON.stringify(ops[0])` does not include the inserted object in this fake, look at `__tests__/lib/deletion/fake-supabase.ts` to see how an insert payload is recorded and assert on that field instead — the assertion must prove the payload has `job_id: CASE2` and no `eb3_case_id`.)
4. Replace the whole `describe('listInbox', …)` block with:
```ts
describe('listInbox', () => {
  const JOB = '55555555-5555-4555-8555-555555555555'
  const lan = { case: { client: { first_name: 'Lan', last_name: 'Tran' } }, job: null }

  it('groups unread client messages by thread, newest first, with a label, a link and a one-line preview', async () => {
    const rows = [
      { eb3_case_id: null, job_id: JOB, body: 'About my LLC', created_at: '2026-12-06T13:00:00Z', case: null,
        job: { service_type: 'business', description: '', template: { title_en: 'Texas LLC formation' }, client: { first_name: 'Minh', last_name: 'Pham' } } },
      { eb3_case_id: CASE2, job_id: null, body: 'Newest\nsecond line', created_at: '2026-12-06T12:00:00Z', case: { client: { first_name: 'Bao', last_name: 'Le' } }, job: null },
      { eb3_case_id: CASE, job_id: null, body: 'Later', created_at: '2026-12-06T11:00:00Z', ...lan },
      { eb3_case_id: CASE, job_id: null, body: 'Earlier', created_at: '2026-12-06T10:00:00Z', ...lan },
    ]
    const { client, ops } = fakeSupabase(() => ({ data: rows }))
    expect(await listInbox(client)).toEqual([
      { key: `job:${JOB}`, kind: 'job', href: `/jobs/${JOB}`, label: 'Texas LLC formation', clientName: 'Pham, Minh', unread: 1, lastAt: '2026-12-06T13:00:00Z', preview: 'About my LLC' },
      { key: `eb3:${CASE2}`, kind: 'eb3', href: `/eb3/${CASE2}`, label: 'EB-3', clientName: 'Le, Bao', unread: 1, lastAt: '2026-12-06T12:00:00Z', preview: 'Newest' },
      { key: `eb3:${CASE}`, kind: 'eb3', href: `/eb3/${CASE}`, label: 'EB-3', clientName: 'Tran, Lan', unread: 2, lastAt: '2026-12-06T11:00:00Z', preview: 'Later' },
    ])
    expect(has(ops[0], 'eq', 'sender', 'client')).toBe(true)
    expect(has(ops[0], 'is', 'staff_read_at', null)).toBe(true)
  })

  it('labels a job without a template by its description, then its service type', async () => {
    const base = { eb3_case_id: null, job_id: JOB, body: 'Hi', created_at: '2026-12-06T10:00:00Z', case: null }
    const withDesc = fakeSupabase(() => ({ data: [{ ...base, job: { service_type: 'tax', description: '2025 return', template: null, client: null } }] }))
    expect((await listInbox(withDesc.client))[0].label).toBe('2025 return')
    const bare = fakeSupabase(() => ({ data: [{ ...base, job: { service_type: 'tax', description: '', template: null, client: null } }] }))
    const [row] = await listInbox(bare.client)
    expect(row.label).toBe('Tax')
    expect(row.clientName).toBe('Unknown client')
  })

  it('cuts a long preview, survives a missing client and skips a row with no thread', async () => {
    const { client } = fakeSupabase(() => ({ data: [
      { eb3_case_id: CASE, job_id: null, body: 'x'.repeat(300), created_at: '2026-12-06T10:00:00Z', case: null, job: null },
      { eb3_case_id: null, job_id: null, body: 'orphan', created_at: '2026-12-06T09:00:00Z', case: null, job: null },
    ] }))
    const rows = await listInbox(client)
    expect(rows).toHaveLength(1)
    expect(rows[0].clientName).toBe('Unknown client')
    expect(rows[0].preview).toHaveLength(121)
    expect(rows[0].preview.endsWith('…')).toBe(true)
  })
})
```
(Check `SERVICE_LABELS.tax` in `src/lib/jobs/filters.ts`; if it is not `'Tax'`, use its actual value in the test.)

In `message-notify.test.ts`:
1. Change `const MSG = { id: 'm2', caseId: CASE, createdAt: … }` to `const MSG = { id: 'm2', kind: 'eb3' as const, threadId: CASE, createdAt: '2026-12-06T10:00:05.5+00:00' }`; change the other two inline message objects (`first`, and the two in the tie test) from `caseId: CASE` to `kind: 'eb3' as const, threadId: CASE`.
2. Append inside `describe('decideEmail', …)`:
```ts
  it('emails about a job message with a link to that service', async () => {
    const JOB = '55555555-5555-4555-8555-555555555555'
    const reply = (op: Op): Reply => {
      if (op.table === 'eb3_messages' && op.action === 'select') return { data: [{ id: 'm2', created_at: MSG.createdAt }] }
      if (op.table === 'jobs') return { data: CLIENT }
      return { data: [{ id: 'm2' }] }
    }
    const { d, ops, send } = deps(reply)
    expect(await decideEmail(d, { id: 'm2', kind: 'job', threadId: JOB, createdAt: MSG.createdAt })).toEqual({ status: 'sent', error: null })
    expect(has(ops[0], 'eq', 'job_id', JOB)).toBe(true)
    expect(ops.some((o) => o.table === 'eb3_cases')).toBe(false)
    expect(send.mock.calls[0][0].text).toContain(`https://mannaos.com/vi/portal/services/${JOB}`)
    expect(send.mock.calls[0][0].text).toContain(`https://mannaos.com/en/portal/services/${JOB}`)
  })

  it('keeps the EB-3 email link on the messages page', async () => {
    const { d, send } = deps(route([{ id: 'm2', created_at: MSG.createdAt }]))
    await decideEmail(d, MSG)
    expect(send.mock.calls[0][0].text).toContain('https://mannaos.com/vi/portal/messages')
  })
```
(Add `has` to the `fake-supabase` import.)

In `message-email.test.ts` append:
```ts
  it('links to the given portal path in both languages', () => {
    const email = renderMessageEmail({ clientName: 'A', origin: 'https://x.test', path: '/portal/services/j1' })
    expect(email.text).toContain('https://x.test/vi/portal/services/j1')
    expect(email.text).toContain('https://x.test/en/portal/services/j1')
    expect(email.html).toContain('https://x.test/en/portal/services/j1')
  })
```

- [ ] **Step 2: Run to verify failures**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/messages-db.test.ts __tests__/lib/eb3/message-notify.test.ts __tests__/lib/eb3/message-email.test.ts`
Expected: FAIL (no `threadColumn`, inbox shape differs, job path missing, `path` ignored).

- [ ] **Step 3: Implement**

`messages-db.ts`:
- Update the header comment to: `// Staff side of eb3_messages (migrations 029, 032): EB-3 case and job conversations. Access is decided by RLS; clients never come here.`
- Add `import { SERVICE_LABELS } from '@/lib/jobs/filters'`.
- Add after the constants:
```ts
export type ThreadKind = 'eb3' | 'job'

/** The column that ties a message to its conversation. */
export function threadColumn(kind: ThreadKind): 'eb3_case_id' | 'job_id' {
  return kind === 'job' ? 'job_id' : 'eb3_case_id'
}
```
- `listMessages(db: Db, id: string, kind: ThreadKind = 'eb3')`: `.eq(threadColumn(kind), id)`; doc comment `/** Newest 200 messages of the conversation, oldest first. */`.
- `insertStaffMessage(db: Db, id: string, body: string, kind: ThreadKind = 'eb3')`: `.insert({ [threadColumn(kind)]: id, sender: 'staff', body })`.
- `markClientMessagesRead(db: Db, id: string, kind: ThreadKind = 'eb3')`: `.eq(threadColumn(kind), id)`.
- Replace `InboxRow`, `InboxSource` and `listInbox` with:
```ts
export interface InboxRow {
  key: string
  kind: ThreadKind
  href: string
  label: string
  clientName: string
  unread: number
  lastAt: string
  preview: string
}

type Person = { first_name: string; last_name: string } | null
type InboxSource = {
  eb3_case_id: string | null
  job_id: string | null
  body: string
  created_at: string
  case: { client: Person } | null
  job: { service_type: string; description: string | null; template: { title_en: string } | null; client: Person } | null
}

function jobLabel(job: InboxSource['job']): string {
  if (!job) return 'Service'
  return job.template?.title_en || job.description?.trim() || (SERVICE_LABELS as Record<string, string>)[job.service_type] || 'Service'
}

/** EB-3 cases and jobs with unread client messages, newest message first. */
export async function listInbox(db: Db): Promise<InboxRow[]> {
  const { data, error } = await db
    .from('eb3_messages')
    .select(
      'eb3_case_id, job_id, body, created_at, ' +
        'case:eb3_cases!eb3_messages_eb3_case_id_fkey(client:clients!eb3_cases_client_id_fkey(first_name, last_name)), ' +
        'job:jobs!eb3_messages_job_id_fkey(service_type, description, template:job_templates!jobs_template_key_fkey(title_en), client:clients!jobs_client_id_fkey(first_name, last_name))',
    )
    .eq('sender', 'client')
    .is('staff_read_at', null)
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) throw error
  const byThread = new Map<string, InboxRow>()
  for (const row of (data ?? []) as unknown as InboxSource[]) {
    const kind: ThreadKind | null = row.eb3_case_id ? 'eb3' : row.job_id ? 'job' : null
    if (!kind) continue
    const id = (kind === 'eb3' ? row.eb3_case_id : row.job_id) as string
    const key = `${kind}:${id}`
    const seen = byThread.get(key)
    if (seen) {
      seen.unread += 1
      continue
    }
    const client = kind === 'eb3' ? row.case?.client ?? null : row.job?.client ?? null
    byThread.set(key, {
      key,
      kind,
      href: kind === 'eb3' ? `/eb3/${id}` : `/jobs/${id}`,
      label: kind === 'eb3' ? 'EB-3' : jobLabel(row.job),
      clientName: client ? `${client.last_name}, ${client.first_name}` : 'Unknown client',
      unread: 1,
      lastAt: row.created_at,
      preview: preview(row.body),
    })
  }
  return [...byThread.values()]
}
```
(`countUnreadClientMessages` already counts every thread — leave it.)

`message-email.ts`: change the signature to `renderMessageEmail(input: { clientName: string; origin: string; path?: string })`, add `const path = input.path ?? '/portal/messages'` and use `` `${input.origin}/vi${path}` `` / `` `${input.origin}/en${path}` `` for the two links.

`message-notify.ts`:
- Import `threadColumn, type ThreadKind` from `./messages-db` (alongside the existing imports).
- Replace `NewStaffMessage` with `{ id: string; kind: ThreadKind; threadId: string; createdAt: string }`.
- In `decideEmail`: unread query `.eq(threadColumn(msg.kind), msg.threadId)`; client lookup:
```ts
  const owner =
    msg.kind === 'job'
      ? await deps.db.from('jobs').select('client:clients!jobs_client_id_fkey(email, first_name, last_name)').eq('id', msg.threadId).maybeSingle()
      : await deps.db.from('eb3_cases').select('client:clients!eb3_cases_client_id_fkey(email, first_name, last_name)').eq('id', msg.threadId).maybeSingle()
  if (owner.error) return { status: 'failed', error: owner.error.message }
  const client = (owner.data as { client: { email: string | null; first_name: string; last_name: string } | null } | null)?.client ?? null
```
  and render with `path: msg.kind === 'job' ? `/portal/services/${msg.threadId}` : '/portal/messages'`.

- [ ] **Step 4: Run tests**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3 && npx tsc --noEmit`
Expected: the three test files PASS. `tsc` reports errors ONLY in `src/actions/eb3-messages.ts` and `src/components/eb3/Eb3MessageInbox.tsx` (they use the old `caseId` fields) — those are fixed in Task 3; do not touch them here. Any other tsc error must be fixed.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/eb3/messages-db.ts apps/internal_app/src/lib/eb3/message-notify.ts apps/internal_app/src/lib/eb3/message-email.ts apps/internal_app/__tests__/lib/eb3/messages-db.test.ts apps/internal_app/__tests__/lib/eb3/message-notify.test.ts apps/internal_app/__tests__/lib/eb3/message-email.test.ts
git commit -m "feat(eb3): message data layer, inbox and email handle job conversations

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Staff UI — job Messages card, merged inbox

**Files:**
- Modify: `apps/internal_app/src/actions/eb3-messages.ts`
- Modify: `apps/internal_app/src/components/eb3/Eb3Messages.tsx`
- Modify: `apps/internal_app/src/components/eb3/Eb3MessageInbox.tsx`
- Modify: `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx:151` (prop rename)
- Modify: `apps/internal_app/src/app/(app)/jobs/[id]/page.tsx`
- Modify: `apps/internal_app/src/app/(app)/jobs/page.tsx:133`, `apps/internal_app/src/app/(app)/clients/[id]/page.tsx:322` (add `prefetch={false}`)
- Test: `__tests__/actions/eb3-messages.test.ts`, `__tests__/components/eb3/messages.test.tsx`, create `__tests__/components/eb3/message-inbox.test.tsx`, create `__tests__/app/jobs/job-page-messages.test.tsx`

**Interfaces:**
- Consumes: Task 2's `ThreadKind`, `InboxRow`, `listMessages/insertStaffMessage/markClientMessagesRead(db, id, kind)`, `NewStaffMessage { id, kind, threadId, createdAt }`.
- Produces: server actions `getJobMessages(jobId: string): Promise<Eb3Message[]>`, `sendJobStaffMessage(jobId: string, formData: FormData): Promise<Result<null>>` (existing `getEb3Messages`, `sendStaffMessage`, `getMessageInbox` keep their signatures). `Eb3Messages` props become `{ threadId: string; kind?: ThreadKind; clientName: string; messages: Eb3Message[] }` (`kind` defaults to `'eb3'`).

- [ ] **Step 1: Write the failing tests**

`__tests__/actions/eb3-messages.test.ts`:
1. Import `getJobMessages, sendJobStaffMessage` too.
2. Wherever the test expects `notifyClientOfMessage` to be called with `{ id: …, caseId: CASE, createdAt: … }`, change to `{ id: …, kind: 'eb3', threadId: CASE, createdAt: … }`.
3. Append:
```ts
describe('job threads', () => {
  const JOB = '55555555-5555-4555-8555-555555555555'

  it('sends a staff message into the job thread, emails in the background and refreshes the job page', async () => {
    const fake = useDb(() => ({ data: { id: MSG, created_at: '2026-12-07T10:00:00Z' } }))
    expect(await sendJobStaffMessage(JOB, form(' Hello '))).toEqual({ ok: true, value: null })
    expect(JSON.stringify(fake.ops[0])).toContain(`"job_id":"${JOB}"`)
    expect(notifyClientOfMessage).toHaveBeenCalledWith(
      expect.objectContaining({ origin: expect.any(String) }),
      { id: MSG, kind: 'job', threadId: JOB, createdAt: '2026-12-07T10:00:00Z' },
    )
    expect(revalidatePath).toHaveBeenCalledWith(`/jobs/${JOB}`)
    expect(revalidatePath).toHaveBeenCalledWith('/eb3/messages')
  })

  it('refuses a malformed job id', async () => {
    expect(await sendJobStaffMessage('nope', form('Hi'))).toEqual({ ok: false, error: 'Unknown service.' })
    expect(await getJobMessages('nope')).toEqual([])
  })

  it('reads the job thread and marks the client messages read', async () => {
    const rows = [{ id: 'a', sender: 'client', body: 'Hi', created_at: '2026-12-07T09:00:00Z', client_read_at: null, staff_read_at: null, email_status: null, email_error: null, author: null }]
    const fake = useDb((op) => (op.action === 'select' && fake.ops.length === 1 ? { data: rows } : { data: [{ id: 'a' }] }))
    const list = await getJobMessages(JOB)
    expect(list.map((m) => m.id)).toEqual(['a'])
    expect(fake.ops.every((o) => has(o, 'eq', 'job_id', JOB))).toBe(true)
    expect(fake.ops.some((o) => o.action === 'update')).toBe(true)
  })
})
```
(Use the existing tests in this file as the model for how `useDb`, `ops` and replies work — if the select/update reply routing above does not fit the fake, mirror the existing `getEb3Messages` test's reply function exactly, only swapping the id and asserting `job_id`. Same for the insert-payload assertion: mirror how the existing `sendStaffMessage` test asserts its payload.)

`__tests__/components/eb3/messages.test.tsx`: replace every `caseId="c1"` with `threadId="c1"`; add `sendJobStaffMessage` to the `@/actions/eb3-messages` mock next to `sendStaffMessage` (same jest.fn style), then append:
```tsx
  it('sends through the job action for a job thread', async () => {
    render(<Eb3Messages threadId="j1" kind="job" clientName="Pham, Minh" messages={[]} />)
    fireEvent.change(screen.getByLabelText('Reply to the client'), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(sendJobStaffMessage).toHaveBeenCalledWith('j1', expect.any(FormData)))
    expect(sendStaffMessage).not.toHaveBeenCalled()
  })
```
(Import `fireEvent`, `waitFor` and the mocked functions the way the file already does; if the mock is a factory without named handles, add `const sendJobStaffMessage = jest.fn(async () => ({ ok: true, value: null }))` hoisted the same way as the existing send mock.)

Create `__tests__/components/eb3/message-inbox.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react'
import { Eb3MessageInbox } from '@/components/eb3/Eb3MessageInbox'
import type { InboxRow } from '@/lib/eb3/messages-db'

const row = (over: Partial<InboxRow>): InboxRow => ({
  key: 'eb3:c1', kind: 'eb3', href: '/eb3/c1', label: 'EB-3', clientName: 'Tran, Lan', unread: 2, lastAt: '2026-12-06T11:00:00Z', preview: 'Later', ...over,
})

describe('Eb3MessageInbox', () => {
  it('shows EB-3 and job conversations with their label and link', () => {
    render(<Eb3MessageInbox rows={[row({}), row({ key: 'job:j1', kind: 'job', href: '/jobs/j1', label: 'Texas LLC formation', clientName: 'Pham, Minh', unread: 1 })]} />)
    const links = screen.getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/eb3/c1', '/jobs/j1'])
    expect(links[0].textContent).toContain('EB-3')
    expect(links[1].textContent).toContain('Texas LLC formation')
    expect(links[1].textContent).toContain('Pham, Minh')
    expect(links[1].textContent).toContain('1 new')
  })

  it('says when nothing is unread', () => {
    render(<Eb3MessageInbox rows={[]} />)
    expect(screen.getByText('No unread messages from clients.')).toBeTruthy()
  })
})
```

Create `__tests__/app/jobs/job-page-messages.test.tsx` (model the mocks on `__tests__/app/eb3/case-page-notes.test.tsx`; keep this exact behavior):
```tsx
import { render, screen } from '@testing-library/react'
import JobDetailPage from '@/app/(app)/jobs/[id]/page'
import { getJob } from '@/actions/jobs'
import { getJobMessages } from '@/actions/eb3-messages'

jest.mock('@/actions/jobs', () => ({ getJob: jest.fn(), getJobNotifications: jest.fn(async () => []) }))
jest.mock('@/actions/views', () => ({ getIsFavorite: jest.fn(async () => false) }))
jest.mock('@/actions/eb3-messages', () => ({ getJobMessages: jest.fn(async () => []) }))
jest.mock('@/components/eb3/Eb3Messages', () => ({
  Eb3Messages: (p: { threadId: string; kind: string; clientName: string }) => <p>messages {p.kind} {p.threadId} {p.clientName}</p>,
}))
jest.mock('@/components/views/FavoriteButton', () => ({ FavoriteButton: () => null }))
jest.mock('@/components/jobs/JobEmailHistory', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/jobs/JobStepList', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/jobs/JobProgressBar', () => ({ __esModule: true, default: () => null }))
jest.mock('next/navigation', () => ({ notFound: jest.fn(() => { throw new Error('NEXT_NOT_FOUND') }) }))

const JOB = '55555555-5555-4555-8555-555555555555'
const job = { id: JOB, description: 'LLC for Minh', status: 'in_progress', fee: 0, deadline: null, notes: null, client: { id: 'c1', first_name: 'Minh', last_name: 'Pham', email: 'm@x.com' }, steps: [] }

describe('job page messages', () => {
  it('shows the job conversation for staff', async () => {
    ;(getJob as jest.Mock).mockResolvedValue(job)
    render(await JobDetailPage({ params: Promise.resolve({ id: JOB }) }))
    expect(screen.getByText(`messages job ${JOB} Pham, Minh`)).toBeTruthy()
    expect(getJobMessages).toHaveBeenCalledWith(JOB)
  })

  it('says so when the messages cannot be loaded', async () => {
    ;(getJob as jest.Mock).mockResolvedValue(job)
    ;(getJobMessages as jest.Mock).mockRejectedValueOnce(new Error('db down'))
    jest.spyOn(console, 'error').mockImplementation(() => {})
    render(await JobDetailPage({ params: Promise.resolve({ id: JOB }) }))
    expect(screen.getByRole('alert').textContent).toContain('Could not load messages')
  })
})
```
(If `PageHeader` or another import needs a mock to render in Jest, mock it the way `case-page-notes.test.tsx` does. If that file uses a `@jest-environment jsdom` docblock, add the same one.)

- [ ] **Step 2: Run to verify failures**

Run: `cd apps/internal_app && npx jest __tests__/actions/eb3-messages.test.ts __tests__/components/eb3 __tests__/app/jobs`
Expected: FAIL (missing exports/props).

- [ ] **Step 3: Implement**

`src/actions/eb3-messages.ts` — keep the header/imports, update the boundary comment to mention migrations 029 and 032, and replace the three functions with:
```ts
type ThreadKind = messages.ThreadKind

/** The conversation; opening it marks the client's messages read (the list shows them as they were). */
async function readThread(kind: ThreadKind, id: string): Promise<messages.Eb3Message[]> {
  if (!isUuid(id)) return []
  const db = await createClient()
  const list = await messages.listMessages(db, id, kind)
  // The page marks messages read on render, so links to /eb3/[id] and /jobs/[id] must not prefetch.
  if (list.some((m) => m.sender === 'client' && m.staff_read_at === null)) {
    const marked = await messages.markClientMessagesRead(db, id, kind)
    if (!marked.ok) console.error('[eb3] marking messages read failed', marked.error)
  }
  return list
}

async function sendToThread(kind: ThreadKind, id: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(id)) return { ok: false, error: kind === 'job' ? 'Unknown service.' : 'Unknown case.' }
  const body = messages.checkBody(formData.get('body'))
  if (!body.ok) return body
  const db = await createClient()
  const saved = await messages.insertStaffMessage(db, id, body.value, kind)
  if (!saved.ok) return saved
  // The client was created inside the request, so the email step never reads cookies after the response.
  after(() =>
    notifyClientOfMessage(
      { db, send: sendWithResend, origin: websiteOrigin() },
      { id: saved.value.id, kind, threadId: id, createdAt: saved.value.created_at },
    ),
  )
  revalidatePath(kind === 'job' ? `/jobs/${id}` : `/eb3/${id}`)
  revalidatePath('/eb3/messages')
  return { ok: true, value: null }
}

export async function getEb3Messages(caseId: string): Promise<messages.Eb3Message[]> {
  return readThread('eb3', caseId)
}

export async function getJobMessages(jobId: string): Promise<messages.Eb3Message[]> {
  return readThread('job', jobId)
}

export async function sendStaffMessage(caseId: string, formData: FormData): Promise<Result<null>> {
  return sendToThread('eb3', caseId, formData)
}

export async function sendJobStaffMessage(jobId: string, formData: FormData): Promise<Result<null>> {
  return sendToThread('job', jobId, formData)
}

export async function getMessageInbox(): Promise<messages.InboxRow[]> {
  return messages.listInbox(await createClient())
}
```

`src/components/eb3/Eb3Messages.tsx`:
- import `sendJobStaffMessage` next to `sendStaffMessage`, and `type ThreadKind` from `@/lib/eb3/messages-db`;
- signature `export function Eb3Messages({ threadId, kind = 'eb3', clientName, messages }: { threadId: string; kind?: ThreadKind; clientName: string; messages: Eb3Message[] })`;
- in `submit`: `const result = await (kind === 'job' ? sendJobStaffMessage(threadId, data) : sendStaffMessage(threadId, data))`;
- textarea/label id `message-${threadId}`.

`src/app/(app)/eb3/[id]/page.tsx:151`: `<Eb3Messages threadId={eb3.id} clientName={clientName(eb3.client)} messages={messages} />`.

`src/components/eb3/Eb3MessageInbox.tsx`: `key={r.key}`, `href={r.href}` (keep `prefetch={false}`), and show the label under the name:
```tsx
            <p className="text-xs font-medium text-primary">{r.label} · {r.unread} new</p>
```

`src/app/(app)/jobs/[id]/page.tsx`:
- `import { Eb3Messages } from '@/components/eb3/Eb3Messages'` and `import { getJobMessages } from '@/actions/eb3-messages'`;
- add to the `Promise.all`: `getJobMessages(id).catch((error: unknown) => { console.error('[jobs] messages failed', error); return null })` → destructure as `messages`;
- after the Steps card and before `<JobEmailHistory …/>`:
```tsx
      {messages === null ? (
        <p role="alert" className="text-sm text-red-600">Could not load messages. Reload the page.</p>
      ) : (
        <Eb3Messages
          threadId={id}
          kind="job"
          clientName={job.client ? `${job.client.last_name}, ${job.client.first_name}` : 'Client'}
          messages={messages}
        />
      )}
```

`src/app/(app)/jobs/page.tsx:133` and `src/app/(app)/clients/[id]/page.tsx:322`: add `prefetch={false}` to the `Link` to `/jobs/${job.id}` (opening the job page marks messages read).

- [ ] **Step 4: Run tests and checks**

Run: `cd apps/internal_app && npx jest && npx tsc --noEmit && npx eslint 2>&1 | tail -1`
Expected: all suites PASS; tsc clean; eslint still `77 problems`.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/actions/eb3-messages.ts apps/internal_app/src/components/eb3/Eb3Messages.tsx apps/internal_app/src/components/eb3/Eb3MessageInbox.tsx "apps/internal_app/src/app/(app)/eb3/[id]/page.tsx" "apps/internal_app/src/app/(app)/jobs/[id]/page.tsx" "apps/internal_app/src/app/(app)/jobs/page.tsx" "apps/internal_app/src/app/(app)/clients/[id]/page.tsx" apps/internal_app/__tests__/actions/eb3-messages.test.ts apps/internal_app/__tests__/components/eb3/messages.test.tsx apps/internal_app/__tests__/components/eb3/message-inbox.test.tsx apps/internal_app/__tests__/app/jobs/job-page-messages.test.tsx
git commit -m "feat(jobs): staff Messages card on the job page; Client messages lists job conversations

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Website message library, provider counts, request target

**Files:**
- Modify: `apps/website/src/lib/portal/messages.ts`
- Modify: `apps/website/src/components/portal/PortalDataProvider.tsx`
- Modify: `apps/website/src/lib/portal/profile.ts`
- Modify (fixtures: add `jobUnread: {}` after `unread: {},`): `app/[locale]/portal/(main)/page.test.tsx`, `app/[locale]/portal/(main)/messages/page.test.tsx`, `app/[locale]/portal/(main)/profile/page.test.tsx`, `app/[locale]/portal/(main)/services/page.test.tsx`, `app/[locale]/portal/(main)/services/[id]/page.test.tsx`, `components/portal/PortalShell.test.tsx` (all under `apps/website/src/`)
- Test: `apps/website/src/lib/portal/messages.test.ts`, `apps/website/src/components/portal/PortalDataProvider.test.tsx`, `apps/website/src/lib/portal/profile.test.ts`

**Interfaces:**
- Produces (messages.ts):
  ```ts
  export type ThreadKind = 'eb3' | 'job';
  export interface PortalConversation { id: string; unread: number; messages: PortalMessage[] }   // was eb3_case_id
  export function parseConversation(raw: unknown, id: string): PortalConversation
  export function parseUnread(raw: unknown, key: 'eb3_case_id' | 'job_id' = 'eb3_case_id'): Record<string, number>
  export async function loadJobConversation(jobId: string, before?: string | null): Promise<Loaded<PortalConversation>>
  export async function sendJobMessage(jobId: string, body: string): Promise<{ ok: true; id: string } | { ok: false; reason: SendFailure | 'empty' | 'tooLong' }>
  export async function markJobMessagesRead(jobId: string): Promise<boolean>
  export async function loadJobUnread(): Promise<Record<string, number> | null>
  ```
  (`loadConversation`, `sendMessage`, `markMessagesRead`, `loadUnread` keep their signatures.)
- Produces (provider): `PortalContextValue.jobUnread: Record<string, number>`; `reloadUnread` reloads both maps; new optional prop `jobUnreadLoader`.
- Produces (profile.ts): `export type RequestTarget = { kind: 'eb3' | 'job'; id: string }` and `export function profileRequestTarget(selected: PortalEb3 | null, eb3List: PortalEb3[], jobs: Pick<PortalJob, 'id' | 'status'>[]): RequestTarget | null`.

- [ ] **Step 1: Write the failing tests**

`messages.test.ts`:
1. Add `loadJobConversation, loadJobUnread, markJobMessagesRead, sendJobMessage` to the import.
2. In the existing `parseConversation` and `loadConversation` expectations change the key `eb3_case_id:` to `id:` in the EXPECTED objects only (the raw inputs keep `eb3_case_id`): lines with `expect(c).toEqual({ eb3_case_id: 'c1', …`, `toEqual({ eb3_case_id: 'c9', …`, and `value: { eb3_case_id: 'c1', …`.
3. Append:
```ts
describe('job threads', () => {
  it('parses a job conversation and job unread counts', () => {
    expect(parseConversation({ job_id: 'j1', unread: 1, messages: [] }, 'x')).toEqual({ id: 'j1', unread: 1, messages: [] });
    expect(parseUnread([{ job_id: 'j1', unread: 2 }, { eb3_case_id: 'e1', unread: 5 }, { job_id: 'j2', unread: 0 }], 'job_id')).toEqual({ j1: 2, j2: 0 });
  });

  it('calls the job functions', async () => {
    rpc.mockResolvedValue({ data: { job_id: 'j1', unread: 0, messages: [] }, error: null });
    expect(await loadJobConversation('j1', null)).toEqual({ ok: true, value: { id: 'j1', unread: 0, messages: [] } });
    expect(rpc).toHaveBeenCalledWith('portal_my_job_messages', { p_job_id: 'j1', p_before: null });

    rpc.mockResolvedValue({ data: 'm1', error: null });
    expect(await sendJobMessage('j1', '  Hi  ')).toEqual({ ok: true, id: 'm1' });
    expect(rpc).toHaveBeenCalledWith('portal_send_job_message', { p_job_id: 'j1', p_body: 'Hi' });

    rpc.mockResolvedValue({ data: 3, error: null });
    expect(await markJobMessagesRead('j1')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('portal_mark_job_messages_read', { p_job_id: 'j1' });

    rpc.mockResolvedValue({ data: [{ job_id: 'j1', unread: 4 }], error: null });
    expect(await loadJobUnread()).toEqual({ j1: 4 });
    expect(rpc).toHaveBeenCalledWith('portal_unread_job_messages');
  });

  it('maps job send errors: unknown service is a plain failure, never "closed"', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Unknown service.' } });
    expect(await sendJobMessage('j1', 'Hi')).toEqual({ ok: false, reason: 'failed' });
    rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'Too many messages. Please wait a little.' } });
    expect(await sendJobMessage('j1', 'Hi')).toEqual({ ok: false, reason: 'rate' });
    expect(await sendJobMessage('j1', '   ')).toEqual({ ok: false, reason: 'empty' });
  });

  it('never throws and returns null/false on errors', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'down' } });
    expect(await loadJobConversation('j1')).toEqual({ ok: false });
    expect(await markJobMessagesRead('j1')).toBe(false);
    expect(await loadJobUnread()).toBeNull();
    rpc.mockRejectedValue(new Error('offline'));
    expect(await loadJobUnread()).toBeNull();
  });
});
```

`PortalDataProvider.test.tsx` — append a new test (it mounts the provider directly so the shared `mount` helper stays unchanged):
```tsx
describe('job unread counts', () => {
  function JobProbe() {
    const { jobUnread, reloadUnread } = usePortalData();
    return (
      <div>
        <p data-testid="job-unread">{JSON.stringify(jobUnread)}</p>
        <button onClick={reloadUnread}>reload unread</button>
      </div>
    );
  }
  const withJobs: PortalState = {
    status: 'ready',
    notice: null,
    data: { ...EMPTY_PORTAL, jobs: [{ id: 'j1', service_type: 'business', template_key: null, title_en: null, title_vi: null, status: 'open', updated_at: '2026-12-01T00:00:00Z', steps: [] }] },
  };

  it('loads job unread counts for clients with jobs and reloads them with the EB-3 counts', async () => {
    const jobUnreadLoader = vi.fn<() => Promise<Record<string, number> | null>>().mockResolvedValueOnce({ j1: 2 }).mockResolvedValueOnce({ j1: 0 });
    render(<PortalDataProvider loader={async () => withJobs} documentsLoader={noDocs} familyLoader={noFamily} unreadLoader={noUnread} jobUnreadLoader={jobUnreadLoader} profileLoader={noProfile}><JobProbe /></PortalDataProvider>);
    await waitFor(() => expect(screen.getByTestId('job-unread').textContent).toBe('{"j1":2}'));
    fireEvent.click(screen.getByText('reload unread'));
    await waitFor(() => expect(screen.getByTestId('job-unread').textContent).toBe('{"j1":0}'));
  });

  it('does not ask for job counts when the client has no jobs, and keeps counts when a reload fails', async () => {
    const none = vi.fn(async () => ({}));
    render(<PortalDataProvider loader={async () => ready([])} documentsLoader={noDocs} familyLoader={noFamily} unreadLoader={noUnread} jobUnreadLoader={none} profileLoader={noProfile}><JobProbe /></PortalDataProvider>);
    await waitFor(() => expect(screen.getByTestId('job-unread').textContent).toBe('{}'));
    expect(none).not.toHaveBeenCalled();
    cleanup();
    const flaky = vi.fn<() => Promise<Record<string, number> | null>>().mockResolvedValueOnce({ j1: 1 }).mockResolvedValueOnce(null);
    render(<PortalDataProvider loader={async () => withJobs} documentsLoader={noDocs} familyLoader={noFamily} unreadLoader={noUnread} jobUnreadLoader={flaky} profileLoader={noProfile}><JobProbe /></PortalDataProvider>);
    await waitFor(() => expect(screen.getByTestId('job-unread').textContent).toBe('{"j1":1}'));
    fireEvent.click(screen.getByText('reload unread'));
    await waitFor(() => expect(flaky).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('job-unread').textContent).toBe('{"j1":1}');
  });
});
```

`profile.test.ts` — add `profileRequestTarget` to the import and append:
```ts
describe('profileRequestTarget', () => {
  const job = (id: string, status: 'open' | 'in_progress' | 'complete') => ({ id, status });

  it('prefers the open EB-3 case', () => {
    expect(profileRequestTarget(eb3Case({ id: 'e1', stage: 'contract' }), [eb3Case({ id: 'e1', stage: 'contract' })], [job('j1', 'open')])).toEqual({ kind: 'eb3', id: 'e1' });
  });

  it('falls back to the newest unfinished service, then the newest service', () => {
    expect(profileRequestTarget(null, [], [job('j9', 'complete'), job('j2', 'in_progress'), job('j1', 'open')])).toEqual({ kind: 'job', id: 'j2' });
    expect(profileRequestTarget(null, [], [job('j9', 'complete'), job('j8', 'complete')])).toEqual({ kind: 'job', id: 'j9' });
    const cancelled = eb3Case({ id: 'e1', stage: 'cancelled' });
    expect(profileRequestTarget(cancelled, [cancelled], [job('j1', 'complete')])).toEqual({ kind: 'job', id: 'j1' });
  });

  it('is null with nothing to write to', () => {
    expect(profileRequestTarget(null, [], [])).toBeNull();
  });
});
```
(Import `eb3Case` from `./test-fixtures` if the file does not already.)

- [ ] **Step 2: Run to verify failures**

Run: `cd apps/website && npx vitest run src/lib/portal/messages.test.ts src/components/portal/PortalDataProvider.test.tsx src/lib/portal/profile.test.ts`
Expected: FAIL (missing exports, `id` key, `jobUnread`).

- [ ] **Step 3: Implement**

`messages.ts`:
- `export type ThreadKind = 'eb3' | 'job';` near the other types.
- `export interface PortalConversation { id: string; unread: number; messages: PortalMessage[] }`.
- `parseConversation(raw, id)`: `return { id: str(o.eb3_case_id) ?? str(o.job_id) ?? id, unread: count(o.unread), messages };`.
- `parseUnread(raw: unknown, key: 'eb3_case_id' | 'job_id' = 'eb3_case_id')`: read `o[key]` instead of `o.eb3_case_id`.
- Refactor the four server calls onto private helpers and add the job variants:
```ts
// ── server calls (never throw) ──────────────────────────────────────────
async function loadThread(fn: string, args: Record<string, unknown>, id: string): Promise<Loaded<PortalConversation>> {
  try {
    const res = await supabase.rpc(fn, args);
    if (res.error) {
      console.error(`${fn} failed`, res.error);
      return { ok: false };
    }
    return { ok: true, value: parseConversation(res.data, id) };
  } catch (error) {
    console.error(`${fn} failed`, error);
    return { ok: false };
  }
}

async function loadCounts(fn: string, key: 'eb3_case_id' | 'job_id'): Promise<Record<string, number> | null> {
  try {
    const res = await supabase.rpc(fn);
    if (res.error) {
      console.error(`${fn} failed`, res.error);
      return null;
    }
    return parseUnread(res.data, key);
  } catch (error) {
    console.error(`${fn} failed`, error);
    return null;
  }
}

type SendResult = { ok: true; id: string } | { ok: false; reason: SendFailure | 'empty' | 'tooLong' };

/** `closedOnDenied`: an EB-3 case refuses new messages once cancelled (42501); a job never closes, so 42501 there is a plain failure. */
async function sendTo(fn: string, args: Record<string, unknown>, body: string, closedOnDenied: boolean): Promise<SendResult> {
  const text = body.trim();
  if (text === '') return { ok: false, reason: 'empty' };
  if ([...text].length > MESSAGE_MAX) return { ok: false, reason: 'tooLong' };
  try {
    const res = await supabase.rpc(fn, { ...args, p_body: text });
    if (res.error || typeof res.data !== 'string') {
      if (res.error) console.error(`${fn} failed`, res.error);
      const code = res.error?.code;
      const message = res.error?.message ?? '';
      if (code === '42501') return { ok: false, reason: closedOnDenied ? 'closed' : 'failed' };
      // 029/032 raise exactly 'Too many messages. Please wait a little.' for the rate limit.
      if (code === '22023') return { ok: false, reason: message.startsWith('Too many messages') ? 'rate' : 'invalid' };
      return { ok: false, reason: 'failed' };
    }
    return { ok: true, id: res.data };
  } catch (error) {
    console.error(`${fn} failed`, error);
    return { ok: false, reason: 'failed' };
  }
}

async function markRead(fn: string, args: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await supabase.rpc(fn, args);
    if (res.error) {
      console.error(`${fn} failed`, res.error);
      return false;
    }
    return true;
  } catch (error) {
    console.error(`${fn} failed`, error);
    return false;
  }
}

export const loadConversation = (caseId: string, before: string | null = null) =>
  loadThread('portal_my_messages', { p_eb3_case_id: caseId, p_before: before }, caseId);
export const loadJobConversation = (jobId: string, before: string | null = null) =>
  loadThread('portal_my_job_messages', { p_job_id: jobId, p_before: before }, jobId);
export const loadUnread = () => loadCounts('portal_unread_messages', 'eb3_case_id');
export const loadJobUnread = () => loadCounts('portal_unread_job_messages', 'job_id');
export const sendMessage = (caseId: string, body: string) => sendTo('portal_send_message', { p_eb3_case_id: caseId }, body, true);
export const sendJobMessage = (jobId: string, body: string) => sendTo('portal_send_job_message', { p_job_id: jobId }, body, false);
export const markMessagesRead = (caseId: string) => markRead('portal_mark_messages_read', { p_eb3_case_id: caseId });
export const markJobMessagesRead = (jobId: string) => markRead('portal_mark_job_messages_read', { p_job_id: jobId });
```
  Keep `loadActivity` and everything else as is. The existing tests for `loadConversation`, `loadUnread`, `sendMessage`, `markMessagesRead` must still pass unchanged (except the `id` key rename). If an existing test asserts a `console.error` message text like `'portal_my_messages failed'`, the template string produces the same text.

`PortalDataProvider.tsx`:
- import `loadJobUnread`;
- `PortalContextValue` gains `jobUnread: Record<string, number>;` (after `unread`);
- props gain `jobUnreadLoader = loadJobUnread` (`jobUnreadLoader?: () => Promise<Record<string, number> | null>;`);
- state `const [jobUnread, setJobUnread] = useState<Record<string, number>>({});`;
- after `const hasEb3 = …` add `const hasJobs = state.status === 'ready' && state.data.jobs.length > 0;`;
- new effect next to the EB-3 unread effect:
```ts
  useEffect(() => {
    if (!hasJobs) return;
    let alive = true;
    jobUnreadLoader().then((next) => {
      if (alive && next) setJobUnread(next);
    });
    return () => {
      alive = false;
    };
  }, [hasJobs, jobUnreadLoader, unreadAttempt]);
```
- add `jobUnread` to the context value object and to the `useMemo` deps.

Add `jobUnread: {},` right after `unread: {},` in the six test fixtures listed under Files.

`profile.ts` (import `PortalJob` type from `./types` alongside `PortalEb3`):
```ts
export type RequestTarget = { kind: 'eb3' | 'job'; id: string };

/** Where a name/email change request goes: the open EB-3 case, else the newest unfinished service, else the newest service. */
export function profileRequestTarget(selected: PortalEb3 | null, eb3List: PortalEb3[], jobs: Pick<PortalJob, 'id' | 'status'>[]): RequestTarget | null {
  const eb3 = profileRequestCase(selected, eb3List);
  if (eb3) return { kind: 'eb3', id: eb3.id };
  const job = jobs.find((j) => j.status !== 'complete') ?? jobs[0];
  return job ? { kind: 'job', id: job.id } : null;
}
```
(Jobs arrive newest first from `portal_my_services`.)

- [ ] **Step 4: Run tests and checks**

Run: `cd apps/website && npx vitest run src/lib/portal src/components/portal "src/app/[locale]/portal" && npx tsc --noEmit`
Expected: PASS; tsc clean (ContactCard still uses `PortalEb3` targets — Task 7 changes it).

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/messages.ts apps/website/src/lib/portal/messages.test.ts apps/website/src/components/portal/PortalDataProvider.tsx apps/website/src/components/portal/PortalDataProvider.test.tsx apps/website/src/lib/portal/profile.ts apps/website/src/lib/portal/profile.test.ts "apps/website/src/app/[locale]/portal/(main)/page.test.tsx" "apps/website/src/app/[locale]/portal/(main)/messages/page.test.tsx" "apps/website/src/app/[locale]/portal/(main)/profile/page.test.tsx" "apps/website/src/app/[locale]/portal/(main)/services/page.test.tsx" "apps/website/src/app/[locale]/portal/(main)/services/[id]/page.test.tsx" apps/website/src/components/portal/PortalShell.test.tsx
git commit -m "feat(portal): job message calls, job unread counts and change-request target

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Conversation for job threads on the service detail page

**Files:**
- Modify: `apps/website/src/components/portal/messages/Conversation.tsx`
- Modify: `apps/website/src/components/portal/messages/MessagesCenter.tsx:34`
- Modify: `apps/website/src/components/portal/services/ServiceDetail.tsx`
- Modify: `apps/website/src/app/[locale]/portal/(main)/services/[id]/page.tsx`
- Modify: `apps/website/src/lib/portal/services-copy.ts`
- Test: `components/portal/messages/Conversation.test.tsx`, `components/portal/services/ServiceDetail.test.tsx`, `app/[locale]/portal/(main)/services/[id]/page.test.tsx`, `lib/portal/services-copy.test.ts` (all under `apps/website/src/`)

**Interfaces:**
- Consumes: Task 4's `loadJobConversation`, `sendJobMessage`, `markJobMessagesRead`, `ThreadKind`, `reloadUnread` from `usePortalData()`.
- Produces: `Conversation` props `{ threadId: string; kind: ThreadKind; closed: boolean; locale; text: MessagesCopy; onRead: () => void }` (was `caseId`). `ServiceDetail` props gain `onRead: () => void`. `ServicesPageCopy` gains `messagesHeading: string` and `newMessages: (n: number) => string`.

- [ ] **Step 1: Write the failing tests**

`Conversation.test.tsx`:
1. Add mocks for the job calls next to the existing ones:
```ts
const loadJobConversation = vi.fn();
const sendJobMessage = vi.fn();
const markJobMessagesRead = vi.fn();
```
   add them to the `vi.mock('@/lib/portal/messages', …)` factory the same way (`loadJobConversation: (...a: unknown[]) => loadJobConversation(...a)`, etc.) and reset them in the same `beforeEach` (`markJobMessagesRead.mockReset().mockResolvedValue(true)`).
2. Change the render helper from `caseId="c1"` to `threadId="c1" kind="eb3"`.
3. Append:
```tsx
  it('uses the job calls for a job thread and has no documents hint', async () => {
    loadJobConversation.mockResolvedValue({ ok: true, value: { id: 'j1', unread: 1, messages: [] } });
    sendJobMessage.mockResolvedValue({ ok: true, id: 'm9' });
    const onRead = vi.fn();
    render(<Conversation threadId="j1" kind="job" closed={false} locale="en" text={text} onRead={onRead} />);
    await waitFor(() => expect(loadJobConversation).toHaveBeenCalledWith('j1'));
    await waitFor(() => expect(markJobMessagesRead).toHaveBeenCalledWith('j1'));
    await waitFor(() => expect(onRead).toHaveBeenCalled());
    expect(loadConversation).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: text.docsLink })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText(text.placeholder), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: text.send }));
    await waitFor(() => expect(sendJobMessage).toHaveBeenCalledWith('j1', 'Hi'));
    expect(sendMessage).not.toHaveBeenCalled();
  });
```
(Use the copy keys the file already uses for the send button and placeholder; if the send button label key is not `text.send`, use the one the existing send test uses.)

`ServiceDetail.test.tsx`:
1. Add at the top (after imports):
```tsx
vi.mock('../messages/Conversation', () => ({
  Conversation: (p: { threadId: string; kind: string; closed: boolean }) => <p>conversation {p.kind} {p.threadId} {String(p.closed)}</p>,
}));
```
   (import `vi` from vitest).
2. Every `render(<ServiceDetail job={…} copy={…} locale="…" />)` gets `onRead={() => {}}`.
3. Append:
```tsx
  it('shows the conversation with Manna for this service, open even when complete', () => {
    render(<ServiceDetail job={job({ status: 'complete' })} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} />);
    const section = screen.getByRole('region', { name: 'Messages with Manna' });
    expect(within(section).getByText('conversation job j1 false')).toBeTruthy();
  });
```
   NOTE: `items()` in this file uses `screen.getByRole('list')`; the mocked Conversation renders no list, so it stays unique.

`services/[id]/page.test.tsx`: add the same `vi.mock('@/components/portal/messages/Conversation', …)` stub (path alias form) so the page test does not reach Supabase.

`services-copy.test.ts` append:
```ts
  it('has the messages heading and the new-message count', () => {
    expect(SERVICES_PAGE_COPY.en.messagesHeading).toBe('Messages with Manna');
    expect(SERVICES_PAGE_COPY.vi.messagesHeading).toBe('Tin nhắn với Manna');
    expect(SERVICES_PAGE_COPY.en.newMessages(1)).toBe('1 new message');
    expect(SERVICES_PAGE_COPY.en.newMessages(3)).toBe('3 new messages');
    expect(SERVICES_PAGE_COPY.vi.newMessages(3)).toBe('3 tin nhắn mới');
  });
```

- [ ] **Step 2: Run to verify failures**

Run: `cd apps/website && npx vitest run src/components/portal/messages src/components/portal/services "src/app/[locale]/portal/(main)/services" src/lib/portal/services-copy.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

`services-copy.ts`: add to the interface `messagesHeading: string;` and `newMessages: (n: number) => string;`; values — vi: `messagesHeading: 'Tin nhắn với Manna'`, `newMessages: (n) => \`${n} tin nhắn mới\``; en: `messagesHeading: 'Messages with Manna'`, `newMessages: (n) => (n === 1 ? '1 new message' : \`${n} new messages\`)`.

`Conversation.tsx`:
- import `loadJobConversation, markJobMessagesRead, sendJobMessage, type ThreadKind` alongside the existing imports from `@/lib/portal/messages`;
- add at module level:
```ts
/** The server calls for one kind of conversation (imported functions, so tests can replace them). */
const callsFor = (kind: ThreadKind) =>
  kind === 'job'
    ? { load: loadJobConversation, send: sendJobMessage, markRead: markJobMessagesRead }
    : { load: loadConversation, send: sendMessage, markRead: markMessagesRead };
```
- props: `threadId, kind, closed, locale, text, onRead` with type `{ threadId: string; kind: ThreadKind; closed: boolean; locale: PortalLocale; text: MessagesCopy; onRead: () => void }`;
- in the load effect: `const calls = callsFor(kind);` then `calls.load(threadId)` and `calls.markRead(threadId)`; deps `[threadId, kind, tick]`;
- in `loadOlder`: `callsFor(kind).load(threadId, messages[0].created_at)`;
- in submit: `callsFor(kind).send(threadId, body)`;
- show the documents hint paragraph only when `kind === 'eb3'` (`{kind === 'eb3' && (<p …>{text.docsHint} <Link …/></p>)}`), keeping the wrapper `div` layout so the button stays right-aligned (use `justify-end` when there is no hint, e.g. `className={\`flex flex-wrap items-center gap-2 ${kind === 'eb3' ? 'justify-between' : 'justify-end'}\`}`).

`MessagesCenter.tsx:34`: `<Conversation key={caseId} threadId={caseId} kind="eb3" closed={closed} locale={locale} text={text} onRead={onRead} />`.

`ServiceDetail.tsx`: import `{ Conversation } from '../messages/Conversation'`; add prop `onRead: () => void` to the signature/type; after the steps `</section>` add:
```tsx
      <section aria-label={text.messagesHeading} className="rounded-2xl border border-border bg-white p-5">
        <h2 className="text-lg font-semibold text-charcoal">{text.messagesHeading}</h2>
        <div className="mt-4">
          <Conversation threadId={job.id} kind="job" closed={false} locale={locale} text={copy.messages} onRead={onRead} />
        </div>
      </section>
```

`services/[id]/page.tsx`: `const { state, retry, reloadUnread } = usePortalData();` and `<ServiceDetail job={job} copy={copy} locale={locale} onRead={reloadUnread} />` (inside the existing padding wrapper).

- [ ] **Step 4: Run tests and checks**

Run: `cd apps/website && npx vitest run src/components/portal src/lib/portal "src/app/[locale]/portal" && npx tsc --noEmit && npx eslint src/components/portal/messages src/components/portal/services "src/app/[locale]/portal/(main)/services" src/lib/portal`
Expected: PASS, tsc clean, eslint 0.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/messages/Conversation.tsx apps/website/src/components/portal/messages/Conversation.test.tsx apps/website/src/components/portal/messages/MessagesCenter.tsx apps/website/src/components/portal/services/ServiceDetail.tsx apps/website/src/components/portal/services/ServiceDetail.test.tsx "apps/website/src/app/[locale]/portal/(main)/services/[id]/page.tsx" "apps/website/src/app/[locale]/portal/(main)/services/[id]/page.test.tsx" apps/website/src/lib/portal/services-copy.ts apps/website/src/lib/portal/services-copy.test.ts
git commit -m "feat(portal): conversation with Manna on each service page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Unread badges — Services menu item and job cards

**Files:**
- Modify: `apps/website/src/components/portal/PortalShell.tsx`
- Modify: `apps/website/src/components/portal/JobCard.tsx`
- Modify: `apps/website/src/components/portal/services/ServicesList.tsx`
- Modify: `apps/website/src/components/portal/PortalView.tsx`
- Modify: `apps/website/src/components/portal/overview/OtherServices.tsx`, `apps/website/src/components/portal/overview/Overview.tsx`
- Modify: `apps/website/src/app/[locale]/portal/(main)/page.tsx`, `apps/website/src/app/[locale]/portal/(main)/services/page.tsx`
- Test: `components/portal/PortalShell.test.tsx`, `components/portal/JobCard.test.tsx`, `components/portal/services/ServicesList.test.tsx`, `components/portal/PortalView.test.tsx` (all under `apps/website/src/`)

**Interfaces:**
- Consumes: `jobUnread` from `usePortalData()` (Task 4), `copy.servicesPage.newMessages` (Task 5).
- Produces: `JobCard` optional prop `unread?: number`; `ServicesList`, `PortalView`, `OtherServices`, `Overview` optional prop `jobUnread?: Record<string, number>` (default `{}`).

- [ ] **Step 1: Write the failing tests**

`PortalShell.test.tsx` — append inside `describe('PortalShell', …)` (uses the `withJobs` helper added in F1):
```tsx
  it('shows the total of unread service messages on Services', () => {
    ctx = { ...withJobs([], ['j1', 'j2']), jobUnread: { j1: 2, j2: 1 } };
    render(<PortalShell><p>page</p></PortalShell>);
    const link = screen.getByRole('link', { name: /^Services/ });
    expect(link.textContent).toContain('3');
    expect(link.textContent).toContain('3 unread');
  });

  it('shows no Services badge when nothing is unread', () => {
    ctx = { ...withJobs([], ['j1']), jobUnread: { j1: 0 } };
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.getByRole('link', { name: 'Services' }).textContent).toBe('Services');
  });
```
(`withJobs` builds from `context()`, which now includes `jobUnread: {}` from Task 4. If the sr-only text uses a different wording than `copy.messages.unreadLabel(3)` = `'3 unread'`, assert that wording.)

`JobCard.test.tsx` append:
```tsx
  it('shows how many Manna messages are unread', () => {
    render(<JobCard record={job} copy={PORTAL_COPY.en} locale="en" unread={2} />);
    expect(screen.getByText('2 new messages')).toBeTruthy();
    cleanup();
    render(<JobCard record={job} copy={PORTAL_COPY.en} locale="en" unread={0} />);
    expect(screen.queryByText(/new message/)).toBeNull();
  });
```

`ServicesList.test.tsx` append:
```tsx
  it('passes each service its unread count', () => {
    render(<ServicesList jobs={[job({ id: 'a1' }), job({ id: 'b1', title_en: 'Bank account' })]} copy={PORTAL_COPY.en} locale="en" unread={{ b1: 1 }} />);
    expect(screen.getAllByText('1 new message')).toHaveLength(1);
  });
```

`PortalView.test.tsx` append inside its describe:
```tsx
  it('shows unread service messages on the job card', () => {
    view({ jobUnread: { j1: 4 } });
    expect(screen.getByText('4 new messages')).toBeTruthy();
  });
```

- [ ] **Step 2: Run to verify failures**

Run: `cd apps/website && npx vitest run src/components/portal/PortalShell.test.tsx src/components/portal/JobCard.test.tsx src/components/portal/services/ServicesList.test.tsx src/components/portal/PortalView.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`PortalShell.tsx`: destructure `jobUnread` from `usePortalData()`; compute `const jobUnreadTotal = Object.values(jobUnread).reduce((a, b) => a + b, 0);`; the Services item becomes `{ href: \`${base}/services\`, label: copy.servicesPage.nav, active: …, badge: jobUnreadTotal }` (the existing badge rendering handles it).

`JobCard.tsx`: signature `{ record, copy, locale, unread = 0 }: { record: PortalJob; copy: PortalCopy; locale: PortalLocale; unread?: number }`; replace the "View details" link with:
```tsx
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Link href={`/${locale}/portal/services/${record.id}`} className="text-sm font-semibold text-primary">
          {copy.servicesPage.viewDetails}
        </Link>
        {unread > 0 && (
          <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">{copy.servicesPage.newMessages(unread)}</span>
        )}
      </div>
```

`ServicesList.tsx`: prop `unread = {}` (`unread?: Record<string, number>`); pass `unread={unread[j.id]}` to both `JobCard` renders.

`PortalView.tsx`: prop `jobUnread = {}` (`jobUnread?: Record<string, number>`); `<JobCard … unread={jobUnread[j.id]} />`.

`OtherServices.tsx`: prop `jobUnread = {}`; pass to `JobCard`. `Overview.tsx`: prop `jobUnread?: Record<string, number>` passed through to `<OtherServices … jobUnread={jobUnread} />`.

`app/[locale]/portal/(main)/page.tsx`: read `jobUnread` from `usePortalData()`; pass `jobUnread={jobUnread}` to both `<Overview …/>` and `<PortalView …/>`.

`app/[locale]/portal/(main)/services/page.tsx`: read `jobUnread`; `<ServicesList jobs={…} copy={copy} locale={locale} unread={jobUnread} />`.

- [ ] **Step 4: Run tests and checks**

Run: `cd apps/website && npx vitest run && npx tsc --noEmit && npx eslint src/components/portal src/lib/portal "src/app/[locale]/portal"`
Expected: full suite PASS, tsc clean, eslint 0.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/PortalShell.tsx apps/website/src/components/portal/PortalShell.test.tsx apps/website/src/components/portal/JobCard.tsx apps/website/src/components/portal/JobCard.test.tsx apps/website/src/components/portal/services/ServicesList.tsx apps/website/src/components/portal/services/ServicesList.test.tsx apps/website/src/components/portal/PortalView.tsx apps/website/src/components/portal/PortalView.test.tsx apps/website/src/components/portal/overview/OtherServices.tsx apps/website/src/components/portal/overview/Overview.tsx "apps/website/src/app/[locale]/portal/(main)/page.tsx" "apps/website/src/app/[locale]/portal/(main)/services/page.tsx"
git commit -m "feat(portal): unread badges for service conversations

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Name/email change requests for clients with services only

**Files:**
- Modify: `apps/website/src/components/portal/profile/ContactCard.tsx`
- Modify: `apps/website/src/app/[locale]/portal/(main)/profile/page.tsx`
- Test: `apps/website/src/components/portal/profile/ContactCard.test.tsx`, `apps/website/src/app/[locale]/portal/(main)/profile/page.test.tsx`

**Interfaces:**
- Consumes: `RequestTarget`, `profileRequestTarget` (Task 4), `sendJobMessage` (Task 4).
- Produces: `ContactCard` prop `target: RequestTarget | null` (was `PortalEb3 | null`).

- [ ] **Step 1: Write the failing tests**

`ContactCard.test.tsx`:
1. Add a `sendJobMessage` mock next to `sendMessage` (`const sendJobMessage = vi.fn();`, add to the `vi.mock('@/lib/portal/messages', …)` factory, reset in `beforeEach`).
2. Change the default `target={eb3Case({ id: 'e1', stage: 'contract' })}` in the `view` helper to `target={{ kind: 'eb3', id: 'e1' }}` (drop the `eb3Case` import if unused).
3. Append:
```tsx
  it('sends a request about a service into that service conversation and links to the service', async () => {
    sendJobMessage.mockResolvedValue({ ok: true, id: 'm1' });
    view({ target: { kind: 'job', id: 'j1' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Request a change' })[0]);
    fireEvent.change(screen.getByLabelText('What should it be?'), { target: { value: 'Bao Van Tran' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(sendJobMessage).toHaveBeenCalledWith('j1', 'Name change request: Bao Van Tran'));
    expect(sendMessage).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Open messages' }).getAttribute('href')).toBe('/en/portal/services/j1');
  });
```
(Use the exact button/label/link texts the existing "sends a name change request" test uses — copy them from that test; the values above are the expected EN copy.)

`profile/page.test.tsx` append (reuse the file's context helper; add a job to `state.data.jobs` with no EB-3 case):
```tsx
  it('lets a client with services only request a name change', async () => {
    ctx = { ...ctx, eb3List: [], selected: null, state: { status: 'ready', notice: null, data: { ...EMPTY_PORTAL, jobs: [{ id: 'j1', service_type: 'business', template_key: null, title_en: null, title_vi: null, status: 'open', updated_at: '2026-12-01T00:00:00Z', steps: [] }] } } };
    render(<ProfilePage />);
    expect(screen.queryByText('Please contact Manna to update this.')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Request a change' }).length).toBeGreaterThan(0);
  });
```
(Adapt `ctx` construction to how this file builds its ready-with-profile context; the point is: ready profile, no EB-3, one job → the request buttons show, not the "contact Manna" line. Use the file's actual "contact Manna" copy string.)

- [ ] **Step 2: Run to verify failures**

Run: `cd apps/website && npx vitest run src/components/portal/profile "src/app/[locale]/portal/(main)/profile"`
Expected: FAIL.

- [ ] **Step 3: Implement**

`ContactCard.tsx`:
- replace the `PortalEb3` import with `import type { RequestTarget } from '@/lib/portal/profile';` (keep the other profile imports) and import `sendJobMessage` next to `sendMessage`;
- `target: RequestTarget | null` in both `RequestChange` and `ContactCard` prop types;
- send: `const res = target.kind === 'job' ? await sendJobMessage(target.id, text.requestBody(kind, value)) : await sendMessage(target.id, text.requestBody(kind, value));`
- success link href: `target.kind === 'job' ? \`/${locale}/portal/services/${target.id}\` : \`/${locale}/portal/messages\`` (link text stays `text.openMessages`). Keep a reference to the target used when sending if the success branch can render after `target` changes (store it in state with the success flag, e.g. `const [sentTo, setSentTo] = useState<RequestTarget | null>(null)`), so the link always points to where the request actually went.

`profile/page.tsx`: import `profileRequestTarget` instead of `profileRequestCase`; `target={profileRequestTarget(selected, eb3List, state.status === "ready" ? state.data.jobs : [])}`.

- [ ] **Step 4: Run tests and checks**

Run: `cd apps/website && npx vitest run && npx tsc --noEmit && npx eslint src/components/portal src/lib/portal "src/app/[locale]/portal"`
Expected: full suite PASS, tsc clean, eslint 0.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/profile/ContactCard.tsx apps/website/src/components/portal/profile/ContactCard.test.tsx "apps/website/src/app/[locale]/portal/(main)/profile/page.tsx" "apps/website/src/app/[locale]/portal/(main)/profile/page.test.tsx"
git commit -m "feat(portal): name and email change requests for clients with services only

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: ROADMAP owner checklist

**Files:**
- Modify: `docs/ROADMAP.md` (insert after the line starting with `- [ ] **Portal lát F1 (Dịch vụ khác`)

- [ ] **Step 1: Insert the line**

```markdown
- [ ] **Portal lát F2 (Tin nhắn theo dịch vụ):** (1) áp migration 032 `032_job_messages.sql` (SQL editor) + kiểm cấu trúc + ma trận vai trò (khách không đọc/gửi tin dịch vụ của người khác, tin phải thuộc đúng 1 hồ sơ hoặc 1 dịch vụ, giới hạn 30 tin/giờ, tin EB-3 vẫn chạy như cũ) + kiểm không còn dữ liệu thử; (2) merge + push; (3) chủ thử: trên job LLC của khách thử, nhân viên nhắn → khách nhận email có link tới trang dịch vụ; khách trả lời trong portal; số tin chưa đọc ở cả 2 app mất khi mở; khách chỉ có dịch vụ gửi được yêu cầu đổi tên. Spec `specs/2026-12-07-client-portal-slice-f2-service-messages-design.md`, plan `plans/2026-12-07-client-portal-slice-f2-service-messages.md`. Sau F2: F3 giấy tờ theo dịch vụ.
```

- [ ] **Step 2: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs(roadmap): portal slice F2 owner checklist

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
