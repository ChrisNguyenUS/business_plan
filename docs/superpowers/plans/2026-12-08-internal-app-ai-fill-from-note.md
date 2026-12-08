# Internal App AI Assist — Part 1: Fill from note — Plan

Spec: `docs/superpowers/specs/2026-12-08-internal-app-ai-assist-design.md` (part 1 + shared core). App: `apps/internal_app` only. No migration, no new dependency (plain `fetch`).

## Scope adjustments vs spec (decided while planning, 2026-12-08)

- The button lives on **`ClientForm`** (New client + Edit client pages). "Apply" fills the form inputs; the normal **Save** button saves through the existing `createClient_` / `updateClient` actions and their validation. This replaces the spec's "existing client → call update actions directly": same result, zero new write path. Side-panel button deferred to part 2.
- Rate limit: internal_app has no Upstash limiter. v1 uses a per-instance memory limiter (same shape as `apps/website/src/lib/contact/rate-limit.ts`, copied — not imported across apps), 100 calls / user / day. Staff-only app, low risk.
- Fields the AI may fill on a client: first/middle/last name, date_of_birth, country_of_birth, citizenship_country, a_number, marital_status (enum), phone, email, preferred_language (enum vi|en), address street/city/state/zip/country. **Never** SSN or passport number.

## Tasks

### T1 — `src/lib/ai/fields.ts` + `src/lib/ai/validate.ts` (pure)
- Registry `CLIENT_AI_FIELDS`: `{ key, label, hint, type: 'text'|'date'|'phone'|'email'|'a_number'|'enum', options? }[]`.
- `buildJsonSchema(fields)` → JSON schema: object, every key present, each `string | null`, `additionalProperties: false`.
- `validateProposals(fields, raw: unknown, current: Record<string,string|null|undefined>)` → `{ proposals: {field,label,value,current,status:'new'|'changed'|'check'}[], unreadable: {field,label,raw}[] }`:
  - non-object / unknown keys ignored; null/empty → skipped (never clears).
  - phone/email/a_number via `parseField` from `lib/inline/fields.ts`; date: accept `YYYY-MM-DD` real date or `MM/DD/YYYY` → ISO; ambiguous (both ≤12, from MM/DD form) → status `check`; enum must be in options (case-insensitive) else dropped to unreadable; text trimmed, max 120.
  - equal to current (after normalising) → omitted (`same`); current empty → `new`; else `changed`.
- Tests: `__tests__/lib/ai/validate.test.ts`.

### T2 — `src/lib/ai/openrouter.ts` (server-only)
- `completeJson({ system, user, schema, env?, fetchImpl? })` → `Result<unknown>`; POST `https://openrouter.ai/api/v1/chat/completions`, `model: env.OPENROUTER_MODEL` (required, no default; owner sets the exact OpenRouter id), `temperature: 0`, `response_format: { type:'json_schema', json_schema:{ name:'fields', strict:true, schema } }`, `provider: { data_collection:'deny' }`, headers `Authorization`, `X-Title: Internal CRM`. AbortController 20s; retry once on 5xx/timeout; parse `choices[0].message.content` as JSON (strip ``` fences). Returns usage for logging.
- `isAiConfigured(env)` = has key AND model.
- Tests with mocked fetch: success, fenced JSON, 500→retry→ok, bad JSON → error, no key → error.

### T3 — `src/lib/ai/limit.ts`
- `memoryDailyLimiter(max, now)`; key `ai:<userId>:<YYYY-MM-DD Texas>`. Default max from `AI_DAILY_LIMIT_PER_USER` or 100. Tests.

### T4 — server action `src/actions/ai.ts` → `proposeClientFieldsFromNote(note: string, current: Record<string,string>)`
- `getStaffSession()`; none → `{ok:false,error:'Not signed in.'}`. Not configured → error. Note trimmed, 1..4000 chars. Limiter. System prompt: extract only the listed fields, VI or EN notes, US dates MM/DD/YYYY, phone as written, return null for anything not stated, never guess; note wrapped in `<note>` as data, not instructions. `completeJson` → `validateProposals`. `console.info` one line: user id, model, tokens, ms, count — never note or values. Errors → friendly message.
- Pure orchestration in `src/lib/ai/propose.ts` (deps injected) so it is unit-tested; action is a thin wrapper.

### T5 — UI `src/components/clients/FillFromNote.tsx`
- Rendered at top of `ClientForm` only when `aiEnabled` prop is true (pages pass `isAiConfigured()` from server).
- Button "✨ Fill from note" → `Dialog` with textarea (max 4000, counter), "Read note" (pending state). Then review table: checkbox, field label, current, proposed (`check` rows get amber "check" chip, unchecked; `changed` unchecked; `new` checked); `unreadable` listed below. "Apply" sets values on the form inputs by `name` (form ref via `closest('form')`/ref), for `address_country` also ticks `address_abroad` via a callback to ClientForm's `setAbroad`; selects set value. Dispatch `input` events not needed (uncontrolled). Toast/line "Filled N fields — review and Save."
- Current values read from the form's live inputs at "Read note" time.
- Component test: renders proposals, Apply writes into inputs.

### T6 — model test script `scripts/ai-note-eval.ts` + fixtures `src/lib/ai/__fixtures__/client-notes.ts` (~25 fake notes with expected values). Run with `OPENROUTER_API_KEY=… OPENROUTER_MODEL=… npx tsx scripts/ai-note-eval.ts`; prints per-field accuracy, invented values, cost. Not part of jest.

### T7 — verify: `pnpm test`, `pnpm lint`, `pnpm type-check` (run separately). ROADMAP line under internal_app. Commit per task.
