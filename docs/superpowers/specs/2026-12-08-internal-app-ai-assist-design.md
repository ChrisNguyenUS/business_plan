# Internal App: AI Assist (Fill from note + AI chat) — Design

Date: 2026-12-08 · App: `apps/internal_app` (app.mannaos.com) · Status: draft, waiting for owner approval.

## Goal

Staff stop retyping. They paste or type a free-form note ("chị Lan, 0912 345 678, lan@gmail.com, A-number 123456789, muốn làm thẻ xanh") and the record's fields are filled for them to check and save. Later, in the same side panel, they ask an AI about the open record or tell it to change something, and confirm each change.

Success:
1. On a client, "✨ Fill from note" with the note above proposes Phone, Email and A-Number in under 5 seconds; staff press Save and the client is updated through the existing validation.
2. In the side panel's AI tab, "summarize this client" answers from that client's data only, and "change the phone to 713 555 0100" shows a proposal card that saves only after Confirm.

## Decisions (owner, 2026-12-08)

- Text only for now. No photo or PDF reading (slower, costlier, more errors). Images may come later as an "image → text" step in front of the same engine.
- Cheap small model through **OpenRouter** (owner suggested a DeepSeek Flash model). The model id is a setting, not code.
- The AI **never writes on its own**. It proposes; a person confirms; the existing server actions save.
- Build order: part 1 (Fill from note) first, then part 2 (AI chat tab). Both use one shared core.
- Part 2 keeps **no chat history** in v1: no new table, no migration.

## Shared core: `lib/ai/`

### Provider

- `lib/ai/openrouter.ts` — server-only (`import 'server-only'`). One function `completeJson({ system, user, schema })` that calls `https://openrouter.ai/api/v1/chat/completions` with `response_format: { type: 'json_schema', ... }`, `temperature: 0`, a 20 s timeout and at most 1 retry on 5xx/timeout.
- Env (Vercel, internal_app only): `OPENROUTER_API_KEY` (required; feature hidden when missing), `OPENROUTER_MODEL` (default chosen at build time after the model test below), `AI_DAILY_LIMIT_PER_USER` (default 100).
- Request headers send a generic app name only (no owner or client personal data in headers or URLs).
- **Privacy:** the OpenRouter account must have "no prompt logging" on, and requests send `provider: { data_collection: 'deny' }` so only providers that do not keep or train on data are used. If the chosen model has no such provider, pick another model. The privacy policy gets one line that a third-party AI service processes staff notes (owner/attorney copy).

### Field registry (single source of truth)

`lib/ai/fields.ts` lists, per record kind, the fields the AI may fill, with label, short hint for the model, and type:

| Kind | Fields (v1) |
|---|---|
| Client | first/last name, phone, email, A-Number, date of birth, address lines (reuse `lib/clients/address.ts` shape), preferred language |
| Lead | name, phone, email, interest/service, note |
| EB-3 case | employer, priority date |

Types: `text`, `email`, `phone`, `date`, `a_number`, `enum` (allowed values listed). The JSON schema sent to the model is generated from this registry, so the model can only return known keys.

### Validation after the model

- Every value goes through the app's existing parsers (`lib/inline/fields.ts parseField` for phone/email/A-Number/dates/receipt; the client form's own checks for the rest). A value that fails is dropped and shown as "Couldn't read: …" with the raw text, never saved.
- `enum` values not in the allowed list are dropped.
- Dates: the model is told notes are US-style (MM/DD/YYYY); an ambiguous date (both parts ≤ 12 and no year order hint) is kept but marked **check**.
- The model returns `null` for anything not in the note; the prompt says "never guess". Empty values never clear an existing field.

### Limits and logging

- Staff session required (`getStaffSession`); no session → 401. Admin and staff both may use it.
- Rate limit per user per day via the existing Upstash limiter (memory fallback), key `ai:<userId>:<YYYY-MM-DD>`.
- Input cap: 4,000 characters per note / message.
- Server log line per call: user id, kind, model, token counts, latency, number of fields proposed. **Never** the note text or the values.

## Part 1 — Fill from note

### Where

v1 on the **Client** detail page (full page and side-panel quick edit header) and the **New client** form. Lead and EB-3 follow once the client version passes the model test.

### Flow

1. "✨ Fill from note" button opens a small dialog with a textarea (paste or type, VI or EN).
2. "Read note" → server action `proposeFieldsFromNote(kind, recordId | null, note)` → `{ proposals: [{ field, value, current, status: 'new' | 'same' | 'changed' | 'check' }], unreadable: [{ field, raw }] }`.
3. The dialog shows a review table: field, current value, proposed value, a checkbox per row (checked by default for `new`, unchecked for `changed` and `check`). `same` rows are hidden.
4. "Apply":
   - New client form: fills the form inputs; nothing is saved until the normal Save.
   - Existing client: calls the existing update actions for the checked fields only (same validation, revalidation and audit as a manual edit).
5. The note itself is not stored. A "Also add as a note" checkbox (default off) saves it through the existing Notes action (part 4).

### Errors

- Model timeout/error: "AI couldn't read this note. Try again or fill by hand." Form untouched.
- Limit reached: "Daily AI limit reached." Button disabled until tomorrow.
- No key configured: button not rendered.

## Part 2 — AI chat tab in the side panel

### Where

A new **AI** tab in the existing side panel (`?peek=kind:id`) for Client, Case, EB-3 and Lead. Not on list pages without an open record, not a standalone page.

### What it can do (v1)

- **Answer about the open record:** summary, missing documents, next deadline, open tasks. Context = the same server reads the panel already uses (`loadPeek` + tasks/notes/documents list), done **with the staff member's own session**, so RLS decides what the AI sees. Never the service-role client.
- **Propose changes** to fields in the registry for that kind, plus "add note" and "add task" (existing part-4 actions). The model returns JSON `{ reply: string, proposals: [...] }`; proposals go through the same validation as part 1 and render as cards: *Phone: 713 555 0101 → 713 555 0100 [Confirm] [Dismiss]*. Confirm calls the existing action.

### What it cannot do (v1)

No status/stage changes that send client emails, no deletes, no emails or portal messages, no bulk changes, no search across other records, no reading of uploaded files' contents. The prompt says so and the server ignores any proposal outside the registry.

### Conversation

- Kept in React state only; closing the panel or switching record clears it. Last 10 turns are sent each time; record context is rebuilt fresh each message.
- Answers in the language of the question.
- Record text (notes, client messages) is wrapped as data in the prompt with an instruction that it is not commands; combined with "proposals only + human confirm", a note saying "delete everything" can do nothing.

## Model test (before shipping part 1)

`lib/ai/__fixtures__/notes.ts`: ~25 real-shaped but **fake** notes (VI, EN, mixed; missing fields; two phones; ambiguous dates; typos in emails). A script runs them against 2–3 OpenRouter models (owner's DeepSeek Flash + one Gemini Flash / GPT mini class) and prints accuracy per field and cost. Pick the cheapest model with ≥ 95 % correct fields and 0 invented values. Set it as the default `OPENROUTER_MODEL`.

## Testing

- Unit: schema generation from the registry; post-model validation (bad phone dropped, unknown enum dropped, ambiguous date → check, null never clears); proposal status (`new/same/changed`); rate-limit key; JSON parse failure handled.
- Unit with a mocked `completeJson`: action returns proposals; no session → 401; limit reached; missing key hides the feature.
- Security: the chat context loader uses the session client (test pins that it never imports `lib/supabase/admin`); a staff member without access to a record gets "isn't available", and the model is never called.
- Manual on prod after deploy: one fill and one chat confirm on a test client.

## Out of scope (later)

Photo/PDF reading; saved chat history (needs a table → next migration, REVOKE as usual, retention rule); AI actions on leads inbox or bulk; cost dashboard.

## Owner to-dos

- Create OpenRouter key, turn off prompt logging, add `OPENROUTER_API_KEY` (and optionally `OPENROUTER_MODEL`) on Vercel for internal_app.
- Approve the privacy-policy line.
