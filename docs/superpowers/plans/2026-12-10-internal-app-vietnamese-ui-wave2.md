# Internal App Vietnamese UI — Wave 2 Plan

Spec: `docs/superpowers/specs/2026-12-10-internal-app-vietnamese-ui-design.md`. Builds on wave 1 (`src/i18n/*`, main 59b14911). Glossary `docs/i18n/internal-app-glossary.md`: owner did not change the "(?)" choices on 2026-12-10 → use the current proposals.

Scope (UI text only, behaviour unchanged): Clients (list page, `[id]` detail, `new`, `[id]/edit`, `ClientForm`, `ClientLookup`, `DeleteClientButton`, `PortalAccess`, `ClientPeek` body), tasks (`components/tasks/*`), notes (`components/notes/*`), Dashboard (`dashboard/page.tsx` + `components/dashboard/*`), Notifications page, shared list pieces these pages use (view bar / saved views / filters / bulk bar / inline cells / data-table empty states / pagination) and `PageHeader` breadcrumb label (`t.shell.breadcrumb`). Dates shown on these screens go through `formatDate(iso, lang)`. Label maps in `.ts` (e.g. marital status, task due labels like "Today/Overdue") get per-language versions.

## Tasks
- T1 Shared list pieces + PageHeader breadcrumb.
- T2 Clients pages + components + ClientPeek body.
- T3 Tasks + notes.
- T4 Dashboard + Notifications.
- T5 Run `scripts/i18n-check.ts` on the wave-2 folders (fix leftovers; allow-list official names); `pnpm test`, `type-check`, `build`; lint stays 77. ROADMAP line.

Rules: keys in `en.ts` + `vi.ts` (tsc enforces parity); English default keeps existing tests mostly green — update only text assertions; server action error strings stay for wave 5; no setState in effects; one commit per task.
