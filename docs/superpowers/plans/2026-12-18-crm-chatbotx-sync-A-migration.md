# CRM × ChatbotX — bước A: migration 046 `crm_chatbotx_sync`

Thiết kế: `docs/crm/chatbotx-sync-design.md`. Spec gốc: `docs/superpowers/specs/2026-12-14-eb3-sales-crm-design.md` §4.3, `crm-L4.md` §A.
Nhánh: `claude/crm-chatbotx-sync`. Không đụng `apps/crm`, `apps/website`.

## Files

- Create `apps/internal_app/supabase/migrations/046_crm_chatbotx_sync.sql`
- Create `apps/internal_app/__tests__/lib/crm/migration-046.test.ts` (đọc file SQL bằng regex, giống `migration-040.test.ts`)

## Global constraints

- Một transaction `BEGIN; … COMMIT;`. Header comment giống 045 (mô tả bảng, cột, quy tắc quyền).
- Bảng mới: `ENABLE ROW LEVEL SECURITY`; `REVOKE ALL … FROM PUBLIC, anon, authenticated`; `GRANT ALL … TO service_role`; rồi chỉ grant những gì ghi dưới đây.
- Mọi function mới: `SET search_path = public`. SECURITY DEFINER → `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated` (RPC chỉ service_role gọi) + `GRANT EXECUTE … TO service_role`.
- Policy dùng `(SELECT public.is_crm_user())` / `(SELECT public.is_admin())`, không bao giờ `auth.role()`.
- Không thêm grant INSERT/UPDATE cho authenticated trên bất kỳ cột mới nào.
- Lệnh: `cd apps/internal_app && npx jest __tests__/lib/crm/migration-046.test.ts` (chạy riêng, không nối `&&`).
- Commit kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Nội dung migration

### 1. Cột mới trên `crm_prospects` (hệ thống ghi, sale chỉ đọc qua SELECT bảng đã có)

```sql
ALTER TABLE public.crm_prospects
  ADD COLUMN last_outbound_at    timestamptz,   -- tin cuối mình gửi (bot hoặc người)
  ADD COLUMN last_human_reply_at timestamptz;   -- tin cuối người gửi (sender_type = 'user')
```
`last_inbound_at` đã có từ 038.

### 2. Bảng `crm_messages`

| Cột | Kiểu / ràng buộc |
|---|---|
| `id` | uuid PK default `gen_random_uuid()` |
| `channel_link_id` | uuid NOT NULL → `crm_channel_links(id)` ON DELETE CASCADE |
| `provider` | text NOT NULL CHECK IN (`'chatbotx'`) |
| `external_message_id` | text NOT NULL, độ dài btrim 1–200 |
| `external_conversation_id` | text NOT NULL, độ dài btrim 1–200 |
| `channel` | text NOT NULL, `^[a-z_]{1,40}$` |
| `direction` | text NOT NULL CHECK IN (`'in'`, `'out'`) |
| `sender_type` | text NOT NULL CHECK IN (`'contact'`, `'bot'`, `'user'`, `'api'`, `'system'`) |
| `sender_external_id` | text NULL, ≤ 200 |
| `body` | text NOT NULL DEFAULT `''`, ≤ 5000 |
| `attachments` | jsonb NOT NULL DEFAULT `'[]'`, `jsonb_typeof = 'array'` |
| `sent_at` | timestamptz NOT NULL |
| `created_at` | timestamptz NOT NULL DEFAULT now() |
| | `CONSTRAINT crm_messages_provider_external_key UNIQUE (provider, external_message_id)` |

Tin gắn với **link**, không gắn thẳng prospect: admin chuyển link sang khách khác thì tin đi theo.
Index: `(channel_link_id, sent_at DESC)`, `(external_conversation_id)`.

Quyền: `GRANT SELECT, DELETE TO authenticated`; policy `"crm_messages crm read"` SELECT `is_crm_user()`; `"crm_messages admin delete"` DELETE `is_admin()`. Không INSERT/UPDATE.

### 3. Bảng `crm_chat_sync_state` (một dòng)

```sql
id              smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
last_synced_at  timestamptz,           -- mốc "updated" đã kéo xong
backfill_before timestamptz,           -- cửa sổ backfill kế tiếp kết thúc ở đây (NULL = chưa bắt đầu)
backfill_done   boolean NOT NULL DEFAULT false,
last_run_at     timestamptz,
last_error      text CHECK (last_error IS NULL OR char_length(last_error) <= 2000),
updated_at      timestamptz NOT NULL DEFAULT now()
```
`INSERT INTO public.crm_chat_sync_state (id) VALUES (1);` trong migration.
Quyền: `GRANT SELECT TO authenticated` + policy SELECT `is_admin()`. Ghi chỉ service_role.

### 4. RPC `crm_ingest_chat(p jsonb) RETURNS jsonb` — SECURITY DEFINER, plpgsql

Input (một hội thoại một lần gọi; Edge Function bước B sẽ gọi):
```json
{
  "contact":      { "external_id": "…", "name": "…|null", "phone": "…|null", "email": "…|null", "page_name": "…|null" },
  "conversation": { "external_id": "…", "channel": "messenger" },
  "messages": [
    { "external_id": "…", "direction": "in|out", "sender_type": "contact|bot|user|api|system",
      "sender_external_id": "…|null", "body": "…", "attachments": [], "sent_at": "ISO 8601" }
  ]
}
```
Output: `{"prospect_id": uuid, "created_prospect": bool, "inserted": int}`.

Các bước (theo `crm-L4.md` §A, thay provider = `'chatbotx'`):
1. Kiểm tra: `contact.external_id`, `conversation.external_id` không rỗng; `jsonb_typeof(messages) = 'array'`, tối đa 500 phần tử. Sai → `RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation'`. (Các CHECK của bảng bắt phần còn lại.)
2. `PERFORM pg_advisory_xact_lock(hashtext('chatbotx:' || contact.external_id));`
3. `SELECT id, prospect_id FROM crm_channel_links WHERE provider = 'chatbotx' AND external_id = contact.external_id`.
4. Không có link:
   - Khớp prospect: số điện thoại (`regexp_replace(phone, '\D', '', 'g')`, chỉ khi ≥ 7 chữ số) = `phone_normalized`; nếu không có thì `lower(btrim(email)) = lower(btrim(crm_prospects.email))`. Cả hai bỏ khách `stage = 'lost'`, `ORDER BY created_at LIMIT 1`.
   - Không khớp → `INSERT crm_prospects (full_name, phone, email, source, source_detail, stage)` với `full_name = COALESCE(NULLIF(left(btrim(name), 200), ''), 'Khách ChatbotX')`, `phone = left(phone, 40)`, `email = left(email, 200)`, `source = 'chatbotx'`, `source_detail = left(page_name, 200)`, `stage = 'new'`, `owner_id` để NULL. `created_prospect = true`.
   - `INSERT crm_channel_links (prospect_id, provider, external_id, display_name) VALUES (…, 'chatbotx', …, left(name, 200))`.
5. Thêm tin: `INSERT INTO crm_messages (…) SELECT … FROM jsonb_to_recordset(messages) … ON CONFLICT (provider, external_message_id) DO NOTHING`; `body` = `left(COALESCE(body, ''), 5000)`; `GET DIAGNOSTICS v_inserted = ROW_COUNT`.
6. Cập nhật prospect của link, chỉ khi giá trị mới lớn hơn (dùng `GREATEST`, NULL-an-toàn), tính từ **mọi** tin trong batch:
   - `last_inbound_at` ← max `sent_at` với `direction = 'in'`
   - `last_outbound_at` ← max `sent_at` với `direction = 'out'`
   - `last_human_reply_at` ← max `sent_at` với `direction = 'out' AND sender_type = 'user'`
   - `UPDATE … WHERE id = v_prospect AND (một trong ba cột thực sự tăng)` để không chạm `updated_at` khi không có gì mới.
   - **Không** đụng `last_contacted_at`.
7. Trả về JSON.

`REVOKE EXECUTE ON FUNCTION public.crm_ingest_chat(jsonb) FROM PUBLIC, anon, authenticated; GRANT EXECUTE … TO service_role;`

## Task 1 — test trước (đỏ)

`migration-046.test.ts`, các `it`:
1. Tạo `crm_messages` có RLS, REVOKE ALL FROM PUBLIC/anon/authenticated, GRANT ALL service_role, chỉ `SELECT, DELETE` cho authenticated, không có dòng GRANT INSERT/UPDATE nào nhắc `crm_messages`.
2. Policy đọc dùng `is_crm_user()`, xóa dùng `is_admin()`; không có `auth.role()` trong file.
3. `UNIQUE (provider, external_message_id)`; `channel_link_id … REFERENCES public.crm_channel_links(id) ON DELETE CASCADE`; danh sách `direction` = `['in','out']`, `sender_type` = `['contact','bot','user','api','system']`.
4. `crm_chat_sync_state`: `CHECK (id = 1)`, có INSERT dòng 1, policy SELECT `is_admin()`, không grant ghi cho authenticated.
5. `crm_prospects` thêm `last_outbound_at` và `last_human_reply_at`; không dòng GRANT nào nhắc hai cột này.
6. `crm_ingest_chat(p jsonb)`: SECURITY DEFINER, `SET search_path = public`, có `pg_advisory_xact_lock`, `ON CONFLICT (provider, external_message_id) DO NOTHING`, `source` `'chatbotx'`, `stage <> 'lost'`, `crm_ingest_invalid`; thân hàm **không** chứa `last_contacted_at`; có `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated` và `GRANT EXECUTE … TO service_role`.
7. File bắt đầu bằng `BEGIN;` và kết thúc bằng `COMMIT;`.

Chạy → đỏ (file chưa có).

## Task 2 — migration (xanh)

Viết `046_crm_chatbotx_sync.sql` theo mục "Nội dung migration". Chạy test → xanh. Commit:
`feat(crm): migration 046 ChatbotX message sync tables and ingest RPC`.

## Task 3 — kiểm trên prod (Claude, sau khi owner đồng ý áp)

1. Dry-run: một khối `DO $$ … RAISE EXCEPTION 'RESULT …' $$` chạy nội dung migration + gọi `crm_ingest_chat` hai lần cùng batch (lần 2 `inserted = 0`, cùng `prospect_id`), thử SELECT `crm_messages` với vai trò anon / authenticated-client (0 dòng hoặc lỗi quyền) / sales (thấy) — rồi rollback.
2. Owner đồng ý → `apply_migration` (bị từ chối thì owner chạy SQL editor, chép bằng `LC_ALL=en_US.UTF-8 pbcopy`).
3. `get_advisors security`: không có lint mới cho 046.
4. ROADMAP: ghi 046 + migration kế tiếp 047.
