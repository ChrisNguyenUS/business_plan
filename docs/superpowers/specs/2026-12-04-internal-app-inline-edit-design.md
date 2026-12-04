# Internal App Part 3c: Inline Edit — Design

Date: 2026-12-04 · App: `apps/internal_app` (app.mannaos.com) · Redesign part 3 of 5, round c (3a favorites + saved views and 3b bulk select shipped).

## Goal

Staff fix a value straight in the list table (click the cell, type, Enter), the way Twenty works, instead of opening the record and its full form. Success: correcting a phone number, moving an EB-3 case to the next stage or adding a receipt number takes one click and one keystroke, and a bad value is refused with a clear message before anything is saved.

## Decisions (owner, 2026-12-04)

- Editable columns: case Status and EB-3 Stage; client Phone, Email, A-Number; EB-3 Employer and Priority date; case Receipt # (per form).
- Approach A: shared editable cell components plus whitelisted server actions; save on Enter/blur, cancel on Esc.
- Leads stay read-only (data comes from the N400 app). Jobs stay read-only (status is derived from steps; no field edit exists yet).
- A-Number typed without the leading "A" gets it added, matching stored values like `A123456038`.
- The EB-3 stage menu lists only the stages allowed on that case's path.

No database migration. Every write goes through RLS as today.

## Scope

| Page | Inline-editable cells |
|---|---|
| Cases | Status (menu) · Receipt # (popover, one input per form) |
| Clients | Phone · Email · A-Number (text) |
| EB-3 (table view) | Stage (menu) · Employer (text) · Priority date (date) |
| Jobs, Leads | none |

Out of scope: editing names (the name cell is the record link), case type, services, fees, other EB-3 fields, Kanban cards, undo, editing several cells at once.

## Architecture

### Field rules (pure)

`src/lib/inline/fields.ts` normalizes and checks one value. Blank means "clear" (null) for every text field.

| Field | Rule | Error |
|---|---|---|
| `phone` | trim; at most 30 characters; only digits, spaces and `+ ( ) - .`; at least 7 digits | "Phone can only have digits, spaces and + ( ) - ." / "Phone needs at least 7 digits." |
| `email` | trim, lower-case; the existing email pattern (`lib/jobs/notify.ts`); at most 254 characters | "Email looks invalid." |
| `a_number` | upper-case, remove spaces and dashes; add a leading `A` if missing; must match `A` + 8–9 digits | "A-Number must look like A123456789 (A and 8–9 digits)." |
| `employer_name` | trim; at most 120 characters | "Employer is too long (at most 120 characters)." |
| `priority_date` | the existing date rule (`parseDeadline`, `YYYY-MM-DD`) | the existing date message |
| `receipt_number` | remove spaces, upper-case; `isValidReceiptNumber` (3 letters + 10 digits) | "Receipt # must look like IOE0912345678 (3 letters, 10 digits)." |

Exports: `CLIENT_FIELDS = ['phone', 'email', 'a_number']`, `EB3_FIELDS = ['employer_name', 'priority_date']`, `parseField(field, raw): Result<string | null>`. The same function runs in the browser (instant message) and on the server (the real check).

### Server actions

New `'use server'` file `src/actions/inline.ts`, each returning `Result<{ value: string | null }>` (the saved, normalized value):

- `saveClientField(id, field, value)` — `isUuid(id)`, `field` in `CLIENT_FIELDS`, `parseField`; `clients.update({ [field]: value }).eq('id', id).select('id')`; zero rows → "Client not found or not editable."; revalidates `/clients` and `/clients/:id`.
- `saveEb3Field(id, field, value)` — `field` in `EB3_FIELDS`; `eb3-db.updateFields(db, id, { [field]: value })` (already counts rows); revalidates `/eb3` and `/eb3/:id`.
- `saveReceiptNumber(caseId, formId, value)` — both uuids; `case_forms.update({ receipt_number }).eq('id', formId).eq('case_id', caseId).select('id')`, so a form of another case updates nothing; zero rows → "Form not found or not editable."; revalidates `/cases` and `/cases/:caseId`.
- `saveCaseStatus(id, status)` / `saveEb3Stage(id, stage)` — call 3b's `bulkSetCaseStatus([id], status)` / `bulkSetEb3Stage([id], stage)`; a skipped row becomes `{ ok: false, error: reason }`.

Anything outside the whitelists or not a uuid is refused before any database call.

### Cell components (client)

`src/components/inline/`:

- `InlineText({ value, field, onSave, type?: 'text' | 'date', placeholder })` — shows the value (or a muted "—"); a `button` with `aria-label="Edit <field label>"`. Click/Enter opens an input the size of the cell with the text selected. Enter or blur saves; Esc cancels; an unchanged value sends nothing. Runs `parseField` first: a bad value keeps the input open with a red border and the message below (`role="alert"`). While saving the cell is dimmed; the new value shows at once and reverts if the server refuses, with a ⚠ icon whose `title` holds the reason. Focus returns to the cell button.
- `InlineSelect({ value, options, render, onSave, label })` — the existing chip as a dropdown trigger (Radix `DropdownMenu`); picking an option saves at once; same optimistic/revert/⚠ behavior.
- `ReceiptCell({ caseId, forms })` — shows the receipt numbers as today; a button opens a popover with one row per form ("I-130" + `InlineText` for its receipt). A case with no forms shows "No forms" and is not editable.

Each page passes `onSave` wrappers bound to the row id (`(v) => saveClientField(id, 'phone', v)`), built inside a small client wrapper per page cell so server pages pass only data (ids, values, options), never functions.

### Pages

- Cases: Status cell → `InlineSelect` with `CASE_STATUSES`; Receipt # cell → `ReceiptCell` with `case_forms` (`id, form_type, receipt_number`).
- Clients: Phone, Email, A-Number cells → `InlineText` (the existing chips become the display inside the button).
- EB-3 table: Stage → `InlineSelect` with `stagesForPath(row.path)`; Employer → `InlineText`; Priority date → `InlineText type="date"`.

The 3b checkbox column, the name link and the bulk bar are unchanged; editing a cell does not change the selection.

## Error handling

- Format errors: shown at the cell before any request, and re-checked on the server.
- Server refusal (RLS zero rows, invalid stage for the path, network error): the cell reverts to the old value and shows ⚠ with the reason in its `title` and `aria-describedby`; clicking the cell retries.
- Unknown field, unknown id, a form that is not on the case: refused with no write.

## Testing

- `__tests__/lib/inline/fields.test.ts` — every rule, valid and invalid, blank → null, A-Number "123456789" → "A123456789", receipt with spaces normalized.
- `__tests__/actions/inline.test.ts` (mocked Supabase, `fakeSupabase`) — field outside the whitelist refused with no call; bad value refused with no call; zero rows → error; receipt update filters on both form id and case id; status/stage reuse the bulk actions and turn a skip into an error; revalidated paths.
- `__tests__/components/inline/*.test.tsx` — Enter saves, Esc cancels, blur saves, unchanged value sends nothing, format error keeps the input open, server refusal reverts and shows ⚠, select saves on pick, receipt popover lists each form, "No forms" not editable.
- Gates: `tsc --noEmit`, `jest`, `eslint` (no new problems over the 81 baseline), `next build`.
- Browser pass as admin: change "doe, john"'s phone and change it back; change the EB-3 case's stage and back; try an invalid A-Number and see the message.

## Risks

- Two people editing the same cell: last write wins, as with the detail forms today.
- Blur-to-save can save a half-typed value if the user clicks away; the format check catches malformed ones, and the value is easy to fix in place.
- Making cells into buttons must not break row text truncation; the button keeps the cell's `truncate` box and `title`.
