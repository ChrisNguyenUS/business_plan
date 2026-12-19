# CRM × ChatbotX step C1: messages tab, chat follow-up lists, "Mở trong ChatbotX"

Design: `docs/crm/chatbotx-sync-design.md` §5, §6 (owner decisions 2026-12-18). App: `apps/crm` (Next 16.4.5 — read
`apps/crm/AGENTS.md` / `node_modules/next/dist/docs/` before Next-specific code). Branch `claude/crm-chatbotx-step-c`.
**No migration** unless unavoidable (next would be 051 — ask the controller first). Sending from the CRM is step C2, not here.

Live data (prod, read via RLS as a CRM user): `crm_messages` (046/047: `channel_link_id, external_conversation_id, channel,
direction in|out, sender_type contact|bot|user|api|system, sent_by uuid null, body, attachments jsonb [{type,url}], sent_at`),
`crm_channel_links (prospect_id, provider 'chatbotx', external_id, display_name)`, prospect columns `last_inbound_at`,
`last_outbound_at`, `last_human_reply_at`, `last_contacted_at`, `stage`, `stage_changed_at`, `owner_id`.
Today: ~68 linked prospects, 967 messenger messages.

## Owner rules (2026-12-18)
- **Cần trả lời khách**: open stage (`OPEN_STAGES`), `last_inbound_at > coalesce(last_human_reply_at, epoch)` (bot replies do
  not count). Oldest waiting first; show "chờ X giờ/ngày". Red, top of Today.
- **Khách không phản hồi**: open stage, `last_human_reply_at > coalesce(last_inbound_at, epoch)` and the human reply is
  ≥ 24 h old (fresh replies are not "silent" yet). Oldest silence first; show "im lặng X ngày".
- Lost and signed prospects are in neither list.
- **Khách cũ nhắn lại**: `stage = 'lost'` and `last_inbound_at > stage_changed_at` and
  `last_inbound_at > coalesce(last_human_reply_at, epoch)`. Small section on Today + a badge on the prospect header. Sale
  decides to reopen (existing stage controls); nothing automatic.
- Lists follow the same "mine / all" scoping Today already uses (read `src/lib/crm/today.ts`, `TodayBoard.tsx`).
- Every row and the messages tab have **Mở trong ChatbotX**: `https://chat.mannaos.com/space/{workspaceId}/inbox?conversationId={external_conversation_id}`
  of the prospect's latest conversation (per channel if several), `target="_blank" rel="noopener noreferrer"`.
  `workspaceId` from `process.env.NEXT_PUBLIC_CHATBOTX_WORKSPACE_ID`; if unset, hide the button (never crash). Add it to
  `.env.example` if the app has one. Check the CSP in the app does not block this navigation.

## Tasks
1. **Pure logic + tests** (`src/lib/crm/chat.ts`, jest in the app's existing style):
   `chatLists(prospects, now, mineOnly)` → `{ needsReply, silent, lostReturned }` with wait/silence durations;
   `chatUrl(workspaceId, conversationId)`; `groupThread(messages)` → conversations (by `external_conversation_id`, newest
   conversation first, messages oldest→newest inside) with day separators; sender label: contact = customer name,
   bot = "Bot", user with `sent_by` = staff name (use `src/lib/crm/team.ts`), user without = "Nhân viên", api = "CRM".
2. **Data access** in `src/lib/crm/db.ts` (follow its patterns): load the new prospect columns where Today/prospects are
   loaded; `listProspectMessages(prospectId, limit 500)` via `crm_channel_links` → `crm_messages`; latest conversation id
   per prospect for the listed rows (one query for all ids, not N queries).
3. **Today**: three sections above or beside the existing ones (match `TodayBoard` / existing card style and the brand
   theme; Vietnamese strings in `src/i18n/vi.ts`). Each row: customer cell (reuse `CustomerCell`), wait/silence time,
   owner, last message snippet (≤ 80 chars, from the latest message), Mở trong ChatbotX. Empty state per section. Long
   lists: show 10, "Xem thêm".
4. **Prospect detail**: a **Tin nhắn** tab/card (read-only, follow the existing detail layout in `src/components/prospects/detail`):
   bubbles (customer left, staff/bot right, bot visually muted), timestamps in the user's timezone helper (`src/lib/crm/tz.ts`),
   attachments as label + link, newest at the bottom, scroll container. Header: channel + Mở trong ChatbotX. Empty: "Chưa có tin nhắn".
   Header badge "Khách cũ nhắn lại" when the rule above holds.
5. Run the app's lint, `tsc --noEmit`, jest. Commit atomically (logic+tests, data, Today UI, detail UI), each ending with
   `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push.

Never render or log message bodies anywhere except these screens; no PII in console logs.
