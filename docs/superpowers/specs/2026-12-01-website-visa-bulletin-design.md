# Website — Visa Bulletin tool (Công cụ: Visa Bulletin)

**Date:** 2026-12-01
**App:** `apps/website/` only (+ 1 migration in the shared Supabase project)
**Status:** S0–S5 code xong 2026-12-02 trên nhánh `feat/visa-bulletin`
**Tham khảo UX:** ellis.com/visa-bulletin (chỉ lấy cách bố trí và luồng dùng, **không** lấy màu, font, hình hay câu chữ của họ)

## 1. Mục tiêu

Một trang Visa Bulletin song ngữ (VI trước, EN sau) cho cộng đồng người Việt:

1. Xem bảng ngày ưu tiên (priority date) tháng hiện tại và các tháng trước.
2. Trả lời câu hỏi "Hồ sơ của tôi đến lượt chưa, còn khoảng bao lâu?" cho diện gia đình (F1–F4) và việc làm (EB-1–EB-5).
3. Kéo người xem vào tư vấn (Messenger / form liên hệ). Trang lưu trữ theo tháng là nội dung SEO mới mỗi tháng.

Thành công = người dùng điện thoại nhập diện + ngày ưu tiên, trong vòng 10 giây biết "đã tới lượt / chưa tới, còn khoảng X–Y năm", và chia sẻ được kết quả qua Zalo/Messenger bằng một link.

## 2. Ràng buộc (bắt buộc)

1. **Không phải hãng luật, không tư vấn pháp lý.** Mọi trang có dòng miễn trừ + link nguồn chính thức + ngày dữ liệu.
2. **Ước tính luôn là khoảng thời gian**, không bao giờ là một ngày duy nhất, và ghi rõ "dựa trên tốc độ các tháng trước, không phải dự báo chính thức". Tốc độ ≤ 0 → không ước tính.
3. **Không né cơ chế chặn bot** của travel.state.gov (đã kiểm 2026-12-01: `curl` từ máy owner trả 403). Dữ liệu vào bằng cách owner dán/tải lên trong admin (§6).
4. **Không sao chép Ellis**: dùng màu teal `--primary`, Inter + 1 font mono, hình minh họa tự vẽ, câu chữ tự viết.
5. URL theo luật chung của site: `/vi/...` và `/en/...` (owner chốt 2026-12-01). Link ngắn `/visa-bulletin` đã tự chuyển theo ngôn ngữ nhờ `src/proxy.ts`.
6. ISR theo quy tắc site: `revalidate = 86400` + revalidate theo yêu cầu qua `/api/admin/revalidate`. Không dùng revalidate ngắn.

## 3. URL

| Trang | VI | EN |
|---|---|---|
| Tháng hiện tại | `/vi/visa-bulletin` | `/en/visa-bulletin` |
| Lưu trữ theo tháng | `/vi/visa-bulletin/2026-12` | `/en/visa-bulletin/2026-12` |
| Kết quả kiểm tra (chia sẻ được) | `/vi/visa-bulletin?dien=F4&ngay=2015-03-01&o=vn` | `/en/visa-bulletin?cat=F4&pd=2015-03-01&at=abroad` |

- Tham số kiểm tra chỉ được đọc ở phía trình duyệt (`useSearchParams` trong `Suspense`), nên trang vẫn tĩnh/ISR. Canonical luôn là URL không có tham số.
- Tháng hiện tại cũng có trang lưu trữ riêng, canonical của trang lưu trữ tháng hiện tại trỏ về chính nó (không trỏ về `/visa-bulletin`).

## 4. Dữ liệu

### 4.1 Nguồn

- **Bulletin**: Bộ Ngoại giao (travel.state.gov), mỗi tháng 1 bản, thường ra ngày 8–15 của tháng trước. 4 bảng: Final Action (FA) và Dates for Filing (DFF), mỗi loại có bảng gia đình và bảng việc làm.
- **Bản PDF trên AILA** (thêm 2026-12-01, owner chỉ nguồn): AILA đăng lại nguyên bản bulletin của Bộ Ngoại giao dạng PDF, công khai, không cần đăng nhập, tại `https://www.aila.org/library/visa-bulletin-for-<month>-<year>` → link "Download this Document" trên `assets.aila.org`. Đã thử bản 12/2026: PDF 7 trang, rút chữ được, bảng ra dòng sạch (vd. `F4 22OCT12 22OCT12 15FEB07 22APR01 15MAY09`). Trang copyright của AILA không giữ bản quyền với tài liệu chính phủ Mỹ để nguyên; nhưng phần tóm tắt của AILA là của họ, **không dùng lại câu chữ AILA**, chỉ lấy số trong bulletin. AILA đăng chậm (bản 12/2026 đăng 30/11) nên **dùng để nạp lùi lịch sử**, còn tháng mới vẫn ưu tiên owner dán từ travel.state.gov ngay khi ra.
- **USCIS chọn bảng nào** cho người nộp trong Mỹ (Adjustment of Status): trang "Adjustment of Status Filing Charts from the Visa Bulletin" trên uscis.gov, chọn riêng cho gia đình và việc làm.
- Người làm hồ sơ ở lãnh sự (đang ở Việt Nam): xét theo **Final Action**. (NVC cho nộp giấy tờ theo DFF; ghi chú này đưa vào phần giải thích, không đưa vào logic.)

### 4.2 Việt Nam

Việt Nam hiện thuộc cột **All Chargeability Areas**. Từ 5/2018 đến 9/2021, bảng **Việc làm – Final Action** có cột riêng cho Việt Nam (bảng DFF thì không; spike S0). Vì vậy danh sách quốc gia **lưu theo từng bulletin**, không cố định: nếu bulletin có cột Việt Nam thì "Việt Nam" dùng cột đó, không có thì dùng All Areas.

### 4.3 Bảng (migration mới, số tiếp theo trong thư mục migration của `internal_app`)

```
visa_bulletins
  id              uuid pk
  month           date unique        -- ngày 1 của tháng áp dụng
  source_url      text
  bulletin_date   date null          -- ngày Bộ Ngoại giao ghi trên bản tin
  uscis_family_chart      text null  check in ('final_action','dates_for_filing')
  uscis_employment_chart  text null  (như trên)
  status          text  check in ('draft','published')
  raw_source      text               -- nội dung gốc đã dán, để đối chiếu
  admin_notified_at timestamptz null -- cron đã email báo owner chưa
  created_at, published_at

visa_bulletin_cutoffs
  bulletin_id  uuid fk → visa_bulletins on delete cascade
  chart        text  check in ('final_action','dates_for_filing')
  category     text  -- mã ổn định: F1 F2A F2B F3 F4 EB1 EB2 EB3 EB3_OW EB4 EB4_RW
                     --   EB5_UNRESERVED EB5_RURAL EB5_HIGH_UNEMP EB5_INFRA (+ mã cũ: EB5_RC, EB5_NRC)
  country      text  -- ALL CN IN MX PH (+ VN, ... khi bulletin có)
  kind         text  check in ('date','current','unavailable')  -- ngày / C / U
  cutoff_date  date null  -- chỉ có khi kind = 'date'
  primary key (bulletin_id, chart, category, country)
```

**RLS:** `anon` + `authenticated` chỉ được SELECT bản ghi thuộc bulletin `published`. Ghi: chỉ admin (`is_admin()`) và service role (cron). Không cần hàm SECURITY DEFINER. Kiểm bằng ma trận 4 vai trò như các migration trước.

## 5. Logic (hàm thuần, `src/lib/visa-bulletin/`, viết test trước)

| File | Việc |
|---|---|
| `categories.ts` | Mã diện → nhãn VI/EN + mô tả dễ hiểu (vd. `F4` → "Anh chị em ruột của công dân Mỹ"), nhóm gia đình/việc làm, thứ tự hiển thị |
| `parse.ts` | Nội dung bulletin (HTML hoặc chữ đã copy) → `{ month, bulletinDate, cutoffs[] }`. Nhãn lạ, thiếu bảng, ngày sai định dạng → trả lỗi cụ thể, **không đoán** |
| `diff.ts` | So 2 bulletin → danh sách ô thay đổi (dùng cho màn xem trước ở admin và đoạn "Thay đổi tháng này" trên trang) |
| `history.ts` | Chuỗi tháng của 1 (diện, quốc gia, bảng): dịch chuyển từng tháng (tiến / lùi / đứng yên / mở `C` / ngừng `U`), tốc độ ròng 12/24/60 tháng (ngày/tháng), lần đứng yên lâu nhất, số lần lùi |
| `check.ts` | (diện, quốc gia, cách nộp, ngày ưu tiên, bulletin) → trạng thái + bảng áp dụng + cutoff + khoảng ước tính |
| `format.ts` | `01JUN22` ↔ `Date`; ngày kiểu Việt "1/6/2022"; khoảng tháng/năm |

**Quy tắc trạng thái:** `C` → đã tới lượt. `U` → hiện không cấp số. Ngày ưu tiên **trước** ngày cutoff → đã tới lượt; còn lại → chưa tới.

**Bảng áp dụng:** ở Việt Nam → Final Action. Ở Mỹ → bảng USCIS chọn tháng đó cho nhóm diện; nếu tháng đó chưa có thông tin USCIS → dùng Final Action và ghi chú rõ.

**Ước tính:** khoảng cách = ngày ưu tiên − cutoff (ngày). Tốc độ nhanh/chậm = lớn nhất/nhỏ nhất trong các tốc độ ròng 12, 24, 60 tháng mà dữ liệu có đủ. Ước tính = khoảng cách ÷ tốc độ, làm tròn ra tháng/năm, hiển thị "khoảng 2031–2034". Tốc độ ≤ 0 hoặc thiếu dữ liệu (< 12 tháng) → "Chưa đủ dữ liệu để ước tính". Trên 30 năm → "trên 30 năm". Các tháng `C`/`U` không tính vào tốc độ.

Phần đọc database tách riêng: `src/lib/visa-bulletin/queries.ts` (server-only). Component chỉ hiển thị.

## 6. Nhập dữ liệu (admin) — bán tự động

Trang mới `/[locale]/admin/visa-bulletin`:

1. Danh sách các tháng (đã đăng / nháp), tháng nào thiếu thì báo.
2. **Nhập bulletin**: dán nội dung (`Cmd+A`, `Cmd+C` trên trang bulletin) **hoặc** tải lên file `.html` đã lưu bằng trình duyệt. S0 quyết cách nào là chính.
3. **Xem trước**: tháng đọc được, số ô, các lỗi (nếu có), và **bảng thay đổi so với tháng trước** (vd. `F4 · All Areas · FA: 08JAN08 → 22MAR08`). Có lỗi thì không cho đăng.
4. Chọn bảng USCIS cho gia đình / việc làm (cron điền sẵn nếu đọc được, §7).
5. **Đăng** → lưu `published` → revalidate `/vi|en/visa-bulletin`, trang lưu trữ tháng đó, sitemap.

Màn nhập nhận cả **file PDF bulletin** (rút chữ bằng thư viện PDF phía server, rồi đi chung `parse.ts`).

Nạp lùi lịch sử: 10/2015 (tháng đầu có Dates for Filing) → nay, từ các PDF AILA đã tải về `data/visa-bulletin/aila-pdf/` (thư mục bị gitignore, không commit). Script `apps/website/scripts/visa-bulletin/backfill.ts` đọc từng file → `parse.ts` → ghi bản `published`; tháng nào parse lỗi thì liệt kê để owner xử lý tay. Spike S0: 5 tháng phải nhập tay (2015-10 đối chiếu, 2017-10, 2021-11, 2022-12, 2024-03). Trước khi tin, đối chiếu ngẫu nhiên ≥ 5 tháng với bulletin gốc trên travel.state.gov (owner mở bằng trình duyệt).

## 7. Cron theo dõi (website chưa có cron nào, đây là cron đầu tiên)

- `apps/website/vercel.json` thêm `crons`: `/api/cron/visa-bulletin-watch`, mỗi ngày 1 lần (14:00 UTC). Route kiểm `Authorization: Bearer ${CRON_SECRET}`. **Owner thêm `CRON_SECRET` vào project Vercel của website.**
- Việc: đọc trang USCIS ở §4.1 → nếu thấy tháng mới chưa có trong database → tạo bản `draft` (chỉ có tháng + bảng USCIS chọn) → email owner một lần (Resend, `admin_notified_at`) "Bulletin tháng X đã ra, vào admin dán".
- Nếu trang USCIS cũng chặn máy chủ Vercel: cron đổi sang nhắc theo lịch (ngày 12 và ngày 18, nếu tháng sau chưa có). S0 kiểm điều này.

## 8. Giao diện

Theo các skill thiết kế đã cài (design-taste-frontend, impeccable, emil-design-eng). Chụp màn hình điện thoại + máy tính để kiểm ở mỗi lát giao diện.

### 8.1 Ngôn ngữ hình ảnh
- Chữ: Inter cho tiêu đề và nội dung; **1 font mono** (tự host bằng `next/font`) cho ngày, mã diện và nhãn in hoa giãn chữ (`BẢNG ÁP DỤNG`, `NGÀY CUTOFF`).
- Tiêu đề 2 tông: phần chính màu chữ, phần phụ màu `muted-foreground` (vd. "Ngày ưu tiên / Tháng 12/2026").
- Gần như đơn sắc. Teal chỉ cho hành động chính. Xanh lá = tiến, đỏ = lùi, chỉ dùng trong biểu đồ và mũi tên thay đổi.
- Đường kẻ mảnh, bo góc lớn, không bóng đổ đậm. Hỗ trợ chế độ tối theo token sẵn có.
- Hiệu ứng: ngắn, tắt khi người dùng bật "giảm chuyển động". Không có hiệu ứng chuyển cảnh lớn.

### 8.2 Trang `/visa-bulletin`
1. **Header**: "Visa Bulletin" + tên tháng to (bấm để mở thanh trượt tháng). Dòng "Cập nhật ngày … · Nguồn: Bộ Ngoại giao Hoa Kỳ".
2. **Thanh trượt tháng**: mỗi tháng 1 vạch, có nhãn năm, rê/chạm hiện tên tháng, nút trước/sau; mỗi vạch là link tới trang lưu trữ (crawl được). Khi cuộn, header co thành thanh nhỏ dính trên đầu.
3. **Hộp "Đang áp dụng"**: "USCIS: người nộp trong Mỹ tháng này dùng bảng …" + link "Bảng nào áp dụng cho tôi?".
4. **2 tab** Dates for Filing / Final Action, mỗi tab có chip ✓/✗ cho Gia đình / Việc làm theo lựa chọn của USCIS.
5. **Bảng**: nhóm Gia đình trước (khách chính), rồi Việc làm; mỗi dòng có mã + mô tả tiếng Việt; số mono thẳng cột; `C`/`U` có gạch chấm + giải thích khi chạm. Hàng tiêu đề dính khi cuộn. Ô đổi so với tháng trước có mũi tên nhỏ ↑/↓.
   - **Điện thoại**: mặc định chỉ hiện cột "Việt Nam (All Areas)" + nút đổi quốc gia, không cuộn ngang 5 cột.
6. **"Thay đổi tháng này"**: vài câu tự sinh từ `diff.ts` (vd. "F4 tiến 2 tháng 14 ngày; EB-3 lao động phổ thông đứng yên").
7. **Giải thích ngắn + FAQ**: ngày ưu tiên là gì, FA vs DFF, `C`/`U`, retrogression; miễn trừ.
8. **CTA**: "Nhắn Messenger hỏi về hồ sơ" (`m.me/mannaonesolution?ref=visa-bulletin`) + link form liên hệ.

### 8.3 Ô "Hồ sơ của tôi đến lượt chưa?"
- Viên thuốc nổi ở cuối màn hình → bung thành thanh 4 ô (điện thoại: bottom sheet):
  1. **Diện**: tab Gia đình / Việc làm; mỗi dòng có mã + mô tả.
  2. **Quốc gia sinh**: mặc định **Việt Nam**; Trung Quốc, Ấn Độ, Mexico, Philippines, Nước khác.
  3. **Bạn đang ở đâu**: "Tôi đang ở Mỹ" (điều chỉnh tình trạng) / "Tôi đang ở Việt Nam hoặc nước khác" (lãnh sự).
  4. **Ngày ưu tiên**: chọn ngày (gõ tay được dd/mm/yyyy); có dòng "Ngày này nằm trên giấy biên nhận I-130/I-140".
- **Kết quả** (modal trên máy tính, sheet trên điện thoại):
  - Dòng trên: cách nộp · Tiêu đề 2 tông "F4 / Anh chị em ruột" · "Việt Nam · Ngày ưu tiên 1/3/2015".
  - Ô trạng thái: **Đã tới lượt** / **Chưa tới lượt** / **Tạm ngừng cấp số**.
  - Lưới 2×2: Bảng áp dụng · Ngày cutoff · Ước tính tới lượt (khoảng) · Tốc độ (~X ngày/tháng).
  - Biểu đồ cột 12 tháng (SVG tự vẽ): cột xanh tiến, đỏ lùi, vạch phẳng đứng yên; chạm/rê hiện "Th 3/26 · +1 tháng 1 ngày" (đứng yên ghi "Không đổi").
  - 3 thẻ: Tốc độ TB 24 tháng · Đứng yên lâu nhất · Số lần lùi.
  - Chú thích 1 dòng vì sao dùng bảng này.
  - Nút: **Sao chép link kết quả** (Zalo/Messenger) + **Nhắn tư vấn**.
- Trạng thái nhập được giữ trên URL (§3); mở link là ra đúng kết quả.

### 8.4 Trang lưu trữ `/visa-bulletin/YYYY-MM`
Giống trang chính nhưng cố định tháng đó, có "Thay đổi so với tháng trước" và link tháng trước/sau. Banner "Đây là bulletin cũ — xem tháng hiện tại".

### 8.5 Menu "Công cụ / Tools" trên navbar
- Mục mới trong `src/components/layout/Navbar.tsx`, cạnh "Dịch vụ". Bung bảng thẻ: hình minh họa (owner cung cấp 4 ảnh kiểu phẳng xanh teal/lá, 2026-12-01) + tên + mô tả 1 dòng + mũi tên. Ảnh đặt ở `public/images/tools/`, xuất WebP, có nền trong suốt thật hoặc nền trắng/mint đồng nhất (bản gửi qua chat là JPG có **ô caro vẽ dính vào ảnh**, không phải trong suốt — cần bản gốc).
- Ảnh theo bảng của owner (2026-12-01): lịch + đồng hồ = **Thời gian chờ visa**; tài liệu có con dấu + các dòng = **Visa Bulletin**; trình duyệt + đường đi = **Thời gian xử lý hồ sơ USCIS** (tool mới, chưa có trong plan); lịch + máy tính + mũi tên = **Tính ngày ưu tiên**.
- Thẻ bản đầu: **Visa Bulletin** ("Ngày ưu tiên hằng tháng") và **Tính ngày ưu tiên** ("Hồ sơ của tôi còn bao lâu?" → `/visa-bulletin#kiem-tra`, mở sẵn ô kiểm tra ở §8.3; chỉ hiện khi S4 xong), cộng **N400 Ready** nếu có ảnh cùng kiểu. Không thẻ "Sắp có": thẻ Thời gian chờ visa và Thời gian xử lý hồ sơ chỉ thêm khi tool đó xong.
- Bố cục thẻ: vùng ảnh phía trên (ảnh bị cắt dưới và mờ dần vào thân thẻ), tên + mô tả 1 dòng + mũi tên `>` phía dưới; thẻ nền trắng, viền mảnh, bo góc lớn; rê chuột viền đậm hơn, ảnh nhích lên nhẹ.
- Điện thoại: danh sách trong menu đang có. Dùng bàn phím mở/đóng được, `Esc` đóng.

## 9. SEO / đo lường

- Title VI vd. "Visa Bulletin tháng 12/2026: ngày ưu tiên F1–F4, EB-3 | MannaOS"; meta description tự sinh từ phần thay đổi.
- JSON-LD: `WebApplication` (công cụ), `FAQPage`, `BreadcrumbList`; trang lưu trữ thêm `Dataset` (nguồn: U.S. Department of State).
- Sitemap: trang chính + mọi tháng đã đăng, hreflang vi/en/x-default. Thêm vào `/llms.txt`.
- GA4: `vb_check` (diện, quốc gia, cách nộp, trạng thái — **không** gửi ngày ưu tiên), `vb_share`, `vb_cta_click`, `vb_month_change`.

## 10. Chia lát (mỗi lát 1 commit/PR riêng)

| Lát | Nội dung | Xong khi |
|---|---|---|
| **S0 — Spike** ✅ 2026-12-01 → `docs/superpowers/spikes/2026-12-01-visa-bulletin-s0.md` | Đã có PDF AILA 10/2015–nay; thử rút chữ + parse toàn bộ, liệt kê các kiểu bảng khác nhau qua các năm (cột Việt Nam, dòng EB-5 cũ); thử dạng dán chữ từ travel.state.gov; kiểm trang USCIS đọc được từ Vercel preview | Ghi chú spike trong `docs/superpowers/spikes/`, chốt cách nhập chính |
| **S1 — Dữ liệu + logic** ✅ | Migration + RLS; `categories/parse/diff/history/check/format` + test | Test xanh; ma trận 4 vai trò trên prod đúng |
| **S2 — Admin nhập** ✅ (129 tháng nạp lùi) | Trang admin dán/tải lên → xem trước → đăng; revalidate | Owner nạp đủ ≥ 36 tháng |
| **S3 — Trang công khai + menu Công cụ** ✅ | §8.1, 8.2, 8.4, 8.5, §9 SEO | Ảnh chụp điện thoại + máy tính; Lighthouse không tụt |
| **S4 — Ô kiểm tra** ✅ | §8.3 + GA4 | Link chia sẻ mở ra đúng kết quả; test `check.ts` gồm các ca biên |
| **S5 — Cron theo dõi** ✅ (chờ `CRON_SECRET`) | §7 | Owner thêm `CRON_SECRET`; chạy tay route 1 lần, nhận email |

## 11. Ngoài phạm vi (để sau)

- Email báo cho khách khi bulletin đổi / khi tới lượt (owner chốt để sau, 2026-12-01). Khi làm cần sửa privacy policy.
- Tool thời gian chờ phỏng vấn visa; tool công ty bảo lãnh EB-3 (dữ liệu PERM của DOL).
- Trang riêng cho từng diện (vd. `/visa-bulletin/f4`).

## 12. Câu hỏi còn mở

1. ROADMAP: ghi là **Website Phase 3G — Visa tools**, chạy trước Phase 4/5 theo quyết định owner (giống EB-3)?
2. Tên tiếng Việt trên trang: giữ "Visa Bulletin" hay ghi kèm "Bản tin thị thực / Lịch visa"? Đề xuất: tiêu đề "Visa Bulletin", dòng phụ "Lịch ngày ưu tiên hằng tháng".
3. Font mono: chọn 1 font miễn phí tự host (vd. JetBrains Mono hoặc Geist Mono) ở S3.
