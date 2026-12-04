# Internal App Part 3b: Bulk Select + Bulk Actions — Design

Date: 2026-12-04 · App: `apps/internal_app` (app.mannaos.com) · Redesign part 3 of 5, round b (3a favorites + saved views shipped; 3c inline edit follows).

## Goal

Staff and admins can tick several rows on a list page and act on them at once, instead of opening each record. Success: changing the status of ten cases, hiding twenty leads, or exporting a filtered list to a spreadsheet takes one action, and nobody gains a power they do not already have one row at a time.

## Decisions (owner, 2026-12-04)

- Bulk actions wanted: change status/stage, delete or request deletion, hide/unhide leads, export CSV.
- Partial success: do the rows that can be done, skip the rest with a reason. No all-or-nothing.
- Approach A: tables stay server-rendered; a small client selection layer is added around them.
- Deletion emails stay one per row, as today (each staff request mails the admin inbox; an admin delete that closes a pending request mails its requester).

## Scope

| Page | Bulk actions |
|---|---|
| Cases | Change status · Delete (admin) / Request deletion (staff) · Export CSV |
| Clients | Delete (admin) / Request deletion (staff) · Export CSV |
| EB-3 (table view only) | Change stage · Delete (admin only; staff see no delete) · Export CSV |
| Leads | Hide / Unhide (admin) · Request deletion (staff) · Export CSV |
| Jobs (admin-only page) | Export CSV |

Out of scope: selection across pages (Leads is paged at 50: "select all" means the rows on this page), selection in the EB-3 Kanban, bulk edit of other fields (3c), undo, a single combined email.

No database migration. Every write goes through the same per-row code and RLS policies as today.

## Architecture

### Selection layer (client)

`src/components/bulk/` holds the client pieces. Pages stay server components and render them inside the existing `DataTable`:

- `SelectionProvider` — client context holding the set of selected ids for one table. It receives `ids` (the rows on screen, in order) and drops any selected id that is no longer among them, so a filter change, a new page, or a deleted row clears itself. It is keyed by the page's normalized query, so a new filter remounts it empty.
- `SelectAllCheckbox` — header cell: unchecked, checked (all on screen), or indeterminate (some).
- `RowCheckbox id` — first cell of each row; marks its row selected (`data-selected`, light tint) and has an `aria-label` naming the row.
- `BulkBar` — appears when one or more rows are selected, fixed at the bottom centre of the content area: `N selected | <page actions> | Export CSV | ✕`. On narrow screens the actions collapse to icon buttons with labels in `aria-label`/`title`.

`DataTable` gains an optional `selectable` flag that adds a narrow first header column holding `SelectAllCheckbox`; each page adds a matching first `DataCell` with `RowCheckbox`. Clicking the name link still opens the record; only the checkbox toggles selection.

Each page passes the bar its own actions as a small config built on the server: which actions this viewer may run (from `isCurrentUserAdmin`), the status/stage options, and the CSV rows.

### Bulk actions (server)

New `'use server'` file `src/actions/bulk.ts`, a thin boundary over a pure-ish library `src/lib/bulk/`:

- `src/lib/bulk/ids.ts` — `parseIds(input: unknown): Result<string[]>`: an array of UUIDs (`isUuid`), de-duplicated, 1–200 items. Anything else is rejected before any write with a readable error.
- `src/lib/bulk/run.ts` — `runEach(ids, fn)`: runs `fn(id)` for each id in order (sequentially, to keep RLS and email volume predictable) and returns `BulkOutcome = { done: string[]; skipped: { id: string; reason: string }[] }`. A failing or throwing row becomes a skipped entry; it never aborts the rest.
- Actions, each returning `Result<BulkOutcome>`:
  - `bulkSetCaseStatus(ids, status)` — status must be in `CASE_STATUSES`; per row the same update as `updateCaseStatus`.
  - `bulkSetEb3Stage(ids, stage)` — `isEb3Stage`; per row `eb3-db.setStage`.
  - `bulkDelete(kind: 'case' | 'client' | 'eb3', ids)` — admin only (`getCurrentAdminId`); per row `deleteCaseRow` / `deleteClientRow` / `eb3-db.deleteEb3Case`, then `closePendingFor` for case and client as the single-row actions do. Never redirects. A client with cases, jobs or EB-3 cases is skipped with the existing reason.
  - `bulkRequestDeletion(kind: 'case' | 'client' | 'lead', ids, reason)` — reason checked once with the existing `parseDeletionRequest` rules; per row `submitRequest`. A row that already has a pending request is skipped with the existing message.
  - `bulkSetLeadHidden(ids, hidden)` — admin only; per row the same steps as `setLeadHidden`.
- After the loop, each action revalidates the list path once, plus each touched detail path and `/deletion-requests` where the single-row action does.

The server returns ids only. The bar turns a skipped id into a human label (client "Last, First", lead name or email) using a `labels` map the page passes it with the rows it rendered, so the result can say who was skipped.

### CSV export (client)

`src/lib/bulk/csv.ts` — `toCsv(columns, rows)`: header row, then one line per row; fields containing a comma, quote, CR or LF are quoted with quotes doubled; a value starting with `=`, `+`, `-` or `@` is prefixed with `'` so a spreadsheet does not run it as a formula; lines end in CRLF; output starts with a UTF-8 BOM so Excel reads Vietnamese correctly.

Each page builds plain-text CSV rows on the server (the visible columns plus `id`) and passes them to the bar. Export takes only the selected rows, in table order, and downloads `<page>-YYYY-MM-DD.csv` via a Blob URL. Nothing leaves the browser that the viewer could not already see.

## User flow

- **Change status / stage**: dropdown in the bar; picking a value runs at once (reversible), no confirm.
- **Delete**: confirm dialog (the 3a `Dialog`): "Delete 5 cases? This can't be undone." Delete button shows "Deleting…" while pending.
- **Request deletion**: dialog with one reason textarea for the whole batch; same length rules as the single-row request.
- **Hide / Unhide**: runs at once (reversible). The bar shows Hide in the active view and Unhide in the Hidden view.
- **Result**: a line in the bar, `role="status"`, e.g. "Deleted 8 · Skipped 2", with a disclosure listing each skipped row and its reason. Done rows are deselected; skipped rows stay selected. The page refreshes (`router.refresh()` plus the server revalidation).
- While an action runs, all bar buttons are disabled.

All UI copy is English.

## Error handling

- Invalid input (bad ids, empty, over 200, unknown status/stage, bad reason, non-admin for admin actions): `{ ok: false, error }`, nothing written, message shown in the bar with `role="alert"`.
- Per-row failure (RLS refusal, blocked client delete, already pending request, database error): a skipped entry with the error message.
- Network or thrown error from the action call: "Could not finish. Refresh to see what changed." Selection is kept.
- Admin-only actions are hidden from staff, and the server checks again; RLS remains the real gate.

## Testing

- `__tests__/lib/bulk/ids.test.ts` — UUID check, duplicates removed, empty and >200 rejected, non-array rejected.
- `__tests__/lib/bulk/run.test.ts` — order kept, failures and throws become skipped, never aborts.
- `__tests__/lib/bulk/csv.test.ts` — commas, quotes, newlines, formula prefix, Vietnamese text, BOM, CRLF.
- `__tests__/actions/bulk.test.ts` — each action with mocked Supabase (`fakeSupabase`): staff refused for admin actions with no write, bad status refused, a blocked client delete reported as skipped while the others are deleted, one revalidation of the list path.
- `__tests__/components/bulk/*.test.tsx` — row and select-all checkboxes (including indeterminate), bar hidden at zero, admin vs staff buttons, result line and skipped list, skipped rows stay selected, delete confirm, CSV download called with only selected rows.
- Gates: `tsc --noEmit`, `jest`, `eslint` (no new problems over the 81 baseline), `next build`.
- Browser pass as admin on the dev server: change status on two cases, try deleting a client that has a case (skipped) along with one that does not (deleted, or use a throwaway client), hide and unhide two leads, export CSV and open it.

## Risks

- Large batches send many emails (one per staff request). Capped by the 200-row limit; revisit with a digest email if it becomes noise.
- Sequential rows are slow: a client delete or a staff request is several round trips (plus an email), so 200 rows can take 30–100 seconds. The bar shows "Working on N …" meanwhile. If the server function hits its time limit, the bar says "Could not finish. Refresh to see what changed."; rows already done stay done, and a retry skips them (for example "already pending"). Prefer batches of a few dozen rows.
- Server-rendered tables plus a client context: the row checkbox must not break the server render of each row. `RowCheckbox` is the only client part inside a row.
