# Manna CRM — CRM bán hàng EB-3 cho sale

> PRD + kiến trúc (L0–L3). L4 ở file riêng: `crm-L4.md` (cùng thư mục).
> Ngày: 2026-12-14 · Trạng thái: owner đã duyệt; sửa lần 2 ngày 2026-12-15 theo review Plan 2 (xem §11) · App mới: `apps/crm` (crm.mannaos.com) · Database: dùng chung Supabase với website + internal_app.

---

## 1. Tổng quan & mục tiêu

### Vấn đề
- **Sale EB-3** nói chuyện với khách qua điện thoại, Messenger, Zalo, gặp trực tiếp **không có chỗ ghi lại có hệ thống**, vì EB-3 case trong internal_app chỉ dành cho khách **đã ký** và Leads chỉ dành cho người dùng app N400.
- Hậu quả: quên khách, không biết lần cuối nói chuyện cách đây mấy ngày, không nhớ khách đã hỏi gì, hai người có thể cùng chăm một khách.
- Sau này cuộc hội thoại từ **ChatbotX** (Facebook, Zalo, kênh khác) cần được lưu vào cùng một hồ sơ khách.

### Mục tiêu
1. Sale mở app là thấy ngay **hôm nay phải gọi lại ai** (đỏ/vàng theo bước), không khách đang mở nào bị quá mốc đỏ mà không ai biết.
2. Ghi một lần nói chuyện trong **dưới 60 giây** trên điện thoại.
3. Khách ký thì **chuyển thành client + EB-3 case bằng một nút**, không nhập lại.
4. Sale **không bao giờ** đọc được client, EB-3 case, thanh toán, giấy tờ (bảo mật do database đảm bảo, không phải do giao diện).
5. Dữ liệu đủ để sau này báo cáo: tỉ lệ chốt theo bước, khách hỏi gì nhiều nhất.

### Người dùng
- **Sale** (hiện 1 người): dùng điện thoại là chính, ghi ngay sau cuộc gọi; vài chục khách đang mở.
- **Owner (admin)**: vừa làm sale vừa quản lý; dùng cả CRM và internal_app.

### Phạm vi

**Trong bản đầu (giai đoạn 0–4):**
- Vai trò `sales`; cổng internal_app chỉ cho admin/staff.
- 4 bảng `crm_*`, phân quyền, kiểm tra quyền trên prod.
- App `apps/crm`: đăng nhập, Hôm nay, Danh sách, Thêm khách, Chi tiết khách, Ghi lần nói chuyện, màu follow-up.
- Chuyển thành client + EB-3 case.

**Ngoài phạm vi bản đầu:**
- Nối ChatbotX: giai đoạn 5, khi owner chốt dùng ChatbotX bản mua hay app tự build. Thiết kế đã có ở §4.3 và L4.
- Báo cáo: giai đoạn 6, sau vài tuần có dữ liệu thật.
- Kanban kéo-thả, gửi email/tin nhắn từ app, push notification, nhập Excel, màn hình quản lý nhân viên, tiếng Anh: thêm khi cần.
- Staff thường (không phải sales) vào CRM: chưa cần.

### Đo thành công

| Chỉ số | Mục tiêu | Cách đo |
|---|---|---|
| Khách đang mở bị đỏ | < 10% vào bất kỳ ngày nào | Đếm trên trang Hôm nay |
| Lần nói chuyện được ghi | ≥ 1 lần/khách đang mở/tuần | `crm_interactions` |
| Thời gian ghi một lần | < 60 giây | Owner tự thử trên điện thoại |
| Khách ký có client + case | 100% qua nút Chuyển | `crm_prospects.converted_client_id` |
| Rò rỉ quyền | 0 | Ma trận 5 vai trò |

---

## 2. User stories

### Story 1: Sale bắt đầu ngày làm việc
- **Vai trò:** sale.
- **Luồng:** mở crm.mannaos.com → trang **Hôm nay** là hàng việc cần làm: (1) lịch hẹn hôm nay, (2) khách mới chưa ai nhận, (3) quá hạn (đỏ: trễ hẹn, quá ngày hẹn gọi lại, quá mốc đỏ), (4) đến hạn hôm nay (vàng: ngày hẹn gọi lại là hôm nay, tới mốc vàng). Mỗi dòng có tên, bước, "X ngày chưa nói chuyện", câu "khách hỏi gì" gần nhất, nút 📞 (`tel:`).
- **Chấp nhận khi:**
  - Màu tính theo giờ hiện tại lúc tải trang (không cần cron).
  - Bộ chọn **Của tôi / Tất cả**, mặc định là Của tôi.
  - Khách ở bước `signed` hoặc `lost` không bao giờ xuất hiện.
  - Tải xong < 2 giây với 500 khách đang mở.

### Story 2: Ghi lần nói chuyện
- **Vai trò:** sale, ngay sau cuộc gọi.
- **Luồng:** chi tiết khách → nút cố định **"+ Ghi lần nói chuyện"** → khung trượt: **kết quả** (Nói chuyện được / Không bắt máy – chưa trả lời / Khách hẹn gọi lại; mặc định Nói chuyện được), lúc nào (mặc định bây giờ, giờ Chicago), bao lâu, kênh (4 nút), nhãn (chạm chọn), **Khách hỏi gì**, **Cần lưu ý**, **Hẹn gọi lại ngày** (tùy chọn; bắt buộc khi kết quả là "Khách hẹn gọi lại"), đổi bước (tùy chọn; bước Hẹn gặp hiện ô ngày giờ hẹn, bước Không tiếp tục bắt buộc chọn lý do) → Lưu.
- **Chấp nhận khi:**
  - Lưu xong với kết quả "Nói chuyện được" thì `last_contacted_at` cập nhật (trigger) và màu về ⚪. Kết quả "Không bắt máy" hoặc "Hẹn gọi lại" chỉ cập nhật `last_attempt_at`, **không** làm màu về ⚪ (khách vẫn chưa được nói chuyện).
  - Mỗi lần ghi thay `next_follow_up_on` bằng ngày sale vừa chọn (để trống thì xóa ngày cũ, vì lần liên lạc này đã xử lý lời hẹn trước).
  - Đổi bước + lần nói chuyện lưu trong **một transaction**; lỗi một phần thì không lưu gì.
  - `occurred_at` trong tương lai bị từ chối (cho lệch tối đa 5 phút vì đồng hồ máy).
  - Lỗi hiện bằng tiếng Việt.

### Story 3: Thêm khách mới
- **Luồng:** Danh sách → **Thêm khách** → họ tên (bắt buộc), số điện thoại, tên/link Facebook, nguồn, người phụ trách (mặc định là mình) → Lưu → mở trang chi tiết.
- **Chấp nhận khi:**
  - Sale chỉ chọn được "Mình" hoặc "Chưa ai nhận"; admin chọn được bất kỳ ai trong đội (luật người phụ trách ở §6).
  - Số điện thoại (đã chuẩn hóa) hoặc link Facebook trùng với khách có sẵn thì cảnh báo "Khách này có thể đã tồn tại → xem", vẫn cho lưu nếu sale xác nhận (vợ chồng có thể dùng chung số).

### Story 4: Khách ký → chuyển thành client
- **Luồng:** chọn bước **Đã ký** → form: họ, tên, ngày sinh đầy đủ, đường đi (mặc định: `vn` → `vn_consular`, `us` → `us_aos`) → Xác nhận.
- **Chấp nhận khi:**
  - Một lần gọi RPC tạo `clients` + `eb3_cases` (stage `screening`), gắn `source_prospect_id`, đặt prospect thành `signed`, ghi `converted_*`. Tất cả hoặc không gì cả.
  - Bấm lại (hoặc mạng gửi lại) thì trả về đúng client/case cũ, không tạo bản thứ hai.
  - Sale thấy "✅ Đã chuyển thành client", **không** có link sang internal_app. Admin thấy link "Mở hồ sơ EB-3" (nếu hồ sơ đã bị xóa trong internal_app thì hiện "Hồ sơ EB-3 không còn") và nút **"Đưa khỏi Đã ký"**.
  - Form **không** đoán Họ/Tên từ họ tên đầy đủ: hai ô để trống, hiện họ tên đầy đủ để sale tự tách.
  - Nếu khách từng được chuyển rồi bị admin đưa khỏi Đã ký, lần chuyển lại dùng lại client + hồ sơ EB-3 cũ và báo rõ "Dùng lại client và hồ sơ EB-3 đã có".
  - Sau khi chuyển, sale vẫn không SELECT được `clients`/`eb3_cases`.

### Story 5 (giai đoạn 5): Tin nhắn ChatbotX vào CRM
- **Luồng:** khách nhắn Page/Zalo → ChatbotX gửi webhook → CRM tìm hoặc tạo khách → lưu tin → khách mới hiện ở "Khách mới chưa ai nhận".
- **Chấp nhận khi:** chữ ký sai thì 401; gửi lại cùng mã tin thì không lưu trùng; hai tin đầu tới đồng thời thì chỉ tạo một khách; tin của khách **không** cập nhật `last_contacted_at`.

---

## 3. Yêu cầu chức năng

### Danh sách tính năng

| Tính năng | Mô tả | Ưu tiên | Phụ thuộc |
|---|---|---|---|
| Vai trò `sales` + cổng internal_app | `profiles.role` thêm `sales`; proxy internal_app chỉ cho admin/staff | Must | — |
| Bảng `crm_*` + RLS | 4 bảng, `is_crm_user()`, ma trận quyền | Must | Vai trò |
| Đăng nhập CRM | Email + mật khẩu; chỉ `admin`, `sales` | Must | Vai trò |
| Hôm nay | Hẹn hôm nay, chưa ai nhận, đỏ/vàng | Must | Bảng |
| Danh sách khách | Tìm, lọc (bước/người phụ trách/màu/nguồn), sắp gấp nhất | Must | Bảng |
| Thêm/sửa khách | Form nhanh + cảnh báo trùng | Must | Bảng |
| Chi tiết khách | Thông tin, gia đình (con từ 17 tuổi: "cần kiểm tra nguy cơ Age-Out / CSPA"), ghi chú chung, dòng thời gian | Must | Bảng |
| Ghi lần nói chuyện | Khung trượt + đổi bước trong cùng form | Must | Bảng |
| Màu follow-up | Hàm thuần `followUpStatus` | Must | — |
| Chuyển thành client | RPC + form | Must | Bảng |
| Nối ChatbotX | Webhook + `crm_messages` + adapter | Should (GĐ 5) | Bảng |
| Báo cáo | Theo bước, tỉ lệ chốt, nhãn, hoạt động sale | Nice (GĐ 6) | Dữ liệu |

### Bước (stage)

Key (code + DB) và nhãn tiếng Việt:

| Key | Nhãn | Vàng sau | Đỏ sau |
|---|---|---|---|
| `new` | Mới | 0 ngày (ngay trong ngày tạo, tính từ `created_at`) | 1 ngày |
| `consulting` | Đang tư vấn | 5 ngày | 10 ngày |
| `hot` | Quan tâm cao | 2 ngày | 4 ngày |
| `appointment` | Hẹn gặp / gọi | ngày hẹn = hôm nay | quá giờ hẹn ≥ 1 ngày mà chưa ghi lần nói chuyện sau giờ hẹn |
| `deciding` | Chờ quyết định | 2 ngày | 5 ngày |
| `signed` | Đã ký | không nhắc | không nhắc |
| `lost` | Không tiếp tục | không nhắc | không nhắc |

Quy tắc đếm "X ngày" theo **ngày lịch giờ America/Chicago**, không theo 24 giờ. Mốc đặt trong `src/lib/followup/thresholds.ts`, đổi không cần migration. Bước `appointment` không có ngày hẹn thì áp mốc của `hot`.

**Ngày hẹn gọi lại (`next_follow_up_on`, date, migration 040)** đứng trước mốc theo bước: ngày đó sau hôm nay → ⚪ (sale đã hẹn, không nhắc); đúng hôm nay → 🟡 "Hẹn gọi lại hôm nay"; đã qua → 🔴 "Quá hẹn gọi lại". Lịch hẹn của bước `appointment` vẫn xét trước ngày hẹn gọi lại.

**Kết quả lần liên lạc (`crm_interactions.outcome`, migration 040):** `reached` (Nói chuyện được), `no_answer` (Không bắt máy / chưa trả lời), `callback` (Khách hẹn gọi lại). Chỉ `reached` tính vào `last_contacted_at`; mọi kết quả tính vào `last_attempt_at` (hiện "Liên lạc lần cuối" trên thẻ khách).

### Nhãn khách hỏi (`topics`)
`cost` Chi phí · `wait_time` Thời gian chờ · `documents` Giấy tờ · `employer` Công việc/chủ lao động · `location` Bang/nơi làm · `dependents` Người nộp kèm · `visa_bulletin` Visa Bulletin · `other` Khác.

### Lý do không tiếp tục (`lost_reason`)
`not_eligible` Không đủ điều kiện · `declined` Từ chối · `no_response` Mất liên lạc · `price` Chi phí · `other` Khác (+ `lost_note`).

### Nguồn (`source`)
`fb_ads` Quảng cáo FB · `tiktok` TikTok · `referral` Giới thiệu · `chatbotx` ChatbotX · `website` Website · `other` Khác (+ `source_detail`).

### Màn hình (IA)

```
/login
/today                      Hôm nay (trang mặc định sau đăng nhập)
/prospects                  Danh sách (?stage=&owner=&color=&source=; ô tìm kiếm chỉ lọc trên máy, không lên URL)
/prospects/new              Thêm khách
/prospects/[id]             Chi tiết + khung trượt "Ghi lần nói chuyện" + form "Chuyển thành client"
```

### Mô hình dữ liệu (tóm tắt, chi tiết ở §6)

```mermaid
erDiagram
    profiles ||--o{ crm_prospects : "owner_id"
    crm_prospects ||--o{ crm_interactions : has
    crm_prospects ||--o{ crm_stage_events : has
    crm_prospects ||--o{ crm_channel_links : has
    crm_channel_links ||--o{ crm_messages : "GĐ 5"
    crm_prospects |o--o| clients : "converted_client_id / source_prospect_id"
    crm_prospects |o--o| eb3_cases : "converted_eb3_case_id"
```

---

## 4. Architecture flows

### 4.1 Ghi lần nói chuyện & follow-up

#### L0 — Ý định & kết quả
**Ý định**
- Không quên khách, không phải nhớ trong đầu ai đã lâu chưa gọi.
- Lần gọi sau nhớ ngay khách đã hỏi gì, cần lưu ý gì.

**Kết quả**
- Mỗi cuộc nói chuyện có một dòng lịch sử; danh sách gọi lại tự sắp theo độ gấp mỗi khi mở app.

#### L1 — Luồng nghiệp vụ
1. Sale nói chuyện với khách (gọi, Messenger, Zalo, gặp).
2. Sale mở hồ sơ khách và ghi lần nói chuyện: lúc nào, bao lâu, kênh, nhãn, khách hỏi gì, cần lưu ý, có thể đổi bước.
3. Hệ thống lưu lịch sử, cập nhật "lần nói chuyện cuối", ghi lịch sử đổi bước nếu có.
4. Hôm sau hệ thống tính lại màu theo bước và số ngày, đưa khách lên trang Hôm nay khi quá mốc.
5. Sale gọi lại, quay về bước 2.

#### L2 — Luồng người dùng

```mermaid
flowchart TD
    Open["Mở crm.mannaos.com"] --> Today["Màn hình: Hôm nay"]
    Today --> Pick["Sale: chạm một khách đỏ/vàng"]
    Today --> Call["Sale: chạm 📞 (tel:)"]
    Call --> Detail
    Pick --> Detail["Màn hình: Chi tiết khách"]
    Detail --> Log["Sale: chạm '+ Ghi lần nói chuyện'"]
    Log --> Sheet["Khung trượt: lúc nào, bao lâu, kênh, nhãn, Khách hỏi gì, Cần lưu ý, đổi bước?"]
    Sheet --> StageQ{"Đổi bước?"}
    StageQ -->|Không| Save["Sale: Lưu"]
    StageQ -->|Hẹn gặp| Appt["Hiện ô ngày giờ hẹn"] --> Save
    StageQ -->|Không tiếp tục| Lost["Bắt buộc chọn lý do"] --> Save
    StageQ -->|Đã ký| Convert["Mở form Chuyển thành client (4.2)"]
    Save --> Valid{"Hợp lệ?"}
    Valid -->|Không| Err["Báo lỗi tiếng Việt tại ô sai"] --> Sheet
    Valid -->|Có| Back["Chi tiết khách: dòng mới trên đầu, màu ⚪"]
```

#### L3 — Luồng hệ thống

```mermaid
flowchart TD
    UI["CRM client component\n(LogInteractionSheet)"] --> SA["Server action\nlogInteraction()"]
    SA --> Zod["Validate (lib/crm/validate.ts)"]
    Zod -->|lỗi| UI
    Zod --> RPC["RPC crm_log_interaction(prospect, interaction, stage?)\nSECURITY INVOKER, 1 transaction"]
    RPC --> I[("crm_interactions INSERT\n(RLS: is_crm_user)")]
    RPC --> P[("crm_prospects UPDATE stage/appointment/lost_*\n(nếu có đổi bước)")]
    I --> T1["trigger crm_touch_last_contacted\n→ prospects.last_contacted_at = max(occurred_at)"]
    P --> T2["trigger crm_log_stage_change\n→ crm_stage_events INSERT"]
    RPC --> SA --> Reval["revalidatePath /prospects/[id], /today"]

    Page["/today server component"] --> Q[("SELECT crm_prospects\nWHERE stage NOT IN (signed, lost)")]
    Q --> F["followUpStatus(stage, last_contacted_at ?? created_at, appointment_at, now)\n(lib/followup — hàm thuần, có test)"]
    F --> Sort["Sắp: hẹn hôm nay → chưa ai nhận → đỏ → vàng"]
```

`crm_log_interaction` chạy SECURITY INVOKER, nên RLS vẫn áp lên người gọi; RPC chỉ để gói hai thao tác ghi vào một transaction. Không cần L4 cho luồng này (CRUD, không có tác dụng phụ bên ngoài).

### 4.2 Chuyển thành client

#### L0
**Ý định:** khách đã ký thì không phải nhập lại thông tin, không tạo trùng hồ sơ.
**Kết quả:** một client + một EB-3 case xuất hiện trong internal_app, truy ngược được về khách CRM; sale vẫn không thấy dữ liệu client.

#### L1
1. Sale chọn bước Đã ký.
2. Sale điền họ, tên, ngày sinh đầy đủ, xác nhận đường đi.
3. Hệ thống tạo client + EB-3 case, đánh dấu khách CRM là đã ký.
4. Admin mở hồ sơ EB-3 trong internal_app và làm tiếp quy trình hồ sơ.

#### L2

```mermaid
flowchart TD
    Detail["Chi tiết khách"] --> Choose["Sale: chọn bước 'Đã ký'"]
    Choose --> Form["Form: họ, tên, ngày sinh, đường đi (mặc định theo 'đang ở')"]
    Form --> Confirm["Sale: Xác nhận"]
    Confirm --> Ok{"Thành công?"}
    Ok -->|Có| Done["Trang khách: ✅ Đã chuyển thành client"]
    Done --> Role{"Admin?"}
    Role -->|Có| Link["Hiện link 'Mở hồ sơ EB-3' → app.mannaos.com/eb3/[id]"]
    Role -->|Không| NoLink["Không có link"]
    Ok -->|Không| Err["Báo lỗi, khách giữ bước cũ"] --> Form
```

#### L3

```mermaid
flowchart TD
    UI["ConvertForm"] --> SA["Server action convertProspect()"]
    SA --> RPC["RPC crm_convert_prospect(prospect_id, first, last, dob, path)\nSECURITY DEFINER, EXECUTE chỉ authenticated,\nbên trong kiểm tra is_crm_user()"]
    RPC --> Lock[("SELECT ... FOR UPDATE crm_prospects")]
    Lock --> Already{"converted_client_id có rồi?"}
    Already -->|Có| Return["Trả về ids cũ"]
    Already -->|Chưa| C[("INSERT clients\n(source_prospect_id UNIQUE)")]
    C --> E[("INSERT eb3_cases (stage screening)")]
    E --> U[("UPDATE crm_prospects stage=signed, converted_*")]
    U --> Ev["trigger → crm_stage_events"]
    U --> Return
    Return --> SA --> UI
```

L4 bắt buộc (idempotency + ghi đồng thời): xem `crm-L4.md` §B.

### 4.3 Nối ChatbotX (giai đoạn 5)

#### L0
**Ý định:** không phải chép tay cuộc chat từ Facebook/Zalo; khách mới nhắn bot không bị bỏ sót.
**Kết quả:** mọi tin nhắn qua ChatbotX nằm trong hồ sơ khách CRM; khách mới tự xuất hiện ở "Khách mới chưa ai nhận".

#### L1
1. Khách nhắn Page Facebook, Zalo hoặc kênh khác; ChatbotX trả lời hoặc chuyển cho người.
2. ChatbotX gửi từng tin (vào/ra) sang CRM.
3. CRM tìm khách theo mã kênh, rồi theo số điện thoại; không có thì tạo khách mới ở bước Mới.
4. Sale thấy khách mới, nhận phụ trách, đọc lại cuộc chat trước khi gọi.

#### L2

```mermaid
flowchart TD
    Msg["Khách nhắn Page/Zalo"] --> Bot["ChatbotX xử lý"]
    Bot --> CRM["(hệ thống) CRM nhận tin"]
    CRM --> Today["Hôm nay: 'Khách mới chưa ai nhận' hoặc '💬 Khách vừa nhắn'"]
    Today --> Claim["Sale: chạm 'Nhận khách' → owner = mình"]
    Claim --> Detail["Chi tiết khách: tab Tin nhắn"]
    Detail --> Log["Sale gọi/nhắn → Ghi lần nói chuyện (4.1)"]
```

#### L3

```mermaid
flowchart TD
    CX["ChatbotX (bản mua hoặc app tự build)"] -->|"POST JSON + X-Crm-Timestamp + X-Crm-Signature"| Route["apps/crm route handler\n/api/ingest/messages"]
    Route --> Sig{"HMAC-SHA256 đúng\nvà |now - ts| ≤ 300s?"}
    Sig -->|Không| R401["401"]
    Sig --> Adapter["Adapter: payload nhà cung cấp → InboundMessage chung"]
    Adapter -->|sai định dạng| R400["400 (không retry)"]
    Adapter --> SR["Supabase client service_role\n(chỉ dùng trong route này)"]
    SR --> Fn["RPC crm_ingest_message(msg)\nSECURITY DEFINER, EXECUTE chỉ service_role"]
    Fn --> L[("crm_channel_links\nUNIQUE (provider, external_id)")]
    Fn --> P[("crm_prospects\ntạo mới nếu không khớp")]
    Fn --> M[("crm_messages\nUNIQUE (provider, external_message_id)")]
    Fn --> R200["200 {prospect_id, created, duplicate}"]
    Fn -->|lỗi DB| R500["500 → ChatbotX retry"]
```

**Định dạng chung `InboundMessage`** (CRM tự đặt; mỗi nguồn viết một adapter):

```ts
type InboundMessage = {
  provider: 'facebook' | 'zalo' | 'chatbotx' | 'other'
  external_contact_id: string      // mã khách trên kênh (vd PSID Facebook)
  external_message_id: string      // mã tin, dùng chống trùng
  direction: 'in' | 'out'          // in = khách gửi, out = bot/người trả lời
  body: string                     // ≤ 5000 ký tự
  sent_at: string                  // ISO 8601
  contact_name?: string
  contact_phone?: string
}
```

L4 bắt buộc (webhook, retry, idempotency, ghi đồng thời): xem `crm-L4.md` §A.

---

## 5. Yêu cầu phi chức năng

| Yêu cầu | Mục tiêu |
|---|---|
| Hiệu năng | Hôm nay / Danh sách < 2 giây với 500 khách đang mở; ingest < 1 giây/tin |
| Bảo mật | RLS trên mọi bảng `crm_*`; `REVOKE ALL FROM anon, authenticated` rồi chỉ GRANT đúng quyền cần; mọi SECURITY DEFINER: `SET search_path = public`, `REVOKE EXECUTE FROM PUBLIC, anon`; `service_role` key chỉ ở route ingest; CSP + security headers như internal_app; `noindex` toàn site |
| Riêng tư | Dữ liệu khách (số điện thoại, tuổi, gia đình) không bao giờ vào URL hay log; chỉ lọc theo id |
| Thiết bị | Ưu tiên điện thoại (375px), dùng được trên máy tính; vùng chạm ≥ 44px |
| Ngôn ngữ | Tiếng Việt; chuỗi để trong `src/i18n/vi.ts` để sau thêm tiếng Anh |
| Múi giờ | Mỗi người chọn múi giờ của mình (`profiles.timezone`, migration 041; mặc định America/Chicago). Hiển thị, đếm ngày, ô ngày giờ đều theo múi giờ đó (`lib/crm/tz.ts`) |

---

## 6. Kỹ thuật

### Monorepo & triển khai
- `apps/crm` thêm vào `pnpm-workspace.yaml`. Stack giống internal_app: Next.js 16.4.5, React 19, `@supabase/ssr`, Tailwind 4, shadcn (thêm từng component, **không** chạy `shadcn init`), lucide-react, jest.
- **Không** tạo package giao diện chung với internal_app (YAGNI). Chỉ chép những gì cần.
- Vercel project riêng, root `apps/crm`, tên miền `crm.mannaos.com`. Env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`; từ GĐ 5 thêm `SUPABASE_SERVICE_ROLE_KEY`, `CRM_INGEST_SECRET`.
- Migrations: `apps/internal_app/supabase/migrations/` (nguồn chính cho bảng dùng chung), tiếp số **037**. Owner chạy migration qua MCP hoặc SQL editor như các lần trước.

### Đăng nhập & phân quyền
- `profiles.role` CHECK → `('admin','staff','client','sales')`. Tài khoản sale: owner tạo user trong Supabase Auth rồi `UPDATE profiles SET role='sales'` trong SQL editor (trigger `protect_profile_role` vẫn chặn tự nâng quyền). Có hướng dẫn trong runbook GĐ 0.
- Helper mới:
  ```sql
  public.is_crm_user() -- EXISTS profiles WHERE id = auth.uid() AND role IN ('admin','sales')
  ```
  SECURITY DEFINER, STABLE, `search_path = public`, `REVOKE EXECUTE FROM anon, public`, `GRANT EXECUTE TO authenticated`. Mẫu y hệt `is_staff_or_admin()`.
- `is_staff_or_admin()` giữ nguyên, vì nó là danh sách cho phép (`admin`,`staff`), nên `sales` tự động không đọc được bảng cũ.
- **internal_app `src/proxy.ts`:** đổi từ "chặn `client`" sang "chỉ cho `admin`,`staff`"; vai trò khác thì về `/login?error=not_staff`.
- **crm `src/proxy.ts`:** chỉ cho `admin`,`sales`; khác thì về `/login?error=not_crm`.
- **website proxy:** đã là danh sách cho phép theo từng khu (admin → admin; portal/N400 → client|admin), nên `sales` bị chặn mọi khu có bảo vệ. Không cần sửa, nhưng thêm test xác nhận.
- **Người phụ trách (`owner_id`, migration 040):** mọi admin + sale xem được mọi khách, ghi lần nói chuyện, sửa thông tin và đổi bước cho bất kỳ khách nào (đội nhỏ, hay gọi thay nhau). Riêng `owner_id`:
  - sale chỉ được **nhận** khách đang chưa ai nhận (NULL → chính mình), qua RPC `crm_claim_prospect` (một câu `UPDATE … WHERE owner_id IS NULL`, hai người bấm cùng lúc thì người sau nhận lỗi "vừa được người khác nhận");
  - khi tạo khách, sale chỉ đặt được mình hoặc NULL;
  - đổi sang người khác, bỏ nhận, giao lại: **chỉ admin**. Trigger `crm_guard_owner` chặn ở DB (`crm_owner_admin_only`), app chỉ ẩn nút cho đẹp.

### Bảng (migration 038)

**`crm_prospects`**

| Cột | Kiểu / ràng buộc |
|---|---|
| `id` | uuid PK `gen_random_uuid()` |
| `full_name` | text NOT NULL, 1–200 ký tự sau btrim |
| `phone` | text ≤ 40 |
| `phone_normalized` | text, generated: chỉ giữ chữ số; index thường (không unique) |
| `email` | text ≤ 200 |
| `facebook_name` | text ≤ 200 |
| `facebook_url` | text ≤ 500; index thường |
| `birth_year` | smallint CHECK 1900–2100 |
| `city`, `state_region` | text ≤ 100 |
| `residence` | text CHECK IN (`vn`,`us`) |
| `has_spouse` | boolean NOT NULL default false |
| `children_ages` | smallint[] NOT NULL default `'{}'`, CHECK mọi phần tử 0–60, tối đa 15 phần tử |
| `source` | text CHECK IN (nguồn §3) |
| `source_detail` | text ≤ 200 |
| `stage` | text NOT NULL default `new`, CHECK IN 7 key |
| `appointment_at` | timestamptz |
| `lost_reason` | text CHECK IN (lý do §3) |
| `lost_note` | text ≤ 1000 |
| `owner_id` | uuid → profiles ON DELETE SET NULL; NULL = chưa ai nhận |
| `notes` | text ≤ 10000 |
| `last_contacted_at` | timestamptz (trigger) |
| `last_inbound_at` | timestamptz (GĐ 5, trigger từ crm_messages) |
| `stage_changed_at` | timestamptz NOT NULL default now() |
| `converted_client_id` | uuid → clients **ON DELETE RESTRICT**, UNIQUE (muốn xóa client phải đưa khách CRM khỏi `signed` trước — L4 §B4) |
| `converted_eb3_case_id` | uuid → eb3_cases ON DELETE SET NULL |
| `created_by` | uuid default auth.uid() → profiles |
| `created_at`, `updated_at` | timestamptz |

Ràng buộc: `CHECK (stage <> 'lost' OR lost_reason IS NOT NULL)`; `CHECK (stage <> 'signed' OR converted_client_id IS NOT NULL)` (chỉ RPC chuyển đổi đặt được `signed`). Index: `(stage, owner_id)`, `owner_id`, `created_by`, `last_contacted_at`.

FK sang `clients`/`eb3_cases` **không** cấp quyền đọc; sale chỉ thấy uuid.

**`crm_interactions`**: `id`, `prospect_id` → crm_prospects ON DELETE CASCADE, `occurred_at` timestamptz NOT NULL default now() CHECK `≤ now() + interval '5 minutes'`, `duration_minutes` smallint CHECK 0–600, `channel` CHECK IN (`call`,`messenger`,`zalo`,`in_person`) NOT NULL, `topics` text[] NOT NULL default `'{}'` CHECK `topics <@ ARRAY[8 key]`, `customer_questions` text ≤ 5000, `notes_to_remember` text ≤ 5000, `author_id` default auth.uid(), `created_at`, `updated_at`. Index `(prospect_id, occurred_at DESC)`, `author_id`.

**`crm_stage_events`**: `id`, `prospect_id` CASCADE, `from_stage`, `to_stage` NOT NULL, `author_id` default auth.uid(), `created_at`. Chỉ trigger ghi.

**`crm_channel_links`**: `id`, `prospect_id` CASCADE, `provider` CHECK IN (`facebook`,`zalo`,`chatbotx`,`other`), `external_id` text NOT NULL ≤ 200, `display_name` ≤ 200, `created_at`; `UNIQUE (provider, external_id)`.

**`crm_messages`** (migration GĐ 5): `id`, `prospect_id` CASCADE, `channel_link_id` → crm_channel_links, `provider`, `external_message_id` NOT NULL, `direction` CHECK IN (`in`,`out`), `body` ≤ 5000, `sent_at`, `received_at` default now(); `UNIQUE (provider, external_message_id)`.

**`clients`**: thêm `source_prospect_id uuid` → crm_prospects ON DELETE SET NULL, unique partial index (giống `source_lead_id` ở 015). Là nhãn, không cấp quyền.

### Trigger
- `crm_touch_last_contacted` (AFTER INSERT/UPDATE/DELETE trên crm_interactions, SECURITY DEFINER vì cột không GRANT cho người dùng): đặt `last_contacted_at = max(occurred_at)` của khách đó. Tính lại bằng max nên sửa hay xóa một lần nói chuyện vẫn đúng.
- `crm_log_stage_change` (AFTER UPDATE OF stage trên crm_prospects): INSERT crm_stage_events + đặt `stage_changed_at`. SECURITY DEFINER (bảng events không có policy INSERT cho người dùng).
- `crm_guard_signed` (BEFORE UPDATE OF stage trên crm_prospects): chỉ `crm_convert_prospect` được đặt `signed` (nhận ra qua `current_setting('crm.converting', true) = 'on'`, hàm convert đặt bằng `set_config(..., true)`); chỉ admin được đổi khách khỏi `signed`.
- `crm_set_updated_at` trên prospects + interactions.

### RLS

| Bảng | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| crm_prospects | is_crm_user | is_crm_user | is_crm_user | is_admin |
| crm_interactions | is_crm_user | is_crm_user AND author_id = auth.uid() | is_admin OR (is_crm_user AND author_id = auth.uid()) | is_admin |
| crm_stage_events | is_crm_user | — (trigger) | — | is_admin |
| crm_channel_links | is_crm_user | is_crm_user | is_crm_user | is_admin |
| crm_messages (GĐ 5) | is_crm_user | — (service_role) | — | is_admin |

**Quyền theo cột:** `authenticated` chỉ được `INSERT/UPDATE` các cột nhập tay của crm_prospects. Các cột `converted_client_id`, `converted_eb3_case_id`, `last_contacted_at`, `last_inbound_at`, `stage_changed_at`, `created_by` **không** được GRANT, chỉ trigger/RPC SECURITY DEFINER ghi. Như vậy sale không tự gắn một uuid client bất kỳ để lách CHECK `signed ⇒ converted_client_id`.

Mọi policy `TO authenticated`, gọi helper dạng `(SELECT public.is_crm_user())` cho hiệu năng. `REVOKE ALL ON crm_* FROM anon, authenticated`, rồi GRANT đúng các lệnh ở bảng trên cho `authenticated`. Bảng cũ không đổi gì, vì `is_staff_or_admin()` đã loại `sales`.

### RPC
- `crm_log_interaction(p_prospect_id uuid, p_interaction jsonb, p_stage jsonb DEFAULT NULL) RETURNS uuid`: **SECURITY INVOKER**, gói insert + đổi bước trong một transaction. Không cho đặt `signed` (phải qua convert).
- `crm_convert_prospect(p_prospect_id uuid, p_first_name text, p_last_name text, p_dob date, p_path text) RETURNS jsonb`: **SECURITY DEFINER**, kiểm tra `is_crm_user()` ngay dòng đầu, khóa dòng, idempotent (xem L4 §B). `REVOKE FROM PUBLIC, anon`; GRANT authenticated.
- `crm_ingest_message(p jsonb) RETURNS jsonb` (GĐ 5, migration 041): **SECURITY DEFINER**, `REVOKE FROM PUBLIC, anon, authenticated`; GRANT service_role.

### Migration 040 (Plan 2.1, chạy trước khi dựng app)
- `crm_interactions.outcome` text NOT NULL default `'reached'` CHECK IN (`reached`,`no_answer`,`callback`); GRANT INSERT/UPDATE cột này cho authenticated.
- `crm_prospects.next_follow_up_on` date (nhập tay, GRANT INSERT/UPDATE); `crm_prospects.last_attempt_at` timestamptz (cột hệ thống, không GRANT ghi).
- `crm_touch_last_contacted` viết lại: `last_contacted_at` = max `occurred_at` của lần `reached`; `last_attempt_at` = max của mọi lần. Trigger chạy cả khi đổi `outcome`.
- `crm_log_interaction` viết lại (cùng chữ ký): đọc `outcome`, `next_follow_up_on` từ `p_interaction`; luôn ghi `next_follow_up_on` vào khách; đổi bước như cũ.
- Trigger `crm_guard_owner` (BEFORE INSERT / UPDATE OF owner_id): luật người phụ trách ở trên. Bỏ qua khi `auth.uid()` NULL (SQL editor, service_role).
- RPC `crm_claim_prospect(p_prospect_id uuid) RETURNS void`, **SECURITY INVOKER**: lỗi `crm_already_claimed` / `crm_not_found`.
- View `crm_last_questions` (`security_invoker = true`): câu "khách hỏi gì" mới nhất của mỗi khách (DISTINCT ON), GRANT SELECT authenticated, không cho anon.

### Cấu trúc code `apps/crm/src` (cập nhật 2026-12-17, khớp code trên main)

```
proxy.ts                        chặn vai trò khác admin/sales (luật ở lib/auth/crm-gate.ts)
app/(auth)/login/               đăng nhập
app/(crm)/layout.tsx            khung: header, múi giờ, trợ lý AI
app/(crm)/today/                Hôm nay
app/(crm)/prospects/            danh sách, new, [id]
app/(crm)/overview/             Tổng quan (dashboard)
app/(crm)/reports/              Báo cáo (GĐ 6)
app/api/auth/signout/           đăng xuất
app/api/ingest/messages/        GĐ 5 (chưa làm)

actions/                        server action: cửa vào duy nhất để GHI (kiểm input rồi gọi lib/crm/db)
  prospects.ts                  tạo/sửa khách, nhận khách, đổi người phụ trách, đổi bước
  interactions.ts               ghi lần nói chuyện
  activity.ts                   lịch hẹn liên hệ, ghi chú, sửa lần nói chuyện
  convert.ts                    chuyển thành client
  me.ts                         đổi múi giờ của mình
  ai-assistant.ts               trợ lý AI: chỉ nối phụ thuộc, logic ở lib/ai
  refresh.ts                    (không phải action) làm mới các trang có khách

lib/supabase/                   tạo client (server/browser); không có service role
lib/auth/
  crm-gate.ts                   luật vai trò cho proxy (hàm thuần, có test)
  session.ts                    người đang đăng nhập + đội, đọc 1 lần mỗi request (React cache)
lib/crm/db.ts                   TẦNG DỮ LIỆU: file duy nhất gọi .from()/.rpc(); mọi hàm nhận client
lib/crm/                        logic thuần, không I/O, có test:
  stages.ts types.ts            key + nhãn (khớp CHECK của DB), kiểu dữ liệu
  validate.ts                   kiểm form (khớp CHECK của DB), isUuid
  list.ts today.ts              lọc/tìm/sắp xếp danh sách, hàng việc Hôm nay, cột gửi xuống trình duyệt
  tz.ts time-input.ts           múi giờ, ô ngày giờ, nút hẹn nhanh
  activity.ts timeline.ts       dòng thời gian hoạt động
  overview/ reports/            số liệu Tổng quan / Báo cáo (tính ở server)
  phone.ts family.ts format.ts errors.ts last-contact.ts log-stage.ts next-action.ts team.ts
lib/followup/                   status.ts (màu/mốc), view.ts (nguồn trạng thái follow-up duy nhất), thresholds.ts
lib/ai/                         trợ lý AI: run.ts/confirm.ts/cards.ts/context.ts thuần (phụ thuộc tiêm vào);
                                openrouter.ts (fetch), runtime.ts (phiên + giới hạn ngày) là chỗ có I/O
components/                     giao diện; client component chỉ gọi actions/, không import lib/crm/db
i18n/vi.ts                      chuỗi tiếng Việt
```

**Tách tầng (luật đang áp dụng):**
1. **Trang (server component)** đọc qua `lib/auth/session.ts` (người dùng, đội) và `lib/crm/db.ts` (dữ liệu), tính bằng `lib/` thuần, rồi đưa xuống component.
2. **Ghi** chỉ qua `actions/`: kiểm input bằng `lib/crm/validate.ts` → gọi `lib/crm/db.ts` → `refreshProspect`. Quyền thật nằm ở DB (RLS, `is_crm_user()`, trigger); kiểm ở app chỉ để báo lỗi sớm.
3. **`lib/crm/db.ts`** là nơi duy nhất gọi Supabase. Không ghép chuỗi lọc từ dữ liệu người dùng (chỉ `.eq()/.ilike()` có escape).
4. **Gửi xuống trình duyệt ít nhất có thể:** màn danh sách chỉ gửi `LIST_PROSPECT_KEYS` (không ghi chú, gia đình, lý do mất, id chuyển đổi); Tổng quan/Báo cáo chỉ gửi số đã tính.
5. **Không chép code** quá 2 lần: UUID dùng `isUuid`, làm mới trang dùng `refreshProspect`.

### Test
- **Unit (jest):** `followUpStatus` (từng bước × trước mốc/đúng mốc/sau mốc, hẹn hôm nay/quá hẹn, chưa có lần nói chuyện, qua nửa đêm giờ Chicago), `phone`, `family`, `validate`, GĐ 5: `signature` (đúng/sai/hết hạn), adapter.
- **Khớp DB:** test đọc migration 038 và so key bước/nhãn/nguồn/lý do/kênh với `lib/crm/stages.ts` (mẫu `__tests__/lib/eb3/migration.test.ts`).
- **Proxy:** internal_app: `sales` và `client` → `/login`; `staff`/`admin` qua. crm: `staff`/`client` → `/login`; `sales`/`admin` qua.
- **Ma trận quyền trên prod** (5 vai trò × mọi bảng crm_* + clients/eb3_cases/payments/documents), theo cách kiểm tra quen thuộc không để lại dữ liệu thừa, chạy sau mỗi migration.
- **Kiểm tra bằng mắt:** chụp màn hình 375px và 1280px các trang Hôm nay, Danh sách, Chi tiết, khung Ghi lần nói chuyện.

---

## 7. Hướng giao diện
- Dùng lại ngôn ngữ thiết kế của internal_app (nhấn màu teal, shadcn, Inter) để owner thấy quen, nhưng là app riêng.
- Ưu tiên điện thoại: Danh sách dạng thẻ ở < 768px, dạng bảng ở ≥ 768px; nút "+ Ghi lần nói chuyện" cố định cuối màn hình; khung trượt (bottom sheet) thay vì modal.
- Màu follow-up: chấm + chữ ("Đỏ · 6 ngày"), không chỉ dựa vào màu (dễ đọc cho người mù màu).
- Trạng thái rỗng: Hôm nay không có ai thì hiện "Không có ai cần gọi hôm nay 🎉" + nút Thêm khách.

---

## 8. Rủi ro

| Rủi ro | Ảnh hưởng | Khả năng | Cách giảm |
|---|---|---|---|
| Thêm `sales` trước khi sửa proxy internal_app → sale vào được internal_app | Cao | Trung bình | GĐ 0 sửa proxy **trong cùng commit/deploy** với migration vai trò; chưa tạo tài khoản sale trước khi deploy xong |
| Quên REVOKE/policy trên bảng mới → staff hoặc client đọc được dữ liệu khách | Cao | Thấp | Mẫu REVOKE ALL + GRANT từng lệnh; ma trận 5 vai trò bắt buộc trước khi qua giai đoạn kế |
| `crm_convert_prospect` (SECURITY DEFINER) ghi vào clients → lỗ nếu quên kiểm tra quyền | Cao | Thấp | Dòng đầu `IF NOT is_crm_user() THEN RAISE`; test với vai trò client/staff/anon |
| ChatbotX bản mua không cho tùy biến webhook | Trung bình | Trung bình | Định dạng chung + adapter; nếu không có webhook thì dùng app tự build hoặc kéo định kỳ (L4 §A edge) |
| Sale không chịu ghi → dữ liệu rỗng | Trung bình | Trung bình | Form < 60 giây, đổi bước trong cùng form, trang Hôm nay có ích ngay ngày đầu |
| Hai migration lineage lệch số | Thấp | Thấp | Chỉ dùng thư mục internal_app, tiếp số 037 |

---

## 9. Giai đoạn

| # | Phạm vi | Kết thúc khi |
|---|---|---|
| 0 | Migration 037: role `sales` + `is_crm_user()`; sửa proxy internal_app; runbook tạo tài khoản sale | Test proxy xanh; ma trận: sales không đọc được bảng cũ |
| 1 | Migration 038: 4 bảng crm_* + `clients.source_prospect_id` + trigger + RLS + `crm_log_interaction` | Ma trận 5 vai trò sạch trên prod |
| 2 | Dựng `apps/crm`: proxy, login, layout, deploy | Owner: Vercel project + DNS `crm` + env; đăng nhập được bằng admin và sales |
| 3 | Hôm nay, Danh sách, Thêm khách, Chi tiết, Ghi lần nói chuyện, follow-up | Sale dùng thật trên điện thoại; chụp màn hình 375/1280 |
| 4 | Migration 039: `crm_convert_prospect` + form | Chuyển thử một khách test → client + case xuất hiện trong internal_app; bấm hai lần không trùng; dọn dữ liệu test |
| 3a | Migration 040 (Plan 2.1): `outcome`, `next_follow_up_on`, `last_attempt_at`, luật người phụ trách, `crm_claim_prospect`, view `crm_last_questions` | Ma trận quyền sạch trên prod, trước khi dựng app |
| 5 | Migration 041: `crm_messages` + `crm_ingest_message`; route ingest; adapter | Sau khi owner chốt nguồn ChatbotX |
| 5b | Người nộp kèm có cấu trúc trong form Chuyển thành client → `eb3_dependents` (họ tên bắt buộc, quan hệ vợ/chồng/con) | Sau khi sale dùng app vài tuần |
| 6 | Báo cáo | Sau vài tuần dữ liệu |

Mỗi giai đoạn: một hoặc vài commit nhỏ đúng một việc; cập nhật `docs/ROADMAP.md` khi xong.

---

## 10. Câu hỏi mở
- [ ] ChatbotX gửi dữ liệu ra theo định dạng nào, có webhook không (bản mua) — cần trước GĐ 5.
- [ ] Tên miền: mặc định `crm.mannaos.com`.
- [ ] Mốc vàng/đỏ: dùng mặc định §3, chỉnh sau khi dùng thật 2 tuần.

## 11. Thay đổi 2026-12-15 (review Plan 2 → Plan 2.1)
Owner duyệt ba quyết định sau khi đọc review Plan 2:
1. **Người phụ trách:** sale xem, ghi, sửa, đổi bước cho mọi khách; chỉ admin đổi/bỏ người phụ trách; sale chỉ nhận khách chưa ai nhận, nhận nguyên tử (§6, migration 040).
2. **Follow-up tối thiểu trong MVP:** kết quả lần liên lạc (`outcome`) + ngày hẹn gọi lại (`next_follow_up_on`); "Không bắt máy" không làm màu về ⚪ (§2 Story 2, §3).
3. **Không dựng Supabase staging lúc này:** thử giao diện trên Vercel Preview nối DB prod; dữ liệu thử ghi lại bằng UUID và dọn bằng UUID, chạy với quyền admin (claims JWT) trong SQL editor để trigger tự gỡ liên kết, **không** tắt trigger; hỏi owner trước khi xóa.

Kèm theo: ô tìm kiếm không đưa chữ lên URL; câu cảnh báo con lớn đổi thành "cần kiểm tra nguy cơ Age-Out / CSPA" từ 17 tuổi (không kết luận "không đi kèm được"); form Chuyển thành client không đoán Họ/Tên; ô ngày giờ luôn hiểu theo giờ Chicago; Hôm nay thành hàng việc (hẹn, chưa nhận, quá hạn, đến hạn); admin có nút đưa khách khỏi Đã ký; ChatbotX dời sang migration 041.
