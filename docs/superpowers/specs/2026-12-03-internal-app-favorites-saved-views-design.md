# Internal app — Phần 3a: Yêu thích + Kiểu xem đã lưu

Ngày: 2026-12-03 · App: `apps/internal_app` (app.mannaos.com) · Thuộc kế hoạch 5 phần kiểu Twenty CRM.

## 1. Bối cảnh và mục tiêu

Phần 3 của bản thiết kế lại ("saved views, bulk select, inline edit, favorites") được chủ sở hữu chia làm 3 đợt, mỗi đợt có spec, plan và ship riêng:

- **3a: Yêu thích + Kiểu xem đã lưu** (spec này)
- 3b: Chọn nhiều dòng + làm hàng loạt
- 3c: Sửa ngay trong ô

**Mục tiêu 3a:** mở việc hay làm chỉ bằng một lần bấm từ thanh bên trái, không phải lọc lại từ đầu.

**Phạm vi:** cả 5 trang danh sách (Cases, Clients, EB-3, Jobs, Leads) và trang chi tiết của chúng.

| Quyết định của chủ sở hữu | Giá trị |
|---|---|
| Thứ tự đợt | 3a → 3b → 3c |
| Kiểu xem đã lưu | **Dùng chung cả nhóm**: mọi staff/admin đều thấy |
| Yêu thích | Riêng từng người. Ghim được: khách hàng, hồ sơ EB-3, Case, Job, Lead, kiểu xem đã lưu |
| Cách làm | Hai bảng mới. Yêu thích trỏ thẳng tới bản ghi, tên đọc mới mỗi lần (không lưu sẵn tên) |

**Ngoài phạm vi:**
- Kéo để sắp xếp lại mục yêu thích.
- "Cập nhật" một kiểu xem đã lưu: muốn đổi thì lưu kiểu mới rồi xóa kiểu cũ.
- Kiểu xem riêng tư.
- Sắp xếp cột, ẩn/hiện cột.

**Ràng buộc chung:**
- Chữ trên giao diện bằng tiếng Anh.
- Không thêm thư viện.
- Không bao giờ ghi tên đối tác EB-3.
- Đọc `node_modules/next/dist/docs/` trước khi viết code Next.

## 2. Dữ liệu (migration `023_favorites_saved_views.sql`)

### 2.1 `saved_views` (dùng chung)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK default `gen_random_uuid()` | |
| `page` | text not null | CHECK `page IN ('cases','clients','eb3','jobs','leads')` |
| `name` | text not null | CHECK `char_length(btrim(name)) BETWEEN 1 AND 60` |
| `query` | text not null default `''` | Phần sau `?`, đã chuẩn hóa (§4). CHECK `char_length(query) <= 500` |
| `created_by` | uuid not null default `auth.uid()` | FK `profiles(id)` ON DELETE CASCADE |
| `created_at` | timestamptz not null default `now()` | |

Thêm index trên `(page)` và `(created_by)`.

### 2.2 `favorites` (riêng từng người)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid not null default `auth.uid()` | FK `profiles(id)` ON DELETE CASCADE |
| `kind` | text not null | CHECK `kind IN ('client','eb3','case','job','lead','view')` |
| `record_id` | uuid null | Dùng cho mọi loại trừ `view`. Không có FK, vì một cột trỏ tới nhiều bảng |
| `view_id` | uuid null | FK `saved_views(id)` ON DELETE CASCADE |
| `created_at` | timestamptz not null default `now()` | |

Ràng buộc thêm:
- CHECK `(kind = 'view') = (view_id IS NOT NULL)` AND `(kind = 'view') = (record_id IS NULL)`.
- UNIQUE `(user_id, kind, record_id)` và UNIQUE `(user_id, view_id)`. Ghim lại một mục đã ghim thì không tạo dòng mới.

Thêm index trên `(user_id)` và `(view_id)`.

### 2.3 Quyền

Cả hai bảng bật RLS, rồi:
- `REVOKE ALL … FROM anon, PUBLIC, authenticated`.
- **Bắt buộc REVOKE cả `authenticated`.** Supabase tự cấp ALL (kể cả TRUNCATE) cho bảng mới, và người dùng N400 cũng là `authenticated`.

| Bảng | GRANT cho `authenticated` | Policy (`TO authenticated`) |
|---|---|---|
| `saved_views` | SELECT, INSERT, DELETE, UPDATE (name) | SELECT: `is_staff_or_admin() AND (page <> 'jobs' OR is_admin())` · INSERT: như SELECT, thêm `created_by = (select auth.uid())` · UPDATE/DELETE: như SELECT, thêm `(created_by = (select auth.uid()) OR is_admin())`. Cột duy nhất UPDATE được là `name` |
| `favorites` | SELECT, INSERT, DELETE | Cả ba: `is_staff_or_admin() AND user_id = (select auth.uid())` |

`favorites` không có UPDATE. `record_id` không bị kiểm tra là bản ghi có tồn tại hay không. Một mục yêu thích trỏ vào bản ghi không có hoặc không được xem chỉ đơn giản là không hiện (§3.3). Dòng đó chỉ chứa một mã, không lộ dữ liệu gì.

**Kiểm chứng trên prod trước khi ship:** một khối DO tự hủy (để lại 0 dữ liệu), chạy với 4 vai:
- staff tạo / đổi tên / xóa kiểu xem của chính mình;
- staff không sửa được kiểu xem của người khác;
- staff không thấy kiểu xem của trang `jobs`;
- người dùng N400 thấy 0 dòng và bị từ chối khi thêm;
- anon bị từ chối;
- admin sửa và xóa được kiểu xem của người khác;
- yêu thích của người A không hiện với người B;
- TRUNCATE bị từ chối.

Prod không có tài khoản staff, nên khối lệnh tạm nâng một profile `client` lên staff (cách đã dùng ở Phần 2). Chủ sở hữu tự chạy migration trong SQL Editor.

## 3. Logic (thuần, có test)

### 3.1 `src/lib/views/query.ts`

- `VIEW_PAGES`: các khóa lọc hợp lệ của từng trang:

  | Trang | Khóa lọc |
  |---|---|
  | `cases` | `status` |
  | `clients` | `q` |
  | `eb3` | `view`, `q`, `stage`, `branch`, `side` |
  | `jobs` | `status`, `service` |
  | `leads` | `q`, `status`, `hidden` |

- `normalizeQuery(page, search)`:
  - Chỉ giữ khóa có trong bảng trên, và mỗi khóa lấy giá trị đầu tiên.
  - Bỏ giá trị rỗng, cắt khoảng trắng hai đầu.
  - Sắp khóa theo thứ tự chữ cái.
  - Trả về chuỗi `a=1&b=2`.
  - Số trang (`page`) luôn bị bỏ.
- `viewHref(page, query)` trả về `/<page>` hoặc `/<page>?<query>`.
- `matchView(page, search, views)` trả về kiểu xem có `query` bằng `normalizeQuery` của địa chỉ hiện tại, hoặc null.
- Các trang tự xử lý giá trị lạ hoặc thiếu quyền như hiện nay. Ví dụ `hidden=1` không có tác dụng với staff ở trang Leads. Kiểu xem chỉ là một đường dẫn, không vượt được quyền.

### 3.2 `src/lib/views/db.ts` (nhận `Db`, test bằng `fakeSupabase`)

| Hàm | Việc làm |
|---|---|
| `listViews(db, page)` | Xếp theo `name` |
| `createView(db, {page, name, query})` | Cắt khoảng trắng của tên. Tên rỗng hoặc dài hơn 60 ký tự thì báo "Name must be 1–60 characters." |
| `renameView(db, id, name)` | 0 dòng bị ảnh hưởng thì báo "View not found or not yours to change." |
| `deleteView(db, id)` | Như trên |
| `listFavorites(db)` | Mục yêu thích của người đang đăng nhập, xếp theo `created_at` |
| `addFavorite(db, kind, target)` | Gặp lỗi trùng (23505) thì coi như thành công |
| `removeFavorite(db, kind, target)` | |
| `resolveFavorites(db, favorites)` | Xem §3.3 |

### 3.3 Tên trên thanh bên (`resolveFavorites`)

Mỗi loại đang có trong danh sách yêu thích tốn đúng 1 truy vấn `in('id', ids)`, tối đa 6 truy vấn chạy song song.

| Loại | Đọc từ | Tên hiện | Đường dẫn |
|---|---|---|---|
| `client` | `clients` | "Họ, Tên" | `/clients/<id>` |
| `eb3` | `eb3_cases` + client | tên khách | `/eb3/<id>` |
| `case` | `cases` + client chính | "tên khách · loại hồ sơ" | `/cases/<id>` |
| `job` | `jobs` + client | "tên khách · dịch vụ" | `/jobs/<id>` |
| `lead` | `profiles` | tên, không có thì email | `/leads/<id>` |
| `view` | `saved_views` | tên kiểu xem | `viewHref` |

Quy tắc:
- Bản ghi không đọc được (đã xóa, không có quyền, hoặc truy vấn lỗi) thì không hiện. Thanh bên không bao giờ hỏng vì một mục yêu thích.
- Một loại truy vấn lỗi thì chỉ bỏ loại đó.
- Thứ tự giữ theo `created_at`.

## 4. Server actions (`src/actions/views.ts`, `'use server'`)

| Action | Trả về |
|---|---|
| `saveView(page, search, name)` | Tự chuẩn hóa `search`. Trả về đường dẫn của kiểu xem vừa lưu |
| `renameSavedView(id, name)` | |
| `deleteSavedView(id)` | |
| `toggleFavorite(kind, target, on)` | |

- Mọi action trả về `Result<T>`, quyền được kiểm bằng RLS.
- Mỗi lần thành công gọi `revalidatePath('/', 'layout')` để thanh bên và menu kiểu xem cập nhật.
- `kind` và `page` lạ bị từ chối trước khi gọi database.

## 5. Màn hình

### 5.1 Menu kiểu xem (`ViewBar`)

`ViewBar` nhận thêm prop `saved?: { page, views, current, canEdit, isFavorite }`. Trang nào truyền `saved` thì menu có thêm:

- Nhóm **Saved**: các kiểu xem đã lưu của trang, xếp theo tên. Bấm là mở. Mục đang khớp có dấu ✓.
- **Save current view…**: mở dialog nhỏ (Radix Dialog của shadcn, đã có sẵn), gồm:
  - ô "View name", nút Save và Cancel;
  - trong lúc lưu thì khóa nút;
  - lưu xong đóng dialog và chuyển tới kiểu xem mới;
  - lỗi hiện ngay trong dialog.
- Khi địa chỉ trang khớp một kiểu xem:
  - nhãn nút hiện tên kiểu xem;
  - menu thêm **Add to favorites / Remove from favorites**;
  - người tạo hoặc admin thấy thêm **Rename…** (dialog như trên) và **Delete view**. Xóa có `confirm`, xóa xong về `/<page>`.

### 5.2 Nút ngôi sao (`FavoriteButton`, client component)

Nút icon `Star` nằm trong phần actions của `PageHeader` trên 5 trang chi tiết.
- `aria-label` là "Add to favorites" / "Remove from favorites". Sao được tô màu khi đã ghim.
- Bấm thì đổi ngay (lạc quan), và khóa nút trong lúc lưu.
- Lỗi thì quay lại trạng thái cũ và hiện `title` / chữ nhỏ "Could not update favorites."

Trang chi tiết đọc trạng thái đã ghim từ danh sách yêu thích của người dùng.

### 5.3 Thanh bên trái

- `layout.tsx` đọc `listFavorites` + `resolveFavorites` song song với việc đọc profile, rồi truyền vào `AppSidebar` và `MobileNavBar`.
- Nhóm **Favorites** nằm ngay dưới nhóm đầu (Dashboard / Notifications), ẩn khi trống.
- Mỗi dòng gồm biểu tượng theo loại và tên (cắt bớt nếu dài, có `title`):

  | Loại | Biểu tượng |
  |---|---|
  | client | Users |
  | eb3 | Plane |
  | case | FolderOpen |
  | job | BriefcaseBusiness |
  | lead | TrendingUp |
  | view | Rows3 |

- Mục đang mở được tô sáng như các mục menu khác.
- Ở chế độ chỉ biểu tượng, tên hiện khi di chuột lên (tooltip sẵn có của sidebar).

## 6. Kiểm thử

- `__tests__/lib/views/query.test.ts`:
  - bỏ khóa lạ và số trang, sắp thứ tự khóa;
  - so khớp không phụ thuộc thứ tự khóa;
  - giá trị lặp chỉ lấy giá trị đầu;
  - chuỗi rỗng.
- `__tests__/lib/views/db.test.ts`:
  - tên 0 và 61 ký tự bị từ chối;
  - lỗi trùng 23505 khi ghim được coi là thành công;
  - `resolveFavorites` bỏ bản ghi không đọc được, bỏ cả loại khi truy vấn lỗi, giữ thứ tự, và mỗi loại chỉ 1 truy vấn.
- `__tests__/lib/views/migration.test.ts`: file 023 có REVOKE từ `authenticated`, không GRANT `ALL` / TRUNCATE, và `favorites` không có UPDATE.
- Component:
  - `FavoriteButton`: đổi lạc quan, lỗi thì quay lại, khóa khi đang lưu;
  - dialog lưu kiểu xem: chặn tên rỗng, khóa nút khi lưu;
  - `ViewBar`: nhóm Saved, nhãn kiểu xem đang khớp, Rename/Delete chỉ hiện cho người có quyền;
  - thanh bên: nhóm Favorites ẩn khi trống.
- Cổng kiểm tra: `tsc`, `jest`, `eslint` (không vượt mức 81), `next build`, bài kiểm tra 4 vai trên prod, và một lượt kiểm tra trên trình duyệt (chủ sở hữu đăng nhập):
  - lưu kiểu xem trên Leads;
  - ghim nó;
  - ghim một khách hàng và một hồ sơ EB-3;
  - đổi tên khách thì thanh bên cập nhật theo;
  - xóa kiểu xem thì mục yêu thích của nó biến mất;
  - màn hình 375px.

## 7. Rủi ro

- **Mỗi lần tải trang tốn thêm tối đa 7 truy vấn nhỏ ở layout.** Chấp nhận được vì app có ít người dùng. Nếu chậm thì gom lại bằng một hàm SQL sau.
- **Đổi tên khóa lọc của một trang làm kiểu xem cũ không còn khớp.** Kiểu xem vẫn mở được, chỉ là bộ lọc không còn tác dụng. Ai đổi khóa lọc phải cập nhật `VIEW_PAGES`.
