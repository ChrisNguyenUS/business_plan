# Internal App Part 3c: Inline Edit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Edit case Status, EB-3 Stage, client Phone/Email/A-Number, EB-3 Employer/Priority date and case Receipt # straight in the list tables: click, type, Enter.

**Architecture:** A pure field-rule module (`lib/inline/fields.ts`) normalizes and checks each value in both browser and server. Whitelisted server actions (`actions/inline.ts`) write one field and count rows so an RLS refusal is reported; status/stage reuse 3b's bulk actions with one id. Client cells (`InlineText`, `InlineSelect`, `ReceiptCell`) save optimistically and revert with a warning on refusal; small per-field wrappers in `components/inline/cells.tsx` let server pages pass only data.

**Tech Stack:** Next.js 16.4.5 App Router, React 19, Tailwind 4, Radix (`radix-ui`: DropdownMenu, Popover), Lucide, Supabase, Jest 29 (jsdom) + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-internal-app-inline-edit-design.md`

## Global Constraints

- All commands run from `apps/internal_app`. Gates are run separately, never chained with `&&`: `pnpm exec tsc --noEmit`, `pnpm exec jest`, `pnpm exec eslint`, `pnpm exec next build`.
- ESLint must stay at the 81-problem baseline: no new `any`, no unused imports, no setState inside an effect.
- No database migration. No new dependency. Never run `shadcn init`.
- UI copy is English.
- `'use server'` files export only async functions; field rules and types live in `src/lib/inline/`.
- Blank means "clear" (null) for every text field.
- Leads and Jobs stay read-only.
- Before editing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` (AGENTS.md).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `claude/internal-app-inline-edit` in the root checkout.

## Review Focus

1. Enter followed by the input unmounting (or Esc) must not save twice or save after cancel: the `open` ref guards `commit`. Pinned in Task 3 ("Esc cancels without saving", "saves once on Enter").
2. A value that normalizes to what is stored (A-Number "123456789" when "A123456789" is stored) sends nothing. Pinned in Task 3.
3. A receipt number for a form of another case must update nothing: the update filters on both `id` and `case_id`. Pinned in Task 2.
4. After a successful save the server re-renders the page; the cell must show the new value, not a stale one — wrappers key `InlineText`/`InlineSelect` by the server value so a new value remounts the cell. Checked in the Task 6 browser pass.
5. A server refusal must revert the cell and say why (screen readers too: `role="alert"` text "Not saved: …"). Pinned in Task 3.

---

### Task 1: Field rules

**Files:**
- Create: `src/lib/inline/fields.ts`
- Test: `__tests__/lib/inline/fields.test.ts`

**Interfaces:**
- Consumes: `parseDeadline(raw: string): Result<string | null>` (`@/lib/jobs/validation`); `isValidReceiptNumber(value: string): boolean` (`@/lib/utils`); `Result<T>` (`@/lib/jobs/types`).
- Produces: `CLIENT_FIELDS`, `ClientField`, `EB3_FIELDS`, `Eb3Field`, `InlineField = ClientField | Eb3Field | 'receipt_number'`, `FIELD_LABELS: Record<InlineField, string>`, `isClientField(v: unknown): v is ClientField`, `isEb3Field(v: unknown): v is Eb3Field`, `parseField(field: InlineField, raw: string): Result<string | null>`.

- [ ] **Step 1: Write the failing test**

`__tests__/lib/inline/fields.test.ts`:

```ts
import { isClientField, isEb3Field, parseField } from '@/lib/inline/fields'

const ok = (value: string | null) => ({ ok: true, value })
const no = (error: string) => ({ ok: false, error })

it('treats blank as clear for every field', () => {
  for (const field of ['phone', 'email', 'a_number', 'employer_name', 'priority_date', 'receipt_number'] as const) {
    expect(parseField(field, '   ')).toEqual(ok(null))
  }
})

it('checks phone numbers', () => {
  expect(parseField('phone', ' +1 (832) 555-0101 ')).toEqual(ok('+1 (832) 555-0101'))
  expect(parseField('phone', '832.555.0101')).toEqual(ok('832.555.0101'))
  expect(parseField('phone', 'call me')).toEqual(no('Phone can only have digits, spaces and + ( ) - .'))
  expect(parseField('phone', '555-01')).toEqual(no('Phone needs at least 7 digits.'))
  expect(parseField('phone', '1'.repeat(31))).toEqual(no('Phone is too long (at most 30 characters).'))
})

it('checks and lower-cases email', () => {
  expect(parseField('email', ' An.Nguyen@Example.COM ')).toEqual(ok('an.nguyen@example.com'))
  expect(parseField('email', 'an@example')).toEqual(no('Email looks invalid.'))
  expect(parseField('email', `${'a'.repeat(250)}@x.com`)).toEqual(no('Email looks invalid.'))
})

it('normalizes the A-Number and adds a missing A', () => {
  expect(parseField('a_number', '123456789')).toEqual(ok('A123456789'))
  expect(parseField('a_number', 'a-123-456-78')).toEqual(ok('A12345678'))
  expect(parseField('a_number', 'A# 123 456 789')).toEqual(ok('A123456789'))
  expect(parseField('a_number', '123')).toEqual(no('A-Number must look like A123456789 (A and 8–9 digits).'))
  expect(parseField('a_number', 'B123456789')).toEqual(no('A-Number must look like A123456789 (A and 8–9 digits).'))
})

it('checks employer length', () => {
  expect(parseField('employer_name', '  Golden Farms LLC ')).toEqual(ok('Golden Farms LLC'))
  expect(parseField('employer_name', 'x'.repeat(121))).toEqual(no('Employer is too long (at most 120 characters).'))
})

it('checks the priority date', () => {
  expect(parseField('priority_date', '2026-01-31')).toEqual(ok('2026-01-31'))
  expect(parseField('priority_date', '2026-02-30')).toEqual(no('Priority date must be a real date (YYYY-MM-DD).'))
})

it('normalizes receipt numbers', () => {
  expect(parseField('receipt_number', ' ioe 0912345678 ')).toEqual(ok('IOE0912345678'))
  expect(parseField('receipt_number', 'IOE123')).toEqual(no('Receipt # must look like IOE0912345678 (3 letters, 10 digits).'))
})

it('knows which fields each table allows', () => {
  expect(isClientField('phone')).toBe(true)
  expect(isClientField('ssn')).toBe(false)
  expect(isEb3Field('priority_date')).toBe(true)
  expect(isEb3Field('fee_total')).toBe(false)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/lib/inline`
Expected: FAIL — "Cannot find module '@/lib/inline/fields'".

- [ ] **Step 3: Write the implementation**

`src/lib/inline/fields.ts`:

```ts
import { parseDeadline } from '@/lib/jobs/validation'
import { isValidReceiptNumber } from '@/lib/utils'
import type { Result } from '@/lib/jobs/types'

// Rules for the cells staff edit straight in the list tables. Pure: the
// browser runs them for an instant message, the server runs them for real.
// Blank always means "clear" (null).

export const CLIENT_FIELDS = ['phone', 'email', 'a_number'] as const
export type ClientField = (typeof CLIENT_FIELDS)[number]
export const EB3_FIELDS = ['employer_name', 'priority_date'] as const
export type Eb3Field = (typeof EB3_FIELDS)[number]
export type InlineField = ClientField | Eb3Field | 'receipt_number'

export const FIELD_LABELS: Record<InlineField, string> = {
  phone: 'Phone',
  email: 'Email',
  a_number: 'A-Number',
  employer_name: 'Employer',
  priority_date: 'Priority date',
  receipt_number: 'Receipt #',
}

export function isClientField(value: unknown): value is ClientField {
  return typeof value === 'string' && (CLIENT_FIELDS as readonly string[]).includes(value)
}

export function isEb3Field(value: unknown): value is Eb3Field {
  return typeof value === 'string' && (EB3_FIELDS as readonly string[]).includes(value)
}

// Same loose pattern as lib/jobs/notify.ts (not imported: that module is server-side).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const fail = (error: string): Result<string | null> => ({ ok: false, error })
const ok = (value: string | null): Result<string | null> => ({ ok: true, value })

export function parseField(field: InlineField, raw: string): Result<string | null> {
  const text = raw.trim()
  if (text === '') return ok(null)
  switch (field) {
    case 'phone': {
      if (text.length > 30) return fail('Phone is too long (at most 30 characters).')
      if (!/^[\d\s+().-]+$/.test(text)) return fail('Phone can only have digits, spaces and + ( ) - .')
      if (text.replace(/\D/g, '').length < 7) return fail('Phone needs at least 7 digits.')
      return ok(text)
    }
    case 'email': {
      const email = text.toLowerCase()
      if (email.length > 254 || !EMAIL_RE.test(email)) return fail('Email looks invalid.')
      return ok(email)
    }
    case 'a_number': {
      const compact = text.toUpperCase().replace(/[\s#-]/g, '')
      const value = /^\d/.test(compact) ? `A${compact}` : compact
      if (!/^A\d{8,9}$/.test(value)) return fail('A-Number must look like A123456789 (A and 8–9 digits).')
      return ok(value)
    }
    case 'employer_name':
      return text.length > 120 ? fail('Employer is too long (at most 120 characters).') : ok(text)
    case 'priority_date': {
      const parsed = parseDeadline(text)
      return parsed.ok ? parsed : fail('Priority date must be a real date (YYYY-MM-DD).')
    }
    case 'receipt_number': {
      const value = text.replace(/\s+/g, '').toUpperCase()
      if (!isValidReceiptNumber(value)) return fail('Receipt # must look like IOE0912345678 (3 letters, 10 digits).')
      return ok(value)
    }
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/lib/inline`
Expected: PASS — 8 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/inline __tests__/lib/inline
git commit -m "feat(internal_app): field rules for inline table edits

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Inline server actions

**Files:**
- Create: `src/actions/inline.ts`
- Test: `__tests__/actions/inline.test.ts`

**Interfaces:**
- Consumes: `parseField`, `isClientField`, `isEb3Field` (Task 1); `bulkSetCaseStatus(ids, status)`, `bulkSetEb3Stage(ids, stage)` (`@/actions/bulk`, 3b); `updateFields(db, id, patch)` (`@/lib/eb3/eb3-db`); `isUuid` (`@/lib/jobs/validation`).
- Produces (all `Promise<Result<{ value: string | null }>>`):
  - `saveClientField(id: unknown, field: unknown, value: unknown)`
  - `saveEb3Field(id: unknown, field: unknown, value: unknown)`
  - `saveReceiptNumber(caseId: unknown, formId: unknown, value: unknown)`
  - `saveCaseStatus(id: unknown, status: unknown)`
  - `saveEb3Stage(id: unknown, stage: unknown)`

- [ ] **Step 1: Write the failing test**

`__tests__/actions/inline.test.ts`:

```ts
import { saveCaseStatus, saveClientField, saveEb3Field, saveEb3Stage, saveReceiptNumber } from '@/actions/inline'
import { bulkSetCaseStatus, bulkSetEb3Stage } from '@/actions/bulk'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { fakeSupabase, has, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/actions/bulk', () => ({ bulkSetCaseStatus: jest.fn(), bulkSetEb3Stage: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'
const F = '22222222-2222-4222-8222-222222222222'

function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}

beforeEach(() => jest.clearAllMocks())

it('refuses unknown ids and fields before touching the database', async () => {
  expect(await saveClientField('x', 'phone', '8325550101')).toEqual({ ok: false, error: 'Unknown client.' })
  expect(await saveClientField(A, 'ssn', '123')).toEqual({ ok: false, error: 'Unknown field.' })
  expect(await saveEb3Field(A, 'fee_total', '1')).toEqual({ ok: false, error: 'Unknown field.' })
  expect(await saveEb3Field('x', 'employer_name', 'Acme')).toEqual({ ok: false, error: 'Unknown EB-3 case.' })
  expect(await saveReceiptNumber(A, 'nope', 'IOE0912345678')).toEqual({ ok: false, error: 'Unknown form.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('refuses a bad value before touching the database', async () => {
  expect(await saveClientField(A, 'a_number', '123')).toEqual({
    ok: false,
    error: 'A-Number must look like A123456789 (A and 8–9 digits).',
  })
  expect(createClient).not.toHaveBeenCalled()
})

it('saves the normalized client value and refreshes the client pages', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await saveClientField(A, 'a_number', '123456789')).toEqual({ ok: true, value: { value: 'A123456789' } })
  expect(fake.ops[0].table).toBe('clients')
  expect(fake.ops[0].payload).toEqual({ a_number: 'A123456789' })
  expect(has(fake.ops[0], 'eq', 'id', A)).toBe(true)
  expect(revalidatePath).toHaveBeenCalledWith('/clients')
  expect(revalidatePath).toHaveBeenCalledWith(`/clients/${A}`)
})

it('clears a client value when the cell is blank', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await saveClientField(A, 'email', '')).toEqual({ ok: true, value: { value: null } })
  expect(fake.ops[0].payload).toEqual({ email: null })
})

it('reports a refused update (zero rows) and refreshes nothing', async () => {
  useDb(() => ({ data: [] }))
  expect(await saveClientField(A, 'phone', '8325550101')).toEqual({
    ok: false,
    error: 'Client not found or not editable.',
  })
  expect(revalidatePath).not.toHaveBeenCalled()
})

it('updates a receipt only on a form of that case', async () => {
  const fake = useDb(() => ({ data: [{ id: F }] }))
  expect(await saveReceiptNumber(A, F, 'ioe 0912345678')).toEqual({ ok: true, value: { value: 'IOE0912345678' } })
  expect(fake.ops[0].table).toBe('case_forms')
  expect(fake.ops[0].payload).toEqual({ receipt_number: 'IOE0912345678' })
  expect(has(fake.ops[0], 'eq', 'id', F)).toBe(true)
  expect(has(fake.ops[0], 'eq', 'case_id', A)).toBe(true)
  expect(revalidatePath).toHaveBeenCalledWith(`/cases/${A}`)
})

it('says so when the form is not on that case', async () => {
  useDb(() => ({ data: [] }))
  expect(await saveReceiptNumber(A, F, 'IOE0912345678')).toEqual({
    ok: false,
    error: 'Form not found or not editable.',
  })
})

it('saves an EB-3 field through the EB-3 data layer', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await saveEb3Field(A, 'priority_date', '2026-01-31')).toEqual({ ok: true, value: { value: '2026-01-31' } })
  expect(fake.ops[0].table).toBe('eb3_cases')
  expect(fake.ops[0].payload).toEqual({ priority_date: '2026-01-31' })
  expect(revalidatePath).toHaveBeenCalledWith('/eb3')
  expect(revalidatePath).toHaveBeenCalledWith(`/eb3/${A}`)
})

it('changes status and stage through the bulk actions, turning a skip into an error', async () => {
  ;(bulkSetCaseStatus as jest.Mock).mockResolvedValue({ ok: true, value: { done: [A], skipped: [] } })
  expect(await saveCaseStatus(A, 'approved')).toEqual({ ok: true, value: { value: 'approved' } })
  expect(bulkSetCaseStatus).toHaveBeenCalledWith([A], 'approved')

  ;(bulkSetEb3Stage as jest.Mock).mockResolvedValue({
    ok: true,
    value: { done: [], skipped: [{ id: A, reason: 'NVC is not a stage on this case\'s path.' }] },
  })
  expect(await saveEb3Stage(A, 'nvc')).toEqual({ ok: false, error: 'NVC is not a stage on this case\'s path.' })

  ;(bulkSetEb3Stage as jest.Mock).mockResolvedValue({ ok: false, error: 'Unknown stage.' })
  expect(await saveEb3Stage(A, 'moon')).toEqual({ ok: false, error: 'Unknown stage.' })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/actions/inline.test.ts`
Expected: FAIL — "Cannot find module '@/actions/inline'".

- [ ] **Step 3: Write the implementation**

`src/actions/inline.ts`:

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { updateFields } from '@/lib/eb3/eb3-db'
import { isClientField, isEb3Field, parseField } from '@/lib/inline/fields'
import { bulkSetCaseStatus, bulkSetEb3Stage } from '@/actions/bulk'
import type { BulkOutcome } from '@/lib/bulk/run'

// One field per call, from a fixed list, checked with the same rules the cell
// runs in the browser. RLS decides who may write; a refused update comes back
// as zero rows, which is reported instead of claimed as saved.

type Saved = Result<{ value: string | null }>

const text = (value: unknown) => (typeof value === 'string' ? value : '')

export async function saveClientField(id: unknown, field: unknown, value: unknown): Promise<Saved> {
  if (!isUuid(id)) return { ok: false, error: 'Unknown client.' }
  if (!isClientField(field)) return { ok: false, error: 'Unknown field.' }
  const parsed = parseField(field, text(value))
  if (!parsed.ok) return parsed

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('clients')
    .update({ [field]: parsed.value })
    .eq('id', id)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'Client not found or not editable.' }
  revalidatePath('/clients')
  revalidatePath(`/clients/${id}`)
  return { ok: true, value: { value: parsed.value } }
}

export async function saveEb3Field(id: unknown, field: unknown, value: unknown): Promise<Saved> {
  if (!isUuid(id)) return { ok: false, error: 'Unknown EB-3 case.' }
  if (!isEb3Field(field)) return { ok: false, error: 'Unknown field.' }
  const parsed = parseField(field, text(value))
  if (!parsed.ok) return parsed

  const result = await updateFields(await createClient(), id, { [field]: parsed.value })
  if (!result.ok) return result
  revalidatePath('/eb3')
  revalidatePath(`/eb3/${id}`)
  return { ok: true, value: { value: parsed.value } }
}

export async function saveReceiptNumber(caseId: unknown, formId: unknown, value: unknown): Promise<Saved> {
  if (!isUuid(caseId)) return { ok: false, error: 'Unknown case.' }
  if (!isUuid(formId)) return { ok: false, error: 'Unknown form.' }
  const parsed = parseField('receipt_number', text(value))
  if (!parsed.ok) return parsed

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('case_forms')
    .update({ receipt_number: parsed.value })
    .eq('id', formId)
    .eq('case_id', caseId)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'Form not found or not editable.' }
  revalidatePath('/cases')
  revalidatePath(`/cases/${caseId}`)
  return { ok: true, value: { value: parsed.value } }
}

/** One row through the bulk action: same checks, same revalidation. */
function single(result: Result<BulkOutcome>, value: string): Saved {
  if (!result.ok) return result
  const skip = result.value.skipped[0]
  if (skip) return { ok: false, error: skip.reason }
  return { ok: true, value: { value } }
}

export async function saveCaseStatus(id: unknown, status: unknown): Promise<Saved> {
  return single(await bulkSetCaseStatus([id], status), String(status))
}

export async function saveEb3Stage(id: unknown, stage: unknown): Promise<Saved> {
  return single(await bulkSetEb3Stage([id], stage), String(stage))
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec jest __tests__/actions/inline.test.ts`
Expected: PASS — 9 tests.

- [ ] **Step 5: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/actions/inline.ts __tests__/actions/inline.test.ts
git commit -m "feat(internal_app): whitelisted actions for inline table edits

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Editable cells (text and select)

**Files:**
- Create: `src/components/inline/save-warning.tsx`, `src/components/inline/InlineText.tsx`, `src/components/inline/InlineSelect.tsx`
- Test: `__tests__/components/inline/inline-text.test.tsx`, `__tests__/components/inline/inline-select.test.tsx`

**Interfaces:**
- Consumes: `parseField` (Task 1, in tests); `DropdownMenu*` (`@/components/ui/dropdown-menu`); `Result` (`@/lib/jobs/types`).
- Produces:
  - `SaveWarning({ reason: string })`
  - `InlineText({ label: string; value: string | null; type?: 'text' | 'date'; validate: (raw: string) => Result<string | null>; onSave: (value: string | null) => Promise<Result<{ value: string | null }>>; render?: (value: string) => React.ReactNode; className?: string })` — button name `Edit <label>`, input name `<label>`.
  - `InlineSelect({ label: string; value: string; options: { value: string; label: string }[]; render: (value: string) => React.ReactNode; onSave: (value: string) => Promise<Result<unknown>> })` — trigger name `Change <label>`.
  - Callers key both by the server value so a new value remounts the cell.

- [ ] **Step 1: Write the failing tests**

`__tests__/components/inline/inline-text.test.tsx`:

```tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { InlineText } from '@/components/inline/InlineText'
import { parseField } from '@/lib/inline/fields'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))

const saved = (value: string | null) => ({ ok: true as const, value: { value } })

function setup(onSave = jest.fn(async (value: string | null) => saved(value)), value: string | null = '555-1234') {
  render(<InlineText label="Phone" value={value} validate={(raw) => parseField('phone', raw)} onSave={onSave} />)
  return onSave
}
const edit = () => fireEvent.click(screen.getByRole('button', { name: 'Edit Phone' }))
const input = () => screen.getByRole('textbox', { name: 'Phone' })
const type = (text: string) => fireEvent.change(input(), { target: { value: text } })
const key = (k: string) => fireEvent.keyDown(input(), { key: k })

it('saves once on Enter, with the normalized value', async () => {
  const onSave = setup()
  edit()
  type('  832 555 0101 ')
  await act(async () => key('Enter'))
  expect(onSave).toHaveBeenCalledTimes(1)
  expect(onSave).toHaveBeenCalledWith('832 555 0101')
  expect(screen.getByRole('button', { name: 'Edit Phone' })).toHaveTextContent('832 555 0101')
})

it('Esc cancels without saving', () => {
  const onSave = setup()
  edit()
  type('832 555 0101')
  key('Escape')
  expect(onSave).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Edit Phone' })).toHaveTextContent('555-1234')
})

it('saves when the input loses focus', async () => {
  const onSave = setup()
  edit()
  type('832 555 0101')
  await act(async () => fireEvent.blur(input()))
  expect(onSave).toHaveBeenCalledWith('832 555 0101')
})

it('sends nothing when the value did not change', async () => {
  const onSave = setup()
  edit()
  await act(async () => key('Enter'))
  expect(onSave).not.toHaveBeenCalled()
})

it('sends nothing when the value normalizes to what is stored', async () => {
  const onSave = jest.fn(async (value: string | null) => saved(value))
  render(<InlineText label="A-Number" value="A123456789" validate={(raw) => parseField('a_number', raw)} onSave={onSave} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit A-Number' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'A-Number' }), { target: { value: '123456789' } })
  await act(async () => fireEvent.keyDown(screen.getByRole('textbox', { name: 'A-Number' }), { key: 'Enter' }))
  expect(onSave).not.toHaveBeenCalled()
})

it('keeps the input open with the message when the format is wrong', async () => {
  const onSave = setup()
  edit()
  type('call me')
  await act(async () => key('Enter'))
  expect(onSave).not.toHaveBeenCalled()
  expect(input()).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('alert')).toHaveTextContent('Phone can only have digits, spaces and + ( ) - .')
})

it('clears the value when the cell is left blank', async () => {
  const onSave = setup()
  edit()
  type('')
  await act(async () => key('Enter'))
  expect(onSave).toHaveBeenCalledWith(null)
  expect(screen.getByRole('button', { name: 'Edit Phone' })).toHaveTextContent('—')
})

it('goes back to the old value and says why when the server refuses', async () => {
  setup(jest.fn(async () => ({ ok: false as const, error: 'Client not found or not editable.' })))
  edit()
  type('832 555 0101')
  await act(async () => key('Enter'))
  expect(screen.getByRole('button', { name: 'Edit Phone' })).toHaveTextContent('555-1234')
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved: Client not found or not editable.')
})

it('goes back to the old value when the call fails', async () => {
  setup(jest.fn(async () => Promise.reject(new Error('offline'))))
  edit()
  type('832 555 0101')
  await act(async () => key('Enter'))
  expect(screen.getByRole('button', { name: 'Edit Phone' })).toHaveTextContent('555-1234')
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved: offline')
})
```

`__tests__/components/inline/inline-select.test.tsx`:

```tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { InlineSelect } from '@/components/inline/InlineSelect'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

const options = [
  { value: 'submitted', label: 'Submitted' },
  { value: 'approved', label: 'Approved' },
]
function setup(onSave: jest.Mock) {
  render(
    <InlineSelect label="status" value="submitted" options={options} render={(v) => <span>chip:{v}</span>} onSave={onSave} />
  )
}
const open = () => fireEvent.keyDown(screen.getByRole('button', { name: 'Change status' }), { key: 'Enter' })

it('saves the picked option and shows it at once', async () => {
  const onSave = jest.fn(async () => ({ ok: true }))
  setup(onSave)
  open()
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Approved' })))
  expect(onSave).toHaveBeenCalledWith('approved')
  expect(screen.getByRole('button', { name: 'Change status' })).toHaveTextContent('chip:approved')
})

it('sends nothing when the same option is picked', async () => {
  const onSave = jest.fn(async () => ({ ok: true }))
  setup(onSave)
  open()
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Submitted' })))
  expect(onSave).not.toHaveBeenCalled()
})

it('goes back and says why when the server refuses', async () => {
  setup(jest.fn(async () => ({ ok: false, error: 'Case not found or not editable.' })))
  open()
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Approved' })))
  expect(screen.getByRole('button', { name: 'Change status' })).toHaveTextContent('chip:submitted')
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved: Case not found or not editable.')
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec jest __tests__/components/inline`
Expected: FAIL — "Cannot find module '@/components/inline/InlineText'" (and InlineSelect).

- [ ] **Step 3: Write the implementation**

Check that `lucide-react` exports `TriangleAlert` (`grep -c "TriangleAlert" node_modules/lucide-react/dist/lucide-react.d.ts`); if it does not, use `AlertTriangle` and ledger a ruling.

`src/components/inline/save-warning.tsx`:

```tsx
import { TriangleAlert } from 'lucide-react'

/** The ⚠ next to a cell whose last save was refused; the reason is in the tooltip and read aloud. */
export function SaveWarning({ reason }: { reason: string }) {
  return (
    <span className="shrink-0 text-amber-600" title={reason}>
      <TriangleAlert className="size-3.5" aria-hidden />
      <span role="alert" className="sr-only">
        Not saved: {reason}
      </span>
    </span>
  )
}
```

`src/components/inline/InlineText.tsx`:

```tsx
'use client'

import { useRef, useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { cn } from 'cn'
import type { Result } from '@/lib/jobs/types'
import { SaveWarning } from './save-warning'

const FAILED = 'Could not save. Try again.'

/**
 * A table cell staff can edit in place: click (or Enter), type, Enter or
 * click away to save, Esc to cancel. The new value shows at once and goes
 * back if the server refuses. Key it by the server value in the caller so a
 * fresh value from the server remounts it.
 */
export function InlineText({
  label,
  value,
  type = 'text',
  validate,
  onSave,
  render,
  className,
}: {
  label: string
  value: string | null
  type?: 'text' | 'date'
  validate: (raw: string) => Result<string | null>
  onSave: (value: string | null) => Promise<Result<{ value: string | null }>>
  render?: (value: string) => React.ReactNode
  className?: string
}) {
  const [shown, setShown] = useState(value)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [formatError, setFormatError] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  // True only while the input is open, so Enter + unmount (blur) or Esc + blur never save twice.
  const open = useRef(false)
  const button = useRef<HTMLButtonElement>(null)

  function start() {
    open.current = true
    setDraft(shown ?? '')
    setFormatError(null)
    setEditing(true)
  }

  function close(refocus: boolean) {
    open.current = false
    setEditing(false)
    setFormatError(null)
    if (refocus) requestAnimationFrame(() => button.current?.focus())
  }

  function commit(refocus: boolean) {
    if (!open.current) return
    const parsed = validate(draft)
    if (!parsed.ok) {
      setFormatError(parsed.error)
      return
    }
    close(refocus)
    if (parsed.value === shown) return
    const before = shown
    setShown(parsed.value)
    setFailed(null)
    startTransition(async () => {
      try {
        const result = await onSave(parsed.value)
        if (!result.ok) throw new Error(result.error)
        setShown(result.value.value)
      } catch (err) {
        unstable_rethrow(err)
        setShown(before)
        setFailed(err instanceof Error && err.message ? err.message : FAILED)
      }
    })
  }

  if (editing) {
    return (
      <span className="block">
        <input
          autoFocus
          type={type}
          aria-label={label}
          aria-invalid={formatError ? true : undefined}
          value={draft}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setDraft(event.target.value)
            setFormatError(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit(true)
            } else if (event.key === 'Escape') {
              event.preventDefault()
              close(true)
            }
          }}
          onBlur={() => commit(false)}
          className={cn(
            'h-6 w-full min-w-24 rounded-sm border bg-background px-1 text-sm text-fg outline-none',
            formatError ? 'border-red-500' : 'border-line-strong'
          )}
        />
        {formatError && (
          <span role="alert" className="block text-xs whitespace-normal text-red-600">
            {formatError}
          </span>
        )}
      </span>
    )
  }

  return (
    <span className="flex min-w-0 items-center gap-1">
      <button
        ref={button}
        type="button"
        onClick={start}
        aria-label={`Edit ${label}`}
        title={shown ?? undefined}
        className={cn(
          'min-w-0 flex-1 cursor-text truncate rounded-sm px-0.5 text-left outline-none hover:ring-1 hover:ring-line focus-visible:ring-2 focus-visible:ring-ring',
          pending && 'opacity-60',
          className
        )}
      >
        {shown ? render ? render(shown) : shown : <span className="text-fg-tertiary">—</span>}
      </button>
      {failed && <SaveWarning reason={failed} />}
    </span>
  )
}
```

`src/components/inline/InlineSelect.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { Result } from '@/lib/jobs/types'
import { SaveWarning } from './save-warning'

const FAILED = 'Could not save. Try again.'

/** A chip that opens a menu; picking saves at once and goes back if refused. Key it by the server value. */
export function InlineSelect({
  label,
  value,
  options,
  render,
  onSave,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  render: (value: string) => React.ReactNode
  onSave: (value: string) => Promise<Result<unknown>>
}) {
  const [shown, setShown] = useState(value)
  const [failed, setFailed] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function pick(next: string) {
    if (next === shown || pending) return
    const before = shown
    setShown(next)
    setFailed(null)
    startTransition(async () => {
      try {
        const result = await onSave(next)
        if (!result.ok) throw new Error(result.error)
      } catch (err) {
        unstable_rethrow(err)
        setShown(before)
        setFailed(err instanceof Error && err.message ? err.message : FAILED)
      }
    })
  }

  return (
    <span className="flex min-w-0 items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Change ${label}`}
            disabled={pending}
            className="max-w-full rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            {render(shown)}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {options.map((option) => (
            <DropdownMenuItem key={option.value} onSelect={() => pick(option.value)}>
              {option.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {failed && <SaveWarning reason={failed} />}
    </span>
  )
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/components/inline`
Expected: PASS — inline-text 9/9, inline-select 3/3.

- [ ] **Step 5: Lint the new files**

Run: `pnpm exec eslint src/components/inline src/lib/inline src/actions/inline.ts`
Expected: no problems.

- [ ] **Step 6: Commit**

```bash
git add src/components/inline __tests__/components/inline
git commit -m "feat(internal_app): inline text and select cells with optimistic save

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Field cells and the receipt popover

**Files:**
- Create: `src/components/ui/popover.tsx`, `src/components/inline/cells.tsx`
- Test: `__tests__/components/inline/cells.test.tsx`

**Interfaces:**
- Consumes: `InlineText`, `InlineSelect` (Task 3); `parseField`, `FIELD_LABELS`, `ClientField`, `Eb3Field` (Task 1); the five actions (Task 2); `CaseStatusChip` (`@/components/cases/CaseStatusChip`), `Eb3StageChip` (`@/components/eb3/Eb3StageChip`), `Chip`, `MutedText`; `CASE_STATUSES`, `CASE_STATUS_TITLES` (`@/types`); `stagesForPath`, `STAGE_LABELS`, `Eb3Stage`, `Eb3Path` (`@/lib/eb3/stages`); `formatDate` (`@/lib/utils`).
- Produces (client components the server pages render):
  - `ClientFieldCell({ id: string; field: ClientField; value: string | null })`
  - `Eb3FieldCell({ id: string; field: Eb3Field; value: string | null })`
  - `CaseStatusCell({ id: string; status: string })`
  - `Eb3StageCell({ id: string; stage: Eb3Stage; path: Eb3Path })`
  - `ReceiptCell({ caseId: string; forms: { id: string; formType: string; receipt: string | null }[] })`
  - `Popover`, `PopoverTrigger`, `PopoverContent` (`@/components/ui/popover`)

- [ ] **Step 1: Write the failing test**

`__tests__/components/inline/cells.test.tsx`:

```tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ClientFieldCell, Eb3StageCell, ReceiptCell } from '@/components/inline/cells'
import { saveClientField, saveReceiptNumber } from '@/actions/inline'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/inline', () => ({
  saveClientField: jest.fn(async (_id: string, _f: string, value: string | null) => ({ ok: true, value: { value } })),
  saveEb3Field: jest.fn(),
  saveReceiptNumber: jest.fn(async (_c: string, _f: string, value: string | null) => ({ ok: true, value: { value } })),
  saveCaseStatus: jest.fn(),
  saveEb3Stage: jest.fn(),
}))

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => jest.clearAllMocks())

const CASE = '11111111-1111-4111-8111-111111111111'
const FORM = '22222222-2222-4222-8222-222222222222'
const CLIENT = '33333333-3333-4333-8333-333333333333'

it('saves a client field through its action', async () => {
  render(<ClientFieldCell id={CLIENT} field="a_number" value="A123456038" />)
  expect(screen.getByRole('button', { name: 'Edit A-Number' })).toHaveTextContent('A# A123456038')
  fireEvent.click(screen.getByRole('button', { name: 'Edit A-Number' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'A-Number' }), { target: { value: '987654321' } })
  await act(async () => fireEvent.keyDown(screen.getByRole('textbox', { name: 'A-Number' }), { key: 'Enter' }))
  expect(saveClientField).toHaveBeenCalledWith(CLIENT, 'a_number', 'A987654321')
})

it('lists only the stages on the case path', () => {
  render(<Eb3StageCell id={CASE} stage="i140_approved" path="us_aos" />)
  fireEvent.keyDown(screen.getByRole('button', { name: 'Change stage' }), { key: 'Enter' })
  const items = screen.getAllByRole('menuitem').map((item) => item.textContent)
  expect(items).toContain('I-485 filed')
  expect(items).not.toContain('NVC')
})

it('shows "No forms" and nothing to edit when the case has no forms', () => {
  render(<ReceiptCell caseId={CASE} forms={[]} />)
  expect(screen.getByText('No forms')).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
})

it('edits each form receipt in a popover', async () => {
  render(<ReceiptCell caseId={CASE} forms={[{ id: FORM, formType: 'i130', receipt: null }]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit receipt numbers' }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit I130 receipt' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'I130 receipt' }), { target: { value: 'ioe0912345678' } })
  await act(async () => fireEvent.keyDown(screen.getByRole('textbox', { name: 'I130 receipt' }), { key: 'Enter' }))
  expect(saveReceiptNumber).toHaveBeenCalledWith(CASE, FORM, 'IOE0912345678')
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec jest __tests__/components/inline/cells.test.tsx`
Expected: FAIL — "Cannot find module '@/components/inline/cells'".

- [ ] **Step 3: Write the implementation**

Check the EB-3 labels used by the test: `grep -n "i485_filed\|nvc:" src/lib/eb3/stages.ts`. If `STAGE_LABELS.i485_filed` is not "I-485 filed" or `STAGE_LABELS.nvc` is not "NVC", change only the two strings in the test to the real labels and ledger a ruling.

`src/components/ui/popover.tsx`:

```tsx
'use client'

import * as React from 'react'
import { cn } from 'cn'
import { Popover as PopoverPrimitive } from 'radix-ui'

// Minimal hand-written Radix popover in the style of dialog.tsx (no shadcn init).

export const Popover = PopoverPrimitive.Root
export const PopoverTrigger = PopoverPrimitive.Trigger

export function PopoverContent({
  className,
  align = 'start',
  sideOffset = 4,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'z-50 w-72 rounded-lg border border-line bg-popover p-3 text-sm text-popover-foreground shadow-lg outline-none',
          className
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}
```

`src/components/inline/cells.tsx`:

```tsx
'use client'

import { Chip } from '@/components/ui/chip'
import { MutedText } from '@/components/ui/cells'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import CaseStatusChip from '@/components/cases/CaseStatusChip'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { saveCaseStatus, saveClientField, saveEb3Field, saveEb3Stage, saveReceiptNumber } from '@/actions/inline'
import { FIELD_LABELS, parseField, type ClientField, type Eb3Field } from '@/lib/inline/fields'
import { CASE_STATUSES, CASE_STATUS_TITLES } from '@/types'
import { STAGE_LABELS, stagesForPath, type Eb3Path, type Eb3Stage } from '@/lib/eb3/stages'
import { formatDate } from '@/lib/utils'
import { InlineText } from './InlineText'
import { InlineSelect } from './InlineSelect'

// Per-field wrappers: the server pages pass data only (ids, values), these
// bind the right rule and action. Each cell is keyed by the server value, so
// a fresh value from the server remounts it.

const CASE_OPTIONS = CASE_STATUSES.map((value) => ({ value, label: CASE_STATUS_TITLES[value] }))

function chip(value: string) {
  return (
    <Chip>
      <span className="truncate">{value}</span>
    </Chip>
  )
}

export function ClientFieldCell({ id, field, value }: { id: string; field: ClientField; value: string | null }) {
  return (
    <InlineText
      key={value ?? ''}
      label={FIELD_LABELS[field]}
      value={value}
      validate={(raw) => parseField(field, raw)}
      onSave={(next) => saveClientField(id, field, next)}
      render={field === 'a_number' ? (v) => `A# ${v}` : chip}
    />
  )
}

export function Eb3FieldCell({ id, field, value }: { id: string; field: Eb3Field; value: string | null }) {
  return (
    <InlineText
      key={value ?? ''}
      label={FIELD_LABELS[field]}
      value={value}
      type={field === 'priority_date' ? 'date' : 'text'}
      validate={(raw) => parseField(field, raw)}
      onSave={(next) => saveEb3Field(id, field, next)}
      render={field === 'priority_date' ? (v) => formatDate(v) : undefined}
    />
  )
}

export function CaseStatusCell({ id, status }: { id: string; status: string }) {
  return (
    <InlineSelect
      key={status}
      label="status"
      value={status}
      options={CASE_OPTIONS}
      render={(v) => <CaseStatusChip status={v} />}
      onSave={(next) => saveCaseStatus(id, next)}
    />
  )
}

export function Eb3StageCell({ id, stage, path }: { id: string; stage: Eb3Stage; path: Eb3Path }) {
  return (
    <InlineSelect
      key={stage}
      label="stage"
      value={stage}
      options={stagesForPath(path).map((value) => ({ value, label: STAGE_LABELS[value] }))}
      render={(v) => <Eb3StageChip stage={v as Eb3Stage} />}
      onSave={(next) => saveEb3Stage(id, next)}
    />
  )
}

export function ReceiptCell({
  caseId,
  forms,
}: {
  caseId: string
  forms: { id: string; formType: string; receipt: string | null }[]
}) {
  if (forms.length === 0) return <MutedText>No forms</MutedText>
  const receipts = forms.map((form) => form.receipt).filter((r): r is string => Boolean(r))
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Edit receipt numbers"
          className="max-w-full cursor-text truncate rounded-sm px-0.5 text-left font-mono text-xs outline-none hover:ring-1 hover:ring-line focus-visible:ring-2 focus-visible:ring-ring"
        >
          {receipts.length > 0 ? receipts.slice(0, 2).join(', ') : <span className="text-fg-tertiary">—</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent>
        <p className="mb-2 text-xs font-medium text-fg-secondary">Receipt numbers</p>
        <ul className="space-y-1.5">
          {forms.map((form) => {
            const name = form.formType.toUpperCase()
            return (
              <li key={form.id} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-xs text-fg-secondary">{name}</span>
                <InlineText
                  key={form.receipt ?? ''}
                  label={`${name} receipt`}
                  value={form.receipt}
                  className="font-mono text-xs"
                  validate={(raw) => parseField('receipt_number', raw)}
                  onSave={(next) => saveReceiptNumber(caseId, form.id, next)}
                />
              </li>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec jest __tests__/components/inline`
Expected: PASS — cells 4/4 plus Task 3's 12.

- [ ] **Step 5: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/components/ui/popover.tsx src/components/inline/cells.tsx __tests__/components/inline/cells.test.tsx
git commit -m "feat(internal_app): client, EB-3, status and receipt cells for inline edit

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Wire Cases, Clients and EB-3

**Files:**
- Modify: `src/app/(app)/cases/page.tsx`, `src/app/(app)/clients/page.tsx`, `src/app/(app)/eb3/page.tsx`

**Interfaces:**
- Consumes: the five cells (Task 4).
- Produces: nothing new.

Server pages; covered by `tsc`, `next build` and the Task 6 browser pass. Keep the 3b checkbox cell, the name cell and every other cell as they are.

- [ ] **Step 1: Cases page**

Add the import:

```tsx
import { CaseStatusCell, ReceiptCell } from '@/components/inline/cells'
```

Replace the status cell:

```tsx
                  <DataCell>
                    <CaseStatusCell id={c.id} status={c.status} />
                  </DataCell>
```

`getCases` already selects `case_forms(id, …)`; add the id to the page's row type:

```tsx
  case_forms: { id: string; form_type: string; receipt_number: string | null }[] | null
```

Replace the receipt cell (the whole `<DataCell className="font-mono text-xs">…</DataCell>`):

```tsx
                  <DataCell>
                    <ReceiptCell
                      caseId={c.id}
                      forms={forms.map((f) => ({ id: f.id, formType: f.form_type, receipt: f.receipt_number }))}
                    />
                  </DataCell>
```

Remove what became unused: the `const receipts = forms.filter((f: any) => …)` line inside the row map (this also removes two `any` lint problems), and the `CaseStatusChip` import if nothing else on the page uses it. If the row map's `c` is not typed as `CaseListItem`, type the `forms.map` parameter as `(f: { id: string; form_type: string; receipt_number: string | null })` instead.

- [ ] **Step 2: Clients page**

Add the import:

```tsx
import { ClientFieldCell } from '@/components/inline/cells'
```

Replace the Phone, Email and A-Number cells:

```tsx
                  <DataCell>
                    <ClientFieldCell id={client.id} field="phone" value={client.phone} />
                  </DataCell>
                  <DataCell>
                    <ClientFieldCell id={client.id} field="email" value={client.email} />
                  </DataCell>
                  <DataCell className="font-mono text-xs">
                    <ClientFieldCell id={client.id} field="a_number" value={client.a_number} />
                  </DataCell>
```

- [ ] **Step 3: EB-3 page (table view only)**

Add the import:

```tsx
import { Eb3FieldCell, Eb3StageCell } from '@/components/inline/cells'
```

Replace the Stage, Employer and Priority date cells:

```tsx
                  <DataCell>
                    <Eb3StageCell id={row.id} stage={row.stage} path={row.path} />
                  </DataCell>
```

```tsx
                  <DataCell>
                    <Eb3FieldCell id={row.id} field="employer_name" value={row.employer_name} />
                  </DataCell>
                  <DataCell className="tabular-nums">
                    <Eb3FieldCell id={row.id} field="priority_date" value={row.priority_date} />
                  </DataCell>
```

Remove the `Eb3StageChip` import from the page if nothing else on it uses it (the Kanban imports its own).

- [ ] **Step 4: Type check, tests, lint**

Run: `pnpm exec tsc --noEmit` — Expected: no output.
Run: `pnpm exec jest` — Expected: all suites pass.
Run: `pnpm exec eslint` — Expected: at most 81 problems (baseline; removing the cases `any` may lower it).

- [ ] **Step 5: Commit**

```bash
git add "src/app/(app)/cases/page.tsx" "src/app/(app)/clients/page.tsx" "src/app/(app)/eb3/page.tsx"
git commit -m "feat(internal_app): inline edit on Cases, Clients and EB-3 tables

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Gates, browser pass, ROADMAP

**Files:**
- Modify: `docs/ROADMAP.md` (repo root, lines 142 and 145)

- [ ] **Step 1: Gates, one at a time**

Run: `pnpm exec tsc --noEmit` — Expected: no output.
Run: `pnpm exec jest` — Expected: all suites pass.
Run: `pnpm exec eslint` — Expected: at most 81 problems.
Run: `pnpm exec next build` — Expected: build succeeds.

- [ ] **Step 2: Browser pass (dev server `internal_app`, admin signed in, viewport 1280x800)**

1. `/clients`: Edit Phone on "doe, john" → type `832 555 0101` → Enter → the cell shows it; reload → still there. Edit again → clear → Enter → back to "—" (its original value).
2. `/clients`: Edit A-Number → `123` → Enter → red message, input stays open → Esc → original value.
3. `/eb3`: Change stage → pick the next stage → chip changes; reload → kept; change it back to its original stage.
4. `/eb3`: Edit Priority date → pick a date → saved; clear it back if it was empty.
5. `read_console_messages` with `onlyErrors: true` → only dev HMR noise.
Restore every value you changed to what it was before the pass.

- [ ] **Step 3: Tick the ROADMAP**

In `docs/ROADMAP.md`, replace:

```markdown
- [ ] Internal App Part 3/5: saved views, bulk select, inline edit, favorites
```

with:

```markdown
- [x] Internal App Part 3/5: saved views, bulk select, inline edit, favorites
```

and replace:

```markdown
  - [ ] Part 3c: inline edit
```

with:

```markdown
  - [x] Part 3c: inline edit (case status + receipts, client phone/email/A-Number, EB-3 stage/employer/PD) — shipped 2026-12-04, no migration (specs/2026-12-04-internal-app-inline-edit-design.md)
```

- [ ] **Step 4: Commit**

```bash
git add ../../docs/ROADMAP.md
git commit -m "docs: tick internal app inline edit (part 3c) in ROADMAP

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
