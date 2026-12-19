# CRM × ChatbotX step D: chat in the activity feed + failed-send marking

Design: `docs/crm/chatbotx-sync-design.md` §5 (Dòng thời gian), §5b (failed sends). Live: 046–050, C1, C2.
Branch `claude/crm-chatbotx-step-d`. Next migration: **051**.

## D1 — chat lines in Lịch sử hoạt động (apps/crm, no migration)
Files: `src/lib/crm/activity.ts` (`ActivityItem`, `ACTIVITY_FILTERS`, `buildActivity`, `filterActivity`),
`src/components/prospects/ActivityFeed.tsx`, the prospect page (already loads `listProspectMessages`), `src/i18n/vi.ts`.
- New item kind `chat`: **one item per (local day in the user's tz, conversation)** with messages that day.
  Text: "Chat Messenger · N tin" (channel label from `vi.chat.channel`), sub-line: who replied that day —
  staff names from `sent_by` ("Quỳnh Trang đã nhắn 2 tin"), "Nhân viên" for human replies without `sent_by`,
  "Bot" count if any; "Khách nhắn N tin". Timestamp = newest message that day. A failed send (D2) adds
  "· 1 tin gửi không thành công" in red.
- New filter `chat` ("Tin nhắn") in `ACTIVITY_FILTERS` with its count; "Tất cả" includes chat items.
- Clicking a chat item opens the Tin nhắn tab/card (or scrolls to it) — reuse the detail tab switching if simple;
  otherwise no detail dialog.
- Pure grouping in `src/lib/crm/chat.ts` (`chatActivity(messages, tz, names)`), jest tests (day boundary in
  Asia/Ho_Chi_Minh vs America/Chicago, multiple conversations, sent_by names, bot counts).

## D2 — mark CRM sends the channel rejected (migration 051 + sync function + UI)
ChatbotX: a message the channel finally rejects is **deleted**; `GET /v1/conversations/{conversationId}/messages/{messageId}`
then answers **404** (spec at `/private/tmp/claude-501/s/092889551910/scratchpad/spec.json`).
- **051 `crm_chat_send_failed`** (`apps/internal_app/supabase/migrations/`, BEGIN/COMMIT, the text DROP must not appear):
  - `ALTER TABLE crm_messages ADD COLUMN delivery_failed_at timestamptz;`
  - `crm_mark_send_failed(p_external_message_id text) RETURNS boolean` — SECURITY DEFINER, `SET search_path = public`,
    REVOKE FROM PUBLIC, anon, authenticated; GRANT service_role. Sets `delivery_failed_at = now()` on the chatbotx row
    when `sent_by IS NOT NULL AND direction='out' AND delivery_failed_at IS NULL`; then **recomputes** that prospect's
    `last_outbound_at` and `last_human_reply_at` from its remaining non-failed messages (max sent_at, same filters as
    046/047: out; out + sender_type user) and `last_contacted_at = GREATEST(newest crm_interactions reached/refused,
    last_human_reply_at)` (copy the 047 formula exactly). Take the same advisory lock as `crm_ingest_chat`
    (`hashtext('chatbotx:' || contact external_id)`). Returns true when a row changed.
  - `crm_ingest_chat` must not resurrect stamps from failed rows: check 047/049's stamp UPDATE uses only the batch;
    a later sync never re-sends a deleted message, so no change is needed there — confirm and note it in the header.
  - Jest string test `apps/internal_app/__tests__/lib/crm/migration-051.test.ts`; rollback dry-run script
    `/private/tmp/claude-501/s/092889551910/scratchpad/dry051.sql` in the style of `dry049.sql` (cases: mark a CRM-sent
    message → stamps fall back to the previous human reply / interaction; second call returns false; bot/customer/
    sync-only rows refused; grants).
- **Sync function** `apps/internal_app/supabase/functions/crm-chatbotx-sync/`: each run, after the windows, check CRM
  sends that are 2–60 minutes old and not failed (service-role select on `crm_messages`: `sent_by is not null`,
  `delivery_failed_at is null`, `sent_at` in that range, max 50): `GET …/messages/{id}`; **404 or `deletedAt` set** →
  `rpc('crm_mark_send_failed')`. Other errors: ignore this run (no marking). Counts in the response (`send_failed`).
  Respect the time budget. Deno tests with a fake client.
- **CRM UI**: `listProspectMessages` selects `delivery_failed_at`; a failed bubble shows "Gửi không thành công" in red
  (muted bubble + icon), and D1's chat line notes it. Today lists need no change (stamps are recomputed).

## Rules
Sonnet implements, Opus reviews. No deploy, no DB/MCP/network calls, no push by the implementer. Never log message text
or PII. Commits: D1, 051 + test, sync change, CRM failed UI — each ending with
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Controller: owner dry-run + apply 051, redeploy sync, merge + push.
