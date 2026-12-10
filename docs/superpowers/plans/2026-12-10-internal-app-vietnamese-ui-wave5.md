# Internal App Vietnamese UI — Wave 5 Plan (server + validation messages)

Spec: `docs/superpowers/specs/2026-12-10-internal-app-vietnamese-ui-design.md`. Builds on waves 1–4 (main 0cef4b4c).

Goal: every message a staff member can see that comes from `src/actions/*` or `src/lib/**/validation.ts`-style parsers (e.g. `parseField`, `parseTaskTitle`, `parseDueOn`, `parseNoteBody`, EB-3/case/job/client input parsers, AI errors like "Daily AI limit reached.", "Not signed in.", "This record isn't available.") shows in the staff member's language.

## Approach
- Messages become **keys + params** at the source: add `src/i18n/messages.ts` with a typed `MessageKey` union and `msg(key, params?)` → `{ key, params }`; dictionary section `errors.*` in en.ts/vi.ts (functions for params, e.g. `maxChars: (n) => ...`).
- `Result` error shape: keep `error: string` for compatibility, add optional `errorKey`/`errorParams`. Server actions translate before returning: wrap with `translateResult(result, t)` using `getT()` (server cookie), so the client still gets a ready string in `error`. Client-side uses of the same parsers (inline cells, forms validating before submit) render via `useT()` + `errorKey` with `error` as fallback.
- Find every user-facing English string returned/thrown in `src/actions` and parsers (grep `error:`, `fail(`, `ok: false`, `throw new Error(` that reaches UI). Log-only / thrown-to-error-boundary messages may stay English; list them.
- Do not change messages consumed by the client portal, website, emails or the N400 app (grep importers; portal-facing actions keep their current text unless they already have a language).
- AI: errors from `askAssistant`, `askRecordAI`, `proposeClientFieldsFromNote`, `confirmAssistantCard` translated the same way. The hidden model-facing notes stay English.

## Tasks
- T1 Core: messages.ts, errors section, translateResult + client helper, tests (key parity, params).
- T2 Shared parsers (inline fields, tasks, notes, dates, receipts, clients/address/profile) + their actions.
- T3 Cases, EB-3 (incl. family, payments, milestones, documents, messages), jobs, tracker actions.
- T4 Leads, consultations, deletion, document categories, views/favorites, bulk, search, AI actions.
- T5 Scan for leftovers (grep English sentences in actions/lib reachable by UI), `pnpm test`, `type-check`, `build`, `lint` (baseline 76); ROADMAP: mark Vietnamese UI done (all 5 waves).

Rules: behaviour unchanged except message language; tests asserting English messages keep passing with EN default; no setState in effects; one commit per task.
