# Internal App — mục EB-3 (Phần 2/5)

**Ngày:** 2026-12-03
**Trạng thái:** Design đã duyệt trong chat (3 mục: dữ liệu, màn hình, đổi giai đoạn + lỗi + test), chờ owner duyệt file này rồi mới viết plan
**Nguồn:** owner 2026-12-03 "Làm Phần 2"; bức tranh 5 phần ở `2026-12-03-internal-app-ui-refresh-design.md` §0
**Phạm vi:** `apps/internal_app/` + 1 migration mới `021` trong `apps/internal_app/supabase/migrations/`. Chỉ **đọc** bảng Visa Bulletin của website, không sửa gì bên website.

## 0. Quyết định đã chốt (owner, 2026-12-03)

| Quyết định | Chốt |
|---|---|
| Nguồn dữ liệu | **Nhân viên nhập tay** (không nối hệ thống của đối tác) |
| Ai dùng | Staff và admin đều xem, tạo, sửa. Chỉ admin xoá hồ sơ |
| Giai đoạn | 8 chung + nhánh VN (4) hoặc nhánh Mỹ (3) + Tạm dừng / Huỷ. **Bỏ PWD và tuyển dụng**: khách EB-3 phổ thông chỉ bắt đầu khi đã có chủ lao động. EB-3 có tay nghề có thể thêm lại sau |
| Thông tin lưu | Cả 4 nhóm: ngày và số hồ sơ; chủ lao động và công việc (**khách sẽ xem được**: công ty, bang, vị trí, lương); người đi kèm; phí và thanh toán |
| Cách làm | **Hướng A**: bảng riêng `eb3_cases` + `eb3_events` + `eb3_dependents`, thêm `eb3_case_id` vào `payments`. Không dùng máy Jobs/job_steps (Jobs là admin-only, và bước của Jobs là checklist chứ không phải giai đoạn có nhánh) |
| White label | Không bao giờ ghi tên đối tác EB-3 ở bất kỳ chữ nào trên màn hình, kể cả mã giai đoạn hay placeholder |

**Không làm trong Phần 2:** trang khách theo dõi, email báo khách, saved views / chọn nhiều dòng / sửa trong ô (Phần 3), Tasks (Phần 4), giai đoạn PWD/tuyển dụng.

## 1. Dữ liệu (migration `021_eb3_cases.sql`)

### 1.1 `eb3_cases` — mỗi khách EB-3 một hồ sơ

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `client_id` | uuid NOT NULL → `clients(id)` **ON DELETE RESTRICT** | Xoá khách đang có hồ sơ EB-3 bị chặn |
| `stage` | text NOT NULL default `'screening'` | CHECK trong danh sách mã §1.4 |
| `path` | text NOT NULL default `'vn_consular'` | CHECK `in ('vn_consular','us_aos')` |
| `visa_category` | text NOT NULL default `'EB3_OW'` | CHECK `in ('EB3_OW','EB3')` — cùng mã với `visa_bulletin_cutoffs.category` |
| `priority_date` | date | Thường = ngày nộp PERM |
| `perm_filed_on`, `perm_approved_on` | date | |
| `i140_receipt` | text | |
| `i140_filed_on`, `i140_approved_on` | date | |
| `i485_receipt` | text | |
| `nvc_case_number` | text | |
| `employer_name`, `employer_state`, `job_title` | text | **Khách xem được** (sau này) |
| `wage_amount` | numeric(10,2) | CHECK `>= 0` |
| `wage_unit` | text | CHECK `in ('hour','year')` |
| `fee_total` | numeric(10,2) | CHECK `>= 0` |
| `stage_changed_at` | timestamptz NOT NULL default now() | Trigger đặt khi `stage` đổi; dùng cho "số ngày ở giai đoạn này" |
| `created_by` | uuid → `profiles(id)` default `auth.uid()` | |
| `created_at`, `updated_at` | timestamptz NOT NULL default now() | `updated_at` do trigger |

**Ràng buộc nhánh** (CHECK trên bảng): mã giai đoạn của nhánh VN chỉ hợp lệ khi `path = 'vn_consular'`; mã của nhánh Mỹ chỉ hợp lệ khi `path = 'us_aos'`. Giai đoạn chung và `on_hold`/`cancelled` hợp lệ với cả hai.

Index: `client_id`, `stage`.

### 1.2 `eb3_events` — Timeline

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `eb3_case_id` | uuid NOT NULL → `eb3_cases(id)` ON DELETE CASCADE | |
| `kind` | text NOT NULL | CHECK `in ('stage_change','note')` |
| `from_stage`, `to_stage` | text | Chỉ có giá trị khi `kind = 'stage_change'` (CHECK) |
| `body` | text | Bắt buộc, không rỗng khi `kind = 'note'` (CHECK) |
| `client_visible` | boolean NOT NULL default false | Dành cho trang khách sau này |
| `author_id` | uuid → `profiles(id)` default `auth.uid()` | |
| `created_at` | timestamptz NOT NULL default now() | |

Index: `(eb3_case_id, created_at desc)`.

### 1.3 `eb3_dependents` — người đi kèm

`id`, `eb3_case_id` → `eb3_cases` ON DELETE CASCADE, `full_name` text NOT NULL, `relation` text NOT NULL CHECK `in ('spouse','child')`, `date_of_birth` date, `client_id` uuid → `clients(id)` ON DELETE SET NULL (khi người đó có hồ sơ khách riêng), `created_at`.

### 1.4 Mã giai đoạn

| Nhóm | Mã (theo thứ tự) | Tên hiển thị |
|---|---|---|
| Chung | `screening`, `contract`, `employer_match`, `perm_filed`, `perm_approved`, `i140_filed`, `i140_approved`, `waiting_pd` | Sàng lọc, Ký hợp đồng, Ghép chủ lao động, Nộp PERM, PERM được duyệt, Nộp I-140, I-140 được duyệt, Chờ tới lượt |
| Nhánh VN | `nvc`, `consular_interview`, `visa_issued`, `entered_us` | NVC, Phỏng vấn lãnh sự, Có visa, Nhập cảnh Mỹ |
| Nhánh Mỹ | `i485_filed`, `biometrics_interview`, `green_card` | Nộp I-485, Vân tay / phỏng vấn, Có thẻ xanh |
| Ngoài luồng | `on_hold`, `cancelled` | Tạm dừng, Huỷ |

Danh sách này là nguồn duy nhất trong code: `src/lib/eb3/stages.ts`. Migration chép lại cùng danh sách trong CHECK; một test so hai bản với nhau (đọc file migration) để không lệch.

### 1.5 Thanh toán

- `ALTER TABLE payments ADD COLUMN eb3_case_id uuid REFERENCES eb3_cases(id) ON DELETE SET NULL` + index.
- Bảng `payments` hiện chưa có màn hình nào dùng; policy đã có từ migration 016 giữ nguyên: **staff đọc + ghi thanh toán (logged_by = chính mình), chỉ admin sửa/xoá**. Phần 2 chỉ làm "Ghi thanh toán", danh sách, và nút **Xoá** thanh toán (chỉ hiện với admin). Không có nút sửa: muốn sửa thì admin xoá rồi ghi lại.
- **Còn nợ = `fee_total` − tổng `payments.amount` của hồ sơ**, tính khi hiển thị, không lưu. `fee_total` trống → hiện "Chưa nhập phí", không tính nợ.

### 1.6 Trigger

- `eb3_cases_before_update`: đặt `updated_at = now()`; nếu `stage` đổi thì `stage_changed_at = now()`.
- `eb3_cases_after_stage`: AFTER INSERT (ghi `from_stage = null`, `to_stage = stage`) và AFTER UPDATE OF stage khi giá trị thật sự đổi → chèn một dòng `eb3_events` `kind = 'stage_change'`, `author_id = auth.uid()`.
- Hàm trigger: `SECURITY INVOKER`, `set search_path = ''`, `REVOKE EXECUTE … FROM public, anon, authenticated`. Người gọi là staff/admin nên RLS insert của `eb3_events` cho qua.

### 1.7 Quyền (RLS)

Cả 3 bảng: `ENABLE ROW LEVEL SECURITY`; `REVOKE ALL … FROM anon`; `GRANT SELECT, INSERT, UPDATE, DELETE … TO authenticated`; policy `TO authenticated`:

| Bảng | Đọc / thêm / sửa | Xoá |
|---|---|---|
| `eb3_cases` | `(select is_staff_or_admin())` | `(select is_admin())` |
| `eb3_events` | đọc + thêm: staff/admin. **Không sửa** (lịch sử chỉ thêm) | admin |
| `eb3_dependents` | staff/admin | staff/admin |

Nhắc lại bài học 009: `authenticated` ≠ staff (người dùng app N400 cũng là `authenticated`), nên mọi policy phải gọi `is_staff_or_admin()`.

### 1.8 Đọc Visa Bulletin

Đọc `visa_bulletins` + `visa_bulletin_cutoffs` của website (anon đọc được bản `published`). Lấy **bản `published` có `month` lớn nhất**, rồi ô `(chart, category = visa_category, country = 'VN')`; bulletin thường không có cột Việt Nam riêng, khi đó dùng ô `country = 'ALL'` (All Chargeability), giống website.

## 2. Logic thuần (có test, không đụng giao diện)

### 2.1 `src/lib/eb3/stages.ts`

- `EB3_STAGES`, `SHARED_STAGES`, `VN_STAGES`, `US_STAGES`, `SIDE_STAGES`, `STAGE_LABELS` (tiếng Việt).
- `stagesForPath(path)` → chung + nhánh + ngoài luồng, đúng thứ tự.
- `isStageAllowed(path, stage)`.
- `canChangePath(stage)` → true khi `stage` thuộc giai đoạn chung hoặc ngoài luồng.
- `stageTone(stage)` → tone của `Chip` (vd. `cancelled` đỏ, `on_hold` vàng, `green_card`/`entered_us` xanh lá, còn lại teal/xám).

### 2.2 `src/lib/eb3/priority-date.ts`

`checkPriorityDate({ priorityDate, path, cutoffs, uscisEmploymentChart, bulletinMonth })` trả về một trong:

| Kết quả | Khi nào |
|---|---|
| `{ status: 'no_pd' }` | Chưa có ngày ưu tiên |
| `{ status: 'no_bulletin' }` | Không có bản tin / không có ô cho mục + nước |
| `{ status: 'current', … }` | Ô ghi `current`, **hoặc** `priorityDate < cutoff_date` (nhỏ hơn chặt) |
| `{ status: 'waiting', cutoffDate, … }` | `priorityDate >= cutoff_date` (trùng ngày = còn chờ) |
| `{ status: 'unavailable', … }` | Ô ghi `unavailable` |

Chọn bảng: `vn_consular` → `final_action`; `us_aos` → `uscis_employment_chart`, nếu trống thì `final_action`. Kết quả luôn kèm `chart` và `bulletinMonth` để màn hình ghi rõ nguồn.

### 2.3 `src/lib/eb3/balance.ts`

`balanceDue(feeTotal, payments)` → `null` khi chưa có phí, ngược lại `feeTotal − tổng`. Có thể âm (trả dư) — hiển thị "Trả dư $X".

## 3. Màn hình

Dùng lại khung Phần 1: `PageHeader`, `ViewBar`, `DataTable`/`DataRow`/`DataCell`, `Chip`, shadcn trong `src/components/ui/`. Chữ trên màn hình bằng **tiếng Anh**, đồng bộ với các trang hiện có của app (sửa 2026-12-03 khi viết plan: toàn bộ internal app đang dùng tiếng Anh). Tên giai đoạn tiếng Anh nằm trong `stages.ts`; tên tiếng Việt ở bảng §1.4 là nghĩa để đối chiếu.

### 3.1 Thanh bên

`nav-config.ts`, nhóm **Records**: thêm `{ href: '/eb3', label: 'EB-3', icon: Plane }` sau Clients. Không `adminOnly`. `proxy.ts` không đổi (staff được vào `/eb3`).

### 3.2 `/eb3` — danh sách

- `PageHeader` có nút **Tạo hồ sơ EB-3**. `ViewBar` có nút gạt **Bảng | Kanban**, lưu ở `?view=table|kanban` (mặc định `table`).
- **Bảng:** Khách · Giai đoạn (Chip) · Đường đi (VN / Mỹ) · Chủ lao động · Ngày ưu tiên · Tới lượt (badge) · Còn nợ · Cập nhật. Tìm theo tên khách (`?q=`), lọc theo giai đoạn (`?stage=`). Bấm dòng → `/eb3/[id]`. Trạng thái rỗng: "Chưa có hồ sơ EB-3" + nút tạo.
- **Kanban:** nút chọn **Nhánh VN | Nhánh Mỹ** (`?branch=vn|us`, mặc định `vn`). Cột = `stagesForPath` của nhánh đó; `on_hold`/`cancelled` ẩn mặc định, có nút "Hiện Tạm dừng / Huỷ". Cột cuộn ngang. Thẻ: tên khách, chủ lao động, badge tới lượt, "N ngày" ở giai đoạn này (từ `stage_changed_at`). Kéo-thả bằng HTML5 drag events (không thêm thư viện); thả vào cột không hợp lệ bị bỏ qua. Cập nhật lạc quan: thẻ chuyển ngay, lỗi thì quay về cột cũ + dòng báo lỗi phía trên bảng Kanban (app chưa có thư viện toast, không thêm). Màn hình nhỏ (`md` trở xuống): không kéo-thả, bấm thẻ mở trang chi tiết.
- Bản tin Visa Bulletin chỉ đọc **một lần** cho cả trang, rồi tính badge cho từng dòng bằng `checkPriorityDate`.

### 3.3 `/eb3/new`

Form: chọn khách đã có (ô tìm theo tên trong `clients`), đường đi, loại EB-3. Giai đoạn luôn bắt đầu `screening`. Lưu xong → `/eb3/[id]`. Một khách có thể có nhiều hồ sơ EB-3 (vd. hồ sơ huỷ rồi làm lại) — không chặn, nhưng form cảnh báo nếu khách đã có hồ sơ chưa huỷ.

### 3.4 `/eb3/[id]` — trang chi tiết

- **Đầu trang** (`PageHeader`): tên khách (link sang `/clients/[id]`), Chip giai đoạn, nút **Đổi giai đoạn** (dropdown chỉ liệt kê `stagesForPath(path)`), menu "…" có **Đổi nhánh** (khoá khi `canChangePath` = false, kèm lý do) và **Xoá hồ sơ** (chỉ admin, có hộp xác nhận).
- **Ô tới lượt** dưới đầu trang: vd. "Ngày ưu tiên 15/03/2024 · Ngày cắt Final Action tháng 12/2026: 01/01/2023 · **Còn chờ**".
- **Cột trái**, mỗi nhóm một thẻ có nút Sửa/Lưu riêng:
  1. Ngày và số hồ sơ
  2. Chủ lao động và công việc — ghi chú "Khách sẽ xem được thông tin này"
  3. Người đi kèm — thêm / sửa / xoá từng người
  4. Phí và thanh toán — tổng phí, danh sách thanh toán, nút **Ghi thanh toán** (số tiền, ngày, cách trả, ghi chú mốc), Còn nợ
- **Cột phải — Timeline:** mới nhất ở trên. Dòng đổi giai đoạn: "Từ X → Y · tên người · giờ". Dòng ghi chú: nội dung + người + giờ + nhãn "Khách xem được" nếu bật. Ô viết ghi chú + ô chọn "Cho khách xem".
- `< md`: hai cột xếp dọc, Timeline dưới.
- Hồ sơ không tồn tại → `notFound()`.

### 3.5 `/clients/[id]`

Nếu khách có hồ sơ EB-3: một dòng "Hồ sơ EB-3: [Chip giai đoạn]" link sang hồ sơ (nhiều hồ sơ → nhiều dòng).

## 4. Luồng ghi (server actions, `src/actions/eb3.ts`)

Mọi action: lấy `supabase` server client của người đang đăng nhập (RLS lo quyền), kiểm tra input, trả `{ ok: true } | { ok: false, error }`, `revalidatePath('/eb3')` + `/eb3/[id]`.

| Action | Kiểm tra |
|---|---|
| `createEb3Case({ clientId, path, visaCategory })` | path/category hợp lệ |
| `changeEb3Stage(caseId, toStage)` | `isStageAllowed(path hiện tại, toStage)` (đọc path từ DB, không tin client) |
| `changeEb3Path(caseId, path)` | `canChangePath(stage hiện tại)` |
| `updateEb3Fields(caseId, group, values)` | Từng nhóm có schema riêng; ngày hợp lệ; số ≥ 0 |
| `addEb3Note(caseId, body, clientVisible)` | `body.trim()` không rỗng |
| `upsertEb3Dependent` / `deleteEb3Dependent` | tên không rỗng, relation hợp lệ |
| `logEb3Payment(caseId, { amount, paymentDate, method, milestoneLabel })` | amount > 0, method trong 4 cách |
| `deleteEb3Case(caseId)` | RLS chặn staff; giao diện cũng ẩn nút |

Dòng Timeline của đổi giai đoạn do trigger ghi — action không tự ghi, để không bị ghi đôi.

`src/lib/clients/delete-guard.ts`: thêm điều kiện "khách đang có hồ sơ EB-3" vào `clientDeleteBlocker`, để báo lỗi dễ hiểu trước khi DB trả lỗi RESTRICT.

## 5. Xử lý lỗi

| Tình huống | Cách xử lý |
|---|---|
| Chưa có bản tin published / không có ô | Badge "Chưa có dữ liệu Visa Bulletin"; trang vẫn chạy |
| Đọc Visa Bulletin lỗi | Như trên, không làm hỏng trang |
| Ngày ưu tiên trùng ngày cắt | Còn chờ |
| Giai đoạn sai nhánh | Server action trả lỗi; DB CHECK chặn lần nữa |
| Số tiền ≤ 0, ngày sai | Lỗi ngay trên form |
| Hai người sửa cùng lúc | Ai lưu sau thắng (đội nhỏ, YAGNI) |
| Xoá hồ sơ | Admin, có xác nhận; Timeline + người đi kèm xoá theo; thanh toán giữ lại, `eb3_case_id` thành null |
| Xoá khách có hồ sơ EB-3 | `clientDeleteBlocker` báo lỗi; DB RESTRICT chặn lần nữa |

## 6. Test

- **Jest, logic:** `stages.ts` (thứ tự, `stagesForPath`, `isStageAllowed`, `canChangePath`, danh sách mã khớp CHECK trong file migration 021); `priority-date.ts` (đủ 5 kết quả, trùng ngày, chọn bảng theo nhánh, `uscis_employment_chart` trống); `balance.ts` (chưa có phí, nợ, trả dư).
- **Jest, action:** `changeEb3Stage` từ chối giai đoạn sai nhánh; `logEb3Payment` từ chối số tiền ≤ 0 (mock supabase như các test action hiện có).
- **Jest, giao diện:** dropdown Đổi giai đoạn chỉ có giai đoạn hợp lệ; Kanban hiện đúng cột theo nhánh và ẩn Tạm dừng/Huỷ; Timeline đúng thứ tự; nút Xoá chỉ hiện với admin; nav có mục EB-3 cho cả staff.
- **Database:** owner chạy 021 (SQL editor hoặc MCP apply nếu được duyệt). Sau đó kiểm tra quyền bằng ma trận 4 vai trò trong transaction rollback như 014/019: admin, staff, người dùng N400 (`authenticated` không phải staff), anon — trên 3 bảng mới + cột mới của `payments`; thêm kiểm tra trigger ghi đúng dòng Timeline và CHECK nhánh chặn đúng. Hai vai trò sau phải không đọc/ghi được gì.
- **Cổng trước khi đề nghị merge:** `tsc`, Jest toàn bộ, lint không tăng so với baseline (81), `next build` — chạy riêng từng lệnh, không nối `&&`.
- **Trình duyệt:** owner đăng nhập; thử tạo hồ sơ, kéo Kanban, đổi giai đoạn, đổi nhánh (bị khoá đúng lúc), ghi chú, người đi kèm, ghi thanh toán, badge tới lượt; xem trên khung điện thoại.

## 7. File dự kiến

- Mới: `supabase/migrations/021_eb3_cases.sql`; `src/lib/eb3/{stages,priority-date,balance}.ts`; `src/actions/eb3.ts`; `src/app/(app)/eb3/{page,new/page,[id]/page}.tsx`; `src/components/eb3/*` (bảng, Kanban, thẻ, dropdown giai đoạn, các thẻ nhóm thông tin, Timeline, form thanh toán, người đi kèm); test tương ứng trong `__tests__/`.
- Sửa: `src/components/layout/nav-config.ts`; `src/lib/clients/delete-guard.ts`; `src/app/(app)/clients/[id]/page.tsx`; kiểu Supabase nếu app có file types sinh sẵn.
