# Manna CRM — L4 Technical Workflows

> Đi kèm `2026-12-14-eb3-sales-crm-design.md`. Hai luồng cần L4:
> **A. Nhận tin ChatbotX** (webhook bên ngoài, retry, idempotency, ghi đồng thời).
> **B. Chuyển thành client** (idempotency, ghi đồng thời, nhiều bảng trong một transaction).
> Luồng ghi lần nói chuyện là CRUD trong một transaction, không cần L4.

---

## A. Nhận tin ChatbotX — `POST /api/ingest/messages` → `crm_ingest_message`

### A1. Happy path

```mermaid
flowchart TD
    Trigger["ChatbotX gửi POST\nbody JSON + X-Crm-Timestamp + X-Crm-Signature"]
        --> Route["Route handler apps/crm/src/app/api/ingest/messages/route.ts\n(runtime nodejs, đọc raw body)"]
    Route --> Sig["verifySignature(raw, ts, sig, CRM_INGEST_SECRET)\nHMAC-SHA256(ts + '.' + raw), so sánh timingSafeEqual"]
    Sig --> Fresh{"|now - ts| ≤ 300s?"}
    Fresh -->|Có| Adapt["adapter(provider) → InboundMessage\nvalidate độ dài, ISO date, direction"]
    Adapt --> Call["service-role client\nrpc('crm_ingest_message', msg)"]
    Call --> FindLink[("SELECT crm_channel_links\nWHERE provider, external_id")]
    FindLink -->|có| Insert
    FindLink -->|không| ByPhone[("SELECT crm_prospects\nWHERE phone_normalized = digits(contact_phone)\nAND stage NOT IN (lost)\nORDER BY created_at LIMIT 1")]
    ByPhone -->|có| Link["INSERT crm_channel_links → khách đó"]
    ByPhone -->|không| Create["INSERT crm_prospects\nstage=new, source=chatbotx, owner_id NULL,\nfull_name = contact_name ?? 'Khách ' || provider"]
    Create --> Link
    Link --> Insert[("INSERT crm_messages\nON CONFLICT (provider, external_message_id) DO NOTHING")]
    Insert --> Touch["direction = in → prospects.last_inbound_at = greatest(…, sent_at)\n(KHÔNG đụng last_contacted_at)"]
    Touch --> OK["200 {prospect_id, created_prospect, duplicate:false}"]
```

### A2. Lỗi & retry

```mermaid
flowchart TD
    Req["Yêu cầu tới"] --> S{"Chữ ký đúng?"}
    S -->|Không / thiếu header| E401["401 — không log body\n(ChatbotX không nên retry)"]
    S --> T{"Timestamp trong 300s?"}
    T -->|Không| E401b["401 stale"]
    T --> P{"Payload hợp lệ?"}
    P -->|Không| E400["400 + mã lỗi ngắn\n(không retry: lỗi định dạng sẽ lặp lại)"]
    P --> DB["rpc crm_ingest_message"]
    DB -->|OK| OK200["200"]
    DB -->|"lỗi mạng / timeout / 5xx Supabase"| E500["500"]
    E500 --> Retry["ChatbotX retry theo cấu hình của nó\n(an toàn nhờ A3)"]
    Retry --> Req
    DB -->|"lỗi CHECK (body > 5000…)"| E422["422 — log mã lỗi + external_message_id\n(không log nội dung, số điện thoại)"]
    E500 --> Log["console.error → Vercel logs\n(chỉ provider + external_message_id)"]
```

Quy ước: 2xx = đã xử lý xong (kể cả trùng); 4xx = đừng gửi lại; 5xx = gửi lại được. Nếu ChatbotX không tự retry thì chấp nhận mất tin hiếm gặp ở bản đầu; ghi vào câu hỏi mở GĐ 5.

### A3. Idempotency & ghi đồng thời

```mermaid
flowchart TD
    Two["Hai request đồng thời cho cùng một khách mới\n(hoặc ChatbotX gửi lại cùng một tin)"]
        --> Fn["crm_ingest_message — mỗi request là 1 transaction"]
    Fn --> Lock["pg_advisory_xact_lock(hashtext(provider || ':' || external_contact_id))\nrequest thứ hai chờ request thứ nhất commit"]
    Lock --> Find[("SELECT crm_channel_links WHERE provider, external_id")]
    Find -->|"có (request thứ hai thấy link vừa commit)"| Msg
    Find -->|"không (request thứ nhất)"| Create["Tìm theo số điện thoại hoặc tạo prospect\n→ INSERT link"]
    Create --> Msg["INSERT crm_messages\nON CONFLICT (provider, external_message_id) DO NOTHING"]
    Msg -->|inserted| R1["200 duplicate:false"]
    Msg -->|conflict| R2["200 duplicate:true"]
```

Khóa: `pg_advisory_xact_lock(hashtext(provider || ':' || external_contact_id))` ở đầu hàm, giữ đến hết transaction. Hai tin của cùng một khách xếp hàng nhau; khách khác nhau không chặn nhau. `UNIQUE (provider, external_id)` là lưới an toàn thứ hai.

### A4. Trường hợp biên

```mermaid
flowchart TD
    E["Trường hợp biên"] --> E1{"Khách đã bị chuyển 'lost'?"}
    E1 -->|Có, link còn| K1["Vẫn lưu tin vào khách đó;\nkhông tự đổi bước.\nHôm nay hiện '💬 Khách cũ (Không tiếp tục) vừa nhắn'"]
    E --> E2{"Khách đã 'signed'?"}
    E2 -->|Có| K2["Vẫn lưu tin; không hiện ở follow-up.\n(Chuyển sang portal/EB-3 messages là việc sau)"]
    E --> E3{"Số điện thoại khớp nhiều khách?"}
    E3 -->|Có| K3["Chọn khách tạo sớm nhất chưa lost;\nkhông gộp tự động.\nSale có thể gắn lại link thủ công (admin)"]
    E --> E4{"Tin direction = out (bot/người trả lời)?"}
    E4 -->|Có| K4["Lưu; không đổi last_inbound_at, không đổi last_contacted_at"]
    E --> E5{"Body rỗng (sticker, ảnh)?"}
    E5 -->|Có| K5["Adapter đặt body = '[tệp đính kèm]'; không lưu file ở bản đầu"]
    E --> E6{"Admin xóa prospect?"}
    E6 -->|Có| K6["CASCADE xóa links + messages;\ntin sau đó của cùng mã kênh → tạo prospect mới"]
    E --> E7{"ChatbotX không có webhook?"}
    E7 -->|Có| K7["Phương án dự phòng: job kéo định kỳ (Vercel cron)\ndùng cùng crm_ingest_message — vẫn idempotent"]
    E --> E8{"Đổi CRM_INGEST_SECRET?"}
    E8 -->|Có| K8["Chấp nhận cả secret cũ và mới trong lúc chuyển\n(CRM_INGEST_SECRET_PREVIOUS), rồi xóa"]
```

---

## B. Chuyển thành client — `crm_convert_prospect`

### B1. Happy path

```mermaid
flowchart TD
    UI["ConvertForm: first, last, dob, path"] --> SA["server action convertProspect()\nvalidate: tên 1–100, dob quá khứ và ≥ 1900, path ∈ {vn_consular, us_aos}"]
    SA --> RPC["rpc crm_convert_prospect(...)\nSECURITY DEFINER, search_path=public"]
    RPC --> Auth{"is_crm_user()?"}
    Auth -->|Có| Lock[("SELECT * FROM crm_prospects\nWHERE id = p FOR UPDATE")]
    Lock --> State{"converted_client_id IS NULL\nvà stage ≠ lost?"}
    State -->|Có| C[("INSERT clients\n(first_name, last_name, date_of_birth,\nphone, email, address{city,state},\nsource_prospect_id = p)")]
    C --> Case[("INSERT eb3_cases\n(client_id, stage 'screening', path)")]
    Case --> Note[("INSERT eb3_events kind=note:\n'Từ CRM: N người nộp (vợ/chồng: có/không, con: tuổi…). Nguồn: …'")]
    Note --> Upd[("UPDATE crm_prospects SET stage='signed',\nconverted_client_id, converted_eb3_case_id")]
    Upd --> Trig["trigger → crm_stage_events (… → signed)"]
    Trig --> Ret["RETURN {client_id, eb3_case_id, already:false}"]
    Ret --> SA --> Reval["revalidatePath /prospects/[id], /today"]
```

Ghi chú: trigger stage của `eb3_cases` (021) tự ghi Timeline lúc tạo case. `created_by` của client/case = `auth.uid()` (sale) — chỉ là nhãn.

### B2. Lỗi & retry

```mermaid
flowchart TD
    Start["rpc crm_convert_prospect"] --> A{"is_crm_user()?"}
    A -->|Không| X1["RAISE 'not_allowed' (42501)\n→ 'Bạn không có quyền'"]
    A --> F{"Prospect tồn tại?"}
    F -->|Không| X2["RAISE 'not_found' → 'Không tìm thấy khách'"]
    F --> L{"stage = lost?"}
    L -->|Có| X3["RAISE 'prospect_lost'\n→ 'Khách đang ở Không tiếp tục — mở lại trước'"]
    L --> I["INSERT clients / eb3_cases / eb3_events / UPDATE"]
    I -->|"lỗi CHECK / FK / mạng"| RB["Postgres ROLLBACK toàn bộ\n(không có client mồ côi)"]
    RB --> UIErr["UI: báo lỗi, khách giữ bước cũ, form giữ dữ liệu đã nhập"]
    UIErr --> Again["Sale bấm lại → chạy lại từ đầu (an toàn nhờ B3)"]
    I -->|OK| Done["COMMIT"]
```

### B3. Idempotency & ghi đồng thời

```mermaid
flowchart TD
    D["Bấm hai lần / hai người cùng bấm / mạng gửi lại"] --> T1["Transaction 1: FOR UPDATE lấy khóa dòng prospect"]
    D --> T2["Transaction 2: FOR UPDATE — chờ T1"]
    T1 --> C1["converted_client_id NULL → tạo client + case → COMMIT"]
    C1 --> T2go["T2 được khóa, đọc lại dòng"]
    T2 --> T2go
    T2go --> Has{"converted_client_id có?"}
    Has -->|Có| Same["RETURN ids cũ, already:true\n(không INSERT gì)"]
    Same --> UI["UI hiện cùng kết quả ✅"]
    Net["Lưới thứ hai"] --> U1["UNIQUE crm_prospects.converted_client_id"]
    Net --> U2["UNIQUE partial clients.source_prospect_id"]
```

### B4. Trường hợp biên

```mermaid
flowchart TD
    E["Trường hợp biên"] --> E1{"Admin xóa client sau khi chuyển?"}
    E1 -->|Có| K1["FK ON DELETE SET NULL → converted_client_id NULL,\nnhưng stage vẫn 'signed' → vi phạm CHECK signed⇒client\n⇒ dùng ON DELETE RESTRICT cho converted_client_id;\nmuốn xóa client phải đổi khách CRM khỏi 'signed' trước (admin)"]
    E --> E2{"Muốn đưa khách đã ký về bước trước?"}
    E2 -->|Sale| K2["Không cho: crm_log_interaction và UPDATE policy\nchặn rời 'signed' trừ admin (trigger kiểm tra)"]
    E2 -->|Admin| K2b["Cho đổi bước; client + case giữ nguyên\n(dọn tay trong internal_app nếu cần)"]
    E --> E3{"Khách 'lost' rồi quay lại ký?"}
    E3 -->|Có| K3["Đổi bước về consulting/hot trước (ghi lần nói chuyện),\nrồi mới chọn Đã ký"]
    E --> E4{"Thiếu số điện thoại/email/địa chỉ?"}
    E4 -->|Có| K4["Cho phép; các cột đó của clients là NULL được.\nChỉ họ, tên, ngày sinh bắt buộc"]
    E --> E5{"Sửa thông tin khách CRM sau khi ký?"}
    E5 -->|Có| K5["Không đồng bộ sang clients (nguồn sự thật sau khi ký là internal_app).\nTrang khách hiện 'Đã chuyển — sửa hồ sơ trong app nội bộ'"]
    E --> E6{"Người nộp kèm?"}
    E6 -->|Có| K6["Không tạo eb3_dependents (bảng đó cần họ tên đầy đủ);\nchỉ ghi số lượng + tuổi vào eb3_events note.\nStaff thêm dependents trong internal_app"]
```

Các quyết định B4 (`ON DELETE RESTRICT`, trigger `crm_guard_signed`) đã ghi vào spec chính §6.
