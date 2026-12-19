# CRM × ChatbotX step C2: send a message from the CRM

Design: `docs/crm/chatbotx-sync-design.md` §2 (send API, messaging window), §5b. Builds on live 046–050 and step C1
(`apps/crm/src/components/chat/MessagesCard.tsx`, `src/lib/crm/chat.ts`, `src/lib/crm/db.ts`). Branch `claude/crm-chatbotx-send-c2`.
**No migration** (047 already lets `crm_ingest_chat` take `sent_by`).

ChatbotX: `POST https://chat.mannaos.com/api/v1/conversations/{conversationId}/messages`, header
`Authorization: Bearer <CHATBOTX_API_TOKEN>`, JSON body `{ "text": "<text>" }` → **201** with the stored message
(`id`, `createdAt`, …). `409 messagingWindowClosed` past the channel window (Messenger/Instagram: > 7 days since the
customer's last message). Delivery is async; a later channel rejection deletes the message (not handled in C2).
Spec: `/private/tmp/claude-501/s/092889551910/scratchpad/spec.json`. Secrets `CHATBOTX_API_TOKEN`, `CHATBOTX_WORKSPACE_ID`
are already set on the Supabase project. **Never print, log or commit the token.**

## Task 1 — Edge Function `crm-chatbotx-send`
Folder `apps/internal_app/supabase/functions/crm-chatbotx-send/` (Deno, same style as `crm-chatbotx-sync`; you may import
its `chatbotx.ts` only if it stays simple — otherwise a small `post` helper here). `config.toml`: `verify_jwt = true`.
- POST only. Body `{ prospect_id: uuid, conversation_id: string, text: string }`; text trimmed, 1–1000 chars (ChatbotX cap, UTF-16 units); else 400.
- User client = `createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: req auth header } } })`.
  `auth.getUser()` → user id (401 if none). `rpc('is_crm_user')` must be true (403 otherwise).
- With the **user** client (RLS applies): the conversation must belong to the prospect — a `crm_messages` row with that
  `external_conversation_id` whose `channel_link_id` is a `crm_channel_links` row of that `prospect_id` (provider chatbotx).
  Read the link's `external_id` (contact id) and the conversation's `channel`. Not found → 404.
- POST to ChatbotX (15 s timeout, no retry on 4xx; one retry on 5xx/network). Map: 409 → `{error:'window_closed'}` 409;
  other 4xx → 422 `{error:'rejected'}`; 5xx/network → 502 `{error:'unavailable'}`.
- On 201: **service-role** client `rpc('crm_ingest_chat', { p })` with contact `{external_id: link.external_id}`,
  conversation `{external_id, channel}`, one message `{external_id: String(res.id), direction:'out', sender_type:'user',
  sent_by: <user id from the JWT — never from the body>, body: text, attachments: [], sent_at: res.createdAt}`.
  If ingest fails, still return 200 (the message was sent; the next sync stores it) with `{ok:true, recorded:false}`.
- Response 200 `{ ok: true, recorded: true }`. Logs: status codes only.
- Deno tests for the pure parts (input validation, ChatbotX status → response mapping, ingest payload builder).
  `deno test` + `deno check index.ts`.

## Task 2 — CRM composer (`apps/crm`, Next 16.4.5 — read `apps/crm/AGENTS.md`)
- Server action (follow existing actions' pattern + `action-error.ts`): `sendChatMessage(prospectId, conversationId, text)`
  → gets the user's session access token server-side, `fetch(${SUPABASE_URL}/functions/v1/crm-chatbotx-send)` with
  `Authorization: Bearer <access token>` and `apikey: <anon key>`, maps errors to Vietnamese messages, then
  `revalidatePath` of the prospect page and `/today`. No CORS needed (server to server).
- `src/lib/crm/chat.ts`: `sendWindow(conversation, now)` → `{ open: boolean, humanTagged: boolean }`: Messenger/Instagram
  closed when the newest **inbound** message of that conversation is > 7 days old (or none); 24 h–7 d = open but show a
  hint "Ngoài 24 giờ: tin gửi kèm nhãn hỗ trợ của Meta". Other channels always open. Jest tests.
- MessagesCard: a composer under the **newest** conversation only (client component): textarea (max 1000, Enter = newline,
  button "Gửi"), pending state, error line, clears on success. Closed window → disabled, text
  "Khung chat đã đóng — gọi điện thay". Hide the composer for converted (read-only) prospects.
- Strings in `src/i18n/vi.ts`. jest + `tsc --noEmit` + eslint green.

Commits: one for the Edge Function, one for the CRM side, each ending with
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No deploy, no push, no DB/network calls.

## Task 3 — controller
Opus review → owner OK → deploy `crm-chatbotx-send` (verify_jwt true) → owner sends a real test message to their own
Messenger conversation → check `crm_messages.sent_by` + `last_contacted_at` → merge + push.
