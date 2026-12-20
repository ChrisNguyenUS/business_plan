# Thiết kế: nối ChatbotX vào CRM (GĐ 5)

Trạng thái (2026-12-18): bước A, A2, B xong — 046–050 trên prod, đồng bộ chạy mỗi 5 phút. Tiếp theo: bước C. Migration kế tiếp **051**.

**054 (2026-12-20):** tên khách theo ChatbotX — `crm_apply_chat_contact` (full_name đổi khi còn trống / "Khách ChatbotX" / bằng tên ChatbotX cũ; tên sales gõ không bị ghi đè), `crm_refresh_chat_contact` + `crm_channel_links.name_checked_at`; mỗi lượt sync đọc lại 40 contact cũ nhất. Migration kế tiếp **055**.
Bản gốc 2026-12-18. Bản này **cập nhật GĐ 5** của spec CRM
(`docs/superpowers/specs/2026-12-14-eb3-sales-crm-design.md` §4.3, Story 5; `crm-L4.md` §A) theo những gì
đọc được trong spec API thật (`https://chat.mannaos.com/api/spec.json`) và mã nguồn ChatbotX
(github.com/ChatbotXIO/ChatbotX, commit bd2a7cdd). Migration kế tiếp: **046**.

## 1. Giữ gì, đổi gì so với GĐ 5 cũ

| GĐ 5 cũ | Bây giờ | Vì sao |
|---|---|---|
| ChatbotX **đẩy** từng tin sang `POST /api/ingest/messages` (HMAC) | CRM **kéo** tin mỗi 5 phút qua API ChatbotX | ChatbotX không có webhook "tin nhắn mới" (xem §2). Đây chính là phương án dự phòng K7 của `crm-L4.md`. |
| Chạy kéo bằng Vercel cron (dự phòng) | Supabase Edge Function `crm-chatbotx-sync` + `pg_cron` | Chạy được mỗi 5 phút; API key ChatbotX chỉ nằm trong secret Supabase |
| RPC `crm_ingest_message` (đổi tên `crm_ingest_chat`, nhận cả một hội thoại) (SECURITY DEFINER, chỉ service_role), advisory lock, `ON CONFLICT DO NOTHING` | **Giữ nguyên** | Chống trùng và ghi đồng thời vẫn cần |
| `crm_channel_links (provider, external_id)` (đã có từ 038) | **Giữ**, dùng `provider = 'chatbotx'`, `external_id` = id contact ChatbotX | Một contact ChatbotX gom mọi kênh (Messenger, Zalo…) của một người |
| `crm_messages` (chưa tạo) | Tạo trong 046, thêm cột kênh + mã hội thoại | Cần cho nút "Mở trong ChatbotX" và lọc theo kênh |
| Khách chưa khớp → **tạo prospect mới** ở bước Mới, chưa ai nhận | **Giữ** | Quyết định cũ của owner (Story 5) |
| Tin của khách không đụng `last_contacted_at`, chỉ `last_inbound_at` | **Giữ** | Khách nhắn không có nghĩa là mình đã liên lạc |
| `last_contacted_at` chỉ từ cuộc gọi/gặp ghi tay (040/041) | **Đổi (owner 2026-12-18):** tin **người** trả lời (`sender_type = user`) cũng tính, dù gửi từ CRM, ChatbotX hay Business Suite. `last_contacted_at = greatest(lần ghi tay reached/refused, last_human_reply_at)` | Ngày liên lạc phải đúng dù nhân viên trả lời ở đâu. Tin bot và tin `api` không tính |
| CRM chỉ đọc tin | **Đổi (owner 2026-12-18):** nhân viên **gửi tin từ CRM** | Không phải nhảy qua ChatbotX cho việc trả lời thường |

## 2. ChatbotX cho phép gì (đã kiểm tra)

- **API:** Bearer token workspace (ChatbotX: Settings → Integrations → API Access Token). 10.000 request/phút.
  - `GET /v1/conversations?dateField=updated&from&to&perPage=500&cursor` — khoảng ngày tối đa **92 ngày**.
  - `GET /v1/conversations/{id}/messages?perPage&cursor` — `id, createdAt, text, messageType (incoming/outgoing/activity),
    senderType (bot/contact/system/user/api), senderId, contentType, contentAttributes, type (message/comment), deletedAt`.
  - `GET /v1/contacts/{id}` — tên, phone, email.
- **Webhook:** chỉ có tag, custom field, newContact, gán người, pipeline, đơn hàng… **không có tin nhắn mới**
  (`packages/events/src/event-type-registry.ts`).
- **Trả lời trong Meta Business Suite có được lưu**, thành `outgoing`, `senderType = user`, `senderId = null`
  → biết là người trả lời, không biết ai. Trả lời trong ChatbotX thì có `senderId`.
- **Gửi tin:** `POST /v1/conversations/{conversationId}/messages` (`text`, tệp qua upload riêng). Token phải **Full access**,
  scope Contacts + Inbox. Tin gửi bằng token **không gắn nhân viên** bên ChatbotX (CRM tự ghi ai gửi). Gửi là bất đồng bộ:
  kênh từ chối thì ChatbotX xóa tin và ghi Error Log.
- **Khung chat Messenger/Instagram** (`docs/messaging-window.md`): ≤ 24 giờ từ tin cuối của khách gửi thường; 24 giờ–7 ngày
  gửi kèm nhãn HUMAN_AGENT (ChatbotX tự gắn); **quá 7 ngày bị chặn** (`409 messagingWindowClosed`). Zalo OA/các kênh khác: không giới hạn ở ChatbotX.
- **Link mở hội thoại:** `https://chat.mannaos.com/space/{workspaceId}/inbox?conversationId={id}`.
- **Zalo:** có Zalo OA (chính thức, nên dùng) và Zalo cá nhân (QR, thư viện không chính thức, dễ bị khóa).
  Tin Zalo đi qua cùng API → sync không cần code riêng. **Làm sau** (owner 2026-12-18).

## 3. Kiến trúc

```
pg_cron (5 phút) → pg_net → Edge Function crm-chatbotx-sync
   → GET ChatbotX /v1/conversations (updated từ mốc − 10 phút)
   → mỗi hội thoại: GET /messages tới khi gặp tin đã có; GET /v1/contacts/{id} khi contact mới
   → RPC crm_ingest_chat(một hội thoại)  (service_role)
   → cập nhật crm_chat_sync_state
```

- **Backfill lần đầu:** lùi từng cửa sổ 92 ngày tới khi không còn hội thoại.
- **Chỉ lấy tin nhắn** (`type = message`, `messageType` incoming/outgoing). Bỏ `activity` và bình luận bài viết ở bản đầu.
- Idempotent: chạy lại bao nhiêu lần cũng không trùng.

## 4. Migration 046 `crm_chatbotx_sync`

**`crm_messages`**
| Cột | Ghi chú |
|---|---|
| `id` uuid PK | |
| `channel_link_id` → `crm_channel_links` ON DELETE CASCADE | tin đi theo link: admin chuyển link sang khách khác thì tin theo |
| `provider` text `'chatbotx'` | |
| `external_message_id` text | UNIQUE (`provider`, `external_message_id`) |
| `external_conversation_id` text | để dựng link mở hội thoại |
| `channel` text | messenger / instagram / zalo / … |
| `direction` text `in` / `out` | |
| `sender_type` text | contact / bot / user / api / system |
| `sender_external_id` text null | nhân viên ChatbotX nếu có |
| `body` text ≤ 5000 | tệp đính kèm: chỉ ghi "[ảnh]" + đường dẫn trong `attachments` jsonb |
| `sent_at` timestamptz, `created_at` | index (`channel_link_id`, `sent_at desc`) |

**`crm_chat_sync_state`** (một dòng): `last_synced_at`, `backfill_cursor`, `backfill_done`, `last_run_at`, `last_error`.

**`crm_prospects`** thêm: `last_outbound_at` (tin cuối mình gửi, bot hoặc người), `last_human_reply_at`.

**RPC `crm_ingest_chat(p jsonb)`** (một hội thoại một lần gọi) — SECURITY DEFINER, `REVOKE ALL FROM PUBLIC, anon, authenticated`,
`GRANT EXECUTE TO service_role`. Theo `crm-L4.md` §A: advisory lock theo contact → tìm `crm_channel_links` →
không có thì khớp `phone_normalized`/email (bỏ khách `lost`) → không có thì tạo prospect (`stage new`,
`source chatbotx`, `source_detail` = tên Page, `owner_id null`) → thêm link → insert tin `ON CONFLICT DO NOTHING`
→ cập nhật `last_inbound_at` / `last_outbound_at` / `last_human_reply_at` bằng `greatest`.

**RLS:** `REVOKE ALL … FROM PUBLIC, anon, authenticated`; `GRANT SELECT` + policy `is_crm_user()` cho đọc;
xóa chỉ admin; ghi chỉ service_role. Không ai sửa tin từ app.

## 5. Tự theo dõi liên lạc

| Hiện ở đâu | Cách tính |
|---|---|
| Lần cuối khách nhắn | `last_inbound_at` |
| Lần cuối mình trả lời | `last_outbound_at` (tách "người trả lời" = `last_human_reply_at`) |
| **Cần trả lời khách** (Hôm nay, đỏ; owner 2026-12-18) | khách nhắn mà chưa người nào trả lời: `last_inbound_at > coalesce(last_human_reply_at, 'epoch')` (tin bot không tính) |
| **Khách không phản hồi** (owner 2026-12-18) | mình (người) đã nhắn, khách chưa trả lời: `last_human_reply_at > coalesce(last_inbound_at, 'epoch')` → danh sách follow-up |
| Dòng thời gian | mỗi ngày có chat → một dòng "Chat Messenger · N tin" trong ActivityFeed |
| Khách mới từ chat | prospect `source chatbotx`, chưa ai nhận → mục "Khách mới chưa ai nhận" đã có |

| **Đã liên lạc / ngày liên lạc cuối** | `last_contacted_at` = greatest(lần ghi tay reached/refused, `last_human_reply_at`) — 047 |

Giai đoạn bán hàng vẫn chuyển tay. Gọi điện/gặp trực tiếp vẫn ghi tay.

## 5b. Gửi tin từ CRM (047 + bước C)

```
CRM (nút Gửi) → Edge Function crm-chatbotx-send (JWT nhân viên; kiểm is_crm_user)
   → tìm hội thoại: tin mới nhất của khách theo kênh đã chọn (crm_messages.external_conversation_id)
   → POST ChatbotX /v1/conversations/{id}/messages
   → RPC crm_ingest_chat với tin vừa gửi: direction out, sender_type user, sent_by = nhân viên
   → stamps: last_outbound_at, last_human_reply_at, last_contacted_at cùng lên
```

- **Migration 047:** `crm_messages.sent_by` (→ profiles, ON DELETE SET NULL; null với tin đồng bộ về).
  `crm_ingest_chat` nhận `sent_by` từng tin (phải là CRM user, sai thì báo lỗi); nếu đồng bộ đã lưu tin đó trước
  (sender_type `api`, sent_by null) thì gắn lại `sent_by` + `sender_type user`. `crm_touch_last_contacted`,
  `crm_ingest_chat`, `crm_move_channel_link` đều tính `last_contacted_at` theo công thức mới.
- Lịch sử hoạt động: tin có `sent_by` hiện "<tên> đã nhắn Messenger" (đọc từ `crm_messages`, không tạo thêm dòng `crm_interactions`).
- Quá 7 ngày (Messenger/Instagram): nút Gửi khóa, hiện "Khung chat đã đóng — gọi điện thay". Lỗi kênh từ chối sau khi gửi:
  lần đồng bộ sau không thấy tin → CRM đánh dấu "Gửi không thành công" (bước C).
  Tin gửi từ CRM được kiểm tra 2–60 phút sau khi gửi (404 rồi xác nhận bằng danh sách tin); kênh từ chối muộn hơn thì không phát hiện.
- Bản đầu: chỉ chữ, không tệp.

## 6. Giao diện CRM

1. Chi tiết khách: tab **Tin nhắn** (chỉ đọc) + nút **Mở trong ChatbotX** (mỗi kênh một nút, mở tab mới).
2. Hôm nay: dòng "💬 Cần trả lời khách" + danh sách "Khách không phản hồi"; mỗi khách có nút **Mở trong ChatbotX** nhảy đúng hội thoại.
3. Sau: trang Chat có lọc + tìm từ khóa; số liệu trong Báo cáo.

## 7. Thứ tự làm

| Bước | Nội dung | Xong khi |
|---|---|---|
| A | Migration 046 + test SQL/RLS | Áp lên prod, ma trận 4 vai trò sạch |
| B | Edge Function sync + backfill + pg_cron | Đủ hội thoại Page Manna, chạy lại không trùng |
| A2 | Migration 047: `sent_by` + công thức `last_contacted_at` mới | Áp lên prod, chạy thử tự hoàn tác đạt |
| C | Tab Tin nhắn + **ô gửi tin** (Edge Function `crm-chatbotx-send`) + nút Mở trong ChatbotX | Gửi từ CRM tới được khách, ngày liên lạc nhảy |
| D | "Cần trả lời khách" + "Khách không phản hồi" ở Hôm nay + dòng chat trong ActivityFeed | |
| E (sau) | Trang Chat, Báo cáo, Zalo OA | |

## 8. Việc owner phải làm (Claude không chạm bí mật)

1. Nối xong Page Manna trên `chat.mannaos.com`.
2. Tạo API Access Token trong ChatbotX (**Full access**, scope **Contacts + Inbox**), tự lưu vào Supabase secret `CHATBOTX_API_TOKEN`
   (Dashboard → Edge Functions → Secrets). Lấy `workspaceId` từ URL ChatbotX (không bí mật).
3. Bật `pg_cron` + `pg_net`: SQL Editor → `create extension if not exists pg_cron; create extension if not exists pg_net;`

## 9. Rủi ro

- **Quyền riêng tư:** yêu cầu xóa dữ liệu Meta phải xóa cả `crm_messages` (xóa prospect là CASCADE).
- **Tạo prospect cho mọi người nhắn** có thể sinh khách rác (spam, hỏi chơi). Sale đánh dấu Mất (lý do Khác) như hiện nay.
- Token ChatbotX gửi được tin (Full access, giới hạn Contacts + Inbox) → chỉ trong secret Supabase; Edge Function gửi kiểm `is_crm_user` trước khi gửi.
- Image `latest` có thể đổi API; sync bỏ qua trường lạ, lưu lỗi vào `crm_chat_sync_state.last_error`.
- Độ trễ tối đa ~5 phút.
- Giữ tin nhắn vô thời hạn, tới khi xóa khách (mặc định; owner đổi nếu muốn).
