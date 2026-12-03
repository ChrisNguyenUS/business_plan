# Internal App — làm mới giao diện theo phong cách Twenty (Phần 1/5)

**Ngày:** 2026-12-03
**Trạng thái:** Design đã duyệt trong chat (4 mục), chờ owner duyệt file này rồi mới viết plan
**Nguồn:** yêu cầu owner 2026-12-03: "thích UI của Twenty (github.com/twentyhq/twenty), check code và UI để apply vào internal app; cần section EB-3 để khách live tracking case; trước mắt xong internal app + section EB-3"
**Phạm vi:** chỉ `apps/internal_app/`. Không migration, không đổi logic lấy dữ liệu, không đổi quyền (RLS, `proxy.ts`, quy tắc staff không thấy Jobs).

## 0. Bức tranh chung: 5 phần

Owner chọn đưa vào: giao diện mới, EB-3 (bảng + Kanban + Timeline), Saved views, Tasks + Notes, panel xem nhanh bên phải, Cmd+K, chọn nhiều + sửa trong ô. Quá lớn cho một spec, nên chia ra như sau. Mỗi phần có spec, plan và bản ship riêng.

| # | Phần | Ghi chú |
|---|---|---|
| **1** | **Giao diện mới (file này)** | Thông số chung + shadcn/ui + khung app + 4 trang bảng |
| 2 | EB-3 | Migration; bảng + Kanban theo giai đoạn; trang chi tiết kiểu record page có Timeline; priority date nối Visa Bulletin |
| 3 | Thao tác bảng | Saved views, checkbox + đổi hàng loạt, sửa trong ô, sắp xếp cột, Favorites |
| 4 | Tasks + Notes | Gắn vào Case/Client/EB-3; "việc của tôi" ở Dashboard |
| 5 | Panel bên phải + Cmd+K | Xem nhanh không rời bảng; nhảy tới hồ sơ |
| sau | Trang khách theo dõi EB-3 | Trên website/portal, lấy từ Timeline của phần 2 |

Thứ tự owner chốt: **1 → 2 → 3 → 4 → 5**.

### Quyết định đã chốt (owner, 2026-12-03)

| Quyết định | Chốt |
|---|---|
| Màu nhấn | **Teal Manna** (`#006970` / `#3AAFB9`) là màu nhấn duy nhất; còn lại xám trung tính như Twenty |
| Cách làm | **shadcn/ui (Radix) ngay từ phần 1**, component chép vào `src/components/ui/` |
| Icon | **Lucide** (mặc định của shadcn), thay Material Symbols |
| Code Twenty | Owner cho phép tham khảo code thoải mái. Twenty là AGPL: chép vào **internal app** (chỉ nhân viên dùng) thì ổn; trang **cho khách** (phần "sau") phải tự viết, không chép |

## 1. Nền móng

### 1.1 Cài đặt
- `shadcn init` trong `apps/internal_app` (Tailwind 4, React 19, Next 16.4.5). Tạo `components.json`, `src/lib/utils.ts` có `cn()`. Nếu đã có `src/lib/utils.ts` thì thêm `cn` vào file đó, không ghi đè.
- Thư viện thêm vào: `radix-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react` (đúng bộ mà shadcn yêu cầu, không thêm gì khác).
- Component shadcn dùng ở phần 1: `button`, `badge`, `table`, `dropdown-menu`, `input`, `checkbox`, `tooltip`, `separator`, `avatar`, `sidebar` (kéo theo `sheet`, `skeleton` nếu `sidebar` cần).

### 1.2 Thông số giao diện (lấy từ `twenty-ui/src/theme/constants/ThemeLight.ts`, đổi màu nhấn sang teal)

| Thông số | Giá trị |
|---|---|
| Chữ | Inter (đã có qua `next/font`); 13px cỡ chính, 12px phụ, tiêu đề trang 15px đậm vừa, số liệu lớn 20px |
| Nền | nội dung `#ffffff`; phụ `#fcfcfc`; khung ngoài + sidebar `#f7f7f7`; khi rê chuột: `rgb(0 0 0 / 0.04)`; mục đang chọn: `rgb(0 0 0 / 0.04)` + chữ đậm màu chính |
| Viền | thường `#ebebeb`; nhạt `#f1f1f1`; đậm `#d6d6d6` |
| Chữ màu | chính `#333333`; phụ `#666666`; nhạt `#999999`; rất nhạt `#b3b3b3` |
| Nhấn | `#006970` (nút đặc, chữ link); `#3AAFB9` (điểm nhấn, avatar); nền nhạt `rgb(58 175 185 / 0.08)`; viền focus `#3AAFB9` |
| Nguy hiểm | chữ `#d4544f`, nền `#fbecec` |
| Bo góc | 4px (chip, ô nhập, checkbox); 8px (nút, mục sidebar, khung nội dung, menu) |
| Bóng đổ | không dùng cho card/bảng; chỉ menu bật ra: `0 2px 4px rgb(0 0 0 / .04), 0 0 4px rgb(0 0 0 / .08)` |
| Chiều cao | nút 28px (nhỏ 24px); dòng bảng 32px; mục sidebar 28px |

- Khai báo trong `src/app/globals.css` qua `@theme` của Tailwind 4, gắn vào các biến của shadcn (`--background`, `--foreground`, `--primary`, `--muted`, `--border`, `--ring`, `--sidebar-*`…) và thêm tên riêng cho 3 mức chữ (`text-fg`, `text-fg-secondary`, `text-fg-tertiary`) cùng viền (`border-line`, `border-line-strong`).
- Các biến Material cũ (`--color-primary-container`, `--color-surface-*`…) **giữ tạm** để trang chưa chuyển không vỡ, và **xoá ở commit dọn dẹp** khi không còn chỗ nào dùng.

### 1.3 Bộ màu chip (8 tông)
`gray`, `teal`, `blue`, `sky`, `amber`, `red`, `green`, `purple`. Mỗi tông = nền nhạt + chữ đậm + chấm màu. Đặt trong `src/components/ui/chip.tsx` (dựng trên `badge` của shadcn bằng `cva`).

Gắn trạng thái vào tông (thay cho `CASE_STATUS_COLORS` dạng class Tailwind cũ):

| Case status | Tông |
|---|---|
| documents_pending | amber |
| ready_to_file | teal |
| submitted | blue |
| receipt_received | sky |
| in_progress | gray |
| rfe_issued | red |
| approved | green |
| denied | red (chữ đậm hơn: dùng biến thể `solid`) |

Jobs status và Leads stage gắn tương tự trong cùng commit với trang của chúng. `CASE_STATUS_COLORS` đổi kiểu thành `Record<CaseStatus, ChipTone>`. Test `case-status.test.ts` ghim key, không ghim giá trị, nên vẫn chạy được (kiểm lại khi làm).

## 2. Khung app

### 2.1 Bố cục
- Nền ngoài `#f7f7f7`. Sidebar nằm trên nền đó, không có viền.
- Vùng nội dung: khung trắng, viền `#ebebeb`, bo 8px, cách mép trên/phải/dưới 8px, cuộn bên trong khung.

### 2.2 Sidebar (`src/components/layout/AppSidebar.tsx`, client component, dùng `sidebar` của shadcn)
- Rộng 220px, thu gọn còn icon (nút ⇤), nhớ trạng thái bằng cookie mặc định của shadcn.
- Đầu sidebar: logo "M" teal + "Manna One" + icon 🔍 (mở `SearchBar` hiện có, đặt trong sidebar) + nút thu gọn.
- Danh sách mục, chia nhóm (tiêu đề nhóm 11px xám, bấm để thu/mở):

```
Dashboard
Notifications
RECORDS
  Cases
  Clients
  Jobs                (chỉ admin)
SALES
  Leads
  Consultations
TOOLS
  PDF Generator
  USCIS Tracker
ADMIN                 (chỉ admin)
  Deletion requests   (badge số đang chờ)
```
- Mục đang mở được tô sáng bằng `usePathname()` (khớp theo đầu đường dẫn, ví dụ `/cases/123` sáng mục Cases).
- Chân sidebar: avatar chữ cái + tên + vai trò, bấm mở `dropdown-menu` có **Sign out** (vẫn POST tới `/api/auth/signout` như hiện tại).
- Nhóm "Favorites" chưa có, làm ở phần 3. Mục EB-3 thêm ở phần 2.

### 2.3 `src/app/(app)/layout.tsx`
- Vẫn làm phía server như hiện tại: `getUser`, đọc `profiles`, chặn `client`, `getPendingDeletionCount` (lỗi thì về 0). Truyền `{ displayName, initials, isAdmin, pendingDeletions }` vào `AppSidebar`. Logic lọc Jobs cho staff giữ nguyên ý nghĩa.
- Bỏ header dính có `PageTitle` + `SearchBar` + quả chuông.

### 2.4 `PageHeader` (`src/components/layout/PageHeader.tsx`)
- Props: `icon`, `title`, `breadcrumb?: { label, href }[]`, `actions?: ReactNode`.
- Cao 44px, viền dưới `#ebebeb`, nằm trên cùng trong khung nội dung. Trang con hiện `Clients › Nguyen Van A`.
- Mỗi trang tự đặt `PageHeader`. Xoá `src/components/layout/PageTitle.tsx`, nhờ đó hết lỗi cũ "PageTitle hiện Jobs ở trang con".
- Nút hành động chính: `Button` teal đặc, cỡ nhỏ (28px), không gradient.

## 3. Trang danh sách

### 3.1 Trang dạng bảng: Cases, Clients, Leads, Jobs

```
PageHeader:  [icon] Cases                                [+ New Case]
ViewBar:     ≡ All Cases · 9 ▾                 [🔍 Search]  Filter ▾
DataTable:   👤 Client │ 📄 Forms │ ◉ Status │ # Receipt │ 🕒 Created
Footer:      9 cases
```

**`ViewBar`** (`src/components/ui/view-bar.tsx`)
- Trái: `dropdown-menu` chọn nhanh (Cases: All / từng status, kèm số lượng nếu trang đã có sẵn số; không thêm query mới chỉ để đếm). Các mục là link tới URL lọc.
- Phải: ô tìm kiếm (Clients `q`, Leads `q`; gửi form GET như hiện tại) và nút **Filter** (`dropdown-menu` có checkbox) cho Jobs (status + service, nhiều giá trị) và Leads (hiện lead đã ẩn).
- **URL vẫn là nơi giữ bộ lọc** (`?status=`, `?q=`, `?service=`, `?hidden=`, `?page=`). Không đổi tham số, không đổi hàm lấy dữ liệu (`getCases`, `parseJobFilters`…).

**`DataTable`** (`src/components/ui/data-table.tsx`): chỉ hiển thị, dựng trên `table` của shadcn.
- Props: `columns: { key, label, icon }[]`, `children` (các dòng do trang tự vẽ), `footer?`.
- Tiêu đề cột: icon Lucide 14px + chữ 13px xám phụ, chữ thường (bỏ kiểu HOA đậm). Viền dọc mảnh giữa các cột, viền ngang `#f1f1f1`, rê chuột nền xám nhạt, dòng 32px, chữ không xuống dòng (cắt bằng `…` + `title`).
- Ô hay dùng (`src/components/ui/cells.tsx`): `NameCell` (avatar chữ cái + tên, là link), `ChipCell`, `DateCell` ("3 days ago", dùng `timeAgo` sẵn có), `MutedCell`.
- Dòng cuối: "N cases/clients/…". Leads giữ phân trang hiện tại, dời xuống chân bảng.

**`EmptyState`** (`src/components/ui/empty-state.tsx`): icon, một câu, một nút. Dùng khi danh sách rỗng.

**Leads:** KPI + biểu đồ phía trên giữ nội dung, đổi thành thẻ phẳng có viền.

### 3.2 Trang dạng thẻ: Consultations, Deletion requests, Notifications
Giữ dạng thẻ/hộp thư. Đổi: thẻ phẳng viền `#ebebeb`, bo 8px, không bóng; trạng thái dùng `Chip`; nút dùng `Button`; thêm `PageHeader`; tab của Consultations đổi sang kiểu tab gạch chân của Twenty (vẫn dựa trên `?tab=`).

### 3.3 Để sang phần 3 (chưa làm)
Cột checkbox, sửa trong ô, sắp xếp theo cột, kéo độ rộng cột, Saved views, Favorites.

## 4. Trang chi tiết, form, Dashboard, PDF generator, Tracker

Chỉ đổi lớp ngoài, giữ bố cục và logic:
- Nút → `Button`; trạng thái → `Chip`; icon Material → Lucide; màu viết cứng (`#3AAFB9`, `#006970`, gradient, `boxShadow` teal) → thông số chung; card → phẳng có viền; thêm `PageHeader` có breadcrumb.
- Form (`ClientForm`, `NewJobForm`, `cases/new`, `ReceiptNumberForm`…): ô nhập dùng `input` của shadcn hoặc class tương đương; không đổi tên field, validate hay server action.
- Thiết kế lại kiểu "record page" của Twenty (trường bên trái, tab Timeline/Tasks/Notes bên phải) **không làm ở đây**. Trang chi tiết EB-3 ở phần 2 làm đầu tiên.
- Trang đăng nhập `(auth)/login`: đổi màu/nút cho đồng bộ.

## 5. Thứ tự commit

Nhánh `feat/internal-app-ui-refresh`, làm ở thư mục gốc (không worktree). Mỗi commit một việc:

1. `chore(internal_app): add shadcn/ui and Twenty-style theme tokens`: init, biến màu, chưa đổi giao diện đang chạy
2. `feat(internal_app): ui primitives`: `Chip`, `PageHeader`, `ViewBar`, `DataTable` + cells, `EmptyState`
3. `feat(internal_app): light sidebar app shell`: `AppSidebar`, layout mới, xoá `PageTitle`
4. Cases list
5. Clients list
6. Leads list
7. Jobs list
8. Consultations + Deletion requests + Notifications
9. Trang chi tiết, form, Dashboard, PDF generator, Tracker, Login (có thể tách 2–3 commit theo nhóm trang)
10. `chore(internal_app): drop Material Symbols and legacy tokens`: bỏ link Google Fonts Material trong `src/app/layout.tsx`, xoá biến Material cũ khi `grep` không còn chỗ dùng
11. `docs: tick internal app UI refresh in ROADMAP`

## 6. Kiểm tra

- Sau mỗi commit: `pnpm --filter internal_app lint`, `type-check`, `test`. Sau commit 3, 7 và 10: thêm `build`. Chạy riêng từng lệnh (không nối `&&` vì jest lỗi sẽ khiến tsc bị bỏ qua).
- Test hiện có phải xanh hết. Không sửa logic để test qua. Nếu có test ghim class thì sửa test cho đúng hành vi.
- Xem bằng mắt: dev server qua `.claude/launch.json`, chụp màn hình từng trang ở 1440px và 1024px. App bắt đăng nhập staff, nên lần đầu nhờ owner đăng nhập trong browser pane.
- CSP (`next.config.ts`) chỉ có `frame-ancestors/object-src/base-uri`, không giới hạn font/style, nên bỏ Google Fonts không ảnh hưởng. Test `next-config-headers` vẫn phải xanh.
- Trước khi merge: owner smoke test (đăng nhập, bấm qua từng mục sidebar, lọc Cases/Jobs, tìm Clients/Leads, mở một trang chi tiết, tạo thử rồi xoá một client). Sau đó merge, push, Vercel tự deploy `app.mannaos.com`, và `git pull --ff-only` thư mục gốc.

## 7. Xong khi

- Cả app có giao diện sáng kiểu Twenty, màu nhấn teal; sidebar có tô sáng mục đang mở.
- 4 trang bảng dùng `DataTable` + `ViewBar`; 3 trang thẻ và các trang chi tiết đã đồng bộ màu/nút/icon.
- `grep -r "material-symbols\|linear-gradient\|#3AAFB9" src` không còn kết quả (trừ chỗ định nghĩa biến).
- Lint, type-check, test, build đều xanh; owner đã smoke test; ROADMAP đã đánh dấu.

## 8. Ngoài phạm vi

Database và migration; quyền truy cập; dark mode; giao diện điện thoại (chỉ đảm bảo không vỡ); mọi tính năng của phần 2–5; `apps/website`.
