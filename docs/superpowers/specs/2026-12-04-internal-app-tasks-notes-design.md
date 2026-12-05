# Internal App Part 4: Tasks + Notes — Design

Date: 2026-12-04 · App: `apps/internal_app` (app.mannaos.com) · Redesign part 4 of 5 (parts 1–3 shipped; part 5 side panel + Cmd+K follows).

## Goal

Staff stop forgetting follow-ups and keep a dated history on every record. Success: a staff member adds "Call client about I-864" with a due date on a case in two keystrokes, sees it on the Dashboard and in the bell on the due day, ticks it done; and anyone on the team reads who wrote what, when, on a Case or Client, the way EB-3 already works.

## Decisions (owner, 2026-12-04)

- Purpose: reminders, personal to-dos and record history, equally.
- Tasks are **personal**: the creator owns them, only the owner sees them, no assigning to others. Admins do not see other people's tasks.
- Reminders in the app only: Dashboard "My tasks" plus a row in Notifications (the bell) when a task falls due. No email.
- Case and Client notes become a dated timeline like EB-3's. The old single `notes` text stays and is shown read-only as "Earlier notes".
- Approach: two new tables (`tasks`, `record_notes`) with nullable real foreign keys, at most one record per row; due reminders created when the owner opens the app (no cron).

## Scope

| Where | Tasks panel | Notes panel |
|---|---|---|
| Case detail `/cases/[id]` | yes (my tasks on this case) | yes |
| Client detail `/clients/[id]` | yes (my tasks on this client) | yes |
| EB-3 detail `/eb3/[id]` | yes, above the Timeline | no — EB-3 notes stay in `eb3_events` |
| Dashboard | "My tasks" (all my open tasks) | — |
| Sidebar | red count on Dashboard: overdue + due today | — |

Out of scope: a separate all-tasks page, assigning tasks, recurring tasks, due times, task descriptions, editing a note after posting, a client-visible flag on Case/Client notes, email reminders, notes on Leads or Jobs.

## Data (migration 024)

### `public.tasks`

| Column | Type | Rule |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `owner_id` | uuid NOT NULL | default `auth.uid()`, FK `profiles(id)` ON DELETE CASCADE |
| `title` | text NOT NULL | trimmed length 1–200 |
| `due_on` | date | nullable |
| `done_at` | timestamptz | nullable; set = done |
| `case_id` | uuid | FK `cases(id)` ON DELETE CASCADE |
| `client_id` | uuid | FK `clients(id)` ON DELETE CASCADE |
| `eb3_case_id` | uuid | FK `eb3_cases(id)` ON DELETE CASCADE |
| `notified_on` | date | nullable; the day a due reminder was created |
| `created_at` | timestamptz NOT NULL | `now()` |

- CHECK `num_nonnulls(case_id, client_id, eb3_case_id) <= 1`.
- Index on `(owner_id, done_at, due_on)` and on each record FK.
- RLS: SELECT / INSERT / UPDATE / DELETE only where `owner_id = auth.uid()` AND `is_staff_or_admin()`. `REVOKE ALL ON tasks FROM authenticated, anon`, then `GRANT SELECT, INSERT, UPDATE, DELETE TO authenticated`.

### `public.record_notes`

| Column | Type | Rule |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `author_id` | uuid | default `auth.uid()`, FK `profiles(id)` ON DELETE SET NULL |
| `body` | text NOT NULL | trimmed length 1–5000 |
| `case_id` | uuid | FK `cases(id)` ON DELETE CASCADE |
| `client_id` | uuid | FK `clients(id)` ON DELETE CASCADE |
| `created_at` | timestamptz NOT NULL | `now()` |

- CHECK `num_nonnulls(case_id, client_id) = 1`.
- Index on each FK with `created_at`.
- RLS: SELECT and INSERT for `is_staff_or_admin()` (INSERT also requires `author_id = auth.uid()`); DELETE for admins only; no UPDATE. `REVOKE ALL … FROM authenticated, anon`, then `GRANT SELECT, INSERT, DELETE TO authenticated`.

### `public.notify_due_tasks()`

`SECURITY DEFINER`, `SET search_path = ''`, returns the number of reminders created.

- Does nothing (returns 0) unless `is_staff_or_admin()`.
- "Today" = `(now() AT TIME ZONE 'America/Chicago')::date`.
- For the caller's tasks with `due_on <= today`, `done_at IS NULL` and (`notified_on IS NULL` or `notified_on < due_on`): insert `notifications(staff_id = auth.uid(), type = 'task_due', entity_id = task id, message = 'Task due: ' || title)` and set `notified_on = today`. One reminder per task per due date; moving the due date later re-arms it.
- `REVOKE ALL ON FUNCTION … FROM PUBLIC, anon; GRANT EXECUTE … TO authenticated`.

No change to `notifications` (its FK already points to `profiles`; staff may not insert into it directly, which is why the function exists). No change to `eb3_events`, `cases.notes` or `clients.notes`.

The owner runs the migration in the Supabase SQL editor; the agent then runs the 4-role matrix (admin, staff, signed-in client, anon) and the advisors.

## Code

### Pure rules

- `src/lib/tasks/validation.ts` — `parseTaskTitle(raw)` (trim, 1–200, "Title is required." / "Title is too long (at most 200 characters)."), `parseDueOn(raw)` (blank → null; else the existing `parseDeadline` rule, message "Due date must be a real date (YYYY-MM-DD)."), `parseTaskLink(input)` → `{ case_id | client_id | eb3_case_id | none }` with uuid checks and at most one link ("A task can link to one record only.").
- `src/lib/tasks/groups.ts` — `groupTasks(tasks, today)` → `{ overdue, today, upcoming, noDate }`; `upcoming` = next 7 days; later-dated open tasks are not listed on the Dashboard. `todayInTexas(now: Date)` → `YYYY-MM-DD`. `dueTone(due_on, today)` → `'overdue' | 'today' | null`.
- `src/lib/notes/validation.ts` — `parseNoteBody(raw)` (trim, 1–5000, "Write something first." / "Note is too long (at most 5000 characters).").

### Data layer

`src/lib/tasks/tasks-db.ts` and `src/lib/notes/notes-db.ts` (`Db = Pick<SupabaseClient, 'from' | 'rpc'>`): list my tasks (all open, or for one record incl. done), insert, update fields, set done, delete; list notes for a record with author name, insert, delete. Every write uses `.select('id')` and treats zero rows as a refusal.

### Server actions (`'use server'`, return `Result`)

- `src/actions/tasks.ts` — `addTask(input)`, `updateTask(id, field: 'title' | 'due_on', value)`, `setTaskDone(id, done)`, `deleteTask(id)`. Refusal: "Task not found or not editable.". Revalidate `/dashboard` and the linked record's page.
- `src/actions/notes.ts` — `addNote(record, body)`, `deleteNote(id)` (admin-checked with `getCurrentAdminId` before the call; RLS also enforces it). Refusal: "Note not found or not deletable.". Revalidate the record's page.
- `src/lib/tasks/reminders.ts` — `runDueReminders(db)` calls the RPC; errors are logged, never thrown.

### Components

- `src/components/tasks/TasksPanel.tsx` (client) — open tasks first, sorted by due date (no date last); "Show done (N)" toggle; row = checkbox (optimistic, reverts with ⚠ and reason on refusal), title and due date as `InlineText` cells from part 3c, due date tinted red when overdue and amber when due today, delete button with a confirm dialog; an add row at the bottom (title + date, Enter adds). Props: `tasks`, `link` (the record, or none on the Dashboard), `showRecord` (Dashboard shows a link to each task's record).
- `src/components/notes/NotesPanel.tsx` (client) — textarea + "Add note" at the top; list newest first with author, relative time and body (`whitespace-pre-wrap`); delete with confirm for admins only; "Earlier notes" block at the bottom when the legacy `notes` text is non-empty.
- Dashboard: a "My tasks" card under the summary row with Overdue / Today / Upcoming / No date groups (up to 10 each, "+N more" text beyond), an add row with no link, and "No open tasks" when empty.
- Layout `(app)/layout.tsx`: calls `runDueReminders` once per load and passes the overdue+today count as the Dashboard sidebar badge (the sidebar already renders `item.badge`).
- Notifications page: a `task_due` row links to the task's record (case, client or EB-3 page), or `/dashboard` when the task has no record or was deleted.

All UI copy is English.

## Error handling

- Bad input: refused at the field before any request, and again on the server.
- Zero rows on write (someone else's task, deleted record, RLS refusal): the readable refusal message; never reported as saved.
- Ticking done: the checkbox changes at once and reverts with ⚠ and the reason if the save fails.
- `notify_due_tasks` failure: logged; the page renders. The reminder is created on a later load.
- Record deleted: its tasks and notes go with it (cascade); a reminder that pointed at a deleted task links to `/dashboard`.

## Testing

- `__tests__/lib/tasks/validation.test.ts`, `groups.test.ts` (Texas midnight edges, exactly one day overdue, no-date, 7-day window), `__tests__/lib/notes/validation.test.ts`.
- `__tests__/actions/tasks.test.ts`, `notes.test.ts` with `fakeSupabase`: bad id or field refused with no call, two links refused, zero rows → refusal message, staff refused on note delete with no call, revalidated paths.
- `__tests__/components/tasks/*.test.tsx`, `notes/*.test.tsx`: add, tick done, revert on refusal, "Show done", overdue tint, admin-only delete, "Earlier notes".
- `__tests__/lib/tasks/migration.test.ts` (source-reading): REVOKE ALL from authenticated and anon on both tables, the one-link CHECKs, function `SECURITY DEFINER` with `SET search_path = ''` and `REVOKE … FROM PUBLIC, anon`.
- Gates: `tsc --noEmit`, `jest`, `eslint` (no more than the 79-problem baseline), `next build`.
- Prod after the owner runs 024: 4-role matrix (admin and staff see only their own tasks; signed-in client and anon get nothing and cannot call the function usefully), Supabase advisors.
- Browser pass as admin: add a task on "doe, john" due today → Dashboard Today group, sidebar badge, bell row; tick done and undo; add a note on the client and delete it; remove every test row afterwards.

## Risks

- No reminder when nobody opens the app; the Dashboard still lists overdue tasks whenever it is opened.
- Two extra small queries per layout load (the RPC and the badge count).
- Personal tasks disappear from view if a staff account is deleted (cascade on `owner_id`); acceptable for personal to-dos.
