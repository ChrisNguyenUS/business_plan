# Internal App AI Assistant (global chat) — Plan

Spec: `docs/superpowers/specs/2026-12-09-internal-app-ai-assistant-design.md`. App: `apps/internal_app` only. Reuse `src/lib/ai/*` (openrouter, runtime `getAiStaff`/`aiLimiter`, validate, chat, fields). No migration, no new dependency.

## Tasks

### T1 — Tool-calling in `openrouter.ts`
- Add `completeWithTools({ system, messages, tools, env?, fetchImpl? })` → `Result<{ content: string|null, toolCalls: {id,name,arguments: unknown}[], usage }>`. Same timeout/retry/provider privacy as `completeJson`. Parse `choices[0].message.tool_calls` (arguments JSON string → object; bad JSON → that call dropped). Tests with mocked fetch.

### T2 — Tools + action cards `src/lib/ai/assistant/tools.ts` (pure)
- Tool definitions (JSON schema): read `search_records{query}`, `get_record{kind,id}`; write `create_client{...client fields}`, `update_client{client_id, fields}`, `create_case{client_id, case_type}`, `create_eb3_case{client_id, path, category, employer_name}`, `add_task{title, due_on, record_kind?, record_id?}`, `add_note{record_kind:'client'|'case', record_id, body}`.
- Read the real input rules first: `createClient_` / `createCase` / `createEb3Case` FormData field names and enums (case types, EB-3 path/category), `lib/tasks/validation`, `lib/notes/validation`, `lib/inline/fields`.
- `toCard(call)` → `AssistantCard { id, type, title, fields: {key,label,value,type,options?}[], recordRef?, duplicates?: {kind,id,label}[] }` or `null` (invalid/unknown → dropped, reported in reply as "couldn't prepare"). Values validated with the same parsers as parts 1–2; invalid values kept blank + flagged rather than invented.
- Tests incl. forged/unknown tool names, SSN/passport keys ignored.

### T3 — Server loop `src/lib/ai/assistant/run.ts` (deps injected) + action `src/actions/ai-assistant.ts` `askAssistant(messages)`
- Staff/admin only, `isAiConfigured`, `aiLimiter` (1 per user message), last user message ≤ 2,000 chars, last 16 turns (start on a user turn), card results from earlier turns passed back as short assistant notes ("Created client Lan Nguyen id …").
- Loop ≤ 4 rounds: read tool calls executed with session client (`searchRecords`, `loadPeek` → `buildRecordContext`), results appended as `tool` messages wrapped as data; write tool calls → cards, never executed; stop when model returns text or only write calls.
- Duplicate check for `create_client`: `searchRecords` by phone, email, full name → `duplicates`.
- Returns `{ reply, cards }`. Log one line (user id, model, tokens, ms, tool names, card count) — no text/values.
- Tests with fake model: read→answer; write→card not executed; round cap; no session; limit.

### T4 — Confirm `confirmAssistantCard(card)` in same action file
- Re-validate the card fields server-side (browser values are edits, re-parsed); re-check record ids exist via session (`loadPeek`); call the existing action; return `{ ok, created?: {kind,id,href} }`. Rejected types/fields → error. Tests incl. forged ids/types.

### T5 — UI
- `src/components/ai/AssistantProvider.tsx` (context: open/close, prefill text; conversation state lives here so it survives close/reopen; "New chat" clears) mounted once in `(app)/layout.tsx` only when `isAiConfigured()`; `⌘J`/`Ctrl+J` toggles.
- `AssistantSheet.tsx`: Sheet right `sm:max-w-md`, header, messages, cards (`AssistantCardView.tsx`: editable inputs/selects, duplicate list with Open links, [Create]/[Cancel], success → "Created — Open ↗" + feeds result back into conversation), textarea (Enter send, Shift+Enter newline), starter chips.
- Sidebar "✨ AI" button under Search (desktop + mobile nav). Clients list header button "✨ New client from note" → opens with prefill "Tạo khách mới từ note sau:\n". Cmd+K item "Ask AI…" → opens with the typed query.
- No setState in effects. Component test: send → card → edit field → Create calls confirm with edited value.

### T6 — Eval + verify
- Extend `scripts/ai-note-eval.ts` (or `scripts/ai-assistant-eval.ts`) with ~15 commands → expected tool + key fields. Not run in CI.
- `pnpm test`, `pnpm type-check`, `pnpm build`; lint must stay at the 77-problem baseline. ROADMAP line. One commit per task.
