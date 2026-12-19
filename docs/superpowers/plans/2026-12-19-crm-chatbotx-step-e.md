# CRM × ChatbotX step E: Chat page + chat numbers in Báo cáo (no Zalo)

Design: `docs/crm/chatbotx-sync-design.md` §6.3 ("trang Chat có lọc + tìm từ khóa; số liệu trong Báo cáo").
Status 2026-12-19: E1 (ad66ae80) and E2 implemented on this branch; not deployed, no migration.
Owner 2026-12-19: do E now, **Zalo OA later** (not in this step). Branch `claude/crm-chatbotx-step-e`. **No migration**
(crm_messages / crm_channel_links / prospect stamps are already readable by CRM users through RLS — confirm in 046/047).

## E1 — trang Chat `/chat` (apps/crm)
- Nav item "Chat" (`MessagesSquare` icon) in `CrmNav` sidebar after Hôm nay; on the mobile tab bar keep 5 tabs — put Chat
  instead of Báo cáo only if it fits the existing layout; otherwise sidebar only + a "Xem tất cả" link from Today's chat lists.
- Server page, one row per **conversation** (crm_channel_links with provider chatbotx, newest activity first):
  avatar/name (link to the prospect), channel, newest message snippet (who: Khách / staff name / Bot), time ago,
  status chip — reuse `chatLists` meaning: **Cần trả lời** / **Khách chưa phản hồi** / **Khách cũ nhắn lại** / none —,
  stage chip, owner name, `ChatbotxLink` button.
- Filters in the URL (searchParams, like OverviewFilters): status (tất cả / cần trả lời / chưa phản hồi / khách cũ nhắn lại),
  owner (admin: anyone; sales: tất cả / của tôi — same rule as reports `scope`), channel (only when >1 channel present).
- Search `q` (≥2 chars, trimmed, max 100): matches customer name / facebook_name / phone **or** message body
  (`crm_messages.body ilike %q%`, escape `%`, `_`, `\` and PostgREST-reserved chars — or use `.ilike` with a safely escaped
  value, never string-built `or(...)` from raw input). Message hits show the matching snippet (the newest matching message)
  with the term highlighted (`<mark>`, text-only, no HTML injection).
- Paging: 50 conversations per page (`?page=`), "Trang sau / Trang trước". Lost/signed customers are included (it is an
  archive) but status chips follow `chatLists` (lost → only "Khách cũ nhắn lại").
- Pure logic in `src/lib/crm/chat-inbox.ts` (row building, status, filter, search escaping, highlight split) with jest tests;
  data in `db.ts` (`chatInboxData`) with error fallbacks like `latestChats` (page still renders, shows a notice).

## E2 — số liệu chat trong Báo cáo (`/reports`)
Same range + staff filters as the page. New card **"Tin nhắn"** in `src/components/reports/ReportCards.tsx`:
- Tin khách gửi (in), tin nhân viên trả lời (out + user), tin bot; số hội thoại có tin trong khoảng; khách mới từ chat
  (crm_prospects created in range whose source/created_by marks ChatbotX — check how 046 marks them).
- **Thời gian phản hồi**: for each inbound run (customer message(s) after a non-customer message or start), time to the next
  human reply (out + user); median and % answered within 1 h / within 24 h (timezone-independent); unanswered count.
  Bot replies do not count as a response.
- Per staff (admin, no staff filter): replies sent (sent_by, plus user replies without sent_by as "Nhân viên khác"),
  failed sends (delivery_failed_at).
- Staff filter = messages with that `sent_by` for reply counts; response time limited to conversations of prospects that
  staff owns.
- Pure metrics in `src/lib/crm/reports/chat-metrics.ts` with jest tests (runs, bot ignored, failed sends ignored for
  response time, unanswered, median even/odd); data read with `readAll` paging in `reportsData` (or a sibling function),
  messages selected without `body` (not needed).

## Rules
Sonnet implements, Opus reviews. No DB writes, no MCP, no deploy, no push. Never log message text or PII. Vietnamese strings
in `src/i18n/vi.ts`. Keep to apps/crm (+ this plan, design doc §6/§7 status line). Tests: `npx jest`, `npx tsc --noEmit`,
`npx eslint src __tests__` in apps/crm. Commits: E1, E2 (+ fixes), each ending with
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
