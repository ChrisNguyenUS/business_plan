# Internal App Part 5: Side Panel + Cmd+K — Design

Date: 2026-12-05 · App: `apps/internal_app` (app.mannaos.com) · Redesign part 5 of 5 (parts 1–4 shipped).

## Goal

Staff look at and fix a record without leaving the list they are working through, and jump anywhere in the app from the keyboard, the way Twenty works. Success: from the Clients list a staff member clicks "doe, john", corrects the phone in the panel, presses Esc and is back on the same filtered, scrolled list; and from any page Cmd+K, "A123456038", Enter opens that client.

## Decisions (owner, 2026-12-05)

- Panel purpose: quick look **and** quick edit, with a link to the full page. It does not replace the detail pages.
- Clicking a record name in a list opens the panel; Cmd/Ctrl-click (and middle-click, "open in new tab") opens the full page.
- Panel on Clients, Cases, EB-3 (table and Kanban) and Leads.
- Cmd+K does: record search, go to page, quick create, and Recent + Favorites when empty.
- Approach: the panel is driven by the address (`?peek=kind:id`) and rendered by the list page on the server; Cmd+K uses the `cmdk` library with a hand-added `components/ui/command.tsx` (never `shadcn init`).

No database migration. One new dependency: `cmdk`.

## Side panel

### Opening and closing

- `peek=<kind>:<uuid>` with kind `client | case | eb3 | lead` (a lead's id is its N400 `user_id`). Other query parameters (filters, `q`, `page`, `view`, `hidden`) stay as they are.
- `PeekLink` renders the record name as a normal link to the detail page. A plain left click (no modifier, button 0) is intercepted and does `router.push` to the current address plus `peek`, with `scroll: false`. Any modified or non-left click falls through to the browser, so the full page opens.
- Close: ✕ button, Esc, click on the overlay, or browser Back. Closing pushes the current address without `peek` (filters kept, `scroll: false`).
- The panel is the existing `Sheet` (Radix Dialog) from the right, `w-full sm:max-w-md` (28rem); on phones it covers the screen. The list behind keeps its scroll position and its 3b selection.
- Saved views (3a): `normalizeQuery` already keeps only each page's whitelisted filter keys, so `peek` never becomes part of a view or breaks view matching. A test pins this.

### Content (top to bottom)

Header for every kind: record name, status chip, ⭐ `FavoriteButton` (3a), ↗ link to the full page, ✕.

| Kind | Quick edit (3c cells) | Read only | Panels |
|---|---|---|---|
| Client | Phone, Email, A-Number | Date of birth, address; the client's cases and EB-3 cases as links | Tasks, Notes (with "Earlier notes") |
| Case | Status, Receipt # per form | Primary client (link), case type | Tasks, Notes |
| EB-3 | Stage (path-limited), Employer, Priority date | Client (link), path, category; last 5 timeline events + "See all" (full page) | Tasks |
| Lead | — | Name, email, signed-up date, N400 progress, status, hidden state | — |

No delete, hide or deletion-request buttons in the panel: those stay on the full page.

### Data and errors

- Each list page reads `peek` with `parsePeek(raw)`; an invalid value (unknown kind, non-uuid id, several values) is ignored as if absent.
- `loadPeek(kind, id)` calls the same server reads the detail pages use (`getClient`, `getCase`, `getEb3Case`, `getLead` and friends, plus `listTasksFor` / `listNotes` / `todayInTexas` from part 4), so RLS and the existing page-level checks stay exactly as they are. It runs alongside the list query (`Promise.all`), never after it.
- A record that is missing, deleted or hidden by RLS, or a read that throws: the panel shows "This record isn't available." with a close button; the list renders normally. Errors are logged, never thrown.
- Edits in the panel use the existing actions, which already revalidate, so the list row updates behind the panel.
- Recent (below) records a visit when the panel or the full page renders a record.

## Cmd+K

### Opening

- `⌘K` / `Ctrl+K` anywhere toggles it; `/` opens it unless focus is in an input, textarea, select or contenteditable.
- The sidebar search box becomes a "Search… ⌘K" button that opens it (replaces `SearchBar`). On the mobile nav, the same button.
- Centered dialog; ↑/↓ move, Enter runs, Esc closes. `CommandMenu` is mounted once in `(app)/layout.tsx`.

### Empty query

1. **Recent** — up to 5 records opened last, newest first, stored in `localStorage` per browser (`{kind, id, label}` only; no other personal data). A record that no longer exists opens the panel's "isn't available" state.
2. **Favorites** — the viewer's ⭐ records and views (3a data), passed from the layout.
3. **Go to** — the sidebar pages the viewer may open (same filter as `buildNav`), and **Create**: New client (`/clients/new`), New case (`/cases/new`), New EB-3 case (`/eb3/new`), New task (`/dashboard?add=task`, which focuses the Dashboard "Add a task…" field).

### Typing

- Pages and commands filter on the client at once.
- From 2 characters, after 250 ms without typing, one server action `searchRecords(term)` returns up to 5 hits per group:
  - **Clients**: last name, first name, A-Number (with or without the leading A), phone, email.
  - **Cases**: receipt number (any form of the case) or primary client name.
  - **EB-3**: client name or employer.
  - **Leads**: name or email (same visibility as the Leads page; RLS decides).
- Enter on a record opens the full page; Cmd/Ctrl+Enter opens it in the panel on its list page (`/clients?peek=client:<id>` etc.). Opening a record adds it to Recent.
- Responses to an older term are dropped (request id check), so a slow answer never overwrites a newer one.

### Safety and errors

- `searchRecords` runs as the signed-in user; RLS limits what comes back, so an N400 end-user gets nothing. Terms under 2 characters make no database call.
- `cleanSearchTerm(raw)`: trim, remove `, ( ) % * \` and `"`, collapse spaces, cut to 100 characters; empty after cleaning → no call. The existing client search (`actions/clients.ts`) and lead search (`actions/leads.ts`), which interpolate the raw term into a PostgREST `or()` filter today, switch to the same function.
- A failed search shows "Search failed. Try again." in the results; pages and commands still work. No hits: "No matches".

## Code

Pure:
- `src/lib/peek/param.ts` — `PEEK_KINDS`, `parsePeek(raw)`, `peekHref(pathname, search, peek | null)`.
- `src/lib/search/term.ts` — `cleanSearchTerm(raw)`, `aNumberVariants(term)`.
- `src/lib/search/commands.ts` — `buildCommands({ isAdmin })`, `filterCommands(commands, term)`.
- `src/lib/search/recent.ts` — `readRecent(storage)`, `pushRecent(storage, item)`: max 5, newest first, de-duplicated by kind+id, corrupt JSON → empty.

Data / server:
- `src/lib/search/search-db.ts` — `searchClients`, `searchCases`, `searchEb3`, `searchLeads` (`Db = Pick<SupabaseClient, 'from'>`), each `limit(5)`.
- `src/actions/search.ts` — `searchRecords(term): Promise<Result<SearchHits>>`, the four in parallel; one failing group → `{ ok: false, error: 'Search failed. Try again.' }`.
- `src/lib/peek/load.ts` — `loadPeek(kind, id)` → the kind's data or `null`.

UI:
- `src/components/ui/command.tsx` — `cmdk` wrapper in the shadcn style.
- `src/components/search/CommandMenu.tsx`, `SearchButton.tsx`, `RecordVisit.tsx` (adds to Recent on render).
- `src/components/peek/PeekSheet.tsx` (open state from the address, close handling), `PeekLink.tsx`, `ClientPeek.tsx`, `CasePeek.tsx`, `Eb3Peek.tsx`, `LeadPeek.tsx`, `PeekUnavailable.tsx`.
- Pages: Clients, Cases, EB-3 (table + `Eb3Kanban`), Leads use `PeekLink` and render `PeekSheet`; detail pages render `RecordVisit`; Dashboard focuses the add-task title on `?add=task`; layout mounts `CommandMenu`; sidebar and mobile nav use `SearchButton`.

All UI copy is English.

## Testing

- `__tests__/lib/peek/param.test.ts` — valid kinds, unknown kind, bad uuid, repeated values ignored; `peekHref` keeps filters and removes only `peek`; `normalizeQuery` ignores `peek`.
- `__tests__/lib/search/term.test.ts` — `, ( ) % * \ "` removed, 100-character cut, Vietnamese letters kept, blank → empty, A-Number variants.
- `__tests__/lib/search/commands.test.ts` — staff do not get admin-only pages (Jobs, Deletion requests); filtering by label.
- `__tests__/lib/search/recent.test.ts` — limit 5, newest first, de-duplicated, corrupt storage → empty.
- `__tests__/actions/search.test.ts` (`fakeSupabase`) — under 2 characters no call; cleaned term reaches the filters; one failing query → error result.
- `__tests__/components/search/*.test.tsx` — ⌘K toggles, `/` ignored inside inputs, empty state groups, Enter navigates, Cmd+Enter goes to the peek address, stale response dropped, "No matches", "Search failed. Try again.".
- `__tests__/components/peek/*.test.tsx` — plain click pushes the peek address, modified click does not; Esc/✕ remove `peek` and keep filters; unavailable state; each kind renders its quick-edit cells.
- Gates: `tsc --noEmit`, `jest`, `eslint` (no more than the 77-problem baseline), `next build`.
- Browser pass as admin: Clients → panel for "doe, john", change phone and back, reload keeps the panel, Back closes it; EB-3 panel from table and Kanban; Lead panel; Cmd+K "doe", "A123456038", "tracker", "New task".

## Risks

- Opening the panel re-renders the list page on the server (one round trip); acceptable for these list sizes.
- Recent lives in one browser; another device starts empty.
- `cmdk` is a new dependency (small, MIT, used by shadcn's Command).
