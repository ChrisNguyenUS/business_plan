# DOL Processing Times (PERM + PWD) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A bilingual page `/[locale]/dol-processing-times` that shows the U.S. Department of Labor's PERM and prevailing-wage (PWD) processing times, estimates "when will my case be decided" as a range, explains how to check a case on FLAG, and is fed monthly by an admin paste.

**Architecture:** Same shape as the Visa Bulletin tool. Pure functions in `src/lib/dol-times/` (parse → diff → estimate → format) with tests first; one table `dol_processing_snapshots` (one row per DOL monthly update, jsonb for the PWD tables); admin paste page re-parses on the server; public ISR page reads published rows with the anon key; a cron only emails a reminder (DOL returns 403 to automated reads, so nothing fetches DOL).

**Tech Stack:** Next.js 16 App Router (`apps/website`), Supabase (shared project `ffsrlmtqzlidnuitkdvw`), vitest, Tailwind, Resend, Vercel Cron.

**Spec:** `docs/superpowers/specs/2026-12-02-website-dol-processing-times-design.md` (read it; this plan argues from it). Pattern reference: `docs/superpowers/specs/2026-12-01-website-visa-bulletin-design.md` and the code under `apps/website/src/lib/visa-bulletin/`.

## Global Constraints

- Work only inside `apps/website/` (+ the one migration file under `apps/website/supabase/migrations/`) and `docs/`. Do not touch `apps/internal_app/`.
- Not a law firm: every public screen shows the disclaimer, the DOL source link and the data "as of" date.
- Estimates are always a **range of months**, never one date, with "dựa trên số liệu trung bình DOL công bố, không phải dự báo chính thức" / "based on DOL's published averages, not an official forecast".
- Never fetch `flag.dol.gov` from code (403 to automated reads; Case Status Search has anti-abuse verification). The Case Status Search is only linked: `https://flag.dol.gov/case-status-search`, `target="_blank" rel="noopener"`.
- EB-3 is white-label: never name the partner anywhere.
- ISR: no `revalidate` shorter than the `[locale]` layout's 86400; refresh on publish with `revalidatePath('/[locale]/dol-processing-times', 'layout')`.
- Security definer functions: none. RLS: anon/authenticated SELECT published only; writes `is_admin()` only.
- Month values inside code and jsonb are `'YYYY-MM'`; dates are ISO `'YYYY-MM-DD'`.
- React lint: `react-hooks/set-state-in-effect` is an ERROR; the one-time URL sync uses the same eslint-disable block with a reason as `PriorityDateChecker.tsx`.
- Run tests with `pnpm --filter website exec vitest run <path>` from the repo root (or `pnpm vitest run <path>` inside `apps/website`). Typecheck `pnpm --filter website exec tsc --noEmit`. Lint `pnpm --filter website lint`. `vitest && tsc` skips tsc on failure — run them separately.
- One commit per task. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Paste from a different browser** (Safari vs Chrome Cmd+A) puts cells on separate lines instead of tabs → parser must normalize all whitespace; test with a newline-per-cell variant of the fixture (Task 2).
2. **DOL changes the PERM table back to "month being processed" or drops a row** → parser returns a Vietnamese error, never a half snapshot; test by deleting the "Last 90 Days" row (Task 2).
3. **User picks a filing month far in the past or the future** → PERM before 2023-06 says "tra ở plc.doleta.gov", a future month still gets a range labeled "nếu nộp"; tests in Task 4.
4. **Shared link with junk params** (`?step=x&filed=2026-13`) → ignored, page shows the empty form, no crash; test `parseEstimateParams` (Task 4).
5. **No published snapshot yet** (before the owner's first paste, or DB down) → public page 404s like Visa Bulletin does, sitemap omits the URL, cron still sends a reminder; tests in Task 6 (cron) and Task 9 (sitemap).

---

## File Structure

```
apps/website/
  supabase/migrations/website_05_dol_processing_times.sql   (Task 1)
  src/lib/dol-times/
    types.ts            shared types (Task 2)
    format.ts           month/date helpers + labels (Task 3)
    parse.ts            pasted text -> DolSnapshot | errors (Task 2)
    __fixtures__/2026-10-31.txt                              (Task 2)
    estimate.ts         estimator + URL params (Task 4)
    diff.ts             snapshot vs snapshot (Task 5)
    store.ts            DB rows <-> snapshot, admin/cron reads+writes (Task 5)
    reminder.ts         needsReminder() for the cron (Task 6)
    public.ts           anon reads for the public page (Task 8)
    copy.ts             VI/EN words, FAQ, status labels, change sentences (Task 8)
    seo.ts              metadata + JSON-LD (Task 9)
  src/app/[locale]/admin/dol-processing-times/
    actions.ts  page.tsx  ImportPanel.tsx                    (Task 7)
  src/app/api/cron/dol-times-reminder/route.ts               (Task 6)
  src/app/[locale]/dol-processing-times/
    layout.tsx  page.tsx                                     (Task 8)
  src/components/dol-times/
    DolTimesPage.tsx  DolEstimator.tsx  BacklogChart.tsx  TrendChart.tsx  CaseStatusGuide.tsx  (Task 8)
  modified: vercel.json (Task 6), src/app/[locale]/admin/layout.tsx (Task 7),
            src/components/layout/Navbar.tsx, src/app/sitemap.ts, src/lib/seo/llms-txt.ts,
            src/app/[locale]/services/immigration/eb3/page.tsx (Task 9)
docs/content/blog/{vi/eb3-cho-bao-lau.md,en/eb3-other-workers-wait-time.md}, docs/ROADMAP.md (Task 10)
```

---

### Task 1: Migration `website_05_dol_processing_times` (slice D1)

**Files:**
- Create: `apps/website/supabase/migrations/website_05_dol_processing_times.sql`

**Interfaces:**
- Produces: table `public.dol_processing_snapshots` with columns `id, pwd_as_of, perm_as_of, perm_days_30, perm_days_90, perm_days_180, pwd_queues, pwd_reviews, pwd_backlog, raw_source, status, created_at, updated_at, published_at`; unique `perm_as_of`.

- [ ] **Step 1: Write the migration**

```sql
-- website_05: DOL processing times (spec 2026-12-02-website-dol-processing-times-design §4.2).
-- One row per monthly DOL update of flag.dol.gov/processingtimes (PWD + PERM parts),
-- pasted by an admin. Public reads see published rows only; writes are admin-only.
-- No SECURITY DEFINER functions.

create table public.dol_processing_snapshots (
  id uuid primary key default gen_random_uuid(),
  pwd_as_of date not null,
  perm_as_of date not null unique,
  perm_days_30 int not null check (perm_days_30 > 0),
  perm_days_90 int not null check (perm_days_90 > 0),
  perm_days_180 int not null check (perm_days_180 > 0),
  pwd_queues jsonb not null check (jsonb_typeof(pwd_queues) = 'array'),
  pwd_reviews jsonb not null check (jsonb_typeof(pwd_reviews) = 'object'),
  pwd_backlog jsonb not null check (jsonb_typeof(pwd_backlog) = 'object'),
  raw_source text not null,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create index dol_processing_snapshots_published_idx
  on public.dol_processing_snapshots (perm_as_of desc) where status = 'published';

create function public.dol_processing_snapshots_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function public.dol_processing_snapshots_touch() from public, anon, authenticated;

create trigger dol_processing_snapshots_touch
  before insert or update on public.dol_processing_snapshots
  for each row execute function public.dol_processing_snapshots_touch();

alter table public.dol_processing_snapshots enable row level security;

create policy dol_snapshots_select_anon on public.dol_processing_snapshots
  for select to anon using (status = 'published');
create policy dol_snapshots_select_auth on public.dol_processing_snapshots
  for select to authenticated using (status = 'published' or (select public.is_admin()));
create policy dol_snapshots_insert_admin on public.dol_processing_snapshots
  for insert to authenticated with check ((select public.is_admin()));
create policy dol_snapshots_update_admin on public.dol_processing_snapshots
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy dol_snapshots_delete_admin on public.dol_processing_snapshots
  for delete to authenticated using ((select public.is_admin()));

grant select on public.dol_processing_snapshots to anon, authenticated;
grant insert, update, delete on public.dol_processing_snapshots to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.dol_processing_snapshots from anon;
revoke truncate, references, trigger on public.dol_processing_snapshots from authenticated;
```

- [ ] **Step 2: Apply to prod**

Use the Supabase MCP `apply_migration` (name `website_05_dol_processing_times`, project `ffsrlmtqzlidnuitkdvw`). If the call is declined, stop and ask the owner to paste the file into the Supabase SQL editor (copy with `LC_ALL=en_US.UTF-8 pbcopy < file` to avoid mojibake), then continue after they confirm.

- [ ] **Step 3: Verify with the 4-role matrix (transaction, rolled back)**

Run with `execute_sql` (one statement block; change nothing permanently):

```sql
begin;
insert into public.dol_processing_snapshots
  (pwd_as_of, perm_as_of, perm_days_30, perm_days_90, perm_days_180, pwd_queues, pwd_reviews, pwd_backlog, raw_source, status)
values ('2026-10-31','1999-01-31',1,1,1,'[]','{}','{}','probe','draft'),
       ('2026-10-31','1999-02-28',1,1,1,'[]','{}','{}','probe','published');
-- anon: sees only the published probe, cannot write
set local role anon;
select count(*) as anon_sees from public.dol_processing_snapshots where raw_source = 'probe';  -- expect 1
reset role;
rollback;
```

Then the same for `authenticated` with `set local request.jwt.claims = '{"sub":"<id>","role":"authenticated"}'` for: a normal user id (expect sees 1, `insert` fails with RLS error), and the admin id from `select id from profiles where role='admin' limit 1` (expect sees 2, insert succeeds). Record the 4 results in the commit message. Run `get_advisors` (security) and confirm no new warning for this table.

- [ ] **Step 4: Commit**

```bash
git add apps/website/supabase/migrations/website_05_dol_processing_times.sql
git commit -m "feat(website): dol_processing_snapshots table for DOL processing times

Applied on prod as website_05_dol_processing_times. RLS matrix (rolled back):
anon 1/no write, user 1/no write, admin 2/write.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Types + parser (slice D1)

**Files:**
- Create: `apps/website/src/lib/dol-times/types.ts`
- Create: `apps/website/src/lib/dol-times/parse.ts`
- Create: `apps/website/src/lib/dol-times/__fixtures__/2026-10-31.txt`
- Test: `apps/website/src/lib/dol-times/parse.test.ts`

**Interfaces:**
- Consumes: `parseUsDate`, `MONTH_NAMES` from `format.ts` — **this task creates the minimal `format.ts` with only these two**; Task 3 adds the rest.
- Produces:

```ts
// types.ts
export type PwdQueue = 'PERM' | 'H-1B' | 'H-2B' | 'CW-1';
export const PWD_QUEUES: PwdQueue[] = ['PERM', 'H-1B', 'H-2B', 'CW-1'];
export type Ym = string; // 'YYYY-MM'
export interface PwdQueueRow { queue: PwdQueue; oews: Ym | null; nonOews: Ym | null }
export interface BacklogRow { month: Ym; remaining: number }
export interface DolSnapshot {
  pwdAsOf: string;   // 'YYYY-MM-DD'
  permAsOf: string;  // 'YYYY-MM-DD'
  permDays: { d30: number; d90: number; d180: number };
  pwdQueues: PwdQueueRow[];                       // always contains PERM
  pwdReviews: { redeterminations: Partial<Record<PwdQueue, Ym>>; centerDirector: Partial<Record<PwdQueue, Ym>> };
  pwdBacklog: Partial<Record<PwdQueue, BacklogRow[]>>; // always contains PERM
}
export type ParseResult = { ok: true; snapshot: DolSnapshot } | { ok: false; errors: string[] };
// parse.ts
export function parseDolTimes(text: string): ParseResult;
```

- [ ] **Step 1: Create the fixture**

`__fixtures__/2026-10-31.txt` = the text read from `https://flag.dol.gov/processingtimes` on 2026-12-02 (tab-separated cells, as `get_page_text` returned it). Exact content:

```
Processing Times Update Schedule
PWD: Updated COB at the end of first work week of each month for data ending at 12am EST at the first of each month
PERM: Updated COB at end of first work week of each month for data ending at 12am EST at the first of each month
H-2A: Updated Monday of each week (or next business day) for weekly data ending COB of each Saturday
H-2B: Updated Monday of each week (or next business day) for weekly data ending COB of each Saturday and additional updates on Wednesday and Friday for data as of COB on previous day
CW-1: Updated Monday of each week (or next business day) for weekly data ending COB of each Saturday

Prevailing Wage Determination Processing Times (as of 10/31/2026)

Processing Queue	OEWS Receipt Datei	Non-OEWS Receipt Datei
CW-1	September 2026	--
H-1B	July 2026	July 2026
H-2B	September 2026	--
PERM	August 2026	July 2026
Redeterminations	

H-1B: September 2026

PERM: August 2026

Center Director Reviews	

CW-1: September 2026

H-1B: October 2026

H-2B: September 2026

PERM: September 2026

CW-1
Receipt Monthii	Remaining Requestsii
June 2026	1
July 2026	3
August 2026	3
September 2026	24
October 2026	106

H-1B
Receipt Monthii	Remaining Requestsii
June 2026	2
July 2026	20
August 2026	191
September 2026	200
October 2026	162
H-2B
Receipt Monthii	Remaining Requestsii
July 2026	1
August 2026	1
September 2026	218
October 2026	3,239

PERM
Receipt Monthii	Remaining Requestsii
May 2026	12
June 2026	30
July 2026	1,346
August 2026	14,925
September 2026	14,400
October 2026	13,179 

[i] The above dates reflect the month and year in which applications were filed (request date) or submission date of the appeal request for Redeterminations or Center Director Review.
[ii] Withdrawn and voided requests are excluded from the total, which may cause the numbers for previous months to fluctuate.

PERM Processing Times (as of 10/31/2026)
Determinations	Reporting Period	Calendar Days
 	Last 30 Days	300
Analyst Review	Last 90 Days	315
 	Last 180 Days 	360

The average processing days in other queues (Audit, Supervised Recruitment) are not presented due to the significantly small percentage those cases represent in relation to the current total PERM workload.

H-2A Processing Times (updated as of close of business 11/28/2026)

I. Issuance of Initial Notices of Acceptance (NOA) or Deficiency (NOD)
Case Receipt Week	Total Cases Submitted1	Total Cases Issued First NOA or NOD	Percent Receipt Week Issued NOA or NOD
 November 15 - November 21	909	909	100%
```

- [ ] **Step 2: Write the failing tests**

```ts
// parse.test.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDolTimes } from './parse';
import type { DolSnapshot } from './types';

const fixture = readFileSync(join(__dirname, '__fixtures__', '2026-10-31.txt'), 'utf8');

function ok(text: string): DolSnapshot {
  const r = parseDolTimes(text);
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.snapshot;
}

describe('parseDolTimes — 10/31/2026 page', () => {
  const s = ok(fixture);

  it('reads both as-of dates', () => {
    expect(s.pwdAsOf).toBe('2026-10-31');
    expect(s.permAsOf).toBe('2026-10-31');
  });

  it('reads the three PERM averages', () => {
    expect(s.permDays).toEqual({ d30: 300, d90: 315, d180: 360 });
  });

  it('reads every PWD queue, -- as null', () => {
    expect(s.pwdQueues).toEqual([
      { queue: 'PERM', oews: '2026-08', nonOews: '2026-07' },
      { queue: 'H-1B', oews: '2026-07', nonOews: '2026-07' },
      { queue: 'H-2B', oews: '2026-09', nonOews: null },
      { queue: 'CW-1', oews: '2026-09', nonOews: null },
    ]);
  });

  it('reads redeterminations and center director reviews', () => {
    expect(s.pwdReviews.redeterminations).toEqual({ 'H-1B': '2026-09', PERM: '2026-08' });
    expect(s.pwdReviews.centerDirector).toEqual({ 'CW-1': '2026-09', 'H-1B': '2026-10', 'H-2B': '2026-09', PERM: '2026-09' });
  });

  it('reads the PERM backlog with thousands separators', () => {
    expect(s.pwdBacklog.PERM).toEqual([
      { month: '2026-05', remaining: 12 }, { month: '2026-06', remaining: 30 },
      { month: '2026-07', remaining: 1346 }, { month: '2026-08', remaining: 14925 },
      { month: '2026-09', remaining: 14400 }, { month: '2026-10', remaining: 13179 },
    ]);
    expect(s.pwdBacklog['H-2B']?.at(-1)).toEqual({ month: '2026-10', remaining: 3239 });
  });

  it('ignores the weekly H-2A section', () => {
    expect(JSON.stringify(s)).not.toContain('NOA');
  });
});

describe('parseDolTimes — paste variants', () => {
  it('reads the same numbers when every cell is on its own line (Safari paste)', () => {
    expect(ok(fixture.replace(/\t/g, '\n'))).toEqual(ok(fixture));
  });

  it('reads the same numbers with non-breaking spaces and CRLF', () => {
    expect(ok(fixture.replace(/ /g, ' ').replace(/\n/g, '\r\n'))).toEqual(ok(fixture));
  });
});

describe('parseDolTimes — refuses to guess', () => {
  const errorsOf = (text: string) => {
    const r = parseDolTimes(text);
    expect(r.ok).toBe(false);
    return r.ok ? [] : r.errors;
  };

  it('empty text', () => {
    expect(errorsOf('')).toEqual(['Chưa có nội dung.']);
  });

  it('missing PERM heading', () => {
    expect(errorsOf(fixture.replace('PERM Processing Times (as of', 'PERM Times (as of')).join(' ')).toMatch(/PERM Processing Times/);
  });

  it('missing the 90-day row', () => {
    expect(errorsOf(fixture.replace(/Analyst Review\tLast 90 Days\t315/, 'Analyst Review')).join(' ')).toMatch(/90/);
  });

  it('PWD table without a PERM row', () => {
    expect(errorsOf(fixture.replace('PERM\tAugust 2026\tJuly 2026', '')).join(' ')).toMatch(/PWD.*PERM/);
  });

  it('unknown month word in the PERM PWD row', () => {
    expect(errorsOf(fixture.replace('PERM\tAugust 2026', 'PERM\tAugst 2026')).length).toBeGreaterThan(0);
  });

  it('missing PERM backlog table', () => {
    expect(errorsOf(fixture.replace(/PERM\nReceipt Monthii[\s\S]*?13,179/, '')).join(' ')).toMatch(/tồn/);
  });

  it('a zero average', () => {
    expect(errorsOf(fixture.replace('Last 30 Days\t300', 'Last 30 Days\t0')).join(' ')).toMatch(/30/);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm vitest run src/lib/dol-times/parse.test.ts` (inside `apps/website`)
Expected: FAIL, cannot resolve `./parse`.

- [ ] **Step 4: Write `types.ts` (code in Interfaces above), minimal `format.ts`, and `parse.ts`**

```ts
// format.ts (first version; Task 3 extends it)
export const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december'];

/** "10/31/2026" -> "2026-10-31"; null when not a real date. */
export function parseUsDate(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
```

```ts
// parse.ts
// flag.dol.gov/processingtimes text (Cmd+A, Cmd+C in a browser) -> PWD + PERM numbers.
// Reads only the monthly PWD and PERM parts; the weekly H-2A/H-2B/CW-1 parts are ignored.
// Never guesses: anything missing or unreadable returns Vietnamese errors for the admin.
import { MONTH_NAMES, parseUsDate } from './format';
import { PWD_QUEUES, type BacklogRow, type DolSnapshot, type ParseResult, type PwdQueue, type Ym } from './types';

const MONTH_WORD = `(?:${MONTH_NAMES.join('|')})\\s+\\d{4}`;
const MONTH_OR_DASH = `(${MONTH_WORD}|--)`;
const QUEUE_ALT = PWD_QUEUES.map((q) => q.replace('-', '\\-')).join('|');

/** One line: tabs, newlines, NBSP and repeated spaces all become one space. */
function flatten(text: string): string {
  return text.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
}

function toYm(word: string): Ym | null {
  const m = new RegExp(`^(${MONTH_NAMES.join('|')})\\s+(\\d{4})$`, 'i').exec(word.trim());
  if (!m) return null;
  return `${m[2]}-${String(MONTH_NAMES.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}`;
}

const toInt = (s: string) => Number(s.replace(/,/g, ''));

function reviewPairs(segment: string): Partial<Record<PwdQueue, Ym>> {
  const out: Partial<Record<PwdQueue, Ym>> = {};
  const re = new RegExp(`(${QUEUE_ALT}):\\s*(${MONTH_WORD})`, 'gi');
  for (let m = re.exec(segment); m; m = re.exec(segment)) {
    const ym = toYm(m[2]);
    if (ym) out[m[1].toUpperCase() as PwdQueue] = ym;
  }
  return out;
}

export function parseDolTimes(text: string): ParseResult {
  const s = flatten(text);
  if (!s) return { ok: false, errors: ['Chưa có nội dung.'] };
  const errors: string[] = [];

  const pwdHead = /Prevailing Wage Determination Processing Times \(as of (\d{1,2}\/\d{1,2}\/\d{4})\)/i.exec(s);
  const permHead = /PERM Processing Times \(as of (\d{1,2}\/\d{1,2}\/\d{4})\)/i.exec(s);
  if (!pwdHead) errors.push('Không thấy tiêu đề "Prevailing Wage Determination Processing Times (as of …)". Hãy chép toàn bộ trang.');
  if (!permHead) errors.push('Không thấy tiêu đề "PERM Processing Times (as of …)". Hãy chép toàn bộ trang.');
  if (!pwdHead || !permHead) return { ok: false, errors };

  const pwdAsOf = parseUsDate(pwdHead[1]);
  const permAsOf = parseUsDate(permHead[1]);
  if (!pwdAsOf) errors.push(`Ngày "as of" của PWD không đọc được: ${pwdHead[1]}`);
  if (!permAsOf) errors.push(`Ngày "as of" của PERM không đọc được: ${permHead[1]}`);

  // ----- PWD -----
  const pwdStart = pwdHead.index + pwdHead[0].length;
  const pwdEnd = permHead.index > pwdStart ? permHead.index : s.length;
  const pwd = s.slice(pwdStart, pwdEnd);
  const redetIdx = pwd.search(/Redeterminations/i);
  const cdrIdx = pwd.search(/Center Director Reviews/i);
  const firstBacklog = pwd.search(new RegExp(`(?:${QUEUE_ALT}) Receipt Month`, 'i'));
  const table = pwd.slice(0, redetIdx >= 0 ? redetIdx : firstBacklog >= 0 ? firstBacklog : pwd.length);

  const pwdQueues: DolSnapshot['pwdQueues'] = [];
  for (const queue of PWD_QUEUES) {
    const re = new RegExp(`(?:^|\\s)${queue.replace('-', '\\-')}\\s+${MONTH_OR_DASH}\\s+${MONTH_OR_DASH}(?=\\s|$)`, 'i');
    const m = re.exec(table);
    if (!m) {
      if (queue === 'PERM') errors.push('Bảng PWD không có hàng PERM (hoặc tháng trong hàng đó không đọc được).');
      continue;
    }
    const oews = m[1] === '--' ? null : toYm(m[1]);
    const nonOews = m[2] === '--' ? null : toYm(m[2]);
    pwdQueues.push({ queue, oews, nonOews });
  }

  const pwdReviews = {
    redeterminations: redetIdx >= 0 ? reviewPairs(pwd.slice(redetIdx, cdrIdx >= 0 ? cdrIdx : undefined)) : {},
    centerDirector: cdrIdx >= 0 ? reviewPairs(pwd.slice(cdrIdx, firstBacklog >= 0 ? firstBacklog : undefined)) : {},
  };

  const pwdBacklog: DolSnapshot['pwdBacklog'] = {};
  const blockRe = new RegExp(`(${QUEUE_ALT}) Receipt Month\\w* Remaining Requests\\w*((?:\\s+${MONTH_WORD}\\s+[\\d,]+)+)`, 'gi');
  for (let m = blockRe.exec(pwd); m; m = blockRe.exec(pwd)) {
    const rows: BacklogRow[] = [];
    const rowRe = new RegExp(`(${MONTH_WORD})\\s+([\\d,]+)`, 'gi');
    for (let r = rowRe.exec(m[2]); r; r = rowRe.exec(m[2])) {
      const ym = toYm(r[1]);
      if (ym) rows.push({ month: ym, remaining: toInt(r[2]) });
    }
    pwdBacklog[m[1].toUpperCase() as PwdQueue] = rows;
  }
  if (!pwdBacklog.PERM?.length) errors.push('Không thấy bảng hồ sơ PWD loại PERM còn tồn ("PERM Receipt Month … Remaining Requests").');

  // ----- PERM -----
  const permEnd = s.slice(permHead.index).search(/H-2A Processing Times/i);
  const perm = s.slice(permHead.index, permEnd > 0 ? permHead.index + permEnd : undefined);
  const days = (n: 30 | 90 | 180): number | null => {
    const m = new RegExp(`Last ${n} Days\\s+([\\d,]+)`, 'i').exec(perm);
    const v = m ? toInt(m[1]) : NaN;
    if (!Number.isInteger(v) || v <= 0) {
      errors.push(`Thiếu hoặc sai số ngày PERM "Last ${n} Days" — có thể DOL đã đổi dạng bảng, kiểm tra trang gốc.`);
      return null;
    }
    return v;
  };
  const d30 = days(30); const d90 = days(90); const d180 = days(180);

  if (errors.length || !pwdAsOf || !permAsOf || d30 === null || d90 === null || d180 === null) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    snapshot: { pwdAsOf, permAsOf, permDays: { d30, d90, d180 }, pwdQueues, pwdReviews, pwdBacklog },
  };
}
```

Note: `PWD_QUEUES` order is `PERM, H-1B, H-2B, CW-1`, which is the order the test expects (PERM first, highlighted on the page).

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm vitest run src/lib/dol-times/parse.test.ts`
Expected: PASS (all). If the "unknown month word" case passes through because the regex skips the row, the PERM-row error fires — that is the intended behavior.

- [ ] **Step 6: Commit**

```bash
git add apps/website/src/lib/dol-times
git commit -m "feat(website): parse DOL processing times text (PWD + PERM)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Format helpers (slice D1)

**Files:**
- Modify: `apps/website/src/lib/dol-times/format.ts`
- Test: `apps/website/src/lib/dol-times/format.test.ts`

**Interfaces:**
- Produces (all pure, UTC-based, no `Date` local time):

```ts
export function ymOf(iso: string): Ym;                 // '2026-10-31' -> '2026-10'
export function addMonthsYm(ym: Ym, n: number): Ym;   // ('2026-11', 2) -> '2027-01'
export function monthsBetween(a: Ym, b: Ym): number;  // b - a, ('2026-08','2026-10') -> 2
export function addDaysIso(iso: string, days: number): string;
export function lastDayIso(ym: Ym): string;           // '2026-02' -> '2026-02-28'
export function daysToMonths(days: number): number;   // Math.round(days / 30.44)
export function isYm(s: string): boolean;             // /^\d{4}-(0[1-9]|1[0-2])$/
export function monthLabel(ym: Ym, locale: 'vi' | 'en'): string; // 'tháng 8/2026' | 'August 2026'
export function dateLabel(iso: string, locale: 'vi' | 'en'): string; // '31/10/2026' | 'October 31, 2026'
```

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { addDaysIso, addMonthsYm, dateLabel, daysToMonths, isYm, lastDayIso, monthLabel, monthsBetween, parseUsDate, ymOf } from './format';

describe('format', () => {
  it('parseUsDate rejects impossible dates', () => {
    expect(parseUsDate('10/31/2026')).toBe('2026-10-31');
    expect(parseUsDate('02/30/2026')).toBeNull();
  });
  it('month arithmetic crosses years', () => {
    expect(ymOf('2026-10-31')).toBe('2026-10');
    expect(addMonthsYm('2026-11', 2)).toBe('2027-01');
    expect(addMonthsYm('2026-01', -1)).toBe('2025-12');
    expect(monthsBetween('2026-08', '2026-10')).toBe(2);
    expect(monthsBetween('2026-10', '2026-08')).toBe(-2);
  });
  it('day arithmetic', () => {
    expect(addDaysIso('2026-03-01', 300)).toBe('2026-12-26');
    expect(addDaysIso('2026-03-31', 360)).toBe('2027-03-26');
    expect(lastDayIso('2026-02')).toBe('2026-02-28');
    expect(lastDayIso('2028-02')).toBe('2028-02-29');
  });
  it('days to months rounds to nearest', () => {
    expect(daysToMonths(300)).toBe(10);
    expect(daysToMonths(360)).toBe(12);
  });
  it('isYm', () => {
    expect(isYm('2026-03')).toBe(true);
    expect(isYm('2026-13')).toBe(false);
    expect(isYm('2026-3')).toBe(false);
  });
  it('labels', () => {
    expect(monthLabel('2026-08', 'vi')).toBe('tháng 8/2026');
    expect(monthLabel('2026-08', 'en')).toBe('August 2026');
    expect(dateLabel('2026-10-31', 'vi')).toBe('31/10/2026');
    expect(dateLabel('2026-10-31', 'en')).toBe('October 31, 2026');
  });
});
```

- [ ] **Step 2: Run to see it fail** — `pnpm vitest run src/lib/dol-times/format.test.ts` → FAIL (missing exports).

- [ ] **Step 3: Implement** (append to `format.ts`)

```ts
import type { Ym } from './types';

const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');

export const isYm = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const ymOf = (iso: string): Ym => iso.slice(0, 7);

export function addMonthsYm(ym: Ym, n: number): Ym {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}

export function monthsBetween(a: Ym, b: Ym): number {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by * 12 + bm) - (ay * 12 + am);
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function lastDayIso(ym: Ym): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export const daysToMonths = (days: number) => Math.round(days / 30.44);

export function monthLabel(ym: Ym, locale: 'vi' | 'en'): string {
  const [y, m] = ym.split('-').map(Number);
  return locale === 'vi' ? `tháng ${m}/${y}` : `${EN_MONTHS[m - 1]} ${y}`;
}

export function dateLabel(iso: string, locale: 'vi' | 'en'): string {
  const [y, m, d] = iso.split('-').map(Number);
  return locale === 'vi' ? `${d}/${m}/${y}` : `${EN_MONTHS[m - 1]} ${d}, ${y}`;
}
```

(Put the `import type` line at the top of the file.)

- [ ] **Step 4: Run** — format + parse tests PASS.
- [ ] **Step 5: Commit** — `git add apps/website/src/lib/dol-times/format*.ts && git commit -m "feat(website): DOL times month/date helpers" ` (with the Co-Authored-By line).

---

### Task 4: Estimator + URL params (slice D1)

**Files:**
- Create: `apps/website/src/lib/dol-times/estimate.ts`
- Test: `apps/website/src/lib/dol-times/estimate.test.ts`

**Interfaces:**
- Consumes: `DolSnapshot`, `PwdQueue`, `Ym` (types.ts); `addDaysIso, addMonthsYm, isYm, lastDayIso, monthsBetween, ymOf` (format.ts).
- Produces:

```ts
export type WageSource = 'oews' | 'non_oews';
export type EstimateInput =
  | { step: 'perm'; filed: Ym }
  | { step: 'pwd'; filed: Ym; queue: PwdQueue; source: WageSource };
export type Estimate =
  | { kind: 'too_old' }                                        // PERM filed before 2023-06
  | { kind: 'not_published' }                                  // PWD month is "--" / queue missing
  | { kind: 'in_process'; processing: Ym }                     // PWD: filed <= month in process
  | { kind: 'past_average'; from: Ym; to: Ym }                 // PERM: range already over
  | { kind: 'in_window'; from: Ym; to: Ym }                    // PERM: as-of inside range
  | { kind: 'expected'; from: Ym; to: Ym; future: boolean };   // future = filed after today's month
export const PERM_OLD_SYSTEM_BEFORE: Ym; // '2023-06'
export function permRangeDays(s: DolSnapshot): { min: number; max: number };
export function estimate(input: EstimateInput, s: DolSnapshot, today: string): Estimate;
export function toEstimateParams(input: EstimateInput): URLSearchParams;
export function parseEstimateParams(p: URLSearchParams): EstimateInput | null;
```

URL params (one set for both locales; spec §3 updated to match): `step=perm|pwd`, `filed=YYYY-MM`, and for PWD `queue=PERM|H-1B|H-2B|CW-1`, `source=oews|non_oews`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { estimate, parseEstimateParams, permRangeDays, toEstimateParams } from './estimate';
import type { DolSnapshot } from './types';

const snap: DolSnapshot = {
  pwdAsOf: '2026-10-31', permAsOf: '2026-10-31',
  permDays: { d30: 300, d90: 315, d180: 360 },
  pwdQueues: [
    { queue: 'PERM', oews: '2026-08', nonOews: '2026-07' },
    { queue: 'H-2B', oews: '2026-09', nonOews: null },
  ],
  pwdReviews: { redeterminations: {}, centerDirector: {} },
  pwdBacklog: { PERM: [] },
};
const TODAY = '2026-12-02';

describe('permRangeDays', () => {
  it('min and max of the three averages, whatever the order', () => {
    expect(permRangeDays(snap)).toEqual({ min: 300, max: 360 });
    expect(permRangeDays({ ...snap, permDays: { d30: 400, d90: 250, d180: 310 } })).toEqual({ min: 250, max: 400 });
  });
});

describe('estimate — PERM', () => {
  it('expected: filed 3/2026 -> Dec 2026 .. Mar 2027', () => {
    expect(estimate({ step: 'perm', filed: '2026-03' }, snap, TODAY))
      .toEqual({ kind: 'expected', from: '2026-12', to: '2027-03', future: false });
  });
  it('in_window: as-of date falls inside the range', () => {
    expect(estimate({ step: 'perm', filed: '2025-11' }, snap, TODAY))
      .toEqual({ kind: 'in_window', from: '2026-08', to: '2026-11' });
  });
  it('past_average: whole range before the as-of date', () => {
    expect(estimate({ step: 'perm', filed: '2025-06' }, snap, TODAY))
      .toEqual({ kind: 'past_average', from: '2026-03', to: '2026-06' });
  });
  it('future filing month is still estimated and flagged', () => {
    expect(estimate({ step: 'perm', filed: '2027-02' }, snap, TODAY))
      .toMatchObject({ kind: 'expected', future: true });
  });
  it('filed before June 2023 -> old system, no estimate', () => {
    expect(estimate({ step: 'perm', filed: '2023-05' }, snap, TODAY)).toEqual({ kind: 'too_old' });
    expect(estimate({ step: 'perm', filed: '2023-06' }, snap, TODAY).kind).not.toBe('too_old');
  });
});

describe('estimate — PWD', () => {
  const pwd = (filed: string, queue: 'PERM' | 'H-2B' | 'CW-1' = 'PERM', source: 'oews' | 'non_oews' = 'oews') =>
    estimate({ step: 'pwd', filed, queue, source }, snap, TODAY);

  it('filed on or before the month in process -> in_process', () => {
    expect(pwd('2026-08')).toEqual({ kind: 'in_process', processing: '2026-08' });
    expect(pwd('2026-01')).toEqual({ kind: 'in_process', processing: '2026-08' });
  });
  it('later month -> filed + lag .. +1 (lag = as-of month - processing month)', () => {
    // as-of 2026-10, processing 2026-08 -> lag 2
    expect(pwd('2026-10')).toEqual({ kind: 'expected', from: '2026-12', to: '2027-01', future: false });
  });
  it('non-OEWS uses its own column', () => {
    // processing 2026-07 -> lag 3
    expect(pwd('2026-10', 'PERM', 'non_oews')).toEqual({ kind: 'expected', from: '2027-01', to: '2027-02', future: false });
  });
  it('"--" or a queue DOL did not list -> not_published', () => {
    expect(pwd('2026-10', 'H-2B', 'non_oews')).toEqual({ kind: 'not_published' });
    expect(pwd('2026-10', 'CW-1')).toEqual({ kind: 'not_published' });
  });
});

describe('URL params', () => {
  it('round-trips', () => {
    const a = { step: 'perm' as const, filed: '2026-03' };
    const b = { step: 'pwd' as const, filed: '2026-10', queue: 'H-1B' as const, source: 'non_oews' as const };
    expect(parseEstimateParams(toEstimateParams(a))).toEqual(a);
    expect(parseEstimateParams(toEstimateParams(b))).toEqual(b);
  });
  it('junk is ignored, never throws', () => {
    expect(parseEstimateParams(new URLSearchParams('step=x&filed=2026-03'))).toBeNull();
    expect(parseEstimateParams(new URLSearchParams('step=perm&filed=2026-13'))).toBeNull();
    expect(parseEstimateParams(new URLSearchParams('step=pwd&filed=2026-03&queue=EB3'))).toBeNull();
    expect(parseEstimateParams(new URLSearchParams(''))).toBeNull();
  });
  it('pwd without queue/source falls back to PERM + OEWS', () => {
    expect(parseEstimateParams(new URLSearchParams('step=pwd&filed=2026-03')))
      .toEqual({ step: 'pwd', filed: '2026-03', queue: 'PERM', source: 'oews' });
  });
});
```

- [ ] **Step 2: Run** — FAIL (module missing).

- [ ] **Step 3: Implement**

```ts
// Estimator for the "when will my case be decided" box (spec §5.1). Always a month range.
import { addDaysIso, addMonthsYm, isYm, lastDayIso, monthsBetween, ymOf } from './format';
import { PWD_QUEUES, type DolSnapshot, type PwdQueue, type Ym } from './types';

export type WageSource = 'oews' | 'non_oews';
export type EstimateInput =
  | { step: 'perm'; filed: Ym }
  | { step: 'pwd'; filed: Ym; queue: PwdQueue; source: WageSource };
export type Estimate =
  | { kind: 'too_old' }
  | { kind: 'not_published' }
  | { kind: 'in_process'; processing: Ym }
  | { kind: 'past_average'; from: Ym; to: Ym }
  | { kind: 'in_window'; from: Ym; to: Ym }
  | { kind: 'expected'; from: Ym; to: Ym; future: boolean };

/** PERM cases filed before this month live in the old PLC system (plc.doleta.gov). */
export const PERM_OLD_SYSTEM_BEFORE: Ym = '2023-06';

export function permRangeDays(s: DolSnapshot): { min: number; max: number } {
  const v = [s.permDays.d30, s.permDays.d90, s.permDays.d180];
  return { min: Math.min(...v), max: Math.max(...v) };
}

export function estimate(input: EstimateInput, s: DolSnapshot, today: string): Estimate {
  const future = input.filed > ymOf(today);
  if (input.step === 'perm') {
    if (input.filed < PERM_OLD_SYSTEM_BEFORE) return { kind: 'too_old' };
    const { min, max } = permRangeDays(s);
    const earliest = addDaysIso(`${input.filed}-01`, min);
    const latest = addDaysIso(lastDayIso(input.filed), max);
    const from = ymOf(earliest);
    const to = ymOf(latest);
    if (latest < s.permAsOf) return { kind: 'past_average', from, to };
    if (earliest <= s.permAsOf) return { kind: 'in_window', from, to };
    return { kind: 'expected', from, to, future };
  }
  const row = s.pwdQueues.find((q) => q.queue === input.queue);
  const processing = row ? (input.source === 'oews' ? row.oews : row.nonOews) : null;
  if (!processing) return { kind: 'not_published' };
  if (input.filed <= processing) return { kind: 'in_process', processing };
  const lag = Math.max(0, monthsBetween(processing, ymOf(s.pwdAsOf)));
  return { kind: 'expected', from: addMonthsYm(input.filed, lag), to: addMonthsYm(input.filed, lag + 1), future };
}

export function toEstimateParams(input: EstimateInput): URLSearchParams {
  const p = new URLSearchParams({ step: input.step, filed: input.filed });
  if (input.step === 'pwd') { p.set('queue', input.queue); p.set('source', input.source); }
  return p;
}

export function parseEstimateParams(p: URLSearchParams): EstimateInput | null {
  const step = p.get('step');
  const filed = p.get('filed') ?? '';
  if (!isYm(filed)) return null;
  if (step === 'perm') return { step, filed };
  if (step !== 'pwd') return null;
  const queue = (p.get('queue') ?? 'PERM') as PwdQueue;
  const source = (p.get('source') ?? 'oews') as WageSource;
  if (!PWD_QUEUES.includes(queue) || (source !== 'oews' && source !== 'non_oews')) return null;
  return { step, filed, queue, source };
}
```

- [ ] **Step 4: Run** — PASS. Arithmetic behind the expectations: 2026-03-01 + 300 = 2026-12-26, 2026-03-31 + 360 = 2027-03-26; 2025-11-01 + 300 = 2026-08-28, 2025-11-30 + 360 = 2026-11-25 (as-of 2026-10-31 inside → in_window); 2025-06-01 + 300 = 2026-03-28, 2025-06-30 + 360 = 2026-06-25 (< as-of → past_average).

- [ ] **Step 5: Commit** — `feat(website): DOL times estimator + shareable params`.

---

### Task 5: Diff + store (slice D1)

**Files:**
- Create: `apps/website/src/lib/dol-times/diff.ts`, `apps/website/src/lib/dol-times/store.ts`
- Test: `apps/website/src/lib/dol-times/diff.test.ts`, `apps/website/src/lib/dol-times/store.test.ts`

**Interfaces:**
- Produces:

```ts
// diff.ts
export type DolChangeKey = 'perm.d30' | 'perm.d90' | 'perm.d180' | `pwd.${PwdQueue}.oews` | `pwd.${PwdQueue}.nonOews`;
export interface DolChange { key: DolChangeKey; from: number | Ym | null; to: number | Ym | null }
export function diffSnapshots(prev: DolSnapshot, next: DolSnapshot): DolChange[]; // order: perm d30,d90,d180, then PWD in PWD_QUEUES order, oews before nonOews
// store.ts
export interface SnapshotRow {
  id: string; pwd_as_of: string; perm_as_of: string;
  perm_days_30: number; perm_days_90: number; perm_days_180: number;
  pwd_queues: DolSnapshot['pwdQueues']; pwd_reviews: DolSnapshot['pwdReviews']; pwd_backlog: DolSnapshot['pwdBacklog'];
  status: 'draft' | 'published'; published_at: string | null; updated_at: string;
}
export const SNAPSHOT_COLUMNS: string; // every column above (no raw_source)
export function toInsert(s: DolSnapshot, raw: string, status: 'draft' | 'published'): Omit<SnapshotRow, 'id' | 'published_at' | 'updated_at'> & { raw_source: string };
export function fromRow(r: SnapshotRow): DolSnapshot;
export async function listSnapshots(db: SupabaseClient): Promise<SnapshotRow[]>;          // perm_as_of desc
export async function getLatestPublished(db: SupabaseClient): Promise<SnapshotRow | null>;
export async function publishSnapshot(db: SupabaseClient, s: DolSnapshot, raw: string): Promise<void>; // upsert on perm_as_of, status published
```

- [ ] **Step 1: Failing tests**

```ts
// diff.test.ts
import { describe, expect, it } from 'vitest';
import { diffSnapshots } from './diff';
import type { DolSnapshot } from './types';

const base: DolSnapshot = {
  pwdAsOf: '2026-09-30', permAsOf: '2026-09-30',
  permDays: { d30: 290, d90: 315, d180: 360 },
  pwdQueues: [{ queue: 'PERM', oews: '2026-07', nonOews: '2026-07' }, { queue: 'H-2B', oews: '2026-09', nonOews: null }],
  pwdReviews: { redeterminations: {}, centerDirector: {} }, pwdBacklog: { PERM: [] },
};

describe('diffSnapshots', () => {
  it('lists only changed values, PERM first', () => {
    const next: DolSnapshot = { ...base, permDays: { ...base.permDays, d30: 300 },
      pwdQueues: [{ queue: 'PERM', oews: '2026-08', nonOews: '2026-07' }, base.pwdQueues[1]] };
    expect(diffSnapshots(base, next)).toEqual([
      { key: 'perm.d30', from: 290, to: 300 },
      { key: 'pwd.PERM.oews', from: '2026-07', to: '2026-08' },
    ]);
  });
  it('a queue that appears or disappears counts as null on the other side', () => {
    const next: DolSnapshot = { ...base, pwdQueues: [base.pwdQueues[0]] };
    expect(diffSnapshots(base, next)).toEqual([{ key: 'pwd.H-2B.oews', from: '2026-09', to: null }]);
  });
  it('identical -> empty', () => {
    expect(diffSnapshots(base, base)).toEqual([]);
  });
});
```

```ts
// store.test.ts
import { describe, expect, it } from 'vitest';
import { fromRow, toInsert, type SnapshotRow } from './store';
import type { DolSnapshot } from './types';

const s: DolSnapshot = {
  pwdAsOf: '2026-10-31', permAsOf: '2026-10-31', permDays: { d30: 300, d90: 315, d180: 360 },
  pwdQueues: [{ queue: 'PERM', oews: '2026-08', nonOews: '2026-07' }],
  pwdReviews: { redeterminations: { PERM: '2026-08' }, centerDirector: {} },
  pwdBacklog: { PERM: [{ month: '2026-08', remaining: 14925 }] },
};

describe('store row mapping', () => {
  it('round-trips a snapshot', () => {
    const ins = toInsert(s, 'raw', 'published');
    expect(ins.status).toBe('published');
    expect(ins.raw_source).toBe('raw');
    const row: SnapshotRow = { ...ins, id: 'x', published_at: null, updated_at: '2026-12-02T00:00:00Z' };
    expect(fromRow(row)).toEqual(s);
  });
});
```

- [ ] **Step 2: Run** — FAIL.

- [ ] **Step 3: Implement**

```ts
// diff.ts
import { PWD_QUEUES, type DolSnapshot, type PwdQueue, type Ym } from './types';

export type DolChangeKey = 'perm.d30' | 'perm.d90' | 'perm.d180' | `pwd.${PwdQueue}.oews` | `pwd.${PwdQueue}.nonOews`;
export interface DolChange { key: DolChangeKey; from: number | Ym | null; to: number | Ym | null }

export function diffSnapshots(prev: DolSnapshot, next: DolSnapshot): DolChange[] {
  const out: DolChange[] = [];
  for (const k of ['d30', 'd90', 'd180'] as const) {
    if (prev.permDays[k] !== next.permDays[k]) out.push({ key: `perm.${k}`, from: prev.permDays[k], to: next.permDays[k] });
  }
  for (const q of PWD_QUEUES) {
    const a = prev.pwdQueues.find((r) => r.queue === q);
    const b = next.pwdQueues.find((r) => r.queue === q);
    for (const col of ['oews', 'nonOews'] as const) {
      const from = a?.[col] ?? null;
      const to = b?.[col] ?? null;
      if (from !== to) out.push({ key: `pwd.${q}.${col}`, from, to });
    }
  }
  return out;
}
```

```ts
// store.ts
// Database access for dol_processing_snapshots (website_05). Takes a Supabase client so the
// admin (user session, RLS = admin) and the cron (service role) share it.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DolSnapshot } from './types';

export interface SnapshotRow {
  id: string; pwd_as_of: string; perm_as_of: string;
  perm_days_30: number; perm_days_90: number; perm_days_180: number;
  pwd_queues: DolSnapshot['pwdQueues']; pwd_reviews: DolSnapshot['pwdReviews']; pwd_backlog: DolSnapshot['pwdBacklog'];
  status: 'draft' | 'published'; published_at: string | null; updated_at: string;
}

export const SNAPSHOT_COLUMNS =
  'id,pwd_as_of,perm_as_of,perm_days_30,perm_days_90,perm_days_180,pwd_queues,pwd_reviews,pwd_backlog,status,published_at,updated_at';

export function toInsert(s: DolSnapshot, raw: string, status: 'draft' | 'published') {
  return {
    pwd_as_of: s.pwdAsOf, perm_as_of: s.permAsOf,
    perm_days_30: s.permDays.d30, perm_days_90: s.permDays.d90, perm_days_180: s.permDays.d180,
    pwd_queues: s.pwdQueues, pwd_reviews: s.pwdReviews, pwd_backlog: s.pwdBacklog,
    raw_source: raw, status,
  };
}

export function fromRow(r: SnapshotRow): DolSnapshot {
  return {
    pwdAsOf: r.pwd_as_of, permAsOf: r.perm_as_of,
    permDays: { d30: r.perm_days_30, d90: r.perm_days_90, d180: r.perm_days_180 },
    pwdQueues: r.pwd_queues, pwdReviews: r.pwd_reviews, pwdBacklog: r.pwd_backlog,
  };
}

export async function listSnapshots(db: SupabaseClient): Promise<SnapshotRow[]> {
  const { data, error } = await db.from('dol_processing_snapshots').select(SNAPSHOT_COLUMNS).order('perm_as_of', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as SnapshotRow[];
}

export async function getLatestPublished(db: SupabaseClient): Promise<SnapshotRow | null> {
  const { data, error } = await db.from('dol_processing_snapshots').select(SNAPSHOT_COLUMNS)
    .eq('status', 'published').order('perm_as_of', { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? [])[0] as SnapshotRow | undefined) ?? null;
}

export async function publishSnapshot(db: SupabaseClient, s: DolSnapshot, raw: string): Promise<void> {
  const { error } = await db.from('dol_processing_snapshots')
    .upsert(toInsert(s, raw, 'published'), { onConflict: 'perm_as_of' });
  if (error) throw new Error(error.message);
}
```

- [ ] **Step 4: Run** — `pnpm vitest run src/lib/dol-times` all PASS; `pnpm --filter website exec tsc --noEmit` clean.
- [ ] **Step 5: Commit** — `feat(website): DOL times diff + snapshot store`.

---

### Task 6: Cron reminder (slice D2)

**Files:**
- Create: `apps/website/src/lib/dol-times/reminder.ts`, `apps/website/src/lib/dol-times/reminder.test.ts`
- Create: `apps/website/src/app/api/cron/dol-times-reminder/route.ts`
- Modify: `apps/website/vercel.json`

**Interfaces:**
- Consumes: `getLatestPublished` (store.ts), `lastDayIso, addMonthsYm, ymOf` (format.ts).
- Produces: `needsReminder(today: string, latestPermAsOf: string | null): boolean`.

- [ ] **Step 1: Failing test**

```ts
import { describe, expect, it } from 'vitest';
import { needsReminder } from './reminder';

describe('needsReminder', () => {
  it('no data at all -> remind', () => {
    expect(needsReminder('2026-12-09', null)).toBe(true);
  });
  it('latest is October data on Dec 9 -> November data is due -> remind', () => {
    expect(needsReminder('2026-12-09', '2026-10-31')).toBe(true);
  });
  it('November data already in -> quiet', () => {
    expect(needsReminder('2026-12-09', '2026-11-30')).toBe(false);
  });
  it('January: previous month is December of last year', () => {
    expect(needsReminder('2027-01-12', '2026-11-30')).toBe(true);
    expect(needsReminder('2027-01-12', '2026-12-31')).toBe(false);
  });
});
```

- [ ] **Step 2: Run** — FAIL.

- [ ] **Step 3: Implement `reminder.ts`**

```ts
import { addMonthsYm, lastDayIso, ymOf } from './format';

/** DOL posts data "as of" the last day of the previous month in the first work week. */
export function needsReminder(today: string, latestPermAsOf: string | null): boolean {
  if (!latestPermAsOf) return true;
  return latestPermAsOf < lastDayIso(addMonthsYm(ymOf(today), -1));
}
```

- [ ] **Step 4: Route** — same auth pattern as `src/app/api/cron/visa-bulletin-watch/route.ts` (copy its `CRON_SECRET` + `timingSafeEqual` block and Supabase env check verbatim):

```ts
import { timingSafeEqual } from 'node:crypto';
import { createServerSupabaseClient } from '@/lib/supabase';
import { getLatestPublished } from '@/lib/dol-times/store';
import { needsReminder } from '@/lib/dol-times/reminder';
import { SITE_URL } from '@/lib/seo/site';

export const dynamic = 'force-dynamic';

const RECIPIENT = 'Chris@mannaos.com';
const DOL_URL = 'https://flag.dol.gov/processingtimes';

/**
 * Monthly reminder (spec 2026-12-02 §7), Vercel Cron on days 9, 12, 15. DOL blocks automated
 * reads (403), so this never fetches DOL: it only emails the owner while the previous month's
 * numbers are missing. At most 3 emails a month; stops as soon as a snapshot is published.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('[cron/dol-times-reminder] CRON_SECRET is not set');
    return Response.json({ error: 'not configured' }, { status: 500 });
  }
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    console.error('[cron/dol-times-reminder] Supabase service env missing');
    return Response.json({ error: 'not configured' }, { status: 500 });
  }

  let latest: string | null;
  try {
    latest = (await getLatestPublished(createServerSupabaseClient()))?.perm_as_of ?? null;
  } catch (err) {
    console.error('[cron/dol-times-reminder] read failed:', err);
    return Response.json({ error: 'db read failed' }, { status: 500 });
  }
  const today = new Date().toISOString().slice(0, 10);
  if (!needsReminder(today, latest)) return Response.json({ remind: false, latest });

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('[cron/dol-times-reminder] RESEND_API_KEY missing, no email sent');
    return Response.json({ remind: true, emailed: false });
  }
  try {
    const { Resend } = await import('resend');
    await new Resend(apiKey).emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'MannaOS <notifications@mannaos.com>',
      to: [RECIPIENT],
      subject: 'Số liệu DOL (PERM + PWD) tháng mới: cần dán vào trang',
      html: [
        `<p>Trang Thời gian xử lý DOL đang dùng số liệu tới ${latest ?? '(chưa có)'}. DOL thường đăng số mới trong tuần làm việc đầu tiên của tháng.</p>`,
        `<p>1. Mở <a href="${DOL_URL}">${DOL_URL}</a></p>`,
        `<p>2. Cmd+A, Cmd+C, rồi dán vào <a href="${SITE_URL}/vi/admin/dol-processing-times">${SITE_URL}/vi/admin/dol-processing-times</a>, bấm Xem trước rồi Đăng.</p>`,
        '<p>Nếu DOL chưa đăng số mới, bỏ qua email này; mình nhắc lại vào ngày 12 và 15.</p>',
      ].join('\n'),
    });
    return Response.json({ remind: true, emailed: true });
  } catch (err) {
    console.error('[cron/dol-times-reminder] email failed:', err);
    return Response.json({ remind: true, emailed: false });
  }
}
```

- [ ] **Step 5: `vercel.json`** — add to `crons`:

```json
{ "path": "/api/cron/dol-times-reminder", "schedule": "0 14 9,12,15 * *" }
```

- [ ] **Step 6: Run** reminder test PASS; `tsc` clean; lint clean.
- [ ] **Step 7: Commit** — `feat(website): monthly DOL times reminder cron`.

---

### Task 7: Admin paste page (slice D2)

**Files:**
- Create: `apps/website/src/app/[locale]/admin/dol-processing-times/actions.ts`, `page.tsx`, `ImportPanel.tsx`
- Modify: `apps/website/src/app/[locale]/admin/layout.tsx` (ADMIN_NAV)

**Interfaces:**
- Consumes: `parseDolTimes`, `diffSnapshots`, `listSnapshots`, `getLatestPublished`, `fromRow`, `publishSnapshot`, `dateLabel`, `monthLabel`.
- Produces: server actions

```ts
export type DolPreview =
  | { ok: false; errors: string[] }
  | { ok: true; snapshot: DolSnapshot; previousAsOf: string | null; changes: DolChange[]; replaces: 'draft' | 'published' | null };
export async function previewDolTimes(text: string): Promise<DolPreview>;
export async function publishDolTimes(text: string): Promise<{ ok: true; permAsOf: string } | { ok: false; error: string }>;
```

- [ ] **Step 1: `actions.ts`** — copy `getAdminSupabase()` from `src/app/[locale]/admin/visa-bulletin/actions.ts` verbatim (same role check). Then:

```ts
'use server';
// DOL processing times admin actions (spec 2026-12-02 §6). The server parses the pasted
// text again on publish and never trusts numbers sent from the browser.
import { revalidatePath } from 'next/cache';
// + imports of createServerClient/cookies/SupabaseClient as in the visa-bulletin actions
import { parseDolTimes } from '@/lib/dol-times/parse';
import { diffSnapshots, type DolChange } from '@/lib/dol-times/diff';
import { fromRow, getLatestPublished, listSnapshots, publishSnapshot } from '@/lib/dol-times/store';
import type { DolSnapshot } from '@/lib/dol-times/types';

const MAX_TEXT = 200_000;

function parseInput(text: string) {
  if (text.length > MAX_TEXT) return { ok: false as const, errors: ['Nội dung quá dài, có thể không phải trang DOL.'] };
  return parseDolTimes(text);
}

export async function previewDolTimes(text: string): Promise<DolPreview> {
  const db = await getAdminSupabase();
  if (!db) return { ok: false, errors: ['Bạn cần đăng nhập bằng tài khoản admin.'] };
  const parsed = parseInput(text);
  if (!parsed.ok) return parsed;
  const [latest, all] = await Promise.all([getLatestPublished(db), listSnapshots(db)]);
  const same = all.find((r) => r.perm_as_of === parsed.snapshot.permAsOf) ?? null;
  const prev = latest && latest.perm_as_of !== parsed.snapshot.permAsOf ? latest : null;
  return {
    ok: true,
    snapshot: parsed.snapshot,
    previousAsOf: prev?.perm_as_of ?? null,
    changes: prev ? diffSnapshots(fromRow(prev), parsed.snapshot) : [],
    replaces: same?.status ?? null,
  };
}

export async function publishDolTimes(text: string) {
  const db = await getAdminSupabase();
  if (!db) return { ok: false as const, error: 'Bạn cần đăng nhập bằng tài khoản admin.' };
  const parsed = parseInput(text);
  if (!parsed.ok) return { ok: false as const, error: parsed.errors.join(' · ') };
  try {
    await publishSnapshot(db, parsed.snapshot, text);
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : 'Lưu không thành công.' };
  }
  revalidatePath('/[locale]/dol-processing-times', 'layout');
  revalidatePath('/sitemap.xml');
  return { ok: true as const, permAsOf: parsed.snapshot.permAsOf };
}
```

- [ ] **Step 2: `page.tsx`** — server component, `export const revalidate = 0;`, reads `listSnapshots` with the cookie session client (copy `getBulletins` pattern from `admin/visa-bulletin/page.tsx`). Renders:
  - heading "Thời gian xử lý DOL", one line "Mở flag.dol.gov/processingtimes, Cmd+A, Cmd+C, dán vào ô dưới." with the link;
  - an amber notice when `needsReminder(today, latestPublished?.perm_as_of ?? null)` and today's day ≥ 9: "Đã qua ngày 9 mà chưa có số liệu tháng trước.";
  - `<ImportPanel />`;
  - table of snapshots: as-of PERM (`dateLabel(..,'vi')`), 30/90/180, PWD PERM OEWS month, status pill.

- [ ] **Step 3: `ImportPanel.tsx`** — client component modeled on `admin/visa-bulletin/ImportPanel.tsx` without the PDF and corrections parts: one `<textarea>` (font-mono, `spellCheck={false}`), "Xem trước" button → `previewDolTimes`; error list in a red `role="alert"` box ("Không đọc được, chưa lưu gì:"); on ok show: "Số liệu tới {dateLabel(permAsOf)}", PERM 30/90/180, PWD table (queue | OEWS | non-OEWS, `--` for null), PERM backlog rows, replaces warning in amber ("bản {đã đăng|nháp} cùng ngày sẽ bị thay"), changes list "Thay đổi so với {previousAsOf}: perm.d30 290 → 300 …" or "Chưa có bản trước để so sánh"; "Đăng" button → `publishDolTimes` → success message + `router.refresh()`.

- [ ] **Step 4: Admin nav** — in `src/app/[locale]/admin/layout.tsx` import `Timer` from `lucide-react` and append `{ key: "dol-processing-times", label: "DOL times", icon: Timer }` after the Visa Bulletin entry.

- [ ] **Step 5: Verify in the browser** — `preview_start` the website dev server (`.claude/launch.json`), sign in as admin is not possible offline (see memory "N400 visual verification recipe"); instead verify by: `pnpm --filter website exec tsc --noEmit`, `pnpm --filter website lint`, and after deploy the owner pastes the 10/31/2026 page (Task 11 gate). If a local admin session exists in the browser pane, paste the fixture text and screenshot the preview.

- [ ] **Step 6: Commit** — `feat(website): admin page to paste DOL processing times`.

---

### Task 8: Public page + estimator (slice D3)

**Files:**
- Create: `apps/website/src/lib/dol-times/public.ts`, `apps/website/src/lib/dol-times/copy.ts`, `apps/website/src/lib/dol-times/copy.test.ts`
- Create: `apps/website/src/app/[locale]/dol-processing-times/layout.tsx`, `page.tsx`
- Create: `apps/website/src/components/dol-times/DolTimesPage.tsx`, `DolEstimator.tsx`, `BacklogChart.tsx`, `TrendChart.tsx`, `CaseStatusGuide.tsx`

**Required skills for this task:** invoke `design-taste-frontend`, `impeccable`, `emil-design-eng` before writing components; match the Visa Bulletin page's look (read `src/components/visa-bulletin/BulletinPage.tsx` and `PriorityDateChecker.tsx` first and reuse their class recipes, not their components).

**Interfaces:**
- Consumes: everything from Tasks 2–5.
- Produces:

```ts
// public.ts (anon client, React cache)
export interface DolView { latest: DolSnapshot; history: DolSnapshot[] /* published, oldest first */; previous: DolSnapshot | null }
export const getDolView: () => Promise<DolView | null>;
// copy.ts
export const DOL_COPY: Record<Locale, DolCopy>;          // all page words, FAQ array, status labels
export function estimateSentence(e: Estimate, input: EstimateInput, locale: Locale): { label: string; range: string | null; why: string };
export function changeSentences(changes: DolChange[], locale: Locale): string[]; // max 3, only perm.d30 + pwd.PERM.oews
```

- [ ] **Step 1: Failing tests for `copy.ts`** (the only logic in this task)

```ts
import { describe, expect, it } from 'vitest';
import { changeSentences, estimateSentence } from './copy';

describe('estimateSentence', () => {
  it('expected PERM range in Vietnamese', () => {
    const r = estimateSentence({ kind: 'expected', from: '2026-12', to: '2027-03', future: false }, { step: 'perm', filed: '2026-03' }, 'vi');
    expect(r.range).toBe('tháng 12/2026 – tháng 3/2027');
    expect(r.label).toBe('Dự kiến');
  });
  it('future filing says "nếu nộp"', () => {
    const r = estimateSentence({ kind: 'expected', from: '2027-12', to: '2028-03', future: true }, { step: 'perm', filed: '2027-02' }, 'vi');
    expect(r.why).toMatch(/nếu nộp/i);
  });
  it('too_old points to plc.doleta.gov and has no range', () => {
    const r = estimateSentence({ kind: 'too_old' }, { step: 'perm', filed: '2022-01' }, 'vi');
    expect(r.range).toBeNull();
    expect(r.why).toMatch(/plc\.doleta\.gov/);
  });
  it('past_average mentions FLAG and Audit', () => {
    const r = estimateSentence({ kind: 'past_average', from: '2026-03', to: '2026-06' }, { step: 'perm', filed: '2025-06' }, 'vi');
    expect(r.why).toMatch(/FLAG/);
    expect(r.why).toMatch(/Audit/);
  });
  it('English mirror', () => {
    const r = estimateSentence({ kind: 'in_process', processing: '2026-08' }, { step: 'pwd', filed: '2026-07', queue: 'PERM', source: 'oews' }, 'en');
    expect(r.why).toMatch(/August 2026/);
  });
});

describe('changeSentences', () => {
  it('PERM faster + PWD moved', () => {
    expect(changeSentences([
      { key: 'perm.d30', from: 310, to: 300 },
      { key: 'pwd.PERM.oews', from: '2026-07', to: '2026-08' },
      { key: 'pwd.H-2B.oews', from: '2026-08', to: '2026-09' },
    ], 'vi')).toEqual([
      'PERM nhanh hơn 10 ngày so với tháng trước (trung bình 30 ngày: 310 → 300 ngày).',
      'PWD loại PERM tiến từ tháng 7/2026 sang tháng 8/2026.',
    ]);
  });
  it('nothing relevant -> empty', () => {
    expect(changeSentences([{ key: 'pwd.H-2B.oews', from: '2026-08', to: '2026-09' }], 'vi')).toEqual([]);
  });
});
```

- [ ] **Step 2: Run** — FAIL.

- [ ] **Step 3: Implement `copy.ts`**. Required content (write the words; keep VI plain, explain jargon; EN mirrors):
  - `estimateSentence` labels: `expected` "Dự kiến"/"Expected"; `in_window` "Đang trong khoảng thường có kết quả"/"Within the usual window"; `past_average` "Đã quá thời gian trung bình"/"Past the average"; `in_process` "Đang tới lượt"/"In process now"; `not_published` "DOL không công bố số này"/"Not published by DOL"; `too_old` "Hồ sơ hệ thống cũ"/"Old system case". `range` = `${monthLabel(from)} – ${monthLabel(to)}` or null. `why` per kind, e.g. past_average VI: "Theo số trung bình, hồ sơ nộp {tháng} thường đã có kết quả. Nếu chưa nhận được, hãy tra trạng thái trên FLAG — hồ sơ có thể đang bị Audit (DOL yêu cầu nộp thêm giấy tờ)."; too_old VI: "Hồ sơ PERM nộp trước 31/5/2023 nằm trong hệ thống cũ, tra ở plc.doleta.gov."; expected+future VI starts "Nếu nộp vào {tháng}, …"; every non-null range ends with the Global Constraints sentence.
  - `changeSentences` (exact templates, the tests pin them):
    - `perm.d30`, VI: `PERM ${to < from ? 'nhanh' : 'chậm'} hơn ${Math.abs(to - from)} ngày so với tháng trước (trung bình 30 ngày: ${from} → ${to} ngày).` EN: `PERM is ${n} days ${to < from ? 'faster' : 'slower'} than last month (30-day average: ${from} → ${to} days).`
    - `pwd.PERM.oews` (both non-null), VI: `PWD loại PERM ${to > from ? 'tiến từ' : 'lùi từ'} ${monthLabel(from,'vi')} sang ${monthLabel(to,'vi')}.` EN: `PWD for PERM moved ${to > from ? 'forward' : 'back'} from ${monthLabel(from,'en')} to ${monthLabel(to,'en')}.`
    - Every other key, and a null side, is ignored. Max 3 sentences.
  - `DOL_COPY[locale]`: title parts ("Thời gian xử lý PERM" / "Bộ Lao động Mỹ"), hero lines, estimator labels (tab PERM, tab "Mức lương quy định (PWD)", one-line explanation of each step, "Tháng nộp", queue select labels, wage source labels with "Đa số hồ sơ dùng OEWS", buttons "Xem kết quả", "Sao chép link kết quả", "Đã sao chép", "Nhắn tư vấn EB-3"), table headers, chart titles, case status guide text (§8.5 of spec: case number `G-100-12345-123456`, where to find it, up to 30 numbers, programs, statuses Certified / Certified-Expired / Denied / Withdrawn / In Process / Audit with one plain sentence each, "tên trạng thái trên trang DOL có thể khác", pre-5/31/2023 note), FAQ (5 Q&A from spec §8.6: PWD là gì, PERM là gì, thứ tự PWD → tuyển dụng → PERM → I-140 → Visa Bulletin, Audit là gì, vì sao chỉ là trung bình), disclaimer "MannaOS không phải hãng luật và không tư vấn pháp lý…", source line. **Do not copy DOL's prose beyond short table labels; do not name the EB-3 partner.**

- [ ] **Step 4: Run** copy tests PASS.

- [ ] **Step 5: `public.ts`**

```ts
// Read-only data for the public DOL times page. Anon key: RLS returns published rows only.
import { cache } from 'react';
import { createClient } from '@supabase/supabase-js';
import { fromRow, SNAPSHOT_COLUMNS, type SnapshotRow } from './store';
import type { DolSnapshot } from './types';

export interface DolView { latest: DolSnapshot; history: DolSnapshot[]; previous: DolSnapshot | null }

export const getDolView = cache(async (): Promise<DolView | null> => {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await db.from('dol_processing_snapshots').select(SNAPSHOT_COLUMNS)
    .eq('status', 'published').order('perm_as_of', { ascending: true });
  if (error) throw new Error(`dol_processing_snapshots read failed: ${error.message}`);
  const history = ((data ?? []) as SnapshotRow[]).map(fromRow);
  if (!history.length) return null;
  return { latest: history.at(-1)!, history, previous: history.at(-2) ?? null };
});
```

- [ ] **Step 6: Route files**
  - `layout.tsx`: same as `src/app/[locale]/visa-bulletin/layout.tsx` (JetBrains Mono variable `--font-jetbrains`).
  - `page.tsx`: same shape as `src/app/[locale]/visa-bulletin/page.tsx`: validate locale, `getDolView().catch(() => null)`, `notFound()` when null, `generateMetadata` → `dolMetadata(locale, view.latest)` (Task 9 creates it; in this task return `{ title: DOL_COPY[locale].metaTitle }` and Task 9 replaces it), render `<DolTimesPage locale view />`. No `revalidate` export (layout's 86400 applies).

- [ ] **Step 7: Components** (server unless noted)
  - `DolTimesPage.tsx`: sections in spec order §8.1 → §8.6: hero (two-tone title; big "khoảng {daysToMonths(min)}–{daysToMonths(max)} tháng"; line with the three averages in mono; "PWD đang xét hồ sơ nộp {monthLabel(PERM oews)}"; "Số liệu tới {dateLabel(permAsOf)} · Nguồn: U.S. Department of Labor (FLAG)" linking `https://flag.dol.gov/processingtimes`), `<DolEstimator>` with `id="uoc-tinh"`, PWD table (PERM row highlighted, `--` shown as "—" with title "DOL không công bố"), `<details>` "Xem lại / khiếu nại" with redeterminations + center director, `<BacklogChart rows={latest.pwdBacklog.PERM} />`, "Thay đổi tháng này" (only when `previous` and `changeSentences` non-empty), `<TrendChart history />` (only when `history.length >= 3`), `<CaseStatusGuide>`, FAQ (`<details>` list), disclaimer, CTA buttons (Messenger `https://m.me/mannaonesolution?ref=dol-times` with `trackGa('dol_cta_click')` via a tiny client button, and link to `/${locale}/services/immigration/eb3`). JSON-LD script from Task 9 (leave a slot).
  - `DolEstimator.tsx` (`'use client'`): props `{ locale, snapshot }`. State: step, filed (`<input type="month">`, default = current month), queue, source, result. Submit → `estimate(input, snapshot, new Date().toISOString().slice(0,10))` → render `estimateSentence`; write `toEstimateParams(input)` into the URL with `history.replaceState` (keep `#uoc-tinh`); `trackGa('dol_estimate', { step, queue, source, kind })` — **never send `filed`**. On mount read `parseEstimateParams(new URLSearchParams(location.search))` inside the same `/* eslint-disable react-hooks/set-state-in-effect -- one-time sync from the URL, which only exists in the browser */` block used by `PriorityDateChecker.tsx`; junk params → nothing happens. Copy-link button → `navigator.clipboard.writeText(location.href)` + `trackGa('dol_share', { step })`. Result area has `aria-live="polite"`. A "Tra cứu trên trang DOL ↗" link appears for `past_average` and `in_process`, tracked `dol_flag_click`.
  - `BacklogChart.tsx`: inline SVG bar chart, one bar per month, numbers in mono, `<title>` per bar "tháng 8/2026 · 14.925 hồ sơ" (VI uses `toLocaleString('vi-VN')`), `role="img"` + `aria-label` summary. No chart library.
  - `TrendChart.tsx`: inline SVG line chart of d30/d90/d180 over `history` (x = `permAsOf` month), three lines with a legend; renders nothing when fewer than 3 points.
  - `CaseStatusGuide.tsx`: section `id="tra-cuu"` with the guide text and the button `https://flag.dol.gov/case-status-search` (`target="_blank" rel="noopener"`, client wrapper tracks `dol_flag_click`), plus the plc.doleta.gov note.

- [ ] **Step 8: Verify visually** — never insert test rows into prod. The page 404s until the owner publishes the first snapshot (Task 11 Step 1), so visual checks run after that paste. Minimum before commit: `tsc`, `lint`, all `src/lib/dol-times` tests. When data exists: `preview_start`, open `/vi/dol-processing-times` and `/en/dol-processing-times`, screenshot at mobile (375) and desktop, run the estimator with `filed=2026-03` and confirm "tháng 12/2026 – tháng 3/2027", open `?step=pwd&filed=2026-10` and confirm "tháng 12/2026 – tháng 1/2027", open `?step=x` and confirm the empty form, check the console for CSP errors (expect none: no third-party calls). Compare hero numbers with flag.dol.gov in the browser pane.

- [ ] **Step 9: Commit** — `feat(website): public DOL processing times page + estimator`.

---

### Task 9: SEO, Tools menu, cross-links (slice D4)

**Files:**
- Create: `apps/website/src/lib/dol-times/seo.ts`, `apps/website/src/lib/dol-times/seo.test.ts`
- Modify: `apps/website/src/app/[locale]/dol-processing-times/page.tsx`, `apps/website/src/components/dol-times/DolTimesPage.tsx` (JSON-LD), `apps/website/src/components/layout/Navbar.tsx`, `apps/website/src/app/sitemap.ts`, `apps/website/src/app/sitemap.test.ts`, `apps/website/src/lib/seo/llms-txt.ts`, `apps/website/src/app/[locale]/services/immigration/eb3/page.tsx`
- Add asset: `apps/website/public/images/tools/dol-processing-times.webp` (owner's browser + path drawing; **blocker** if the owner has not sent a clean original — ship the menu card only when the image exists, per the Visa Bulletin rule "add a card only once its tool is live")

**Interfaces:**
- Produces: `dolMetadata(locale: Locale, s: DolSnapshot): Metadata`, `dolJsonLd(locale: Locale, s: DolSnapshot): object` (an `@graph` with `BreadcrumbList`, `WebApplication`, `FAQPage` from `DOL_COPY[locale].faq`, `Dataset` with `creator: { '@type': 'GovernmentOrganization', name: 'U.S. Department of Labor' }`, `dateModified: s.permAsOf`, `isBasedOn: 'https://flag.dol.gov/processingtimes'`, publisher `{ '@id': ORGANIZATION_ID }`).

- [ ] **Step 1: Failing test**

```ts
import { describe, expect, it } from 'vitest';
import { dolJsonLd, dolMetadata } from './seo';
import type { DolSnapshot } from './types';

const s: DolSnapshot = {
  pwdAsOf: '2026-10-31', permAsOf: '2026-10-31', permDays: { d30: 300, d90: 315, d180: 360 },
  pwdQueues: [{ queue: 'PERM', oews: '2026-08', nonOews: '2026-07' }],
  pwdReviews: { redeterminations: {}, centerDirector: {} }, pwdBacklog: { PERM: [] },
};

describe('DOL times SEO', () => {
  it('VI title and description carry the live numbers', () => {
    const m = dolMetadata('vi', s);
    expect(String(m.title)).toContain('PERM');
    expect(m.description).toContain('300–360 ngày');
    expect(m.description).toContain('tháng 8/2026');
    expect(m.alternates?.canonical).toBeDefined();
  });
  it('JSON-LD has a Dataset credited to the Department of Labor, no partner name', () => {
    const json = JSON.stringify(dolJsonLd('en', s));
    expect(json).toContain('"Dataset"');
    expect(json).toContain('U.S. Department of Labor');
    expect(json).toContain('"dateModified":"2026-10-31"');
  });
});
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement `seo.ts`** following `src/lib/visa-bulletin/seo.ts` (use `localeAlternates(locale, '/dol-processing-times')`, OG image `/images/tools/dol-processing-times.webp`). Title VI: `Thời gian xử lý PERM và PWD ${monthTitle} | MannaOS` where monthTitle is "tháng {M}/{YYYY}" of the month after `permAsOf` (data as of 10/31 is the December update); EN `PERM & PWD processing times, ${Month YYYY} | MannaOS`. Description VI: `PERM hiện mất khoảng ${min}–${max} ngày; PWD đang xét hồ sơ nộp ${monthLabel(PERM oews)}. Ước tính khi nào hồ sơ có kết quả và cách tra trạng thái trên FLAG.` Wire into `page.tsx` `generateMetadata` and render `<script type="application/ld+json">` in `DolTimesPage`. **Step 4: Run** PASS.

- [ ] **Step 5: Sitemap** — in `sitemap.ts` add, following the Visa Bulletin "DB outage leaves it out" pattern, a guarded `getDolView()` call; when it returns a view add `...urls("/dol-processing-times", 0.8, "monthly")`. Add to `sitemap.test.ts`: `vi.mock("@/lib/dol-times/public", () => ({ getDolView: () => getDolView() }))` with a `vi.fn`, one test "lists /vi and /en dol-processing-times when data exists" and one "omits it when getDolView throws or returns null".

- [ ] **Step 6: llms.txt** — `src/lib/seo/llms-txt.ts`: under `## Tools` add `- [DOL processing times](${en("/dol-processing-times")}): the U.S. Department of Labor's monthly PERM and prevailing wage processing times, with a filing-month estimator and how to check a case on FLAG.`; under `## Tiếng Việt` add `- [Thời gian xử lý PERM và PWD của Bộ Lao động Mỹ](${vi("/dol-processing-times")})`. Update its test if it snapshots the output.

- [ ] **Step 7: Navbar** — add a card to `toolLinks` after Visa Bulletin: `{ label: locale === "vi" ? "Thời gian xử lý DOL" : "DOL processing times", desc: locale === "vi" ? "PERM và PWD mất bao lâu?" : "How long PERM and PWD take", href: \`/${locale}/dol-processing-times\`, img: "/images/tools/dol-processing-times.webp" }`, and widen `toolsActive` to also match `/${locale}/dol-processing-times`. Check the mobile menu list renders it too (it maps the same array — confirm in Navbar).

- [ ] **Step 8: EB-3 page link** — in `src/app/[locale]/services/immigration/eb3/page.tsx`, in the 5-step process section next to the PERM step, add one sentence + link: VI "Xem thời gian DOL đang xử lý PWD và PERM tháng này" → `/${locale}/dol-processing-times`; EN mirror. Wording must not name the partner.

- [ ] **Step 9: Verify** — `tsc`, `lint`, full `pnpm vitest run`; dev server: open the Tools menu (keyboard + Esc), screenshot; `curl -s localhost:<port>/sitemap.xml | grep dol-processing-times`; `curl -s localhost:<port>/llms.txt | grep -i dol`.

- [ ] **Step 10: Commit** — `feat(website): DOL times in Tools menu, sitemap, llms.txt, EB-3 page`.

---

### Task 10: Blog cross-links + ROADMAP (slice D4, docs)

**Files:**
- Modify: `docs/content/blog/vi/eb3-cho-bao-lau.md`, `docs/content/blog/en/eb3-other-workers-wait-time.md`, `docs/ROADMAP.md`

- [ ] **Step 1: Blog** — in each post, in the paragraph about PERM time, add one sentence linking to `/vi/dol-processing-times` (EN: `/en/dol-processing-times`): VI "Số ngày DOL đang xử lý PERM được cập nhật mỗi tháng ở trang [Thời gian xử lý PERM và PWD](/vi/dol-processing-times)." Blog content is served from Supabase `blog_posts`, not only the file: update the DB row too (admin → Blog, or `execute_sql` `update blog_posts set content_vi = …` after reading the current value) and revalidate via `/api/admin/revalidate`. Confirm on the live URL.
- [ ] **Step 2: ROADMAP** — add under Track 2 after Phase 3G: `- [x] **Website Phase 3H — DOL processing times (PERM + PWD)** — …` (one paragraph: URL, admin paste, cron reminder days 9/12/15, no FLAG scraping, spec link). Add to 📌 Việc cần làm: "Mỗi tháng (sau email nhắc): dán số DOL vào `/vi/admin/dol-processing-times`" and "Gửi ảnh gốc thẻ Thời gian xử lý (nếu chưa)".
- [ ] **Step 3: Commit** — `docs: DOL times cross-links + ROADMAP Phase 3H`.

---

### Task 11: Owner gate + final review

- [ ] **Step 1:** Push the branch, deploy preview/prod per owner. Owner opens `/vi/admin/dol-processing-times`, pastes `flag.dol.gov/processingtimes`, Xem trước → Đăng. (This is spec D2's "xong khi".)
- [ ] **Step 2:** Check live `/vi/dol-processing-times` and `/en/...` numbers against flag.dol.gov in the browser pane; screenshot mobile + desktop.
- [ ] **Step 3:** Trigger the cron once manually with the secret (owner) or confirm in Vercel Cron logs on the 9th; expect `{ remind: false }` after the paste.
- [ ] **Step 4:** Owner: GSC request indexing for both URLs.
- [ ] **Step 5:** Whole-branch review (`requesting-code-review`), then `finishing-a-development-branch`.
