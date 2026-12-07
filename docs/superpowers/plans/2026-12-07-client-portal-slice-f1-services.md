# Client Portal Slice F1 — Services list and detail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clients with non-EB-3 services (LLC, website, business bank account) get a portal menu, a Services list and a detail page per service that shows each step's explanation, its done date and Manna's note.

**Architecture:** Migration 031 re-creates `portal_my_services()` with the 026 body plus three step keys (`description_en`, `description_vi`, `completed_at`). The website parser fills the new `PortalStep` fields (null for old payloads); `PortalShell` shows the menu for EB-3 *or* job clients; two new client pages (`/portal/services`, `/portal/services/[id]`) read jobs from the existing `PortalDataProvider` (no new fetch). Copy lives in a new `services-copy.ts`.

**Tech Stack:** Supabase Postgres (SQL migration, SECURITY DEFINER RPC), Next.js 16 App Router client pages, React, Tailwind, Vitest 2 + Testing Library (website), Jest (internal_app).

**Spec:** `docs/superpowers/specs/2026-12-07-client-portal-slice-f1-services-design.md`

## Global Constraints

- Monorepo isolation: Task 1 touches only `apps/internal_app/`; Tasks 2–7 only `apps/website/`; Task 8 only `docs/ROADMAP.md`.
- Migration file: `apps/internal_app/supabase/migrations/031_portal_job_details.sql`; first line `-- 031_portal_job_details.sql`; one transaction (`BEGIN;` … `COMMIT;`). Do NOT apply it to any database — the owner applies it after review.
- The 031 function body equals the 026 body except the step object, which gains exactly `description_en` (`s.description_en`), `description_vi` (`s.description_vi`), `completed_at` (`CASE WHEN s.status = 'done' THEN s.completed_at END`).
- Hardening re-stated: `REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon;` and `GRANT EXECUTE ON FUNCTION public.portal_my_services() TO authenticated;`. SECURITY DEFINER, `SET search_path = ''`, ownership `c.user_id = auth.uid()` unchanged.
- Never shown to the client: `jobs.fee`, `jobs.notes`, `jobs.description`, `jobs.deadline`, `job_steps.internal_note`, steps with `client_visible = false`. No percentages as numbers, no time estimates.
- Website tests run in Vitest whose default environment is node: every component/page test file starts with `// @vitest-environment jsdom`. No jest-dom: use `getAttribute`, `textContent`, `toBeTruthy`, `toBeNull`.
- A synchronous `setState` inside `useEffect` is a lint ERROR in website — this plan needs none.
- Nav label **Services / Dịch vụ**. EB-3 client menu order: Overview · Case Details · Family · Documents · Messages · Services (only with ≥1 job) · My profile. Job-only client: Overview · Services · My profile, no case picker. Neither: no menu.
- `copy.services` (the existing string "Your services" / "Hồ sơ của bạn") stays unchanged; new strings go under `PORTAL_COPY[locale].servicesPage`.
- Dates use `formatDay` (Texas time for timestamps). VI dates read `dd/mm/yyyy`.
- Git: atomic commits ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never stage `.claude/launch.json`, `handoff-tiktok-kenh-di-tru-2026-11-12.md`, `videos/`.
- Commands: website `cd apps/website && npx vitest run <file>` / `npx tsc --noEmit` / `npx eslint <files>`; internal_app `cd apps/internal_app && npx jest <file>`.

## Review Focus

- **Old payload (031 not yet applied, or a cached response):** steps without the three new keys must still parse and the detail page must render with no explanation and no "Done on" line — pinned in Task 2 (parser) and Task 7 (detail).
- **A typed or stale service id** (`/portal/services/xyz`, another client's job, a client with zero jobs): "This service was not found." with a link back, never a crash or a blank page — pinned in Task 7 (page test).
- **A finished job that still has an open client step:** no "Waiting on you" callout and no "Your step" tag, matching the to-dos rule (`clientTodos` ignores complete jobs) — pinned in Task 7.
- **Vietnamese page:** VI explanation shown (not EN), VI date `dd/mm/yyyy` — pinned in Task 7.
- **Menu active state on the detail page** (`/en/portal/services/j1`) marks Services as current, and an EB-3 client with jobs sees Services between Messages and My profile — pinned in Task 4.

---

### Task 1: Migration 031 exposes step explanation and done date

**Files:**
- Create: `apps/internal_app/supabase/migrations/031_portal_job_details.sql`
- Test: `apps/internal_app/__tests__/lib/eb3/migration-031.test.ts`

**Interfaces:**
- Consumes: the live function text in `apps/internal_app/supabase/migrations/026_eb3_portal_slice_a.sql` lines 160–270 (`CREATE OR REPLACE FUNCTION public.portal_my_services()` … `$$;`).
- Produces: each step object in `portal_my_services()->'jobs'->n->'steps'` has keys `id, position, title_en, title_vi, owner, status, client_note, description_en, description_vi, completed_at`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/internal_app/__tests__/lib/eb3/migration-031.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(__dirname, '../../../supabase/migrations')
const sql031 = readFileSync(join(dir, '031_portal_job_details.sql'), 'utf8')
const sql026 = readFileSync(join(dir, '026_eb3_portal_slice_a.sql'), 'utf8')

function fnBody(sql: string, name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

const OLD_STEP = "                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note)\n"
const NEW_STEP =
  "                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note,\n" +
  "                          'description_en', s.description_en, 'description_vi', s.description_vi,\n" +
  "                          'completed_at', CASE WHEN s.status = 'done' THEN s.completed_at END)\n"

describe('migration 031 portal job details', () => {
  it('is one transaction', () => {
    expect(sql031.trimStart().startsWith('-- 031_portal_job_details.sql')).toBe(true)
    expect(sql031).toContain('BEGIN;')
    expect(sql031.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('changes only the step object of the 026 function', () => {
    const body026 = fnBody(sql026, 'portal_my_services')
    expect(body026).toContain(OLD_STEP)
    expect(fnBody(sql031, 'portal_my_services')).toBe(body026.replace(OLD_STEP, NEW_STEP))
  })

  it('keeps the function hardened', () => {
    expect(sql031).toContain("CREATE OR REPLACE FUNCTION public.portal_my_services()\nRETURNS jsonb\nLANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$")
    expect(sql031).toContain('REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon;')
    expect(sql031).toContain('GRANT EXECUTE ON FUNCTION public.portal_my_services() TO authenticated;')
    expect(fnBody(sql031, 'portal_my_services')).toContain('c.user_id = auth.uid()')
    expect(fnBody(sql031, 'portal_my_services')).toContain('WHERE s.job_id = j.id AND s.client_visible')
  })

  it('never exposes staff-only job or step fields', () => {
    const body = fnBody(sql031, 'portal_my_services')
    expect(body).not.toMatch(/\bfee\b/)
    expect(body).not.toMatch(/\bnotes\b/)
    expect(body).not.toContain('internal_note')
    expect(body).not.toContain('deadline')
    expect(body).not.toContain('j.description')
  })

  it('adds no tables, policies or table grants', () => {
    expect(sql031).not.toContain('CREATE TABLE')
    expect(sql031).not.toContain('CREATE POLICY')
    expect(sql031).not.toMatch(/GRANT [A-Z, ]+ ON TABLE/)
    expect(sql031).not.toContain('ALTER TABLE')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/migration-031.test.ts`
Expected: FAIL with `ENOENT` (031 file does not exist).

- [ ] **Step 3: Create the migration**

Build the file so the function text is a byte-exact copy of 026 except the step object (do not retype the long function by hand):

```bash
cd apps/internal_app/supabase/migrations
{
  printf '%s\n' '-- 031_portal_job_details.sql' \
    '-- Client portal slice F1: each job step now carries its explanation (copied from the' \
    '-- template) and, for done steps only, the time staff marked it done. Body otherwise' \
    '-- identical to 026. Fees, job notes/description/deadline and internal notes stay out.' \
    'BEGIN;' ''
  sed -n '160,270p' 026_eb3_portal_slice_a.sql
  printf '%s\n' 'REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon;' \
    'GRANT EXECUTE ON FUNCTION public.portal_my_services() TO authenticated;' '' 'COMMIT;'
} > 031_portal_job_details.sql
sed -n '1,8p;270,276p' 031_portal_job_details.sql
```

Check the `sed -n` output: line 7 must be `CREATE OR REPLACE FUNCTION public.portal_my_services()` and the copied block must end with `$$;` right before the REVOKE line. If not, the 026 line numbers moved — find them with `grep -n 'portal_my_services\|^\$\$;' 026_eb3_portal_slice_a.sql` and redo with the right range.

Then edit `031_portal_job_details.sql`, replacing this one line:

```sql
                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note)
```

with these three lines:

```sql
                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note,
                          'description_en', s.description_en, 'description_vi', s.description_vi,
                          'completed_at', CASE WHEN s.status = 'done' THEN s.completed_at END)
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/internal_app && npx jest __tests__/lib/eb3/migration-031.test.ts`
Expected: PASS (5 tests). Then `npx jest __tests__/lib/eb3` — all migration tests still pass.

- [ ] **Step 5: Commit**

```bash
git add apps/internal_app/supabase/migrations/031_portal_job_details.sql apps/internal_app/__tests__/lib/eb3/migration-031.test.ts
git commit -m "feat(db): 031 portal_my_services exposes job step explanation and done date

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Website step fields and parser

**Files:**
- Modify: `apps/website/src/lib/portal/types.ts` (`PortalStep` ~line 40; `parsePortalData` ~line 148)
- Modify (fixtures only, add the three null keys): `apps/website/src/lib/portal/model.test.ts:5-7`, `apps/website/src/components/portal/PortalView.test.tsx:16-17`, `apps/website/src/components/portal/overview/OtherServices.test.tsx:21`
- Test: `apps/website/src/lib/portal/types.test.ts` (append)

**Interfaces:**
- Produces:
  ```ts
  export interface PortalStep {
    id: string; position: number; title_en: string; title_vi: string;
    owner: StepOwner; status: StepStatus; client_note: string | null;
    description_en: string | null; description_vi: string | null; completed_at: string | null;
  }
  ```
  `parsePortalData(raw)` returns jobs whose steps always have the three keys (string or null).

- [ ] **Step 1: Write the failing test** — append to `apps/website/src/lib/portal/types.test.ts` (keep its existing imports; add `parsePortalData` to the import from `./types` if it is not already imported):

```ts
describe('parsePortalData job steps', () => {
  const rawStep = { id: 's1', position: 1, title_en: 'File LLC', title_vi: 'Nộp LLC', owner: 'manna', status: 'done', client_note: null };
  const rawJob = (steps: unknown[]) => ({
    jobs: [{ id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC', title_vi: 'LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps }],
  });

  it('reads the explanation and the done date of a step', () => {
    const data = parsePortalData(rawJob([{ ...rawStep, description_en: 'We file with Texas.', description_vi: 'Chúng tôi nộp cho Texas.', completed_at: '2026-12-03T15:00:00Z' }]));
    expect(data.jobs[0].steps[0]).toMatchObject({ description_en: 'We file with Texas.', description_vi: 'Chúng tôi nộp cho Texas.', completed_at: '2026-12-03T15:00:00Z' });
  });

  it('fills null when an old payload has no such keys', () => {
    const step = parsePortalData(rawJob([rawStep])).jobs[0].steps[0];
    expect(step.description_en).toBeNull();
    expect(step.description_vi).toBeNull();
    expect(step.completed_at).toBeNull();
    expect(step.title_en).toBe('File LLC');
  });

  it('drops non-string values and tolerates a job without steps', () => {
    const step = parsePortalData(rawJob([{ ...rawStep, description_en: 42, description_vi: '', completed_at: {} }])).jobs[0].steps[0];
    expect([step.description_en, step.description_vi, step.completed_at]).toEqual([null, null, null]);
    const noSteps = parsePortalData({ jobs: [{ id: 'j2', status: 'open' }] }).jobs[0];
    expect(noSteps.steps).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/website && npx vitest run src/lib/portal/types.test.ts`
Expected: FAIL — `description_en` is `undefined`, not null; `noSteps.steps` is `undefined`.

- [ ] **Step 3: Implement**

In `types.ts`, extend `PortalStep` as in Interfaces. Add above `parsePortalData`:

```ts
/** A job from the RPC: step keys added in 031 are null when the payload predates it. */
function normalizeJob(raw: unknown): PortalJob {
  const r = record(raw);
  return {
    ...(r as unknown as PortalJob),
    steps: list<unknown>(r.steps).map((s) => {
      const x = record(s);
      return {
        ...(x as unknown as PortalStep),
        description_en: text(x.description_en),
        description_vi: text(x.description_vi),
        completed_at: text(x.completed_at),
      };
    }),
  };
}
```

and in `parsePortalData` change `jobs: list(r.jobs),` to `jobs: list<unknown>(r.jobs).map(normalizeJob),`.

Then add `description_en: null, description_vi: null, completed_at: null` to the step literals in the three test fixtures listed under Files (in `model.test.ts` add them inside the `step` factory default object before `...o`; in `PortalView.test.tsx` to both `s1` and `s2`; in `OtherServices.test.tsx` to `s1`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/website && npx vitest run src/lib/portal src/components/portal && npx tsc --noEmit`
Expected: all PASS, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/types.ts apps/website/src/lib/portal/types.test.ts apps/website/src/lib/portal/model.test.ts apps/website/src/components/portal/PortalView.test.tsx apps/website/src/components/portal/overview/OtherServices.test.tsx
git commit -m "feat(portal): job steps carry explanation and done date

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Services copy

**Files:**
- Create: `apps/website/src/lib/portal/services-copy.ts`
- Modify: `apps/website/src/lib/portal/copy.ts` (imports ~line 6, `PortalCopy` ~line 51, the two `Omit<…>` at lines 54 and 115, `PORTAL_COPY` lines 176–178)
- Test: `apps/website/src/lib/portal/services-copy.test.ts`

**Interfaces:**
- Produces: `PORTAL_COPY[locale].servicesPage: ServicesPageCopy`:
  ```ts
  export interface ServicesPageCopy {
    nav: string; title: string; empty: string; viewDetails: string; back: string; notFound: string;
    stepsHeading: string; noSteps: string; yourStep: string; noteFromManna: string;
    waitingOnYou: (step: string) => string; doneOn: (date: string) => string;
  }
  ```

- [ ] **Step 1: Write the failing test**

```ts
// apps/website/src/lib/portal/services-copy.test.ts
import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { SERVICES_PAGE_COPY } from './services-copy';

describe('SERVICES_PAGE_COPY', () => {
  it('is wired into PORTAL_COPY for both locales', () => {
    expect(PORTAL_COPY.en.servicesPage).toBe(SERVICES_PAGE_COPY.en);
    expect(PORTAL_COPY.vi.servicesPage).toBe(SERVICES_PAGE_COPY.vi);
  });

  it('has the same keys in both locales', () => {
    expect(Object.keys(SERVICES_PAGE_COPY.vi).sort()).toEqual(Object.keys(SERVICES_PAGE_COPY.en).sort());
  });

  it('uses the agreed labels and keeps the old services heading', () => {
    expect(SERVICES_PAGE_COPY.en.nav).toBe('Services');
    expect(SERVICES_PAGE_COPY.vi.nav).toBe('Dịch vụ');
    expect(SERVICES_PAGE_COPY.en.empty).toBe('You have no other services with Manna yet.');
    expect(SERVICES_PAGE_COPY.en.notFound).toBe('This service was not found.');
    expect(SERVICES_PAGE_COPY.en.viewDetails).toBe('View details');
    expect(SERVICES_PAGE_COPY.vi.viewDetails).toBe('Xem chi tiết');
    expect(PORTAL_COPY.en.services).toBe('Your services');
  });

  it('formats the callout and the done date', () => {
    expect(SERVICES_PAGE_COPY.en.waitingOnYou('Send passport')).toBe('Waiting on you: Send passport');
    expect(SERVICES_PAGE_COPY.vi.waitingOnYou('Gửi passport')).toBe('Đang chờ bạn: Gửi passport');
    expect(SERVICES_PAGE_COPY.en.doneOn('Dec 3, 2026')).toBe('Done on Dec 3, 2026');
    expect(SERVICES_PAGE_COPY.vi.doneOn('03/12/2026')).toBe('Xong ngày 03/12/2026');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/website && npx vitest run src/lib/portal/services-copy.test.ts`
Expected: FAIL — cannot resolve `./services-copy`.

- [ ] **Step 3: Implement**

```ts
// apps/website/src/lib/portal/services-copy.ts
export interface ServicesPageCopy {
  nav: string;
  title: string;
  empty: string;
  viewDetails: string;
  back: string;
  notFound: string;
  stepsHeading: string;
  noSteps: string;
  yourStep: string;
  noteFromManna: string;
  waitingOnYou: (step: string) => string;
  doneOn: (date: string) => string;
}

export const SERVICES_PAGE_COPY: Record<'vi' | 'en', ServicesPageCopy> = {
  vi: {
    nav: 'Dịch vụ',
    title: 'Dịch vụ',
    empty: 'Bạn chưa có dịch vụ nào khác với Manna.',
    viewDetails: 'Xem chi tiết',
    back: '← Quay lại Dịch vụ',
    notFound: 'Không tìm thấy dịch vụ này.',
    stepsHeading: 'Các bước',
    noSteps: 'Manna chưa thêm bước nào.',
    yourStep: 'Việc của bạn',
    noteFromManna: 'Ghi chú từ Manna',
    waitingOnYou: (step) => `Đang chờ bạn: ${step}`,
    doneOn: (date) => `Xong ngày ${date}`,
  },
  en: {
    nav: 'Services',
    title: 'Services',
    empty: 'You have no other services with Manna yet.',
    viewDetails: 'View details',
    back: '← Back to Services',
    notFound: 'This service was not found.',
    stepsHeading: 'Steps',
    noSteps: 'Manna has not added any steps yet.',
    yourStep: 'Your step',
    noteFromManna: 'Note from Manna',
    waitingOnYou: (step) => `Waiting on you: ${step}`,
    doneOn: (date) => `Done on ${date}`,
  },
};
```

In `copy.ts`:
- add `import { SERVICES_PAGE_COPY, type ServicesPageCopy } from './services-copy';` after the profile-copy import;
- add `servicesPage: ServicesPageCopy;` after `profile: ProfileCopy;` in `PortalCopy`;
- change both `Omit<PortalCopy, 'eb3Portal' | 'documents' | 'family' | 'messages' | 'profile'>` to `Omit<PortalCopy, 'eb3Portal' | 'documents' | 'family' | 'messages' | 'profile' | 'servicesPage'>`;
- append `, servicesPage: SERVICES_PAGE_COPY.vi` / `, servicesPage: SERVICES_PAGE_COPY.en` inside the two `PORTAL_COPY` entries.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/website && npx vitest run src/lib/portal && npx tsc --noEmit`
Expected: PASS, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/services-copy.ts apps/website/src/lib/portal/services-copy.test.ts apps/website/src/lib/portal/copy.ts
git commit -m "feat(portal): services page copy (EN + VI)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Menu for job clients

**Files:**
- Modify: `apps/website/src/lib/portal/model.ts` (add `hasPortalMenu`)
- Modify: `apps/website/src/components/portal/PortalShell.tsx`
- Test: `apps/website/src/lib/portal/model.test.ts` (append), `apps/website/src/components/portal/PortalShell.test.tsx` (append)

**Interfaces:**
- Consumes: `PORTAL_COPY[locale].servicesPage.nav` (Task 3).
- Produces: `export function hasPortalMenu(data: Pick<PortalData, 'eb3' | 'jobs'>): boolean` in `model.ts` — true when the client has an EB-3 case or at least one job. Task 5 uses it.

- [ ] **Step 1: Write the failing tests**

Append to `model.test.ts` (add `hasPortalMenu` to its `./model` import and `eb3Case` from `./test-fixtures`):

```ts
describe('hasPortalMenu', () => {
  it('is true for an EB-3 case or any job, false otherwise', () => {
    expect(hasPortalMenu({ eb3: [], jobs: [] })).toBe(false);
    expect(hasPortalMenu({ eb3: [], jobs: [job({})] })).toBe(true);
    expect(hasPortalMenu({ eb3: [eb3Case()], jobs: [] })).toBe(true);
  });
});
```

Append inside `describe('PortalShell', …)` in `PortalShell.test.tsx` (add `type PortalJob` to the `@/lib/portal/types` import):

```tsx
  const job = (id: string): PortalJob => ({ id, service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [] });
  const withJobs = (ids: string[], jobIds: string[]): PortalContextValue => {
    const c = context(ids);
    if (c.state.status !== 'ready') throw new Error('ready expected');
    return { ...c, state: { ...c.state, data: { ...c.state.data, jobs: jobIds.map(job) } } };
  };

  it('gives a client with jobs and no EB-3 case Overview, Services and My profile only', () => {
    ctx = withJobs([], ['j1']);
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Overview', 'Services', 'My profile']);
    expect(screen.getByRole('link', { name: 'Services' }).getAttribute('href')).toBe('/en/portal/services');
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('puts Services between Messages and My profile for an EB-3 client with jobs', () => {
    ctx = withJobs(['e1'], ['j1']);
    render(<PortalShell><p>page</p></PortalShell>);
    const links = screen.getAllByRole('link').map((a) => a.textContent ?? '');
    expect(links.indexOf('Services')).toBe(links.findIndex((t) => t.startsWith('Messages')) + 1);
    expect(links[links.length - 1]).toBe('My profile');
  });

  it('has no Services item for an EB-3 client without jobs', () => {
    ctx = context(['e1']);
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.queryByRole('link', { name: 'Services' })).toBeNull();
  });

  it('marks Services current on a service detail page', () => {
    path = '/en/portal/services/j1';
    ctx = withJobs([], ['j1']);
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.getByRole('link', { name: 'Services' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBeNull();
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/website && npx vitest run src/lib/portal/model.test.ts src/components/portal/PortalShell.test.tsx`
Expected: FAIL — `hasPortalMenu` is not exported; the job-only client gets no navigation.

- [ ] **Step 3: Implement**

In `model.ts` (add `PortalData` to its type import from `./types`):

```ts
/** The portal menu shows for EB-3 clients and for clients with at least one other service. */
export function hasPortalMenu(data: Pick<PortalData, 'eb3' | 'jobs'>): boolean {
  return data.eb3.length > 0 || data.jobs.length > 0;
}
```

In `PortalShell.tsx`: import `hasPortalMenu` from `@/lib/portal/model`; update the doc comment to "Sidebar (desktop) / scrolling tabs (mobile) for EB-3 clients and clients with other services. Anyone else gets the bare page."; replace the early return and the `items` array with:

```tsx
  if (state.status !== 'ready' || !hasPortalMenu(state.data)) return <>{children}</>;

  const base = `/${locale}/portal`;
  const unreadTotal = Object.values(unread).reduce((a, b) => a + b, 0);
  const hasEb3 = eb3List.length > 0;
  const hasJobs = state.data.jobs.length > 0;
  const items: { href: string; label: string; active: boolean; badge?: number }[] = [
    { href: base, label: text.navOverview, active: pathname === base },
    ...(hasEb3
      ? [
          { href: `${base}/case`, label: text.navCase, active: pathname.startsWith(`${base}/case`) },
          { href: `${base}/family`, label: copy.family.nav, active: pathname.startsWith(`${base}/family`) },
          { href: `${base}/documents`, label: copy.documents.nav, active: pathname.startsWith(`${base}/documents`) },
          { href: `${base}/messages`, label: copy.messages.nav, active: pathname.startsWith(`${base}/messages`), badge: unreadTotal },
        ]
      : []),
    ...(hasJobs ? [{ href: `${base}/services`, label: copy.servicesPage.nav, active: pathname.startsWith(`${base}/services`) }] : []),
    { href: `${base}/profile`, label: copy.profile.nav, active: pathname.startsWith(`${base}/profile`) },
  ];
```

The case picker condition `eb3List.length > 1` stays as is (a job-only client has 0).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/website && npx vitest run src/lib/portal/model.test.ts src/components/portal && npx tsc --noEmit`
Expected: PASS (old shell tests unchanged and green), tsc clean.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/lib/portal/model.ts apps/website/src/lib/portal/model.test.ts apps/website/src/components/portal/PortalShell.tsx apps/website/src/components/portal/PortalShell.test.tsx
git commit -m "feat(portal): menu with Services for clients who have other services

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: "View details" on job cards, profile link only without a menu

**Files:**
- Modify: `apps/website/src/components/portal/JobCard.tsx`
- Modify: `apps/website/src/components/portal/PortalView.tsx`
- Modify: `apps/website/src/app/[locale]/portal/(main)/page.tsx`
- Test: `apps/website/src/components/portal/JobCard.test.tsx` (create), `apps/website/src/components/portal/PortalView.test.tsx` (append), `apps/website/src/components/portal/overview/OtherServices.test.tsx` (append), `apps/website/src/app/[locale]/portal/(main)/page.test.tsx` (append)

**Interfaces:**
- Consumes: `copy.servicesPage.viewDetails` (Task 3), `hasPortalMenu` (Task 4).
- Produces: `PortalView` gains optional prop `hasMenu?: boolean` (default `false`). `JobCard` always renders a link to `/${locale}/portal/services/${record.id}`.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/website/src/components/portal/JobCard.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { JobCard } from './JobCard';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalJob } from '@/lib/portal/types';

afterEach(cleanup);

const job: PortalJob = { id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [] };

describe('JobCard', () => {
  it('links to the service detail page in the page language', () => {
    render(<JobCard record={job} copy={PORTAL_COPY.en} locale="en" />);
    expect(screen.getByRole('link', { name: 'View details' }).getAttribute('href')).toBe('/en/portal/services/j1');
    cleanup();
    render(<JobCard record={job} copy={PORTAL_COPY.vi} locale="vi" />);
    expect(screen.getByRole('link', { name: 'Xem chi tiết' }).getAttribute('href')).toBe('/vi/portal/services/j1');
  });
});
```

Append to `PortalView.test.tsx` inside its `describe`:

```tsx
  it('links each job card to its detail page', () => {
    view();
    expect(screen.getByRole('link', { name: 'View details' }).getAttribute('href')).toBe('/en/portal/services/j1');
  });

  it('shows the My profile link only when there is no menu', () => {
    view();
    expect(screen.getByRole('link', { name: 'My profile' }).getAttribute('href')).toBe('/en/portal/profile');
    cleanup();
    view({ hasMenu: true });
    expect(screen.queryByRole('link', { name: 'My profile' })).toBeNull();
  });
```

Append to `OtherServices.test.tsx` inside its `describe`:

```tsx
  it('links an EB-3 client\'s other job to its detail page', () => {
    view({ jobs: [job()] });
    const services = screen.getByRole('region', { name: 'Your services' });
    expect(within(services).getByRole('link', { name: 'View details' }).getAttribute('href')).toBe('/en/portal/services/j1');
  });
```

Append to `page.test.tsx` (new `describe` at the end of the file; add `type PortalJob` to the `@/lib/portal/types` import):

```tsx
describe('PortalPage for a client without an EB-3 case', () => {
  const job: PortalJob = { id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [] };
  const ctxWith = (jobs: PortalJob[]): PortalContextValue => ({ ...eb3Context(null), state: { status: 'ready', data: { ...EMPTY_PORTAL, jobs }, notice: null }, eb3List: [], selected: null });

  it('drops the My profile link when the menu has it (client with a job)', () => {
    ctx = ctxWith([job]);
    render(<PortalPage />);
    expect(screen.getByText('LLC formation')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'My profile' })).toBeNull();
  });

  it('keeps the My profile link for a client with no menu', () => {
    ctx = ctxWith([]);
    render(<PortalPage />);
    expect(screen.getByRole('link', { name: 'My profile' })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/website && npx vitest run src/components/portal/JobCard.test.tsx src/components/portal/PortalView.test.tsx src/components/portal/overview/OtherServices.test.tsx "src/app/[locale]/portal/(main)/page.test.tsx"`
Expected: FAIL — no "View details" link; `hasMenu` is not a prop; the profile link still shows for the job client.

- [ ] **Step 3: Implement**

`JobCard.tsx`: add `import Link from 'next/link';` and, as the last child of `<article>` after the `</ol>`:

```tsx
      <Link href={`/${locale}/portal/services/${record.id}`} className="mt-3 inline-block text-sm font-semibold text-primary">
        {copy.servicesPage.viewDetails}
      </Link>
```

`PortalView.tsx`: change the signature to

```tsx
export function PortalView({ data, locale, calendlyUrl, notice, error, onRetry, hasMenu = false }: {
  data: PortalData; locale: PortalLocale; calendlyUrl: string; notice: 'ambiguous' | null; error: boolean; onRetry: () => void; hasMenu?: boolean;
}) {
```

change the outer wrapper to `<div className={hasMenu ? '' : 'mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16'}>` (inside the menu the shell already pads the page), and render the profile link only without a menu:

```tsx
      {!hasMenu && <Link href={`/${locale}/portal/profile`} className="mt-2 inline-block text-sm font-semibold text-primary">{copy.profile.nav}</Link>}
```

`page.tsx`: import `hasPortalMenu` from `@/lib/portal/model`; change the stale comment `// EB-3 clients get the new Overview; everyone else keeps today's page until slice F.` to `// EB-3 clients get the Overview; everyone else gets the one-page view (inside the menu when they have jobs).`; pass to `<PortalView … />` the extra prop

```tsx
      hasMenu={state.status === "ready" && hasPortalMenu(state.data)}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/website && npx vitest run src/components/portal "src/app/[locale]/portal" && npx tsc --noEmit`
Expected: PASS, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/JobCard.tsx apps/website/src/components/portal/JobCard.test.tsx apps/website/src/components/portal/PortalView.tsx apps/website/src/components/portal/PortalView.test.tsx apps/website/src/components/portal/overview/OtherServices.test.tsx "apps/website/src/app/[locale]/portal/(main)/page.tsx" "apps/website/src/app/[locale]/portal/(main)/page.test.tsx"
git commit -m "feat(portal): job cards link to their detail page; profile link only without a menu

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Services list page

**Files:**
- Create: `apps/website/src/components/portal/services/ServicesList.tsx`
- Create: `apps/website/src/app/[locale]/portal/(main)/services/page.tsx`
- Test: `apps/website/src/components/portal/services/ServicesList.test.tsx`, `apps/website/src/app/[locale]/portal/(main)/services/page.test.tsx`

**Interfaces:**
- Consumes: `JobCard` (with the link, Task 5), `isJobDone` (`model.ts`), `copy.servicesPage` (Task 3), `copy.completed`, `copy.loadError`, `copy.retry`, `usePortalData()` → `{ state, retry }` where `state` is `{status:'loading'} | {status:'error'} | {status:'ready', data, notice}`.
- Produces: `export function ServicesList({ jobs, copy, locale }: { jobs: PortalJob[]; copy: PortalCopy; locale: PortalLocale })`.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/website/src/components/portal/services/ServicesList.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ServicesList } from './ServicesList';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalJob } from '@/lib/portal/types';

afterEach(cleanup);

const job = (over: Partial<PortalJob>): PortalJob => ({ id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [], ...over });

describe('ServicesList', () => {
  it('lists active services first and folds completed ones away', () => {
    const { container } = render(
      <ServicesList jobs={[job({ id: 'done1', title_en: 'Bank account', status: 'complete' }), job({ id: 'a1', title_en: 'LLC formation' })]} copy={PORTAL_COPY.en} locale="en" />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Services' })).toBeTruthy();
    const details = container.querySelector('details');
    expect(details?.querySelector('summary')?.textContent).toBe('Completed');
    expect(details?.textContent).toContain('Bank account');
    expect(details?.textContent).not.toContain('LLC formation');
    const links = screen.getAllByRole('link', { name: 'View details' }).map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/en/portal/services/a1', '/en/portal/services/done1']);
  });

  it('has no Completed section when nothing is finished', () => {
    const { container } = render(<ServicesList jobs={[job({})]} copy={PORTAL_COPY.en} locale="en" />);
    expect(container.querySelector('details')).toBeNull();
  });

  it('says so when the client has no other services', () => {
    render(<ServicesList jobs={[]} copy={PORTAL_COPY.vi} locale="vi" />);
    expect(screen.getByText('Bạn chưa có dịch vụ nào khác với Manna.')).toBeTruthy();
  });
});
```

```tsx
// apps/website/src/app/[locale]/portal/(main)/services/page.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ServicesPage from './page';
import type { PortalContextValue } from '@/components/portal/PortalDataProvider';
import { EMPTY_PORTAL } from '@/lib/portal/types';

let ctx: PortalContextValue;
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }) }));

afterEach(cleanup);

const base = (state: PortalContextValue['state'], retry = () => {}): PortalContextValue => ({ state, retry, eb3List: [], selected: null, selectCase: () => {}, documents: { status: 'idle' }, selectedDocuments: null, reloadDocuments: () => {}, family: { status: 'idle' }, selectedFamily: null, reloadFamily: () => {}, unread: {}, reloadUnread: () => {}, profile: { status: 'loading' }, reloadProfile: () => {} });

describe('ServicesPage', () => {
  it('shows the load error with a working retry', () => {
    const retry = vi.fn();
    ctx = base({ status: 'error' }, retry);
    render(<ServicesPage />);
    expect(screen.getByRole('alert').textContent).toContain("We couldn't load your file.");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('shows the list once ready', () => {
    ctx = base({ status: 'ready', data: EMPTY_PORTAL, notice: null });
    render(<ServicesPage />);
    expect(screen.getByText('You have no other services with Manna yet.')).toBeTruthy();
  });

  it('shows no list while loading', () => {
    ctx = base({ status: 'loading' });
    render(<ServicesPage />);
    expect(screen.queryByRole('heading', { name: 'Services' })).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/website && npx vitest run src/components/portal/services "src/app/[locale]/portal/(main)/services"`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement**

```tsx
// apps/website/src/components/portal/services/ServicesList.tsx
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { isJobDone } from '@/lib/portal/model';
import type { PortalJob } from '@/lib/portal/types';
import { JobCard } from '../JobCard';

/** Every non-EB-3 service of the client: active first, finished ones folded away. */
export function ServicesList({ jobs, copy, locale }: { jobs: PortalJob[]; copy: PortalCopy; locale: PortalLocale }) {
  const text = copy.servicesPage;
  const active = jobs.filter((j) => !isJobDone(j));
  const finished = jobs.filter((j) => isJobDone(j));
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-charcoal">{text.title}</h1>
      {jobs.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">{text.empty}</p>
      ) : (
        <div className="space-y-4">
          {active.map((j) => <JobCard key={j.id} record={j} copy={copy} locale={locale} />)}
          {finished.length > 0 && (
            <details className="rounded-2xl border border-border bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold text-charcoal">{copy.completed}</summary>
              <div className="mt-3 space-y-4">{finished.map((j) => <JobCard key={j.id} record={j} copy={copy} locale={locale} />)}</div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
```

```tsx
// apps/website/src/app/[locale]/portal/(main)/services/page.tsx
"use client";

import { useParams } from "next/navigation";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { ServicesList } from "@/components/portal/services/ServicesList";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

export default function ServicesPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry } = usePortalData();

  if (state.status === "loading") return <PortalSpinner />;
  if (state.status === "error") {
    return (
      <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
        {copy.loadError}{" "}
        <button type="button" onClick={retry} className="font-semibold underline">{copy.retry}</button>
      </div>
    );
  }
  return <ServicesList jobs={state.data.jobs} copy={copy} locale={locale} />;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/website && npx vitest run src/components/portal/services "src/app/[locale]/portal/(main)/services" && npx tsc --noEmit && npx eslint src/components/portal/services "src/app/[locale]/portal/(main)/services"`
Expected: PASS, tsc clean, eslint 0 problems.

- [ ] **Step 5: Commit**

```bash
git add apps/website/src/components/portal/services "apps/website/src/app/[locale]/portal/(main)/services/page.tsx" "apps/website/src/app/[locale]/portal/(main)/services/page.test.tsx"
git commit -m "feat(portal): Services list page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Service detail page

**Files:**
- Create: `apps/website/src/components/portal/services/ServiceDetail.tsx`
- Create: `apps/website/src/app/[locale]/portal/(main)/services/[id]/page.tsx`
- Test: `apps/website/src/components/portal/services/ServiceDetail.test.tsx`, `apps/website/src/app/[locale]/portal/(main)/services/[id]/page.test.tsx`

**Interfaces:**
- Consumes: `PortalStep.description_en/description_vi/completed_at` (Task 2), `copy.servicesPage` (Task 3), `jobTitle` (`components/portal/PortalTodos.tsx`), `clientTodos`, `jobProgress`, `formatDay` (`lib/portal/model.ts`), `copy.jobStatus`, `copy.stepStatus`, `copy.progress`.
- Produces: `export function ServiceDetail({ job, copy, locale }: { job: PortalJob; copy: PortalCopy; locale: PortalLocale })`.

Rules (from the spec, restated):
- Steps in `position` order, numbered 1..n by their place in the list (hidden steps never arrive, so numbers have no gaps).
- Explanation in the page language only (`description_vi` on `/vi`, `description_en` on `/en`); missing → nothing.
- "Done on <date>" only when `completed_at` is set (`formatDay`).
- A step is "yours" when `clientTodos([job])` returns it (client-owned, `todo | in_progress | waiting_client`, job not complete). Yours → highlighted with a "Your step" tag; the first yours step drives the "Waiting on you: <title>" callout.
- Progress: `jobProgress` done/total with the bar and `copy.progress` text; hidden when the job has no steps.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/website/src/components/portal/services/ServiceDetail.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { ServiceDetail } from './ServiceDetail';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalJob, PortalStep } from '@/lib/portal/types';

afterEach(cleanup);

const step = (over: Partial<PortalStep>): PortalStep => ({
  id: 's', position: 1, title_en: 'Step', title_vi: 'Bước', owner: 'manna', status: 'todo', client_note: null,
  description_en: null, description_vi: null, completed_at: null, ...over,
});
const job = (over: Partial<PortalJob> = {}): PortalJob => ({
  id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC',
  status: 'in_progress', updated_at: '2026-12-01T00:00:00Z',
  steps: [
    step({ id: 's2', position: 2, title_en: 'Send passport', title_vi: 'Gửi passport', owner: 'client', status: 'waiting_client', client_note: 'Scan both pages', description_en: 'We need a clear copy.', description_vi: 'Cần bản rõ nét.' }),
    step({ id: 's1', position: 1, title_en: 'File with Texas', title_vi: 'Nộp cho Texas', status: 'done', completed_at: '2026-12-03T15:00:00Z', description_en: 'We file the certificate.', description_vi: 'Chúng tôi nộp giấy chứng nhận.' }),
    step({ id: 's3', position: 3, title_en: 'Get EIN', title_vi: 'Lấy EIN' }),
  ],
  ...over,
});
const items = () => within(screen.getByRole('list')).getAllByRole('listitem');

describe('ServiceDetail', () => {
  it('shows the title, status, progress and steps in order', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" />);
    expect(screen.getByRole('heading', { level: 1, name: 'LLC formation' })).toBeTruthy();
    expect(screen.getByText('In progress')).toBeTruthy();
    expect(screen.getByText('1/3 steps')).toBeTruthy();
    expect(items().map((li) => li.textContent?.charAt(0))).toEqual(['1', '2', '3']);
    expect(within(items()[0]).getByText('File with Texas')).toBeTruthy();
    expect(within(items()[1]).getByText('Send passport')).toBeTruthy();
    expect(within(items()[2]).getByText('Get EIN')).toBeTruthy();
  });

  it('shows the explanation, the done date and the note from Manna', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" />);
    expect(within(items()[0]).getByText('We file the certificate.')).toBeTruthy();
    expect(within(items()[0]).getByText('Done on Dec 3, 2026')).toBeTruthy();
    expect(within(items()[1]).queryByText(/Done on/)).toBeNull();
    expect(within(items()[1]).getByText('Note from Manna')).toBeTruthy();
    expect(within(items()[1]).getByText('Scan both pages')).toBeTruthy();
    expect(within(items()[2]).queryByText('Note from Manna')).toBeNull();
  });

  it('calls out and tags the step waiting on the client', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" />);
    expect(screen.getByText('Waiting on you: Send passport')).toBeTruthy();
    expect(within(items()[1]).getByText('Your step')).toBeTruthy();
    expect(within(items()[0]).queryByText('Your step')).toBeNull();
    expect(within(items()[2]).queryByText('Your step')).toBeNull();
  });

  it('has no callout once the service is complete', () => {
    render(<ServiceDetail job={job({ status: 'complete' })} copy={PORTAL_COPY.en} locale="en" />);
    expect(screen.queryByText(/Waiting on you:/)).toBeNull();
    expect(screen.queryByText('Your step')).toBeNull();
  });

  it('reads in Vietnamese with Vietnamese explanations and dates', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.vi} locale="vi" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Thành lập LLC' })).toBeTruthy();
    expect(within(items()[0]).getByText('Chúng tôi nộp giấy chứng nhận.')).toBeTruthy();
    expect(within(items()[0]).queryByText('We file the certificate.')).toBeNull();
    expect(within(items()[0]).getByText('Xong ngày 03/12/2026')).toBeTruthy();
    expect(screen.getByText('Đang chờ bạn: Gửi passport')).toBeTruthy();
  });

  it('renders an old payload without explanations or dates', () => {
    const old = job({ steps: [step({ id: 's1', title_en: 'File with Texas', status: 'done' })] });
    render(<ServiceDetail job={old} copy={PORTAL_COPY.en} locale="en" />);
    expect(within(items()[0]).getByText('File with Texas')).toBeTruthy();
    expect(screen.queryByText(/Done on/)).toBeNull();
  });

  it('says so when the service has no steps yet', () => {
    render(<ServiceDetail job={job({ steps: [] })} copy={PORTAL_COPY.en} locale="en" />);
    expect(screen.getByText('Manna has not added any steps yet.')).toBeTruthy();
    expect(screen.queryByText(/^\d+\/\d+ steps$/)).toBeNull();
  });

  it('links back to the services list', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" />);
    expect(screen.getByRole('link', { name: '← Back to Services' }).getAttribute('href')).toBe('/en/portal/services');
  });
});
```

```tsx
// apps/website/src/app/[locale]/portal/(main)/services/[id]/page.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ServiceDetailPage from './page';
import type { PortalContextValue } from '@/components/portal/PortalDataProvider';
import { EMPTY_PORTAL, type PortalJob } from '@/lib/portal/types';

let ctx: PortalContextValue;
let id = 'j1';
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en', id }) }));

afterEach(() => {
  cleanup();
  id = 'j1';
});

const job: PortalJob = { id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [] };
const ready = (jobs: PortalJob[]): PortalContextValue => ({ state: { status: 'ready', data: { ...EMPTY_PORTAL, jobs }, notice: null }, retry: () => {}, eb3List: [], selected: null, selectCase: () => {}, documents: { status: 'idle' }, selectedDocuments: null, reloadDocuments: () => {}, family: { status: 'idle' }, selectedFamily: null, reloadFamily: () => {}, unread: {}, reloadUnread: () => {}, profile: { status: 'loading' }, reloadProfile: () => {} });

describe('ServiceDetailPage', () => {
  it('shows the service with that id', () => {
    ctx = ready([job]);
    render(<ServiceDetailPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'LLC formation' })).toBeTruthy();
  });

  it('says not found for an unknown id, with a way back', () => {
    id = 'not-mine';
    ctx = ready([job]);
    render(<ServiceDetailPage />);
    expect(screen.getByText('This service was not found.')).toBeTruthy();
    expect(screen.getByRole('link', { name: '← Back to Services' }).getAttribute('href')).toBe('/en/portal/services');
  });

  it('says not found for a client with no services', () => {
    ctx = ready([]);
    render(<ServiceDetailPage />);
    expect(screen.getByText('This service was not found.')).toBeTruthy();
  });

  it('shows the load error with retry', () => {
    ctx = { ...ready([]), state: { status: 'error' } };
    render(<ServiceDetailPage />);
    expect(screen.getByRole('alert').textContent).toContain("We couldn't load your file.");
    expect(screen.queryByText('This service was not found.')).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/website && npx vitest run src/components/portal/services/ServiceDetail.test.tsx "src/app/[locale]/portal/(main)/services/[id]"`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement**

```tsx
// apps/website/src/components/portal/services/ServiceDetail.tsx
import Link from 'next/link';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { clientTodos, formatDay, jobProgress } from '@/lib/portal/model';
import type { PortalJob, PortalStep } from '@/lib/portal/types';
import { jobTitle } from '../PortalTodos';

/** One service: progress, what waits on the client, and every visible step with Manna's explanation. */
export function ServiceDetail({ job, copy, locale }: { job: PortalJob; copy: PortalCopy; locale: PortalLocale }) {
  const text = copy.servicesPage;
  const steps = [...job.steps].sort((a, b) => a.position - b.position);
  const { done, total } = jobProgress(steps);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const mine = new Set(clientTodos([job]).map((t) => t.step.id));
  const waiting = steps.find((s) => mine.has(s.id));
  const title = (s: PortalStep) => (locale === 'vi' ? s.title_vi : s.title_en);

  return (
    <div className="space-y-6">
      <Link href={`/${locale}/portal/services`} className="inline-block text-sm font-semibold text-primary">{text.back}</Link>
      <header className="rounded-2xl border border-border bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold text-charcoal">{jobTitle(job, copy, locale)}</h1>
          <span className="shrink-0 rounded-full bg-teal-light px-2.5 py-0.5 text-xs font-medium text-primary">{copy.jobStatus[job.status]}</span>
        </div>
        {total > 0 && (
          <div className="mt-3">
            <div className="h-2 rounded-full bg-muted" aria-hidden><div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
            <p className="mt-1 text-xs text-muted-foreground">{copy.progress(done, total)}</p>
          </div>
        )}
      </header>
      {waiting && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900">{text.waitingOnYou(title(waiting))}</p>
      )}
      <section aria-label={text.stepsHeading} className="rounded-2xl border border-border bg-white p-5">
        <h2 className="text-lg font-semibold text-charcoal">{text.stepsHeading}</h2>
        {steps.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{text.noSteps}</p>
        ) : (
          <ol className="mt-4 space-y-3">
            {steps.map((s, i) => {
              const description = locale === 'vi' ? s.description_vi : s.description_en;
              const doneOn = formatDay(s.completed_at, locale);
              const yours = mine.has(s.id);
              return (
                <li key={s.id} className={`flex gap-3 rounded-xl p-3 ${yours ? 'border border-amber-200 bg-amber-50' : ''}`}>
                  <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-charcoal">{i + 1}</span>
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-charcoal">{title(s)}</span>
                      <span className="text-xs text-muted-foreground">{copy.stepStatus[s.status]}</span>
                      {yours && <span className="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-900">{text.yourStep}</span>}
                    </p>
                    {description && <p className="text-sm text-muted-foreground">{description}</p>}
                    {doneOn && <p className="text-xs text-muted-foreground">{text.doneOn(doneOn)}</p>}
                    {s.client_note && (
                      <div className="rounded-lg bg-teal-light p-3 text-sm text-charcoal">
                        <p className="text-xs font-semibold text-primary">{text.noteFromManna}</p>
                        <p className="whitespace-pre-line">{s.client_note}</p>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
```

```tsx
// apps/website/src/app/[locale]/portal/(main)/services/[id]/page.tsx
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { ServiceDetail } from "@/components/portal/services/ServiceDetail";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

export default function ServiceDetailPage() {
  const params = useParams<{ locale: string; id: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry } = usePortalData();

  if (state.status === "loading") return <PortalSpinner />;
  if (state.status === "error") {
    return (
      <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
        {copy.loadError}{" "}
        <button type="button" onClick={retry} className="font-semibold underline">{copy.retry}</button>
      </div>
    );
  }

  const job = state.data.jobs.find((j) => j.id === params.id);
  if (!job) {
    return (
      <div className="space-y-3">
        <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">{copy.servicesPage.notFound}</p>
        <Link href={`/${locale}/portal/services`} className="inline-block text-sm font-semibold text-primary">{copy.servicesPage.back}</Link>
      </div>
    );
  }
  return <ServiceDetail job={job} copy={copy} locale={locale} />;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/website && npx vitest run src/components/portal/services "src/app/[locale]/portal/(main)/services" && npx tsc --noEmit && npx eslint src/components/portal/services "src/app/[locale]/portal/(main)/services"`
Expected: PASS, tsc clean, eslint 0 problems. If the `1/3 steps` assertion fails because of how the numbers render, fix the component, not the test: the progress text must read exactly `1/3 steps` for this fixture (one `done` step of three).

- [ ] **Step 5: Run the whole website suite**

Run: `cd apps/website && npx vitest run && npx tsc --noEmit && npx eslint src/components/portal src/lib/portal "src/app/[locale]/portal"`
Expected: all PASS (≥ 215 files), tsc clean, eslint 0.

- [ ] **Step 6: Commit**

```bash
git add apps/website/src/components/portal/services/ServiceDetail.tsx apps/website/src/components/portal/services/ServiceDetail.test.tsx "apps/website/src/app/[locale]/portal/(main)/services/[id]"
git commit -m "feat(portal): service detail page with explanations, done dates and what waits on the client

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: ROADMAP owner checklist

**Files:**
- Modify: `docs/ROADMAP.md` (insert one line right after the line that starts with `- [ ] **Portal EB-3 lát E (Thông tin của tôi):**`, line ~27)

- [ ] **Step 1: Insert the line**

```markdown
- [ ] **Portal lát F1 (Dịch vụ khác — LLC, website, tài khoản ngân hàng):** (1) áp migration 031 `031_portal_job_details.sql` (SQL editor) + kiểm cấu trúc + ma trận vai trò (bước ẩn không lộ, chỉ bước xong có ngày xong, không lộ phí/ghi chú job) + kiểm không còn dữ liệu thử; (2) merge + push; (3) chủ thử: tạo job LLC cho khách thử trong internal app, đánh xong 1 bước có ghi chú cho khách, đặt 1 bước của khách sang "Waiting on client" → portal có menu **Dịch vụ**, trang chi tiết hiện giải thích bước, ngày xong và ghi chú. Spec `specs/2026-12-07-client-portal-slice-f1-services-design.md`, plan `plans/2026-12-07-client-portal-slice-f1-services.md`. Sau F1: F2 tin nhắn theo dịch vụ, F3 giấy tờ theo dịch vụ.
```

- [ ] **Step 2: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs(roadmap): portal slice F1 owner checklist

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
