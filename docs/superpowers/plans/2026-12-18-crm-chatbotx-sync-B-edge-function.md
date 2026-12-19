# CRM × ChatbotX step B: sync Edge Function + migration 048

Design: `docs/crm/chatbotx-sync-design.md` §2–§3, §7 step B. Branch `claude/crm-chatbotx-sync-b`.
Supabase project `ffsrlmtqzlidnuitkdvw`. Live: 046 + 047. pg_cron 1.6.4, pg_net 0.20.0, supabase_vault are enabled.
Owner already set Edge Function secrets `CHATBOTX_API_TOKEN` (Full access, Contacts + Inbox) and `CHATBOTX_WORKSPACE_ID`.
**Never print, log or commit the token.**

ChatbotX API: base `https://chat.mannaos.com/api`, header `Authorization: Bearer <token>`.
Full OpenAPI spec saved at `/private/tmp/claude-501/s/092889551910/scratchpad/spec.json` (read it; do not commit it).
ChatbotX source at `/private/tmp/claude-501/s/092889551910/scratchpad/src` (e.g. `apps/builder/src/features/conversations/api/public.ts`,
`apps/builder/src/features/messages/api/public.ts`, `apps/builder/src/features/messages/schema/public.ts`).

`crm_ingest_chat(p jsonb)` input (one conversation per call, ≤ 500 messages, service_role only):
```json
{ "contact": { "external_id": "<chatbotx contact id>", "name": "", "phone": "", "email": "", "page_name": "" },
  "conversation": { "external_id": "<conversation id>", "channel": "messenger" },   // channel ~ ^[a-z_]{1,40}$
  "messages": [ { "external_id": "", "direction": "in|out", "sender_type": "contact|bot|user|api|system",
                  "sender_external_id": null, "body": "", "attachments": [], "sent_at": "<iso>" } ] }
```
Invalid input raises `crm_ingest_invalid` (SQLSTATE 23514). Returns `{prospect_id, created_prospect, inserted}`.
`crm_chat_sync_state` (one row id=1): `last_synced_at, backfill_before, backfill_done, last_run_at, last_error (≤2000), updated_at`; service_role has ALL.

## Task 1 — Migration 048 `crm_chatbotx_cron_auth` (no cron schedule yet)

File `apps/internal_app/supabase/migrations/048_crm_chatbotx_cron_auth.sql`, `BEGIN; … COMMIT;`, **no word DROP anywhere**.
- Create a vault secret named `crm_chatbotx_sync_secret` with a random value, only if absent:
  `PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'crm_chatbotx_sync_secret', '…')` inside a DO block guarded by
  `NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'crm_chatbotx_sync_secret')`. Nobody ever sees the value.
- `public.crm_chat_sync_authorized(p_secret text) RETURNS boolean` — `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public`,
  compares to `vault.decrypted_secrets` (name above); false when `p_secret` null/empty. `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE … TO service_role`.
- Header comment: purpose, owner runs it in SQL editor, next migration 049 (the cron schedule).
- Jest string test `apps/internal_app/__tests__/lib/crm/migration-048.test.ts` in the style of `migration-047.test.ts`:
  revoke/grant lines, SECURITY DEFINER + search_path, no `DROP`, idempotent secret guard.

## Task 2 — Edge Function `crm-chatbotx-sync` (Deno)

Folder `apps/internal_app/supabase/functions/crm-chatbotx-sync/`:
- `chatbotx.ts` — tiny typed client: `listConversations({from,to,cursor})`, `listMessages(conversationId, cursor)`,
  `getContact(id)`. Read exact params, pagination fields, max `perPage`, sort order and response shapes from spec.json.
  `listConversations` must use `dateField=updated`, `kind=direct`, and `resolution=all` (default excludes archived — we need them).
  Retry 429/5xx up to 3 times with backoff; throw a `TransientError` after that; 4xx → `PermanentError`.
- `map.ts` — **pure** functions, no I/O:
  - `mapChannel(raw) → string` (lowercase, non `[a-z_]` → `_`, trim to 40, fallback `unknown`).
  - `mapMessage(m) → IngestMessage | null`: skip `type !== 'message'` (comments), `messageType` not incoming/outgoing (activity),
    `deletedAt` set. incoming→`in`, outgoing→`out`. `senderType` kept if in the 5 allowed values else skip message.
    Text body; non-text content → body like `[ảnh]` / `[tệp]` / `[video]` / `[âm thanh]` / `[tin nhắn]` (+ text if any), attachment URLs into
    `attachments` (only `{type,url}`), body cut to 5000 chars. Never send `sent_by` (sync never attributes staff).
  - `buildPayloads(contact, conversation, messages) → payload[]` chunks of ≤ 500.
  - `nextBackfillWindow(state, now)` and `incrementalWindow(state, now)` (see algorithm).
- `index.ts` — handler:
  1. Only `POST`. Read header `x-sync-secret`; create service-role client (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`);
     `rpc('crm_chat_sync_authorized', {p_secret})` must be `true`, else 401 with no detail. Missing ChatbotX env → 500 `not_configured`.
  2. Load state row. Time budget 110 s from start: stop starting new conversations after it.
  3. **Incremental** (only when `last_synced_at` not null): window `[last_synced_at − 10 min, runStart]`.
  4. **Backfill** (when `backfill_done` false): `before = backfill_before ?? runStart`; window `[before − 92 days, before)`.
     Zero conversations in the window → `backfill_done = true`. Window fully processed → `backfill_before = before − 92 days`.
     First run ever: `last_synced_at` is null → after the run set it to `runStart` (backfill covers everything older).
  5. Per conversation: page messages newest-first (or as the API orders them) and stop once a page is entirely older than the
     window start − 10 min (ingest is idempotent, overlap is fine). Get contact once per contactId per run (cache).
     `rpc('crm_ingest_chat', {p})` per chunk.
  6. Errors: `crm_ingest_invalid` or `PermanentError` on one conversation → skip it, remember a short error. `TransientError` →
     stop the run and **do not** advance `last_synced_at` / `backfill_before` for the unfinished window. Budget hit mid-window → same.
  7. Write state: `last_run_at = now`, `last_error` = joined short errors (≤ 2000) or null, `last_synced_at = greatest(old, runStart)`
     only if incremental finished, backfill fields as above, `updated_at = now`.
  8. Respond 200 JSON `{conversations, inserted, created_prospects, skipped, backfill_done, partial}` — counts only, no message text, no PII.
  Never log message bodies, names, phones, emails or the token.
- `config.toml` or deploy note: `verify_jwt = false` (auth is the vault secret).
- Deno tests `map_test.ts` for every pure function (direction mapping, skip rules, attachments label, 5000 cut, chunking 1001 → 3,
  channel sanitising, both windows incl. first run / done / partial). Run: `deno test apps/internal_app/supabase/functions/crm-chatbotx-sync/`.
  Also `deno check index.ts`.

## Task 3 — Controller (not the implementer)

1. Opus review of Tasks 1–2.
2. Owner runs 048 in SQL editor (rollback dry-run first if asked).
3. Deploy the function (`verify_jwt false`) after owner OK; trigger once with
   `select net.http_post(url := 'https://ffsrlmtqzlidnuitkdvw.supabase.co/functions/v1/crm-chatbotx-sync', headers := jsonb_build_object('content-type','application/json','x-sync-secret',(select decrypted_secret from vault.decrypted_secrets where name='crm_chatbotx_sync_secret')), body := '{}'::jsonb, timeout_milliseconds := 120000)`
   and read `net._http_response` + `crm_chat_sync_state`; repeat until `backfill_done`; run again → `inserted = 0`.
4. Migration 049: `cron.schedule('crm-chatbotx-sync', '*/5 * * * *', <the http_post above>)`.
5. ROADMAP + design doc status; next migration 050.
