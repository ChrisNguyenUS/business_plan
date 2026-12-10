# Internal App: Vietnamese UI (VI / EN switch) — Design

Date: 2026-12-10 · App: `apps/internal_app` · Status: draft, waiting for owner approval.

## Goal

Staff in Vietnam use the whole internal app in Vietnamese; the owner and U.S. staff can keep English. Each person picks their language once; every menu, table, form, button, message and the AI assistant follow it.

Success: a new staff member in Vietnam switches to "Tiếng Việt", then creates a client, opens an EB-3 case and adds a task without meeting an English UI word (record data and official form names excepted).

## Decisions (2026-12-10)

- **Whole app**, delivered in waves (below). Each wave ships on its own; untranslated screens stay English until their wave.
- **Per-person switch**, in the user menu at the bottom of the sidebar: "Tiếng Việt / English". Stored in a cookie `ia_lang` (1 year). No migration: `profiles` is shared with the N400 app and its `preferred_language` must not be touched. If cross-device memory is wanted later, add a staff-only column then.
- **Default: English** when no cookie (owner and current users see no change). A staff invite can tell new VN staff to switch once.
- **No URL change** (no `/vi/...`): it is an internal tool, nothing to index.
- **No new dependency.** Same approach as the website (`apps/website/src/lib/i18n`): typed dictionaries in code. `src/i18n/en.ts` is the source; `src/i18n/vi.ts` must have the same keys (TypeScript enforces it). Server components use `await getT()`; client components use `useT()` from a provider mounted in `(app)/layout.tsx`.
- **Formats follow the language:** dates `dd/MM/yyyy` in Vietnamese, `MM/dd/yyyy` in English (display only; storage stays ISO). Money stays USD.
- **AI assistant follows the language:** card labels/buttons from the dictionary; when the UI is Vietnamese, typed dates like `3/4/1990` are read **day/month** (3 April), and English UI keeps month/day. Ambiguous dates keep the "Kiểm tra ngày" hint and swap button either way.

## What gets translated / what doesn't

Translated: navigation, page titles, table headers, filters and saved-view names that ship with the app, forms (labels, hints, placeholders, validation messages), buttons, empty states, toasts and errors returned by server actions, status/stage labels (via label maps — stored enum values never change), dashboard, Cmd+K, side panel, AI assistant, login page.

Not translated: record data typed by people (names, notes, messages); official form names and numbers (N-400, I-485, I-140, PERM, "Receipt #", USCIS case status text); generated PDFs and USCIS form fields; client-facing emails and the client portal (they already follow the client's own language); log lines.

Terms: one glossary file `docs/i18n/internal-app-glossary.md` (e.g. Client = Khách hàng, Case = Hồ sơ, Lead = Khách tiềm năng, Task = Việc cần làm, Note = Ghi chú, Priority date = Priority date (giữ nguyên), Stage = Giai đoạn). The owner reviews it in wave 1 before the bulk translation.

## Waves

| Wave | Scope | Notes |
|---|---|---|
| 1 | i18n core (`getT`, `useT`, cookie, switch in user menu, date format helper), glossary, app shell: sidebar, mobile nav, Cmd+K, side panel shell, AI assistant (incl. D/M date rule), login | Owner reviews glossary + shell |
| 2 | Clients (list, detail, new/edit form, portal access), tasks & notes, dashboard, notifications | Most-used screens |
| 3 | Cases (list, detail, new, filing, documents), EB-3 (list, Kanban, detail, new, messages, family, payments, milestones) | Stage/status label maps |
| 4 | Leads, consultations, jobs, tracker, PDF generator page, deletion requests, document categories | |
| 5 | Server-action and validation messages across `src/actions` and `src/lib/*/validation.ts` (return message keys, render in the user's language) | Sweep + test that every key exists |

Each wave: replace strings with `t('...')` keys, add EN + VI entries, keep behaviour identical, update tests that match on English text (prefer roles/labels from the dictionary).

## Testing

- Type-level: `vi.ts` satisfies the type of `en.ts` (missing key = compile error).
- Unit: `getT` reads cookie, falls back to English for missing/invalid cookie; date formatter per language; AI date reading D/M vs M/D by language.
- Script `scripts/i18n-check.ts`: flags hard-coded English UI strings left in translated folders (simple JSX text scan) — run per wave.
- Each wave: `pnpm test`, `type-check`, `build`; screenshots of a few screens in both languages.

## Out of scope

Per-user language stored in the database; translating record content; a third language.
