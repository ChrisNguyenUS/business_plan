# Client Portal Slice F4 — Document Reminder Email Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff can email a client an editable, pre-filled reminder listing the documents they still owe — on an EB-3 case and on a service (job) — and every send is logged and shown on the Documents card.

**Architecture:** Migration 034 adds an append-only log table `document_reminders` (exactly one of eb3_case_id / job_id; EB-3 rows staff, job rows admin-only). A pure module renders the draft and the email; a data module reads the case/job, client and outstanding requests under RLS and writes the log; thin server actions wrap it; a `DocumentReminder` client component (button, last-reminder line, history, dialog) sits in the header of the EB-3 and job Documents cards.

**Tech Stack:** Next.js (app router, server actions) in `apps/internal_app`, Supabase (Postgres RLS), Resend via `sendWithResend`, Jest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-07-client-portal-slice-f4-document-reminder-email-design.md`

## Global Constraints

- App: `apps/internal_app` only. Do not touch `apps/website`.
- Migration file: `apps/internal_app/supabase/migrations/034_document_reminders.sql`, one transaction (`BEGIN;` … `COMMIT;`). It is applied by the owner later; never apply it from code or MCP.
- New table: RLS on; `REVOKE ALL … FROM anon, PUBLIC, authenticated`; `GRANT SELECT, INSERT … TO authenticated`; no UPDATE/DELETE grant or policy.
- Staff access: EB-3 rows `(SELECT public.is_staff_or_admin())`; job rows `(SELECT public.is_admin())`. `authenticated` alone is never staff.
- Trigger functions: `SET search_path = ''`; `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated`.
- Outstanding = `direction = 'to_client'` AND status in (`'required'`, `'action_required'`); order: due date ascending, no date last, then `created_at`.
- Lengths: subject 1–200 after trim; body 1–10000 after trim; to_email 3–320; error ≤ 500.
- Languages: `'vi' | 'en'`; default `'vi'`.
- Portal links: EB-3 `{origin}/{vi|en}/portal/documents`; job `{origin}/{vi|en}/portal/services/{jobId}`; origin from `websiteOrigin()` (`@/lib/portal/links`).
- The recipient is always re-read from the database at send time; never taken from the browser.
- Internal app UI copy is English.
- Never put client-only data the client must not see in the email automatically: the draft uses only title, VI title, dependent full name, due date, and review note of `action_required` requests (never `internal_note`).
- Commits: atomic, message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never stage `.claude/launch.json`, `handoff-tiktok-kenh-di-tru-2026-11-12.md`, `videos/`, `.superpowers/`.
- Checks per task: `npx jest <files>`; at the end of every task also `npx tsc --noEmit` and `npm run lint` (baseline 77 problems; must not grow). Run from `apps/internal_app`.

## Review Focus

1. A job with a NULL description or a client with no first/last name — draft still reads naturally ("Hello," / "your service"), no "null"/"undefined" text. → Task 2 test "falls back when names are missing".
2. A document title or review note containing `<script>` / quotes — HTML email escapes it; the plain-text body keeps it as typed. → Task 2 test "escapes everything in the HTML".
3. A very long job description — subject stays ≤ 200 chars on one line so the draft can be sent unchanged. → Task 2 test "keeps the subject on one line and within 200".
4. Send for a job by a non-admin (RLS hides the job) — refused as unknown, no email, no log row. → Task 3 test "refuses an unknown or hidden case without sending".
5. Provider fails — user sees the error, a `failed` row is logged with the error trimmed to 500 chars. → Task 3 test "logs a failed send with a trimmed error".

---

## File Structure

- Create `apps/internal_app/supabase/migrations/034_document_reminders.sql` — log table, trigger, policies.
- Create `apps/internal_app/__tests__/lib/documents/migration-034.test.ts` — SQL contract.
- Create `apps/internal_app/src/lib/documents/reminder.ts` — pure: outstanding filter, draft, email render, portal URL, input parse.
- Create `apps/internal_app/__tests__/lib/documents/reminder.test.ts`.
- Create `apps/internal_app/src/lib/documents/reminder-db.ts` — reads target/history, writes the log, draft/send/panel logic (DB + mail injected).
- Create `apps/internal_app/__tests__/lib/documents/reminder-db.test.ts`.
- Create `apps/internal_app/src/actions/document-reminders.ts` — thin server actions.
- Create `apps/internal_app/__tests__/actions/document-reminders.test.ts`.
- Create `apps/internal_app/src/components/documents/DocumentReminder.tsx` — button, last line, history, dialog.
- Create `apps/internal_app/__tests__/components/documents/document-reminder.test.tsx`.
- Modify `apps/internal_app/src/components/eb3/Eb3Documents.tsx`, `apps/internal_app/src/components/jobs/JobDocuments.tsx` — optional `reminder` prop rendered in the header.
- Modify `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`, `apps/internal_app/src/app/(app)/jobs/[id]/page.tsx` — load the panel and pass it.
- Modify `docs/ROADMAP.md` — F4 line (Task 6).

---

### Task 1: Migration 034 — `document_reminders`

**Files:**
- Create: `apps/internal_app/supabase/migrations/034_document_reminders.sql`
- Test: `apps/internal_app/__tests__/lib/documents/migration-034.test.ts`

**Interfaces:**
- Produces: table `public.document_reminders(id, eb3_case_id, job_id, to_email, language, subject, body, status, error, created_by, created_at)`; FK name `document_reminders_created_by_fkey` (Postgres default) used by Task 3's embed `author:profiles!document_reminders_created_by_fkey(full_name)`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/documents/migration-034.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/034_document_reminders.sql'), 'utf8')
const STAFF_OR_ADMIN =
  '(eb3_case_id IS NOT NULL AND (SELECT public.is_staff_or_admin())) OR (job_id IS NOT NULL AND (SELECT public.is_admin()))'

describe('migration 034 document reminders', () => {
  it('is one transaction', () => {
    expect(sql.trimStart().startsWith('-- 034_document_reminders.sql')).toBe(true)
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('creates the log table with one thread per row and its limits', () => {
    expect(sql).toContain('CREATE TABLE public.document_reminders (')
    expect(sql).toContain('eb3_case_id uuid REFERENCES public.eb3_cases(id) ON DELETE CASCADE')
    expect(sql).toContain('job_id      uuid REFERENCES public.jobs(id) ON DELETE CASCADE')
    expect(sql).toContain('CONSTRAINT document_reminders_one_thread CHECK (num_nonnulls(eb3_case_id, job_id) = 1)')
    expect(sql).toContain("CHECK (language IN ('vi', 'en'))")
    expect(sql).toContain("CHECK (status IN ('sent', 'failed'))")
    expect(sql).toContain('CHECK (char_length(btrim(subject)) BETWEEN 1 AND 200)')
    expect(sql).toContain('CHECK (char_length(btrim(body)) BETWEEN 1 AND 10000)')
    expect(sql).toContain('CHECK (char_length(to_email) BETWEEN 3 AND 320)')
    expect(sql).toContain('CHECK (error IS NULL OR char_length(error) <= 500)')
    expect(sql).toContain('CREATE INDEX document_reminders_case_idx ON public.document_reminders (eb3_case_id, created_at DESC);')
    expect(sql).toContain('CREATE INDEX document_reminders_job_idx ON public.document_reminders (job_id, created_at DESC);')
    expect(sql).toContain('CREATE INDEX document_reminders_created_by_idx ON public.document_reminders (created_by);')
  })

  it('stamps the author in a locked-down trigger', () => {
    expect(sql).toMatch(/CREATE FUNCTION public\.document_reminders_stamp\(\)[\s\S]*?SET search_path = ''/)
    expect(sql).toContain('NEW.created_by := coalesce(auth.uid(), NEW.created_by);')
    expect(sql).toContain('NEW.created_at := now();')
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.document_reminders_stamp() FROM PUBLIC, anon, authenticated;')
    expect(sql).toContain('BEFORE INSERT ON public.document_reminders')
  })

  it('is append-only: staff for EB-3 rows, admins for job rows, nothing for anyone else', () => {
    expect(sql).toContain('ALTER TABLE public.document_reminders ENABLE ROW LEVEL SECURITY;')
    expect(sql).toContain('REVOKE ALL ON TABLE public.document_reminders FROM anon, PUBLIC, authenticated;')
    expect(sql).toContain('GRANT SELECT, INSERT ON TABLE public.document_reminders TO authenticated;')
    expect(sql).not.toMatch(/GRANT[^;]*(UPDATE|DELETE)[^;]*document_reminders/)
    expect(sql).not.toMatch(/FOR (UPDATE|DELETE|ALL)/)
    expect(sql).toContain(`FOR SELECT TO authenticated USING (${STAFF_OR_ADMIN})`)
    expect(sql).toContain(`FOR INSERT TO authenticated WITH CHECK (${STAFF_OR_ADMIN})`)
    expect(sql).not.toMatch(/TO (anon|public)\b/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/documents/migration-034.test.ts`
Expected: FAIL — `ENOENT: no such file or directory … 034_document_reminders.sql`.

- [ ] **Step 3: Write the migration**

```sql
-- 034_document_reminders.sql
--
-- Client portal, slice F4: staff email the client about outstanding documents.
-- Spec: docs/superpowers/specs/2026-12-07-client-portal-slice-f4-document-reminder-email-design.md
--
-- One append-only log row per reminder (sent or failed), for exactly one EB-3
-- case or one service (job). EB-3 rows are for staff, job rows for admins only
-- (jobs are admin-only since 010). Clients never read this table.

BEGIN;

CREATE TABLE public.document_reminders (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id uuid REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  job_id      uuid REFERENCES public.jobs(id) ON DELETE CASCADE,
  to_email    text NOT NULL CHECK (char_length(to_email) BETWEEN 3 AND 320),
  language    text NOT NULL CHECK (language IN ('vi', 'en')),
  subject     text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 1 AND 200),
  body        text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 10000),
  status      text NOT NULL CHECK (status IN ('sent', 'failed')),
  error       text CHECK (error IS NULL OR char_length(error) <= 500),
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_reminders_one_thread CHECK (num_nonnulls(eb3_case_id, job_id) = 1)
);

CREATE INDEX document_reminders_case_idx ON public.document_reminders (eb3_case_id, created_at DESC);
CREATE INDEX document_reminders_job_idx ON public.document_reminders (job_id, created_at DESC);
CREATE INDEX document_reminders_created_by_idx ON public.document_reminders (created_by);

-- The author and time come from the database, not from the caller.
CREATE FUNCTION public.document_reminders_stamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.created_by := coalesce(auth.uid(), NEW.created_by);
  NEW.created_at := now();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.document_reminders_stamp() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER document_reminders_stamp
  BEFORE INSERT ON public.document_reminders
  FOR EACH ROW EXECUTE FUNCTION public.document_reminders_stamp();

ALTER TABLE public.document_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.document_reminders FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT ON TABLE public.document_reminders TO authenticated;

CREATE POLICY "document_reminders staff read" ON public.document_reminders
  FOR SELECT TO authenticated USING ((eb3_case_id IS NOT NULL AND (SELECT public.is_staff_or_admin())) OR (job_id IS NOT NULL AND (SELECT public.is_admin())));
CREATE POLICY "document_reminders staff insert" ON public.document_reminders
  FOR INSERT TO authenticated WITH CHECK ((eb3_case_id IS NOT NULL AND (SELECT public.is_staff_or_admin())) OR (job_id IS NOT NULL AND (SELECT public.is_admin())));

COMMIT;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/internal_app && npx jest __tests__/lib/documents/migration-034.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/034_document_reminders.sql apps/internal_app/__tests__/lib/documents/migration-034.test.ts
git commit -m "feat(db): document reminder log (migration 034)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Pure reminder module (draft, email, link, input)

**Files:**
- Create: `apps/internal_app/src/lib/documents/reminder.ts`
- Test: `apps/internal_app/__tests__/lib/documents/reminder.test.ts`

**Interfaces:**
- Consumes: `escapeHtml` from `@/lib/html`; `Result` from `@/lib/jobs/types` (`{ ok: true; value: T } | { ok: false; error: string }`).
- Produces (exact):
  - `type ReminderKind = 'eb3' | 'job'`, `type ReminderLanguage = 'vi' | 'en'`
  - `interface ReminderSourceRequest { direction: string; status: string; title_en: string; title_vi: string | null; due_on: string | null; review_note: string | null; created_at: string; dependent_id?: string | null }`
  - `interface ReminderItem { titleEn: string; titleVi: string | null; person: string | null; dueOn: string | null; fix: string | null }`
  - `outstanding(requests: ReminderSourceRequest[], people?: ReadonlyMap<string, string>): ReminderItem[]`
  - `formatDue(iso: string, language: ReminderLanguage): string`
  - `interface DraftInput { kind: ReminderKind; language: ReminderLanguage; clientName: string; serviceEn: string | null; serviceVi: string | null; items: ReminderItem[] }`
  - `renderReminderDraft(input: DraftInput): { subject: string; body: string }`
  - `renderReminderEmail(input: { subject: string; body: string; language: ReminderLanguage; portalUrl: string }): { subject: string; html: string; text: string }`
  - `reminderPortalUrl(origin: string, kind: ReminderKind, id: string, language: ReminderLanguage): string`
  - `interface ReminderInput { language: ReminderLanguage; subject: string; body: string }`
  - `parseReminderInput(input: unknown): Result<ReminderInput>`

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/documents/reminder.test.ts
import {
  formatDue,
  outstanding,
  parseReminderInput,
  reminderPortalUrl,
  renderReminderDraft,
  renderReminderEmail,
  type ReminderItem,
  type ReminderSourceRequest,
} from '@/lib/documents/reminder'

const req = (over: Partial<ReminderSourceRequest>): ReminderSourceRequest => ({
  direction: 'to_client', status: 'required', title_en: 'Passport', title_vi: null, due_on: null, review_note: null,
  created_at: '2026-12-01T00:00:00Z', dependent_id: null, ...over,
})
const item = (over: Partial<ReminderItem>): ReminderItem => ({ titleEn: 'Passport', titleVi: null, person: null, dueOn: null, fix: null, ...over })

describe('outstanding', () => {
  it('keeps only what the client still owes, soonest due first, undated last', () => {
    const items = outstanding(
      [
        req({ title_en: 'Undated old', created_at: '2026-11-01T00:00:00Z' }),
        req({ title_en: 'Uploaded', status: 'uploaded' }),
        req({ title_en: 'Approved', status: 'approved' }),
        req({ title_en: 'Not needed', status: 'not_applicable' }),
        req({ title_en: 'From Manna', direction: 'from_manna' }),
        req({ title_en: 'Late', due_on: '2026-12-20' }),
        req({ title_en: 'Soon', due_on: '2026-12-10', status: 'action_required', review_note: '  Too blurry \n please rescan ' }),
        req({ title_en: 'Undated new', created_at: '2026-12-05T00:00:00Z' }),
      ]
    )
    expect(items.map((i) => i.titleEn)).toEqual(['Soon', 'Late', 'Undated old', 'Undated new'])
    expect(items[0].fix).toBe('Too blurry \n please rescan')
    expect(items[1].fix).toBeNull()
  })

  it('names the dependent and ignores a review note unless changes are needed', () => {
    const people = new Map([['d1', 'Lan Nguyen']])
    const [a, b] = outstanding(
      [req({ dependent_id: 'd1', review_note: 'old note' }), req({ dependent_id: 'gone', status: 'action_required', review_note: '   ' })],
      people
    )
    expect(a).toEqual({ titleEn: 'Passport', titleVi: null, person: 'Lan Nguyen', dueOn: null, fix: null })
    expect(b.person).toBeNull()
    expect(b.fix).toBeNull()
  })
})

describe('formatDue', () => {
  it('writes the date the way each language reads it', () => {
    expect(formatDue('2026-12-05', 'vi')).toBe('05/12/2026')
    expect(formatDue('2026-12-05', 'en')).toBe('Dec 5, 2026')
  })
})

describe('renderReminderDraft', () => {
  const items = [
    item({ titleEn: 'Passport', titleVi: 'Hộ chiếu', person: 'Lan Nguyen', dueOn: '2026-12-20', fix: 'Too blurry\nplease rescan' }),
    item({ titleEn: 'Lease' }),
  ]

  it('writes a Vietnamese EB-3 draft', () => {
    const d = renderReminderDraft({ kind: 'eb3', language: 'vi', clientName: 'An Tran', serviceEn: null, serviceVi: null, items })
    expect(d.subject).toBe('[Manna] Giấy tờ cần nộp — hồ sơ EB-3')
    expect(d.body).toBe(
      [
        'Xin chào An Tran,',
        'Manna cần bạn nộp các giấy tờ sau cho hồ sơ EB-3 của bạn:',
        '- Hộ chiếu (Lan Nguyen) — hạn 20/12/2026\n  Cần sửa: Too blurry please rescan\n- Lease',
        'Bạn có thể tải giấy tờ lên trong portal khách hàng của Manna (nút bên dưới). Nếu có câu hỏi, bạn chỉ cần trả lời email này.',
        'Manna One Solution',
      ].join('\n\n')
    )
  })

  it('writes an English service draft', () => {
    const d = renderReminderDraft({ kind: 'job', language: 'en', clientName: 'An Tran', serviceEn: 'Texas LLC', serviceVi: 'LLC Texas', items })
    expect(d.subject).toBe('[Manna] Documents we need — Texas LLC')
    expect(d.body).toContain('Hello An Tran,')
    expect(d.body).toContain('Manna needs the following documents for your "Texas LLC" service:')
    expect(d.body).toContain('- Passport (Lan Nguyen) — due Dec 20, 2026\n  Needs changes: Too blurry please rescan\n- Lease')
    expect(d.body).toContain('You can upload them in your Manna client portal (button below). If you have questions, just reply to this email.')
  })

  it('uses the Vietnamese service title for a Vietnamese service draft', () => {
    const d = renderReminderDraft({ kind: 'job', language: 'vi', clientName: 'An', serviceEn: 'Texas LLC', serviceVi: 'LLC Texas', items })
    expect(d.subject).toBe('[Manna] Giấy tờ cần nộp — LLC Texas')
    expect(d.body).toContain('Manna cần bạn nộp các giấy tờ sau cho dịch vụ "LLC Texas":')
  })

  it('falls back when names are missing', () => {
    const vi = renderReminderDraft({ kind: 'job', language: 'vi', clientName: '  ', serviceEn: null, serviceVi: null, items })
    const en = renderReminderDraft({ kind: 'job', language: 'en', clientName: '', serviceEn: null, serviceVi: null, items })
    expect(vi.body.startsWith('Xin chào,\n\n')).toBe(true)
    expect(vi.subject).toBe('[Manna] Giấy tờ cần nộp — dịch vụ của bạn')
    expect(en.body.startsWith('Hello,\n\n')).toBe(true)
    expect(en.subject).toBe('[Manna] Documents we need — your service')
    expect(vi.body + en.body + vi.subject + en.subject).not.toMatch(/null|undefined/)
  })

  it('keeps the subject on one line and within 200', () => {
    const d = renderReminderDraft({ kind: 'job', language: 'en', clientName: 'A', serviceEn: `Long\nname ${'x'.repeat(300)}`, serviceVi: null, items })
    expect(d.subject).not.toMatch(/[\r\n]/)
    expect(d.subject.length).toBeLessThanOrEqual(200)
    expect(parseReminderInput({ language: 'en', subject: d.subject, body: d.body }).ok).toBe(true)
  })
})

describe('renderReminderEmail', () => {
  it('escapes everything in the HTML and keeps the text as typed', () => {
    const e = renderReminderEmail({
      subject: 'Docs\r\nnow',
      body: 'Hello <b>An</b> & "co"\n- <script>x</script>\n\nManna',
      language: 'en',
      portalUrl: 'https://mannaos.com/en/portal/documents?a="b"',
    })
    expect(e.subject).toBe('Docs now')
    expect(e.html).not.toContain('<script>')
    expect(e.html).not.toContain('<b>An</b>')
    expect(e.html).toContain('Hello &lt;b&gt;An&lt;/b&gt; &amp; &quot;co&quot;<br>- &lt;script&gt;x&lt;/script&gt;')
    expect(e.html).toContain('href="https://mannaos.com/en/portal/documents?a=&quot;b&quot;"')
    expect(e.html).toContain('>Open the portal</a>')
    expect(e.text).toBe('Hello <b>An</b> & "co"\n- <script>x</script>\n\nManna\n\nOpen the portal: https://mannaos.com/en/portal/documents?a="b"')
  })

  it('labels the button in Vietnamese', () => {
    const e = renderReminderEmail({ subject: 's', body: 'b', language: 'vi', portalUrl: 'https://x' })
    expect(e.html).toContain('>Mở portal</a>')
    expect(e.text).toBe('b\n\nMở portal: https://x')
  })
})

describe('reminderPortalUrl', () => {
  it('points at the documents page or the service page in the chosen language', () => {
    expect(reminderPortalUrl('https://mannaos.com', 'eb3', 'c1', 'vi')).toBe('https://mannaos.com/vi/portal/documents')
    expect(reminderPortalUrl('https://mannaos.com', 'job', 'j1', 'en')).toBe('https://mannaos.com/en/portal/services/j1')
  })
})

describe('parseReminderInput', () => {
  it('trims and accepts a good reminder', () => {
    expect(parseReminderInput({ language: 'vi', subject: '  Hi  ', body: '  Body  ' })).toEqual({
      ok: true,
      value: { language: 'vi', subject: 'Hi', body: 'Body' },
    })
  })

  it('refuses a bad language, an empty or long subject, an empty or long body', () => {
    expect(parseReminderInput({ language: 'fr', subject: 's', body: 'b' })).toEqual({ ok: false, error: 'Choose Vietnamese or English.' })
    expect(parseReminderInput(null)).toEqual({ ok: false, error: 'Choose Vietnamese or English.' })
    expect(parseReminderInput({ language: 'en', subject: '   ', body: 'b' })).toEqual({ ok: false, error: 'Write a subject (up to 200 characters).' })
    expect(parseReminderInput({ language: 'en', subject: 'x'.repeat(201), body: 'b' }).ok).toBe(false)
    expect(parseReminderInput({ language: 'en', subject: 's', body: ' ' })).toEqual({ ok: false, error: 'Write the email (up to 10,000 characters).' })
    expect(parseReminderInput({ language: 'en', subject: 's', body: 'x'.repeat(10001) }).ok).toBe(false)
    expect(parseReminderInput({ language: 'en', subject: 5, body: 'b' }).ok).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/documents/reminder.test.ts`
Expected: FAIL — `Cannot find module '@/lib/documents/reminder'`.

- [ ] **Step 3: Write the module**

```ts
// apps/internal_app/src/lib/documents/reminder.ts
import { escapeHtml } from '@/lib/html'
import type { Result } from '@/lib/jobs/types'

// Pure: the reminder draft staff edit, and the email built from what they send. No I/O.

export type ReminderKind = 'eb3' | 'job'
export type ReminderLanguage = 'vi' | 'en'

/** The fields of an EB-3 or job document request this module reads. */
export interface ReminderSourceRequest {
  direction: string
  status: string
  title_en: string
  title_vi: string | null
  due_on: string | null
  review_note: string | null
  created_at: string
  dependent_id?: string | null
}

export interface ReminderItem {
  titleEn: string
  titleVi: string | null
  /** A dependent's full name; null for the principal's (or a service's) documents. */
  person: string | null
  dueOn: string | null
  /** Manna's note, only when the client has to fix the document. */
  fix: string | null
}

const OWED = new Set(['required', 'action_required'])
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** What the client still has to submit: soonest due first, undated last, then oldest first. */
export function outstanding(requests: ReminderSourceRequest[], people: ReadonlyMap<string, string> = new Map()): ReminderItem[] {
  return requests
    .filter((r) => r.direction === 'to_client' && OWED.has(r.status))
    .sort((a, b) => {
      if (a.due_on !== b.due_on) {
        if (a.due_on === null) return 1
        if (b.due_on === null) return -1
        return a.due_on < b.due_on ? -1 : 1
      }
      return a.created_at.localeCompare(b.created_at)
    })
    .map((r) => ({
      titleEn: r.title_en,
      titleVi: r.title_vi,
      person: r.dependent_id ? people.get(r.dependent_id) ?? null : null,
      dueOn: r.due_on,
      fix: r.status === 'action_required' && r.review_note?.trim() ? r.review_note.trim() : null,
    }))
}

/** "2026-12-05" → "05/12/2026" (vi) or "Dec 5, 2026" (en). No time zone involved. */
export function formatDue(iso: string, language: ReminderLanguage): string {
  const [y, m, d] = iso.split('-')
  return language === 'vi' ? `${d}/${m}/${y}` : `${MONTHS[Number(m) - 1]} ${Number(d)}, ${y}`
}

const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()

export interface DraftInput {
  kind: ReminderKind
  language: ReminderLanguage
  clientName: string
  /** The job's description; null for EB-3 (or a job without one). */
  serviceEn: string | null
  /** The job template's Vietnamese title, when there is one. */
  serviceVi: string | null
  items: ReminderItem[]
}

/** The pre-filled subject and plain-text body staff start from. */
export function renderReminderDraft(input: DraftInput): { subject: string; body: string } {
  const vi = input.language === 'vi'
  const name = input.clientName.trim()
  const serviceEn = input.serviceEn?.trim() ? oneLine(input.serviceEn) : null
  const serviceVi = input.serviceVi?.trim() ? oneLine(input.serviceVi) : serviceEn
  const eb3 = input.kind === 'eb3'

  const subjectName = eb3 ? (vi ? 'hồ sơ EB-3' : 'your EB-3 case') : vi ? serviceVi ?? 'dịch vụ của bạn' : serviceEn ?? 'your service'
  const subject = oneLine(vi ? `[Manna] Giấy tờ cần nộp — ${subjectName}` : `[Manna] Documents we need — ${subjectName}`).slice(0, 200).trim()

  const target = eb3
    ? vi ? 'hồ sơ EB-3 của bạn' : 'your EB-3 case'
    : vi ? (serviceVi ? `dịch vụ "${serviceVi}"` : 'dịch vụ của bạn') : serviceEn ? `your "${serviceEn}" service` : 'your service'

  const list = input.items
    .map((item) => {
      const title = vi ? item.titleVi?.trim() || item.titleEn : item.titleEn
      let line = `- ${title}`
      if (item.person) line += ` (${item.person})`
      if (item.dueOn) line += vi ? ` — hạn ${formatDue(item.dueOn, 'vi')}` : ` — due ${formatDue(item.dueOn, 'en')}`
      if (item.fix) line += `\n  ${vi ? 'Cần sửa' : 'Needs changes'}: ${oneLine(item.fix)}`
      return line
    })
    .join('\n')

  const body = [
    vi ? (name ? `Xin chào ${name},` : 'Xin chào,') : name ? `Hello ${name},` : 'Hello,',
    vi ? `Manna cần bạn nộp các giấy tờ sau cho ${target}:` : `Manna needs the following documents for ${target}:`,
    list,
    vi
      ? 'Bạn có thể tải giấy tờ lên trong portal khách hàng của Manna (nút bên dưới). Nếu có câu hỏi, bạn chỉ cần trả lời email này.'
      : 'You can upload them in your Manna client portal (button below). If you have questions, just reply to this email.',
    'Manna One Solution',
  ].join('\n\n')

  return { subject, body }
}

/** The email that leaves: the staff text as typed, escaped in HTML, plus a portal button. */
export function renderReminderEmail(input: {
  subject: string
  body: string
  language: ReminderLanguage
  portalUrl: string
}): { subject: string; html: string; text: string } {
  const button = input.language === 'vi' ? 'Mở portal' : 'Open the portal'
  const body = input.body.trim()
  const paragraphs = body
    .split(/\r?\n[ \t]*\r?\n/)
    .map((p) => `<p style="margin:0 0 12px">${p.split(/\r?\n/).map(escapeHtml).join('<br>')}</p>`)
    .join('')
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">${paragraphs}` +
    `<p style="margin:20px 0"><a href="${escapeHtml(input.portalUrl)}" style="display:inline-block;padding:10px 18px;background:#3AAFB9;color:#ffffff;text-decoration:none;border-radius:6px">${button}</a></p></div>`
  return { subject: oneLine(input.subject), html, text: `${body}\n\n${button}: ${input.portalUrl}` }
}

export function reminderPortalUrl(origin: string, kind: ReminderKind, id: string, language: ReminderLanguage): string {
  return kind === 'eb3' ? `${origin}/${language}/portal/documents` : `${origin}/${language}/portal/services/${id}`
}

export interface ReminderInput {
  language: ReminderLanguage
  subject: string
  body: string
}

/** Checks what the browser sent before anything is emailed. */
export function parseReminderInput(input: unknown): Result<ReminderInput> {
  const raw = (input ?? {}) as Record<string, unknown>
  if (raw.language !== 'vi' && raw.language !== 'en') return { ok: false, error: 'Choose Vietnamese or English.' }
  const subject = typeof raw.subject === 'string' ? raw.subject.trim() : ''
  if (subject.length < 1 || subject.length > 200) return { ok: false, error: 'Write a subject (up to 200 characters).' }
  const body = typeof raw.body === 'string' ? raw.body.trim() : ''
  if (body.length < 1 || body.length > 10000) return { ok: false, error: 'Write the email (up to 10,000 characters).' }
  return { ok: true, value: { language: raw.language, subject, body } }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/internal_app && npx jest __tests__/lib/documents/reminder.test.ts`
Expected: PASS (13 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/documents/reminder.ts apps/internal_app/__tests__/lib/documents/reminder.test.ts
git commit -m "feat(documents): reminder draft and email rendering

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Reminder data layer (target, history, draft, send, panel)

**Files:**
- Create: `apps/internal_app/src/lib/documents/reminder-db.ts`
- Test: `apps/internal_app/__tests__/lib/documents/reminder-db.test.ts`

**Interfaces:**
- Consumes: Task 2 exports; `Db` and `listCaseDocuments(db, caseId): Promise<DocumentRequest[]>` from `@/lib/eb3/documents-db` (throws on error); `listJobDocuments(db, jobId): Promise<JobDocumentRequest[]>` from `@/lib/jobs/documents-db` (throws on error); `SendEmail` from `@/lib/jobs/mailer` (`(email: { to; subject; html; text }) => Promise<Result<{ id: string | null }>>`).
- Produces (exact):
  - `interface ReminderTarget { email: string | null; clientName: string; serviceEn: string | null; serviceVi: string | null; items: ReminderItem[] }`
  - `interface ReminderLog { id: string; created_at: string; author_name: string | null; to_email: string; language: ReminderLanguage; subject: string; body: string; status: 'sent' | 'failed'; error: string | null }`
  - `interface ReminderPanel { outstanding: number; problem: string | null; reminders: ReminderLog[] }`
  - `interface ReminderDraft { to: string; subject: string; body: string }`
  - `const UNKNOWN_TARGET = 'Unknown case or service.'`
  - `loadReminderTarget(db: Db, kind: ReminderKind, id: string): Promise<ReminderTarget | null>`
  - `listReminders(db: Db, kind: ReminderKind, id: string): Promise<ReminderLog[]>` (newest first, at most 20)
  - `buildReminderDraft(db: Db, kind: ReminderKind, id: string, language: ReminderLanguage): Promise<Result<ReminderDraft>>`
  - `sendDocumentReminder(db: Db, send: SendEmail, kind: ReminderKind, id: string, input: unknown, origin: string): Promise<Result<{ to: string }>>`
  - `loadReminderPanel(db: Db, kind: ReminderKind, id: string): Promise<ReminderPanel | null>`

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/documents/reminder-db.test.ts
import { fakeSupabase, has, type Op, type Reply } from '../deletion/fake-supabase'
import {
  buildReminderDraft,
  listReminders,
  loadReminderPanel,
  loadReminderTarget,
  sendDocumentReminder,
} from '@/lib/documents/reminder-db'

const CASE = '11111111-1111-4111-8111-111111111111'
const JOB = '22222222-2222-4222-8222-222222222222'
const client = { email: ' an@example.com ', first_name: 'An', last_name: 'Tran' }
const docRow = (over: Record<string, unknown>) => ({
  id: 'r', direction: 'to_client', source: 'staff', title_en: 'Passport', title_vi: null, instructions: null, due_on: null,
  status: 'required', review_note: null, internal_note: 'SECRET', created_at: '2026-12-01T00:00:00Z', files: [],
  eb3_case_id: CASE, dependent_id: null, category_id: 'c', template_key: null, required: true, requested_on: '2026-12-01', job_id: JOB,
  ...over,
})

function db(tables: Record<string, Reply>) {
  return fakeSupabase((op: Op) => tables[`${op.table}:${op.action}`] ?? {})
}

describe('loadReminderTarget', () => {
  it('reads an EB-3 case: client, dependents and what is still owed', async () => {
    const { client: d, ops } = db({
      'eb3_cases:select': { data: { id: CASE, client, dependents: [{ id: 'd1', full_name: 'Lan Nguyen' }] } },
      'eb3_document_requests:select': {
        data: [docRow({ title_en: 'Birth certificate', dependent_id: 'd1' }), docRow({ title_en: 'Done', status: 'approved' })],
      },
    })
    const t = await loadReminderTarget(d, 'eb3', CASE)
    expect(t).toEqual({
      email: ' an@example.com ',
      clientName: 'An Tran',
      serviceEn: null,
      serviceVi: null,
      items: [{ titleEn: 'Birth certificate', titleVi: null, person: 'Lan Nguyen', dueOn: null, fix: null }],
    })
    expect(has(ops[0], 'eq', 'id', CASE)).toBe(true)
  })

  it('reads a job: description, Vietnamese template title and its owed documents', async () => {
    const { client: d } = db({
      'jobs:select': { data: { id: JOB, description: 'Texas LLC', client, template: { title_vi: 'LLC Texas' } } },
      'job_document_requests:select': { data: [docRow({ title_en: 'EIN letter', direction: 'from_manna' }), docRow({ title_en: 'ID' })] },
    })
    const t = await loadReminderTarget(d, 'job', JOB)
    expect(t?.serviceEn).toBe('Texas LLC')
    expect(t?.serviceVi).toBe('LLC Texas')
    expect(t?.items.map((i) => i.titleEn)).toEqual(['ID'])
  })

  it('returns null for a case or job the caller cannot see', async () => {
    expect(await loadReminderTarget(db({}).client, 'eb3', CASE)).toBeNull()
    expect(await loadReminderTarget(db({}).client, 'job', JOB)).toBeNull()
  })
})

describe('listReminders', () => {
  it('lists the newest 20 of one thread with the author name', async () => {
    const { client: d, ops } = db({
      'document_reminders:select': {
        data: [{ id: 'm1', created_at: '2026-12-07T10:00:00Z', to_email: 'an@example.com', language: 'vi', subject: 's', body: 'b', status: 'sent', error: null, author: { full_name: 'Chris' } }],
      },
    })
    expect(await listReminders(d, 'job', JOB)).toEqual([
      { id: 'm1', created_at: '2026-12-07T10:00:00Z', author_name: 'Chris', to_email: 'an@example.com', language: 'vi', subject: 's', body: 'b', status: 'sent', error: null },
    ])
    expect(has(ops[0], 'eq', 'job_id', JOB)).toBe(true)
    expect(has(ops[0], 'order', 'created_at', { ascending: false })).toBe(true)
    expect(has(ops[0], 'limit', 20)).toBe(true)
  })
})

describe('buildReminderDraft', () => {
  it('drafts from the database, addressed to the trimmed client email', async () => {
    const { client: d } = db({
      'eb3_cases:select': { data: { id: CASE, client, dependents: [] } },
      'eb3_document_requests:select': { data: [docRow({ title_en: 'Passport', title_vi: 'Hộ chiếu' })] },
    })
    const r = await buildReminderDraft(d, 'eb3', CASE, 'vi')
    expect(r.ok && r.value.to).toBe('an@example.com')
    expect(r.ok && r.value.subject).toBe('[Manna] Giấy tờ cần nộp — hồ sơ EB-3')
    expect(r.ok && r.value.body).toContain('- Hộ chiếu')
    expect(r.ok && r.value.body).not.toContain('SECRET')
  })

  it('refuses when nothing is owed, when the email is missing or invalid, and for an unknown case', async () => {
    const nothing = db({ 'eb3_cases:select': { data: { id: CASE, client, dependents: [] } }, 'eb3_document_requests:select': { data: [] } })
    expect(await buildReminderDraft(nothing.client, 'eb3', CASE, 'en')).toEqual({ ok: false, error: 'Nothing is outstanding.' })
    const owed = { 'eb3_document_requests:select': { data: [docRow({})] } }
    const noEmail = db({ 'eb3_cases:select': { data: { id: CASE, client: { ...client, email: null }, dependents: [] } }, ...owed })
    expect(await buildReminderDraft(noEmail.client, 'eb3', CASE, 'en')).toEqual({ ok: false, error: 'This client has no email address on file.' })
    const bad = db({ 'eb3_cases:select': { data: { id: CASE, client: { ...client, email: 'an@' }, dependents: [] } }, ...owed })
    expect(await buildReminderDraft(bad.client, 'eb3', CASE, 'en')).toEqual({ ok: false, error: 'The client email address looks invalid.' })
    expect(await buildReminderDraft(db({}).client, 'eb3', CASE, 'en')).toEqual({ ok: false, error: 'Unknown case or service.' })
  })
})

describe('sendDocumentReminder', () => {
  const jobDb = (insertReply: Reply = {}) =>
    db({
      'jobs:select': { data: { id: JOB, description: 'Texas LLC', client, template: null } },
      'job_document_requests:select': { data: [docRow({})] },
      'document_reminders:insert': insertReply,
    })
  const input = { language: 'en', subject: ' Docs ', body: ' Hello <b>An</b> ' }

  it('sends to the address in the database, not the browser, and logs it', async () => {
    const { client: d, ops } = jobDb()
    const send = jest.fn(async () => ({ ok: true as const, value: { id: 'e1' } }))
    const r = await sendDocumentReminder(d, send, 'job', JOB, { ...input, to: 'attacker@evil.test' }, 'https://mannaos.com')
    expect(r).toEqual({ ok: true, value: { to: 'an@example.com' } })
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'an@example.com', subject: 'Docs', text: `Hello <b>An</b>\n\nOpen the portal: https://mannaos.com/en/portal/services/${JOB}` })
    )
    const log = ops.find((o) => o.table === 'document_reminders')
    expect(log?.action).toBe('insert')
    expect(log?.payload).toEqual({
      job_id: JOB, to_email: 'an@example.com', language: 'en', subject: 'Docs', body: 'Hello <b>An</b>', status: 'sent', error: null,
    })
  })

  it('logs a failed send with a trimmed error', async () => {
    const { client: d, ops } = jobDb()
    const send = jest.fn(async () => ({ ok: false as const, error: 'x'.repeat(900) }))
    const r = await sendDocumentReminder(d, send, 'job', JOB, input, 'https://mannaos.com')
    expect(r).toEqual({ ok: false, error: `The email could not be sent: ${'x'.repeat(900)}` })
    const payload = ops.find((o) => o.table === 'document_reminders')?.payload as { status: string; error: string }
    expect(payload.status).toBe('failed')
    expect(payload.error).toHaveLength(500)
  })

  it('reports success even when only the log write fails', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    const { client: d } = jobDb({ error: { message: 'denied' } })
    const send = jest.fn(async () => ({ ok: true as const, value: { id: 'e1' } }))
    expect(await sendDocumentReminder(d, send, 'job', JOB, input, 'https://mannaos.com')).toEqual({ ok: true, value: { to: 'an@example.com' } })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('refuses an unknown or hidden case without sending', async () => {
    const send = jest.fn()
    const { client: d, ops } = db({})
    expect(await sendDocumentReminder(d, send, 'job', JOB, input, 'https://mannaos.com')).toEqual({ ok: false, error: 'Unknown case or service.' })
    expect(send).not.toHaveBeenCalled()
    expect(ops.some((o) => o.table === 'document_reminders')).toBe(false)
  })

  it('refuses bad input and a client without a valid email before sending', async () => {
    const send = jest.fn()
    expect(await sendDocumentReminder(jobDb().client, send, 'job', JOB, { ...input, body: '  ' }, 'https://x')).toEqual({
      ok: false, error: 'Write the email (up to 10,000 characters).',
    })
    const noEmail = db({ 'jobs:select': { data: { id: JOB, description: 'd', client: { ...client, email: '' }, template: null } }, 'job_document_requests:select': { data: [] } })
    expect(await sendDocumentReminder(noEmail.client, send, 'job', JOB, input, 'https://x')).toEqual({ ok: false, error: 'This client has no email address on file.' })
    expect(send).not.toHaveBeenCalled()
  })
})

describe('loadReminderPanel', () => {
  it('counts what is owed, says why sending is blocked, and lists the history', async () => {
    const { client: d } = db({
      'eb3_cases:select': { data: { id: CASE, client: { ...client, email: null }, dependents: [] } },
      'eb3_document_requests:select': { data: [docRow({}), docRow({ status: 'action_required' })] },
      'document_reminders:select': { data: [] },
    })
    expect(await loadReminderPanel(d, 'eb3', CASE)).toEqual({ outstanding: 2, problem: 'This client has no email address on file.', reminders: [] })
  })

  it('puts "nothing outstanding" first and returns null for an unknown case', async () => {
    const { client: d } = db({
      'eb3_cases:select': { data: { id: CASE, client: { ...client, email: null }, dependents: [] } },
      'eb3_document_requests:select': { data: [] },
      'document_reminders:select': { data: [] },
    })
    expect((await loadReminderPanel(d, 'eb3', CASE))?.problem).toBe('Nothing is outstanding.')
    expect(await loadReminderPanel(db({ 'document_reminders:select': { data: [] } }).client, 'eb3', CASE)).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/documents/reminder-db.test.ts`
Expected: FAIL — `Cannot find module '@/lib/documents/reminder-db'`.

- [ ] **Step 3: Write the module**

```ts
// apps/internal_app/src/lib/documents/reminder-db.ts
import type { Result } from '@/lib/jobs/types'
import type { SendEmail } from '@/lib/jobs/mailer'
import { listCaseDocuments, type Db } from '@/lib/eb3/documents-db'
import { listJobDocuments } from '@/lib/jobs/documents-db'
import {
  outstanding,
  parseReminderInput,
  reminderPortalUrl,
  renderReminderDraft,
  renderReminderEmail,
  type ReminderItem,
  type ReminderKind,
  type ReminderLanguage,
} from './reminder'

// Reads and writes for document reminders. Access is decided by RLS: a job (and its
// reminders) is visible to admins only, an EB-3 case to staff (migrations 010, 021, 034).

export interface ReminderTarget {
  email: string | null
  clientName: string
  serviceEn: string | null
  serviceVi: string | null
  items: ReminderItem[]
}

export interface ReminderLog {
  id: string
  created_at: string
  author_name: string | null
  to_email: string
  language: ReminderLanguage
  subject: string
  body: string
  status: 'sent' | 'failed'
  error: string | null
}

export interface ReminderPanel {
  outstanding: number
  /** Why the button is disabled; null when a reminder can be drafted. */
  problem: string | null
  reminders: ReminderLog[]
}

export interface ReminderDraft {
  to: string
  subject: string
  body: string
}

export const UNKNOWN_TARGET = 'Unknown case or service.'
const NOTHING = 'Nothing is outstanding.'
// Loose on purpose: it only catches a typo before a send; the provider is the real judge.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type ClientRow = { email: string | null; first_name: string | null; last_name: string | null } | null
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const nameOf = (c: ClientRow) => [c?.first_name, c?.last_name].filter((p) => p && p.trim()).join(' ').trim()
const column = (kind: ReminderKind) => (kind === 'eb3' ? 'eb3_case_id' : 'job_id')

function emailProblem(email: string | null): string | null {
  const to = email?.trim() ?? ''
  if (!to) return 'This client has no email address on file.'
  if (!EMAIL_RE.test(to)) return 'The client email address looks invalid.'
  return null
}

/** The case or job, its client and what the client still owes; null when missing or hidden by RLS. */
export async function loadReminderTarget(db: Db, kind: ReminderKind, id: string): Promise<ReminderTarget | null> {
  if (kind === 'eb3') {
    const { data, error } = await db
      .from('eb3_cases')
      .select('id, client:clients!eb3_cases_client_id_fkey(email, first_name, last_name), dependents:eb3_dependents!eb3_dependents_eb3_case_id_fkey(id, full_name)')
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    if (!data) return null
    const row = data as unknown as { client: ClientRow; dependents: { id: string; full_name: string }[] | null }
    const people = new Map((row.dependents ?? []).map((d) => [d.id, d.full_name]))
    const requests = await listCaseDocuments(db, id)
    return { email: row.client?.email ?? null, clientName: nameOf(row.client), serviceEn: null, serviceVi: null, items: outstanding(requests, people) }
  }
  const { data, error } = await db
    .from('jobs')
    .select('id, description, client:clients!jobs_client_id_fkey(email, first_name, last_name), template:job_templates!jobs_template_key_fkey(title_vi)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const row = data as unknown as { description: string | null; client: ClientRow; template: { title_vi: string | null } | null }
  const requests = await listJobDocuments(db, id)
  return {
    email: row.client?.email ?? null,
    clientName: nameOf(row.client),
    serviceEn: row.description,
    serviceVi: row.template?.title_vi ?? null,
    items: outstanding(requests),
  }
}

/** The newest 20 reminders of one case or job. */
export async function listReminders(db: Db, kind: ReminderKind, id: string): Promise<ReminderLog[]> {
  const { data, error } = await db
    .from('document_reminders')
    .select('id, created_at, to_email, language, subject, body, status, error, author:profiles!document_reminders_created_by_fkey(full_name)')
    .eq(column(kind), id)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) throw error
  return ((data as unknown as (Omit<ReminderLog, 'author_name'> & { author: { full_name: string | null } | null })[] | null) ?? []).map(
    ({ author, ...rest }) => ({ ...rest, author_name: author?.full_name ?? null })
  )
}

/** The pre-filled draft, built from what the database holds now. */
export async function buildReminderDraft(db: Db, kind: ReminderKind, id: string, language: ReminderLanguage): Promise<Result<ReminderDraft>> {
  const target = await loadReminderTarget(db, kind, id)
  if (!target) return fail(UNKNOWN_TARGET)
  if (target.items.length === 0) return fail(NOTHING)
  const problem = emailProblem(target.email)
  if (problem) return fail(problem)
  const draft = renderReminderDraft({ kind, language, clientName: target.clientName, serviceEn: target.serviceEn, serviceVi: target.serviceVi, items: target.items })
  return { ok: true, value: { to: (target.email ?? '').trim(), ...draft } }
}

/**
 * Sends what staff wrote to the client's address as the database holds it (never one
 * from the browser), then logs the attempt. A failed log write is reported to the
 * console only: the email has already left.
 */
export async function sendDocumentReminder(
  db: Db,
  send: SendEmail,
  kind: ReminderKind,
  id: string,
  input: unknown,
  origin: string
): Promise<Result<{ to: string }>> {
  const parsed = parseReminderInput(input)
  if (!parsed.ok) return parsed
  const target = await loadReminderTarget(db, kind, id)
  if (!target) return fail(UNKNOWN_TARGET)
  const problem = emailProblem(target.email)
  if (problem) return fail(problem)
  const to = (target.email ?? '').trim()

  const { language, body } = parsed.value
  const email = renderReminderEmail({ ...parsed.value, portalUrl: reminderPortalUrl(origin, kind, id, language) })
  const sent = await send({ to, ...email })

  const { error } = await db.from('document_reminders').insert({
    [column(kind)]: id,
    to_email: to,
    language,
    subject: email.subject,
    body,
    status: sent.ok ? 'sent' : 'failed',
    error: sent.ok ? null : sent.error.slice(0, 500),
  })
  if (error) console.error('[documents] logging the reminder failed', error.message)

  return sent.ok ? { ok: true, value: { to } } : fail(`The email could not be sent: ${sent.error}`)
}

/** What the Documents card needs: how much is owed, why sending is blocked, and the history. */
export async function loadReminderPanel(db: Db, kind: ReminderKind, id: string): Promise<ReminderPanel | null> {
  const [target, reminders] = await Promise.all([loadReminderTarget(db, kind, id), listReminders(db, kind, id)])
  if (!target) return null
  const problem = target.items.length === 0 ? NOTHING : emailProblem(target.email)
  return { outstanding: target.items.length, problem, reminders }
}
```

Note: the fake client resolves `.insert(...)` chains through `then`, so `await db.from(...).insert(...)` works in tests exactly as with Supabase.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/internal_app && npx jest __tests__/lib/documents/reminder-db.test.ts`
Expected: PASS (13 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/lib/documents/reminder-db.ts apps/internal_app/__tests__/lib/documents/reminder-db.test.ts
git commit -m "feat(documents): reminder data layer, draft and send

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Server actions

**Files:**
- Create: `apps/internal_app/src/actions/document-reminders.ts`
- Test: `apps/internal_app/__tests__/actions/document-reminders.test.ts`

**Interfaces:**
- Consumes: Task 3 (`buildReminderDraft`, `sendDocumentReminder`, `loadReminderPanel`, `UNKNOWN_TARGET`, types); `createClient` from `@/lib/supabase/server`; `isUuid` from `@/lib/jobs/validation`; `sendWithResend` from `@/lib/jobs/mailer`; `websiteOrigin` from `@/lib/portal/links`; `revalidatePath` from `next/cache`.
- Produces (exact):
  - `getReminderDraft(kind: string, id: string, language: string): Promise<Result<ReminderDraft>>`
  - `sendReminder(kind: string, id: string, input: { language: string; subject: string; body: string }): Promise<Result<{ to: string }>>`
  - `getReminderPanel(kind: string, id: string): Promise<ReminderPanel | null>`

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/actions/document-reminders.test.ts
import { getReminderDraft, getReminderPanel, sendReminder } from '@/actions/document-reminders'
import * as rdb from '@/lib/documents/reminder-db'
import { sendWithResend } from '@/lib/jobs/mailer'
import { revalidatePath } from 'next/cache'

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn(async () => ({ db: true })) }))
jest.mock('@/lib/jobs/mailer', () => ({ sendWithResend: jest.fn() }))
jest.mock('@/lib/portal/links', () => ({ websiteOrigin: () => 'https://mannaos.com' }))
jest.mock('@/lib/documents/reminder-db', () => ({
  UNKNOWN_TARGET: 'Unknown case or service.',
  buildReminderDraft: jest.fn(async () => ({ ok: true, value: { to: 'a@b.co', subject: 's', body: 'b' } })),
  sendDocumentReminder: jest.fn(async () => ({ ok: true, value: { to: 'a@b.co' } })),
  loadReminderPanel: jest.fn(async () => ({ outstanding: 1, problem: null, reminders: [] })),
}))

const CASE = '11111111-1111-4111-8111-111111111111'
const JOB = '22222222-2222-4222-8222-222222222222'
const UNKNOWN = { ok: false, error: 'Unknown case or service.' }
beforeEach(() => jest.clearAllMocks())

it('rejects an unknown kind, a bad id or a bad language before touching the database', async () => {
  expect(await getReminderDraft('client', CASE, 'vi')).toEqual(UNKNOWN)
  expect(await getReminderDraft('eb3', 'nope', 'vi')).toEqual(UNKNOWN)
  expect(await getReminderDraft('eb3', CASE, 'fr')).toEqual({ ok: false, error: 'Choose Vietnamese or English.' })
  expect(await sendReminder('jobs', JOB, { language: 'vi', subject: 's', body: 'b' })).toEqual(UNKNOWN)
  expect(await getReminderPanel('eb3', 'nope')).toBeNull()
  expect(rdb.buildReminderDraft).not.toHaveBeenCalled()
  expect(rdb.sendDocumentReminder).not.toHaveBeenCalled()
})

it('drafts and loads the panel with the signed-in client', async () => {
  expect(await getReminderDraft('eb3', CASE, 'en')).toEqual({ ok: true, value: { to: 'a@b.co', subject: 's', body: 'b' } })
  expect(rdb.buildReminderDraft).toHaveBeenCalledWith({ db: true }, 'eb3', CASE, 'en')
  expect(await getReminderPanel('job', JOB)).toEqual({ outstanding: 1, problem: null, reminders: [] })
  expect(rdb.loadReminderPanel).toHaveBeenCalledWith({ db: true }, 'job', JOB)
})

it('sends through Resend with the website origin and refreshes the page, even after a failed send', async () => {
  const input = { language: 'vi', subject: 's', body: 'b' }
  expect(await sendReminder('job', JOB, input)).toEqual({ ok: true, value: { to: 'a@b.co' } })
  expect(rdb.sendDocumentReminder).toHaveBeenCalledWith({ db: true }, sendWithResend, 'job', JOB, input, 'https://mannaos.com')
  expect(revalidatePath).toHaveBeenCalledWith(`/jobs/${JOB}`)
  ;(rdb.sendDocumentReminder as jest.Mock).mockResolvedValueOnce({ ok: false, error: 'down' })
  expect(await sendReminder('eb3', CASE, input)).toEqual({ ok: false, error: 'down' })
  expect(revalidatePath).toHaveBeenCalledWith(`/eb3/${CASE}`)
})

it('turns a database error into a message (draft, send) or no panel', async () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
  ;(rdb.buildReminderDraft as jest.Mock).mockRejectedValueOnce(new Error('boom'))
  expect(await getReminderDraft('eb3', CASE, 'vi')).toEqual({ ok: false, error: 'Could not prepare the email. Try again.' })
  ;(rdb.sendDocumentReminder as jest.Mock).mockRejectedValueOnce(new Error('boom'))
  expect(await sendReminder('eb3', CASE, { language: 'vi', subject: 's', body: 'b' })).toEqual({ ok: false, error: 'Could not send the email. Try again.' })
  ;(rdb.loadReminderPanel as jest.Mock).mockRejectedValueOnce(new Error('boom'))
  expect(await getReminderPanel('eb3', CASE)).toBeNull()
  spy.mockRestore()
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/actions/document-reminders.test.ts`
Expected: FAIL — `Cannot find module '@/actions/document-reminders'`.

- [ ] **Step 3: Write the actions**

```ts
// apps/internal_app/src/actions/document-reminders.ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import { sendWithResend } from '@/lib/jobs/mailer'
import { websiteOrigin } from '@/lib/portal/links'
import type { Result } from '@/lib/jobs/types'
import type { ReminderKind } from '@/lib/documents/reminder'
import {
  UNKNOWN_TARGET,
  buildReminderDraft,
  loadReminderPanel,
  sendDocumentReminder,
  type ReminderDraft,
  type ReminderPanel,
} from '@/lib/documents/reminder-db'

// Thin Next.js boundary over src/lib/documents/reminder-db.ts. Access is decided by RLS:
// EB-3 for staff, jobs for admins (migration 034).

const UNKNOWN: { ok: false; error: string } = { ok: false, error: UNKNOWN_TARGET }
const isKind = (kind: string): kind is ReminderKind => kind === 'eb3' || kind === 'job'
const pagePath = (kind: ReminderKind, id: string) => (kind === 'eb3' ? `/eb3/${id}` : `/jobs/${id}`)

export async function getReminderDraft(kind: string, id: string, language: string): Promise<Result<ReminderDraft>> {
  if (!isKind(kind) || !isUuid(id)) return UNKNOWN
  if (language !== 'vi' && language !== 'en') return { ok: false, error: 'Choose Vietnamese or English.' }
  try {
    return await buildReminderDraft(await createClient(), kind, id, language)
  } catch (error) {
    console.error('[documents] reminder draft failed', error)
    return { ok: false, error: 'Could not prepare the email. Try again.' }
  }
}

export async function sendReminder(
  kind: string,
  id: string,
  input: { language: string; subject: string; body: string }
): Promise<Result<{ to: string }>> {
  if (!isKind(kind) || !isUuid(id)) return UNKNOWN
  try {
    const result = await sendDocumentReminder(await createClient(), sendWithResend, kind, id, input, websiteOrigin())
    // Refresh after a failed send too: the attempt was logged.
    revalidatePath(pagePath(kind, id))
    return result
  } catch (error) {
    console.error('[documents] reminder send failed', error)
    return { ok: false, error: 'Could not send the email. Try again.' }
  }
}

export async function getReminderPanel(kind: string, id: string): Promise<ReminderPanel | null> {
  if (!isKind(kind) || !isUuid(id)) return null
  try {
    return await loadReminderPanel(await createClient(), kind, id)
  } catch (error) {
    console.error('[documents] reminder panel failed', error)
    return null
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/internal_app && npx jest __tests__/actions/document-reminders.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/actions/document-reminders.ts apps/internal_app/__tests__/actions/document-reminders.test.ts
git commit -m "feat(documents): reminder server actions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: `DocumentReminder` component

**Files:**
- Create: `apps/internal_app/src/components/documents/DocumentReminder.tsx`
- Test: `apps/internal_app/__tests__/components/documents/document-reminder.test.tsx`

**Interfaces:**
- Consumes: Task 4 actions `getReminderDraft`, `sendReminder`; Task 3 types `ReminderPanel`, `ReminderLog`; Task 2 types `ReminderKind`, `ReminderLanguage`; `Button` (`@/components/ui/button`), `Input` (`@/components/ui/input`), `Dialog`, `DialogContent` (`@/components/ui/dialog`, `DialogContent` takes a required `title` prop), `formatDate` (`@/lib/utils`, takes `'YYYY-MM-DD'` → `'MM/DD/YYYY'`).
- Produces: `DocumentReminder({ kind, id, panel }: { kind: ReminderKind; id: string; panel: ReminderPanel })`.

- [ ] **Step 1: Write the failing test**

```tsx
// apps/internal_app/__tests__/components/documents/document-reminder.test.tsx
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DocumentReminder } from '@/components/documents/DocumentReminder'
import { getReminderDraft, sendReminder } from '@/actions/document-reminders'
import type { ReminderLog, ReminderPanel } from '@/lib/documents/reminder-db'

jest.mock('@/actions/document-reminders', () => ({
  getReminderDraft: jest.fn(async (_k: string, _i: string, language: string) => ({
    ok: true,
    value: { to: 'an@example.com', subject: language === 'vi' ? 'Giấy tờ' : 'Documents', body: language === 'vi' ? 'Xin chào' : 'Hello' },
  })),
  sendReminder: jest.fn(async () => ({ ok: true, value: { to: 'an@example.com' } })),
}))

const CASE = '11111111-1111-4111-8111-111111111111'
const log = (over: Partial<ReminderLog>): ReminderLog => ({
  id: 'm1', created_at: '2026-12-05T15:00:00Z', author_name: 'Chris', to_email: 'an@example.com', language: 'vi',
  subject: 'Giấy tờ cần nộp', body: 'Xin chào An', status: 'sent', error: null, ...over,
})
const panel = (over: Partial<ReminderPanel> = {}): ReminderPanel => ({ outstanding: 2, problem: null, reminders: [], ...over })
const button = () => screen.getByRole('button', { name: 'Email client about documents' })

beforeEach(() => jest.clearAllMocks())

describe('DocumentReminder', () => {
  it('is disabled with the reason when it cannot be sent', () => {
    render(<DocumentReminder kind="eb3" id={CASE} panel={panel({ outstanding: 0, problem: 'Nothing is outstanding.' })} />)
    expect((button() as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Nothing is outstanding.')).toBeTruthy()
  })

  it('shows the last reminder and the history with each body', () => {
    render(
      <DocumentReminder
        kind="eb3"
        id={CASE}
        panel={panel({ reminders: [log({ status: 'failed', error: 'Mailbox full' }), log({ id: 'm0', created_at: '2026-12-01T09:00:00Z', subject: 'Older' })] })}
      />
    )
    expect(screen.getByText('Last reminder: 12/05/2026 by Chris (failed)')).toBeTruthy()
    expect(screen.getByText('History (2)')).toBeTruthy()
    expect(screen.getByText(/12\/01\/2026 · Chris · sent · Older/)).toBeTruthy()
    expect(screen.getByText('Mailbox full')).toBeTruthy()
    expect(screen.getAllByText('Xin chào An')).toHaveLength(2)
  })

  it('opens a Vietnamese draft, sends the edited text and confirms', async () => {
    render(<DocumentReminder kind="job" id={CASE} panel={panel()} />)
    fireEvent.click(button())
    const dialog = await screen.findByRole('dialog')
    expect(getReminderDraft).toHaveBeenCalledWith('job', CASE, 'vi')
    await waitFor(() => expect((within(dialog).getByLabelText('Subject') as HTMLInputElement).value).toBe('Giấy tờ'))
    expect(within(dialog).getByText('an@example.com')).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText('Message'), { target: { value: 'Xin chào An, vui lòng nộp hộ chiếu.' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }))
    await waitFor(() =>
      expect(sendReminder).toHaveBeenCalledWith('job', CASE, { language: 'vi', subject: 'Giấy tờ', body: 'Xin chào An, vui lòng nộp hộ chiếu.' })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('status').textContent).toBe('Reminder sent to an@example.com.')
  })

  it('switches language, asking first when the draft was edited', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    render(<DocumentReminder kind="eb3" id={CASE} panel={panel()} />)
    fireEvent.click(button())
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect((within(dialog).getByLabelText('Subject') as HTMLInputElement).value).toBe('Giấy tờ'))
    fireEvent.change(within(dialog).getByLabelText('Subject'), { target: { value: 'Mine' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'English' }))
    expect(confirm).toHaveBeenCalledWith('Replace your edits with the English template?')
    expect((within(dialog).getByLabelText('Subject') as HTMLInputElement).value).toBe('Mine')
    fireEvent.click(within(dialog).getByRole('button', { name: 'English' }))
    await waitFor(() => expect((within(dialog).getByLabelText('Subject') as HTMLInputElement).value).toBe('Documents'))
    expect(within(dialog).getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('true')
    confirm.mockRestore()
  })

  it('shows a send error and keeps the dialog open; empty fields block sending', async () => {
    ;(sendReminder as jest.Mock).mockResolvedValueOnce({ ok: false, error: 'The email could not be sent: down' })
    render(<DocumentReminder kind="eb3" id={CASE} panel={panel()} />)
    fireEvent.click(button())
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect((within(dialog).getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Xin chào'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }))
    expect(await within(dialog).findByRole('alert')).toBeTruthy()
    expect(within(dialog).getByRole('alert').textContent).toBe('The email could not be sent: down')
    fireEvent.change(within(dialog).getByLabelText('Message'), { target: { value: '   ' } })
    expect((within(dialog).getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows why a draft could not be prepared', async () => {
    ;(getReminderDraft as jest.Mock).mockResolvedValueOnce({ ok: false, error: 'This client has no email address on file.' })
    render(<DocumentReminder kind="eb3" id={CASE} panel={panel()} />)
    fireEvent.click(button())
    const dialog = await screen.findByRole('dialog')
    expect((await within(dialog).findByRole('alert')).textContent).toBe('This client has no email address on file.')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/components/documents/document-reminder.test.tsx`
Expected: FAIL — `Cannot find module '@/components/documents/DocumentReminder'`.

- [ ] **Step 3: Write the component**

```tsx
// apps/internal_app/src/components/documents/DocumentReminder.tsx
'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { getReminderDraft, sendReminder } from '@/actions/document-reminders'
import type { ReminderKind, ReminderLanguage } from '@/lib/documents/reminder'
import type { ReminderDraft, ReminderLog, ReminderPanel } from '@/lib/documents/reminder-db'
import { formatDate } from '@/lib/utils'

const LANGUAGES: { value: ReminderLanguage; label: string; name: string }[] = [
  { value: 'vi', label: 'Tiếng Việt', name: 'Vietnamese' },
  { value: 'en', label: 'English', name: 'English' },
]
const day = (iso: string) => formatDate(iso.slice(0, 10))
const by = (r: ReminderLog) => r.author_name ?? 'someone'

/** "Email client about documents": a pre-filled, fully editable reminder, plus what was sent before. */
export function DocumentReminder({ kind, id, panel }: { kind: ReminderKind; id: string; panel: ReminderPanel }) {
  const [open, setOpen] = useState(false)
  const [language, setLanguage] = useState<ReminderLanguage>('vi')
  const [draft, setDraft] = useState<ReminderDraft | null>(null)
  const [edited, setEdited] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const last = panel.reminders[0]

  function load(next: ReminderLanguage) {
    setError(null)
    startTransition(async () => {
      const result = await getReminderDraft(kind, id, next)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setLanguage(next)
      setDraft(result.value)
      setEdited(false)
    })
  }

  function start() {
    setNotice(null)
    setDraft(null)
    setOpen(true)
    load('vi')
  }

  function switchTo(next: ReminderLanguage) {
    if (next === language || pending) return
    const name = LANGUAGES.find((l) => l.value === next)?.name
    if (edited && !window.confirm(`Replace your edits with the ${name} template?`)) return
    load(next)
  }

  function edit(field: 'subject' | 'body', value: string) {
    if (!draft) return
    setDraft({ ...draft, [field]: value })
    setEdited(true)
  }

  function send() {
    if (!draft) return
    setError(null)
    startTransition(async () => {
      const result = await sendReminder(kind, id, { language, subject: draft.subject, body: draft.body })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setOpen(false)
      setNotice(`Reminder sent to ${result.value.to}.`)
    })
  }

  const blank = !draft || !draft.subject.trim() || !draft.body.trim()

  return (
    <div className="flex flex-col items-end gap-1 text-right">
      <Button variant="ghost" size="sm" onClick={start} disabled={panel.problem !== null}>
        Email client about documents
      </Button>
      {panel.problem && <p className="text-xs text-fg-tertiary">{panel.problem}</p>}
      {last && (
        <p className="text-xs text-fg-tertiary">
          Last reminder: {day(last.created_at)} by {by(last)}
          {last.status === 'failed' ? ' (failed)' : ''}
        </p>
      )}
      {notice && (
        <p role="status" className="text-xs text-fg-secondary">
          {notice}
        </p>
      )}
      {panel.reminders.length > 0 && (
        <details className="w-full max-w-md text-left text-xs text-fg-tertiary">
          <summary className="cursor-pointer text-right">History ({panel.reminders.length})</summary>
          <ul className="mt-1 space-y-1">
            {panel.reminders.map((r) => (
              <li key={r.id}>
                <details>
                  <summary className="cursor-pointer">
                    {day(r.created_at)} · {by(r)} · {r.status} · {r.subject}
                  </summary>
                  <p className="mt-1 text-fg-secondary">To {r.to_email}</p>
                  <p className="mt-1 whitespace-pre-line text-fg-secondary">{r.body}</p>
                  {r.error && <p className="mt-1 text-red-600">{r.error}</p>}
                </details>
              </li>
            ))}
          </ul>
        </details>
      )}

      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent title="Email client about documents" className="max-w-xl text-left">
          {!draft ? (
            error ? (
              <p role="alert" className="text-sm text-red-600">{error}</p>
            ) : (
              <p className="text-sm text-fg-tertiary">Preparing the email…</p>
            )
          ) : (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault()
                send()
              }}
            >
              <p className="text-sm text-fg-secondary">
                To: <span className="text-fg">{draft.to}</span>
              </p>
              <div role="group" aria-label="Language" className="flex gap-1">
                {LANGUAGES.map((l) => (
                  <Button
                    key={l.value}
                    type="button"
                    size="sm"
                    variant={language === l.value ? 'secondary' : 'ghost'}
                    aria-pressed={language === l.value}
                    onClick={() => switchTo(l.value)}
                    disabled={pending}
                  >
                    {l.label}
                  </Button>
                ))}
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-fg-secondary">Subject</span>
                <Input value={draft.subject} maxLength={200} onChange={(e) => edit('subject', e.target.value)} />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-fg-secondary">Message</span>
                <textarea
                  value={draft.body}
                  maxLength={10000}
                  rows={14}
                  onChange={(e) => edit('body', e.target.value)}
                  className="w-full rounded-md border border-line bg-background px-3 py-2 text-sm"
                />
              </label>
              <p className="text-xs text-fg-tertiary">A button to the client portal is added under the message.</p>
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
                  Cancel
                </Button>
                <Button type="submit" disabled={pending || blank}>
                  {pending ? 'Working…' : 'Send'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
```

Note on labels: `getByLabelText('Subject')` resolves through the wrapping `<label>`; the label's text is the `<span>` content. If Testing Library also picks up the hint paragraph, keep the hint outside the labels as written.

Note on the Send button name while pending: tests click "Send" only when idle; while sending it reads "Working…", so `getByRole('button', { name: 'Send' })` after a failed send works because pending has ended.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/internal_app && npx jest __tests__/components/documents/document-reminder.test.tsx`
Expected: PASS (6 tests). If a Radix warning about a missing description appears, it is already silenced by `aria-describedby={undefined}` in `DialogContent`; test output must stay free of warnings.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/components/documents/DocumentReminder.tsx apps/internal_app/__tests__/components/documents/document-reminder.test.tsx
git commit -m "feat(documents): reminder button, history and editor dialog

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Wire into the EB-3 and job Documents cards + ROADMAP

**Files:**
- Modify: `apps/internal_app/src/components/eb3/Eb3Documents.tsx` (props + header actions block)
- Modify: `apps/internal_app/src/components/jobs/JobDocuments.tsx` (props + header actions block)
- Modify: `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx` (load panel, pass prop)
- Modify: `apps/internal_app/src/app/(app)/jobs/[id]/page.tsx` (load panel, pass prop)
- Modify: `docs/ROADMAP.md`
- Test: `apps/internal_app/__tests__/components/eb3/documents.test.tsx`, `apps/internal_app/__tests__/components/jobs/job-documents.test.tsx`

**Interfaces:**
- Consumes: Task 4 `getReminderPanel(kind, id): Promise<ReminderPanel | null>`; Task 5 `DocumentReminder`.
- Produces: `Eb3Documents` and `JobDocuments` accept an optional `reminder?: ReminderPanel | null`; when it is a panel, the header shows `<DocumentReminder kind=… id=… panel={reminder} />` under the existing buttons; when absent or null nothing changes.

- [ ] **Step 1: Write the failing tests**

Append to `apps/internal_app/__tests__/components/jobs/job-documents.test.tsx` (inside `describe('JobDocuments', …)`), and add the mock at the top of the file next to the other `jest.mock` calls:

```tsx
jest.mock('@/actions/document-reminders', () => ({ getReminderDraft: jest.fn(), sendReminder: jest.fn() }))
```

```tsx
  it('shows the reminder button when a reminder panel is given, and nothing extra without one', () => {
    const { rerender } = render(<JobDocuments jobId={JOB} requests={[req({})]} />)
    expect(screen.queryByRole('button', { name: 'Email client about documents' })).toBeNull()
    rerender(<JobDocuments jobId={JOB} requests={[req({})]} reminder={{ outstanding: 1, problem: null, reminders: [] }} />)
    expect(screen.getByRole('button', { name: 'Email client about documents' })).toBeTruthy()
  })
```

Append to `apps/internal_app/__tests__/components/eb3/documents.test.tsx` the same mock line at the top, and this test inside its top-level `describe` (use the file's existing render helper/props for `Eb3Documents`; the only addition is the `reminder` prop):

```tsx
  it('shows the reminder button when a reminder panel is given', () => {
    render(
      <Eb3Documents
        caseId={CASE}
        principalName="An Tran"
        dependents={[]}
        requests={[]}
        categories={[]}
        isAdmin={false}
        reminder={{ outstanding: 0, problem: 'Nothing is outstanding.', reminders: [] }}
      />
    )
    const button = screen.getByRole('button', { name: 'Email client about documents' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(screen.getByText('Nothing is outstanding.')).toBeTruthy()
  })
```

(If the EB-3 test file names its case id constant differently, use that constant; if it has none, add `const CASE = '11111111-1111-4111-8111-111111111111'`.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/internal_app && npx jest __tests__/components/jobs/job-documents.test.tsx __tests__/components/eb3/documents.test.tsx`
Expected: FAIL — TypeScript/props: the button is not found (the components ignore `reminder`).

- [ ] **Step 3: Implement**

In `apps/internal_app/src/components/jobs/JobDocuments.tsx`:

```tsx
// add imports
import { DocumentReminder } from '@/components/documents/DocumentReminder'
import type { ReminderPanel } from '@/lib/documents/reminder-db'
```

Change the signature:

```tsx
export function JobDocuments({ jobId, requests, reminder }: { jobId: string; requests: JobDocumentRequest[]; reminder?: ReminderPanel | null }) {
```

Replace the header buttons block:

```tsx
        <div className="flex flex-wrap gap-1">
          <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'add' })}>Add document</Button>
          <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'send' })}>Send document to client</Button>
        </div>
```

with:

```tsx
        <div className="flex flex-col items-end gap-1">
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'add' })}>Add document</Button>
            <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'send' })}>Send document to client</Button>
          </div>
          {reminder && <DocumentReminder kind="job" id={jobId} panel={reminder} />}
        </div>
```

In `apps/internal_app/src/components/eb3/Eb3Documents.tsx`:

```tsx
// add imports
import { DocumentReminder } from '@/components/documents/DocumentReminder'
import type { ReminderPanel } from '@/lib/documents/reminder-db'
```

Add `reminder` to the destructured props and the props type:

```tsx
  isAdmin,
  reminder,
}: {
  caseId: string
  principalName: string
  dependents: Eb3Dependent[]
  requests: DocumentRequest[]
  categories: DocumentCategory[]
  isAdmin: boolean
  reminder?: ReminderPanel | null
}) {
```

Replace the header buttons block:

```tsx
        <div className="flex flex-wrap gap-1">
          <Button variant="ghost" size="sm" onClick={generate} disabled={pending}>Generate standard checklist</Button>
          <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'add' })}>Add document</Button>
          <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'send' })}>Send document to client</Button>
        </div>
```

with:

```tsx
        <div className="flex flex-col items-end gap-1">
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" onClick={generate} disabled={pending}>Generate standard checklist</Button>
            <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'add' })}>Add document</Button>
            <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'send' })}>Send document to client</Button>
          </div>
          {reminder && <DocumentReminder kind="eb3" id={caseId} panel={reminder} />}
        </div>
```

In `apps/internal_app/src/app/(app)/eb3/[id]/page.tsx`: add `import { getReminderPanel } from '@/actions/document-reminders'`; extend the second `Promise.all` (the one with tasks and messages) to also load the panel:

```tsx
  const [tasks, messages, reminder] = await Promise.all([
    listTasksFor(await createClient(), { kind: 'eb3', id: eb3.id }).catch((error: unknown) => {
      console.error('[eb3] tasks failed', error)
      return []
    }),
    getEb3Messages(eb3.id).catch((error: unknown) => {
      console.error('[eb3] messages failed', error)
      return []
    }),
    getReminderPanel('eb3', eb3.id),
  ])
```

and pass `reminder={reminder}` to `<Eb3Documents … />`. (`getReminderPanel` never throws; it returns null on error, which hides the button.)

In `apps/internal_app/src/app/(app)/jobs/[id]/page.tsx`: add `import { getReminderPanel } from '@/actions/document-reminders'`; add `getReminderPanel('job', id)` as a sixth entry of the existing `Promise.all` and name it `reminder` (`const [job, notifications, starred, messages, documents, reminder] = await Promise.all([...])`); pass `reminder={reminder}` to `<JobDocuments jobId={id} requests={documents} reminder={reminder} />`.

In `docs/ROADMAP.md`, after the `**Portal lát F3 (Giấy tờ theo dịch vụ):**` line, add:

```markdown
- [ ] **Portal lát F4 (Email nhắc khách nộp giấy tờ):** code xong (nhánh `claude/portal-slice-f4`). Còn: (1) áp migration 034 (chủ chạy SQL editor), kiểm cấu trúc, ma trận vai trò (nhân viên ghi/đọc nhật ký nhắc EB-3 nhưng không thấy nhắc của dịch vụ; admin thấy cả hai; khách và người chưa đăng nhập không thấy gì; không ai sửa/xoá được nhật ký), không còn dữ liệu thử; (2) merge + push (internal_app không được deploy trước khi áp 034); (3) chủ thử: trên hồ sơ EB-3 và job LLC của khách thử, mở "Email client about documents", đổi ngôn ngữ, sửa nội dung, gửi tới email khách thử; kiểm hộp thư (nút mở đúng trang portal) và dòng "Last reminder". Spec `specs/2026-12-07-client-portal-slice-f4-document-reminder-email-design.md`, plan `plans/2026-12-07-client-portal-slice-f4-document-reminder-email.md`.
```

- [ ] **Step 4: Run tests and the full checks**

Run: `cd apps/internal_app && npx jest __tests__/components/jobs/job-documents.test.tsx __tests__/components/eb3/documents.test.tsx`
Expected: PASS.

Run: `cd apps/internal_app && npx jest && npx tsc --noEmit && npm run lint`
Expected: all suites pass; tsc clean; lint 77 problems or fewer (baseline 77). Run them as three separate commands so a jest failure cannot hide tsc.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/src/components/eb3/Eb3Documents.tsx apps/internal_app/src/components/jobs/JobDocuments.tsx "apps/internal_app/src/app/(app)/eb3/[id]/page.tsx" "apps/internal_app/src/app/(app)/jobs/[id]/page.tsx" apps/internal_app/__tests__/components/eb3/documents.test.tsx apps/internal_app/__tests__/components/jobs/job-documents.test.tsx docs/ROADMAP.md
git commit -m "feat(documents): reminder on EB-3 and job document cards

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
