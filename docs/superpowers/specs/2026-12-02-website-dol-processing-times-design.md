# Website — Thời gian xử lý DOL (PERM + PWD)

**Date:** 2026-12-02
**App:** `apps/website/` only (+ 1 migration in the shared Supabase project)
**Status:** spec, owner duyệt thiết kế 2026-12-02; chưa có code
**Khuôn tham khảo:** Visa Bulletin (`specs/2026-12-01-website-visa-bulletin-design.md`) — dùng lại cách nhập dữ liệu, admin, ISR, menu Công cụ

## 1. Mục tiêu

Một trang song ngữ (VI trước, EN sau) cho người làm EB-3 và các chủ doanh nghiệp bảo lãnh:

1. Trả lời "PERM bây giờ mất bao lâu?" và "Mức lương quy định (PWD) đang xét tới hồ sơ tháng nào?" bằng số liệu chính thức của Bộ Lao động (DOL), giải thích bằng tiếng Việt dễ hiểu.
2. Ô tính "Tôi nộp tháng X thì khoảng khi nào có kết quả?" cho từng bước PWD và PERM.
3. Hướng dẫn tự tra trạng thái hồ sơ trên FLAG (dẫn link, **không** làm lại công cụ tra cứu).
4. Kéo người xem vào tư vấn EB-3 (Messenger). Trang cập nhật mỗi tháng là nội dung SEO cho từ khóa "PERM processing time" / "thời gian xét PERM".

Thành công = người dùng điện thoại chọn bước + tháng nộp, trong 10 giây thấy một khoảng thời gian dự kiến kèm nguồn và ngày số liệu.

## 2. Ràng buộc (bắt buộc)

1. **Không phải hãng luật, không tư vấn pháp lý.** Có dòng miễn trừ + link nguồn chính thức + ngày số liệu trên mọi màn.
2. **Ước tính luôn là khoảng**, không bao giờ là một ngày, kèm câu "dựa trên số liệu trung bình DOL công bố, không phải dự báo chính thức".
3. **Không đọc tự động trang DOL và không né cơ chế chặn.** Đã kiểm 2026-12-02: `flag.dol.gov/processingtimes` và `/case-status-search` trả **403** cho công cụ fetch; trang tra cứu hồ sơ ghi rõ có "automated verification to prevent abuse". Dữ liệu vào bằng cách owner dán trong admin (§6).
4. **Không làm lại tra cứu trạng thái hồ sơ (Case Status Search).** Chỉ hướng dẫn + nút mở trang DOL.
5. **White label EB-3:** không nhắc tên đối tác ở bất cứ đâu trên trang.
6. URL theo luật chung `/vi/...` + `/en/...`. ISR `revalidate = 86400` + revalidate theo yêu cầu qua `/api/admin/revalidate`. Không dùng revalidate ngắn.

## 3. URL

| Trang | VI | EN |
|---|---|---|
| Trang chính | `/vi/dol-processing-times` | `/en/dol-processing-times` |
| Kết quả ô tính (chia sẻ được) | `/vi/dol-processing-times?step=perm&filed=2026-03` | `/en/dol-processing-times?step=perm&filed=2026-03` |
| Admin | `/[locale]/admin/dol-processing-times` | |

- Một bộ tham số chung cho cả 2 ngôn ngữ (`step=perm|pwd`, `filed=YYYY-MM`, PWD thêm `queue`, `source=oews|non_oews`), như Visa Bulletin. Tham số ô tính chỉ đọc ở trình duyệt (`useSearchParams` trong `Suspense`), trang vẫn ISR. Canonical là URL không tham số.
- Không có trang lưu trữ theo tháng ở bản đầu (số liệu một tháng quá ít để thành trang riêng). Lịch sử nằm trong biểu đồ xu hướng (§8.4).

## 4. Dữ liệu

### 4.1 Nguồn

Trang `https://flag.dol.gov/processingtimes` (Office of Foreign Labor Certification). DOL ghi lịch cập nhật: PWD và PERM **cập nhật cuối tuần làm việc đầu tiên mỗi tháng**, số liệu tính tới 0 giờ ngày 1 của tháng. Phần H-2A / H-2B / CW-1 cập nhật hằng tuần, **không** dùng.

Cấu trúc đọc được ngày 2026-12-02 (số liệu "as of 10/31/2026"):

**PWD — "Prevailing Wage Determination Processing Times (as of MM/DD/YYYY)"**

| Processing Queue | OEWS Receipt Date | Non-OEWS Receipt Date |
|---|---|---|
| CW-1 | September 2026 | -- |
| H-1B | July 2026 | July 2026 |
| H-2B | September 2026 | -- |
| PERM | August 2026 | July 2026 |

Sau đó: `Redeterminations` (H-1B, PERM: tháng), `Center Director Reviews` (CW-1, H-1B, H-2B, PERM: tháng), và mỗi hàng đợi một bảng `Receipt Month | Remaining Requests` (vd. PERM: May 2026 12 · Jun 30 · Jul 1,346 · Aug 14,925 · Sep 14,400 · Oct 13,179).

Chú thích DOL: tháng là tháng **nộp đơn** (hoặc nộp yêu cầu xem lại); DOL có thể vẫn đang xử lý một số hồ sơ nộp trước tháng ghi; số hồ sơ rút/hủy bị trừ nên số tháng cũ có thể thay đổi.

**PERM — "PERM Processing Times (as of MM/DD/YYYY)"**

| Determinations | Reporting Period | Calendar Days |
|---|---|---|
| Analyst Review | Last 30 Days | 300 |
| | Last 90 Days | 315 |
| | Last 180 Days | 360 |

Chú thích DOL: không công bố thời gian Audit / Supervised Recruitment vì số hồ sơ quá ít.

> Lưu ý: bảng PERM trên trang DOL đổi dạng qua các năm (trước đây ghi "tháng đang xử lý"; nay là số ngày trung bình). Bộ đọc chỉ nhận dạng hiện tại và **báo lỗi** khi gặp dạng khác (§5), để không âm thầm hiển thị sai.

### 4.2 Bảng (migration `apps/website/supabase/migrations/website_05_dol_processing_times.sql`)

```
dol_processing_snapshots
  id               uuid pk default gen_random_uuid()
  pwd_as_of        date not null           -- ngày "as of" của phần PWD
  perm_as_of       date not null           -- ngày "as of" của phần PERM
  perm_days_30     int  not null check (> 0)
  perm_days_90     int  not null check (> 0)
  perm_days_180    int  not null check (> 0)
  pwd_queues       jsonb not null          -- [{ queue: 'PERM'|'H-1B'|'H-2B'|'CW-1',
                                           --    oews: 'YYYY-MM'|null, non_oews: 'YYYY-MM'|null }]
  pwd_reviews      jsonb not null          -- { redeterminations: {queue: 'YYYY-MM'},
                                           --   center_director: {queue: 'YYYY-MM'} }
  pwd_backlog      jsonb not null          -- { queue: [{ month: 'YYYY-MM', remaining: int }] }
  raw_source       text not null           -- chữ gốc đã dán, để đối chiếu
  status           text not null check in ('draft','published')
  created_at       timestamptz default now()
  published_at     timestamptz null
  unique (perm_as_of)
```

- jsonb thay vì tách bảng con: dữ liệu chỉ đọc nguyên khối theo tháng, không truy vấn theo ô. Hình dạng jsonb do `parse.ts` bảo đảm và có test; trang đọc qua một kiểu TypeScript duy nhất.
- **RLS:** `anon` + `authenticated` chỉ SELECT dòng `published`. INSERT/UPDATE/DELETE chỉ `is_admin()`. Không có hàm SECURITY DEFINER. `REVOKE` mặc định thừa của `anon` như các migration trước. Kiểm bằng ma trận 4 vai (anon / user thường / staff / admin) trong transaction rollback.
- Không nạp lùi: DOL chỉ hiện tháng hiện tại. Bản đầu tiên = số liệu 10/31/2026 (owner dán khi D2 xong). Không lấy từ Wayback Machine.

## 5. Logic (hàm thuần, `src/lib/dol-times/`, viết test trước)

| File | Việc |
|---|---|
| `parse.ts` | Chữ đã dán → `DolSnapshot` (§4.2). Tìm 2 tiêu đề "Prevailing Wage Determination Processing Times (as of …)" và "PERM Processing Times (as of …)". Tháng dạng `September 2026` → `2026-09`; `--` → `null`; số có dấu phẩy `14,925` → `14925`. Thiếu tiêu đề, thiếu hàng PERM trong bảng PWD, thiếu 1 trong 3 dòng 30/90/180, số ngày ≤ 0, tháng không đọc được → trả **lỗi cụ thể** (`{ ok: false, errors: string[] }`), không đoán. Bỏ qua phần H-2A/H-2B/CW-1 hằng tuần. |
| `diff.ts` | So 2 bản → danh sách thay đổi (vd. `PERM 30 ngày: 290 → 300`, `PWD PERM OEWS: 7/2026 → 8/2026`). Dùng cho màn xem trước admin và đoạn "Thay đổi tháng này". |
| `estimate.ts` | Ô tính (§5.1). |
| `format.ts` | `YYYY-MM` ↔ "tháng 8/2026" / "August 2026"; số ngày → khoảng tháng ("khoảng 10–12 tháng"; tháng = làm tròn `ngày / 30.44`, vd. 300 → 10, 360 → 12). |

Phần đọc database tách riêng: `src/lib/dol-times/queries.ts` (server-only): `getLatestPublished()`, `getPublishedHistory()` (mọi bản published, cũ → mới, cho biểu đồ xu hướng). Component chỉ hiển thị.

### 5.1 Quy tắc ô tính

Đầu vào: bước (`perm` | `pwd`), tháng nộp `F` (YYYY-MM), với PWD thêm hàng đợi (mặc định `PERM`) và nguồn lương (mặc định `OEWS`, có lựa chọn "Không dùng OEWS (khảo sát riêng)"). Snapshot mới nhất đã đăng.

**PERM:**
- `min = min(days_30, days_90, days_180)`, `max = max(...)`.
- Sớm nhất = ngày 1 của `F` + `min` ngày; muộn nhất = ngày cuối của `F` + `max` ngày. Hiển thị theo tháng, vd. nộp 3/2026 với 300–360 ngày → "khoảng tháng 12/2026 – tháng 3/2027".
- Nếu muộn nhất < `perm_as_of` → trạng thái **"Đã quá thời gian trung bình"**: "Theo số trung bình, hồ sơ nộp tháng này thường đã có kết quả. Nếu chưa nhận được, hãy tra trạng thái trên FLAG — hồ sơ có thể đang bị Audit." + nút FLAG.
- Nếu sớm nhất ≤ `perm_as_of` ≤ muộn nhất → **"Đang trong khoảng thường có kết quả"**.
- Còn lại → **"Dự kiến"** + khoảng tháng.
- `F` sau tháng hiện tại → vẫn tính (người đang định nộp), ghi "nếu nộp vào tháng 2/2027".
- `F` trước 6/2023 → ghi chú: hồ sơ nộp trước 31/5/2023 tra ở `plc.doleta.gov`; không ước tính (quá cũ so với số liệu hiện tại).

**PWD:**
- `P` = tháng đang xử lý của (hàng đợi, nguồn lương). `null` → "DOL không công bố số này cho lựa chọn bạn chọn", không ước tính.
- `A` = tháng của `pwd_as_of`. Độ trễ `L = A − P` (số tháng, ≥ 0).
- `F ≤ P` → **"Đang tới lượt"**: "DOL đang xử lý hồ sơ nộp tháng P trở về trước. Nếu chưa nhận PWD, hãy tra trạng thái trên FLAG."
- `F > P` → **"Dự kiến"**: khoảng tháng `F + L` … `F + L + 1`, kèm câu "giả định DOL giữ tốc độ như hiện tại".
- Không dùng bảng hồ sơ tồn để tính (tốc độ xử lý từng tháng không được công bố; tránh đoán). Bảng tồn chỉ để hiển thị.

**Chung:** không bao giờ trả 1 ngày cụ thể. Mọi kết quả ghi "Số liệu DOL tới ngày …".

## 6. Nhập dữ liệu (admin)

Trang `/[locale]/admin/dol-processing-times` (chỉ admin, như `/admin/visa-bulletin`):

1. Danh sách các bản đã đăng / nháp (ngày as of PWD + PERM). Báo khi đã qua ngày 9 của tháng mà chưa có bản mới.
2. Ô dán: owner mở `flag.dol.gov/processingtimes` bằng trình duyệt, `Cmd+A` → `Cmd+C`, dán vào.
3. **Xem trước**: số đã đọc (bảng PWD, 3 số PERM, bảng tồn PERM), lỗi nếu có, và thay đổi so với bản đã đăng gần nhất (`diff.ts`). Có lỗi → không cho đăng. Trùng `perm_as_of` với bản đã có → báo "đã có", cho thay thế bản đó.
4. **Đăng** → `published` → revalidate `/vi|en/dol-processing-times` + sitemap.

Server action nằm trong `src/app/[locale]/admin/dol-processing-times/actions.ts`, gọi `parse.ts` một lần nữa ở server (không tin dữ liệu đã đọc từ trình duyệt).

## 7. Cron nhắc

- Thêm vào `apps/website/vercel.json`: `/api/cron/dol-times-reminder`, chạy `0 14 9,12,15 * *` (ngày 9, 12, 15 hằng tháng).
- Route kiểm `Authorization: Bearer ${CRON_SECRET}` (dùng chung biến đã thêm cho Visa Bulletin).
- Việc: nếu chưa có bản đã đăng nào, hoặc bản đã đăng mới nhất có `perm_as_of` trước ngày cuối của tháng trước → gửi email (Resend) cho owner: "Số liệu DOL tháng X có thể đã ra, vào admin dán". **Không** đọc trang DOL.
- Không cần cột đánh dấu đã gửi: tối đa 3 email/tháng, dừng ngay khi có bản mới.

## 8. Giao diện

Theo các skill thiết kế đã dùng cho Visa Bulletin (design-taste-frontend, impeccable, emil-design-eng) và **cùng ngôn ngữ hình ảnh** với trang Visa Bulletin: Inter + font mono cho số/ngày, gần đơn sắc, teal chỉ cho hành động chính, đường kẻ mảnh, bo góc lớn, hỗ trợ chế độ tối, tắt hiệu ứng khi "giảm chuyển động". Chụp màn hình điện thoại + máy tính ở mỗi lát giao diện.

### 8.1 Đầu trang
- Tiêu đề 2 tông: "Thời gian xử lý PERM / Bộ Lao động Mỹ".
- Số lớn: **"khoảng 10–12 tháng"** (từ min/max của 3 số PERM) + dòng "Trung bình 300 ngày (30 ngày qua) · 315 (90 ngày) · 360 (180 ngày)".
- Dòng thứ 2: "PWD đang xét hồ sơ nộp **tháng 8/2026**".
- "Số liệu tới 31/10/2026 · Nguồn: U.S. Department of Labor (FLAG)" + link.

### 8.2 Ô tính "Hồ sơ của tôi khi nào có kết quả?"
- 2 tab: **PERM** (mặc định) / **Mức lương quy định (PWD)**. Mỗi tab có một câu giải thích ngắn bước đó là gì.
- Chọn tháng nộp (tháng/năm). Tab PWD thêm: loại hồ sơ (PERM mặc định, H-1B, H-2B, CW-1) + nguồn lương (OEWS mặc định / không OEWS) với dòng giải thích "Đa số hồ sơ dùng OEWS".
- Kết quả: nhãn trạng thái (§5.1) + khoảng tháng + 1 dòng "vì sao" + nút **Sao chép link kết quả** + **Nhắn tư vấn EB-3**.
- Trạng thái nhập giữ trên URL (§3).

### 8.3 Bảng chi tiết
- Bảng PWD (4 hàng đợi × OEWS / không OEWS), hàng PERM nổi bật. Phần Redeterminations + Center Director Reviews nằm trong mục thu gọn "Xem lại / khiếu nại".
- Biểu đồ cột "Hồ sơ PWD loại PERM còn chờ theo tháng nộp" (SVG tự vẽ, số mono, chạm/rê hiện "Tháng 8/2026 · 14.925 hồ sơ").

### 8.4 Xu hướng
- Biểu đồ đường số ngày PERM (30/90/180) qua các tháng đã lưu. **Chỉ hiện khi có ≥ 3 bản đã đăng**; ít hơn thì ẩn hẳn (không hiện trạng thái trống).
- "Thay đổi tháng này": 1–3 câu tự sinh từ `diff.ts` (vd. "PERM nhanh hơn 10 ngày so với tháng trước; PWD tiến từ tháng 7 sang tháng 8/2026"). Ẩn khi chỉ có 1 bản.

### 8.5 "Tra cứu trạng thái hồ sơ của bạn"
- Mã hồ sơ dạng `G-100-12345-123456`, nằm ở đâu (email/thông báo của DOL gửi công ty bảo lãnh hoặc luật sư; người lao động hỏi bên nộp hồ sơ).
- Tra tối đa 30 mã một lần; dùng cho PERM, PWD, LCA, H-2A, H-2B, CW-1.
- Giải thích trạng thái thường gặp bằng tiếng Việt: Certified / Certified-Expired / Denied / Withdrawn / đang xử lý / Audit. Câu chữ tự viết, ghi "tên trạng thái trên trang DOL có thể khác".
- Nút **"Tra cứu trên trang DOL ↗"** → `https://flag.dol.gov/case-status-search` (tab mới, `rel="noopener"`).
- Ghi chú: hồ sơ PERM nộp trước 31/5/2023 tra ở `https://www.plc.doleta.gov`.

### 8.6 FAQ + CTA
- FAQ: PWD là gì; PERM là gì; thứ tự PWD → tuyển dụng → PERM → I-140 → Visa Bulletin (link `/visa-bulletin`); Audit là gì; vì sao con số chỉ là trung bình.
- Miễn trừ "không phải hãng luật".
- CTA: Messenger `m.me/mannaonesolution?ref=dol-times` + link trang EB-3.

### 8.7 Menu "Công cụ" + link chéo
- Thẻ mới trong `src/components/layout/Navbar.tsx`: **"Thời gian xử lý DOL"** — "PERM và PWD mất bao lâu?", ảnh trình duyệt + đường đi của owner (xuất WebP vào `public/images/tools/dol-processing-times.webp`; cần bản gốc không có nền caro vẽ dính).
- Link vào trang từ: trang EB-3 (mục quy trình), bài blog "EB-3 chờ bao lâu" (VI + EN), FAQ của trang Visa Bulletin.

## 9. SEO / đo lường

- Title VI: "Thời gian xử lý PERM và PWD tháng 12/2026 | MannaOS"; meta description tự sinh từ số liệu (vd. "PERM hiện mất khoảng 300–360 ngày; PWD đang xét hồ sơ tháng 8/2026…").
- JSON-LD: `WebApplication`, `FAQPage`, `BreadcrumbList`, `Dataset` (creator: U.S. Department of Labor, `dateModified` = ngày as of).
- Sitemap (hreflang vi/en/x-default) + `/llms.txt`.
- GA4: `dol_estimate` (bước, hàng đợi, nguồn lương, trạng thái — **không** gửi tháng nộp), `dol_share`, `dol_flag_click`, `dol_cta_click`.
- CSP: không thêm gì (không gọi DOL từ trình duyệt, chỉ là link).

## 10. Chia lát (mỗi lát 1 commit)

| Lát | Nội dung | Xong khi |
|---|---|---|
| **D1 — Dữ liệu + logic** | Migration + RLS; `parse/diff/estimate/format` + test (fixture = chữ dán ngày 2026-12-02, cộng các ca lỗi) | Test xanh; ma trận 4 vai trước/sau; owner chạy migration nếu MCP bị từ chối |
| **D2 — Admin + cron** | Trang admin dán → xem trước → đăng; cron nhắc + email | Owner dán số 10/31/2026 và đăng được trên prod |
| **D3 — Trang công khai** | §8.1–8.6, ô tính, chia sẻ link | Chụp điện thoại + máy tính; số trên trang khớp trang DOL |
| **D4 — Menu, link chéo, SEO** | §8.7 + §9 | Có trong sitemap, `/llms.txt`; owner GSC request indexing |

Sau D4: thêm mục vào `docs/ROADMAP.md` (Website Phase 3H) + việc định kỳ "dán số DOL mỗi tháng" vào 📌 Việc cần làm.

## 11. Ngoài phạm vi (bản đầu)

- Làm lại tra cứu trạng thái hồ sơ, hoặc lưu mã hồ sơ của khách.
- H-2A / H-2B / CW-1 hằng tuần.
- Trang lưu trữ theo tháng.
- Thời gian I-140 của USCIS và ước tính trọn lộ trình EB-3 (thẻ "Thời gian chờ visa" — spec riêng sau).
- Email báo cho người dùng khi số liệu đổi.
