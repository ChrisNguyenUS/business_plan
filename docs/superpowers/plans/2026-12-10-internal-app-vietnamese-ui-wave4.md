# Internal App Vietnamese UI — Wave 4 Plan (remaining pages)

Spec: `docs/superpowers/specs/2026-12-10-internal-app-vietnamese-ui-design.md`. Builds on waves 1–3 (main 6b331006). Same patterns: `src/i18n/*`, glossary `docs/i18n/internal-app-glossary.md`, label maps in `lib/` untouched (UI reads `t.statuses.*` with English fallback), timestamps via `toAppDate`, date-only fields keep the ISO date part.

Scope (UI text only, behaviour unchanged):
- Leads: `leads/page.tsx`, `leads/[userId]` (lead detail dashboard, profiling card, convert to client, follow-ups), `components/leads/*`, `LeadPeek` body. Lead status labels from `@mannaos/n400-growth` stay as-is in that package; translate in the UI via a map.
- Consultations: `consultations/page.tsx`, `components/consultations/*`.
- Jobs: `jobs/page.tsx`, `jobs/[id]`, `jobs/new`, `components/jobs/*` (status badge, progress bar, tracker steps, documents, messages chrome). Business progress tracker templates/step names stored in DB stay as stored.
- Tracker: `tracker/page.tsx` (USCIS tracker chrome; USCIS status text stays English).
- PDF generator page chrome: `pdf-generator/page.tsx`.
- Admin: `deletion-requests/page.tsx` + `components/deletion/*` (incl. `DecisionButtons` action/confirm text), `document-categories/page.tsx` + its components.
- Leftovers noted in earlier waves: `Sheet` close sr-only label, bulk-bar nouns/status labels passed by pages, `JobStatusBadge`.

Not translated: official names, stored record text, emails, client portal, PDFs, USCIS status text.

## Tasks
- T1 Leads + LeadPeek.
- T2 Consultations.
- T3 Jobs.
- T4 Tracker, PDF generator, deletion requests, document categories, leftovers.
- T5 i18n-check over the whole `src/app/(app)` and `src/components` (report anything left anywhere); `pnpm test`, `type-check`, `build`, `lint` (baseline 76, must not grow); add new words to the glossary; ROADMAP line.

Rules: keys in en.ts + vi.ts; grep importers before changing any shared helper's signature (website/N400 app import `@mannaos/n400-growth` — don't change that package's output); no setState in effects; server-action error strings stay for wave 5; one commit per task.
