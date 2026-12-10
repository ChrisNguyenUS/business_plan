# Internal App Vietnamese UI — Wave 3 Plan (Cases + EB-3)

Spec: `docs/superpowers/specs/2026-12-10-internal-app-vietnamese-ui-design.md`. Builds on waves 1–2 (main 6f1cd3e6): `src/i18n/*` (useT/getT/getLang, formatDate/formatDateShort/formatTimeAgo/toAppDate), glossary `docs/i18n/internal-app-glossary.md`.

Scope (UI text only, behaviour unchanged):
- Cases: `cases/page.tsx`, `cases/[id]`, `cases/new`, `cases/[id]/filing/[formId]`, `cases/[id]/pdf/[formId]` page chrome (not the PDF/USCIS form field content), `components/cases/*`, `components/filing/*` chrome, `components/documents/*`, `CasePeek` body, deletion banner/button (`components/deletion/*`).
- EB-3: `eb3/page.tsx` (table + Kanban), `eb3/[id]`, `eb3/new`, `eb3/messages`, `components/eb3/*` (stages, milestones, family/dependents, payments, documents, messages, timeline), `Eb3Peek` body.
- Label maps: `CASE_STATUS_TITLES`, `STAGE_LABELS`, `PATH_LABELS`, `CATEGORY_LABELS`, milestone/event/payment-method labels → per-language (keep stored enum values; English map unchanged so the client portal / emails that import them stay English unless they already have their own language). Also AI assistant cards' path/category options.
- Timestamps shown → `toAppDate`/`formatDate*` (Texas date), dates-only (priority date etc.) keep ISO date part.

Not translated: official names (N-400, I-485, I-140, I-797, PERM, ETA-9089, NVC, DS-260, Priority date, Receipt #, USCIS, Visa Bulletin), stored record text, client messages, PDFs, emails/portal.

## Tasks
- T1 Label maps (per-language) + chips/selects using them.
- T2 Cases pages + components + CasePeek + documents + deletion pieces.
- T3 EB-3 list/Kanban/new + Eb3Peek.
- T4 EB-3 detail (all sections) + messages page.
- T5 i18n-check on wave-3 folders; `pnpm test`, `type-check`, `build`; lint stays 77; ROADMAP line.

Rules: keys in en.ts + vi.ts; check that any module imported by the client portal or email code still gets English (grep importers of the label maps before changing signatures); no setState in effects; server-action error strings stay for wave 5; one commit per task.
