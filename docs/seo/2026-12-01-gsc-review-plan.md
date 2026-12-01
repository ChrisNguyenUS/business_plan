# mannaos.com — Review Google Search Console & plan tăng SEO (1/12/2026)

Dữ liệu: GSC export, Web search, 18/10 → 29/11/2026 (~6 tuần) + báo cáo Page indexing đến 26/11.

## 1. Tình hình hiện tại (số liệu)

| Chỉ số | Giá trị |
|---|---|
| Click | 63 (≈ 45 click/tháng) |
| Lượt hiển thị (impressions) | 7.919 |
| CTR trung bình | 0,8% |
| Vị trí trung bình | ~30 cuối tháng 10 → **~12–16 cuối tháng 11** (đang lên tốt) |
| Trang đã index | 239 (từ 212 ngày 22/10) — 138 chưa index |

**Theo ngôn ngữ (đây là phát hiện quan trọng nhất):**

| Nhóm trang | Click | Hiển thị | CTR |
|---|---|---|---|
| Blog tiếng Việt | 38 | 2.341 | **1,62%** |
| Blog tiếng Anh | 13 | 4.431 | **0,29%** |
| Trang bang N400 Ready (VI) | 3 | 85 | 3,5% |
| Trang bang N400 Ready (EN) | 2 | 187 | 1,1% |

→ Blog EN chiếm 56% lượt hiển thị nhưng chỉ 21% click. Lý do: bài EN hiện ở vị trí 25–90 cho các từ khoá "đầu" rất cạnh tranh (green card renewal, birth certificate, open a bank account, texas llc) — đối thủ là uscis.gov, trang chính phủ bang, ngân hàng. Bài VI ít đối thủ nên lên top 5–15 và có click.

**Thiết bị:** Mobile 52 click, vị trí 12,7, CTR 1,75%. Desktop 11 click, vị trí 28,6, CTR 0,22%. Khách thật là người Việt dùng điện thoại.

**Quốc gia:** Mỹ 41 click, Việt Nam 16 click (939 hiển thị, CTR 1,7%).

**Truy vấn lạ:** "mannaos mannaos.io company what does mannaos do" và biến thể = ~514 lượt hiển thị, vị trí ~2,7, 0 click. Có vẻ là truy vấn tự động (công cụ AI/bot) hoặc người tìm mannaos.io (tên miền khác). Nó làm phồng số hiển thị của trang chủ /en và desktop. **Không tính vào KPI.**

## 2. Index (lập chỉ mục)

| Lý do | Số trang | Đánh giá |
|---|---|---|
| Page with redirect | 66 | Bình thường. http→https, apex→www, `/en/blog/<slug-tiếng-việt>` → 308 sang slug EN (đã kiểm tra code `resolvePostRoute`). Không cần làm gì. |
| Discovered – currently not indexed | 34 | Google biết URL nhưng chưa thèm crawl. Đợt trước phần lớn là trang bang. Nguyên nhân: site mới, ít backlink, trang bang na ná nhau. |
| Not found (404) | 27 | Đang validate (owner đã sửa). Cần danh sách URL để chắc chắn không còn link nội bộ trỏ vào. |
| Crawled – currently not indexed | 5 | **Validation FAILED** — Google đọc rồi nhưng thấy không đáng index. Cần xem 5 URL này là gì. |
| Excluded by noindex | 3 | Trang đăng nhập/đăng ký — cố ý. OK. |
| Duplicate without canonical | 2 | Đang validate. |
| Redirect error | 1 | apex /n400ready — đã biết, đang validate. |

## 3. Lỗi kỹ thuật tìm thấy trong code

1. **Title blog quá dài.** Layout thêm đuôi `| Manna One Solution` (21 ký tự) vào mọi title (`apps/website/src/app/[locale]/layout.tsx:32`). Title bài EN đã dài 70–90 ký tự → thành 90–110 ký tự, Google cắt mất phần sau hoặc tự viết lại. Ví dụ: "The U.S. Citizenship Test for Applicants 65 and Older: English Exemption and the 20 Questions | Manna One Solution". Sửa: bài blog dùng `title.absolute` (không đuôi) hoặc đuôi ngắn "| MannaOS", và rút title ≤ 60 ký tự.
2. Mô tả (meta description) = excerpt — ổn, nhưng nhiều excerpt bắt đầu bằng lặp lại title thay vì một câu trả lời + lý do để click.

## 4. Plan — theo thứ tự ưu tiên

### P0 — Tuần này (ít việc, tác động ngay)

- [x] **Owner:** trong GSC → Pages → bấm từng dòng "Crawled – currently not indexed" (5) và "Not found (404)" (27) → Export danh sách URL → gửi cho Claude kiểm tra.
- [x] **Dev:** bỏ đuôi `| Manna One Solution` cho trang blog post (dùng `title: { absolute }` trong `postMetadata`), thêm trường `seo_title` tuỳ chọn nếu muốn title SEO khác H1.
- [x] **Owner:** sau khi deploy, GSC → URL Inspection → "Request indexing" cho 10 bài ưu tiên ở P1/P2.
- [x] **Owner (nếu chưa có):** đăng ký Bing Webmaster Tools, nộp sitemap. Bing là nguồn của ChatGPT search và Copilot — người Việt hỏi ChatGPT về bảo lãnh/thẻ xanh rất nhiều.
- [x] **Dev:** trước khi đổi title, lưu "ảnh chụp" (baseline) title + mô tả + vị trí/CTR hiện tại của các trang P1 để so sánh sau 3–4 tuần.

### P1 — CTR nhanh (tuần 1–2): trang đã ở top 10 nhưng ít click

Chỉ sửa title + meta description (và câu mở đầu). Title viết theo đúng câu người ta gõ.

| Trang | Hiển thị | Vị trí | CTR | Truy vấn thật | Title đề xuất |
|---|---|---|---|---|---|
| /vi/blog/real-id-bang-lai-xe-nguoi-moi-sang-my | 368 | 7,2 | 0,8% | real id là gì, id ở mỹ là gì, làm id ở mỹ cần những gì | REAL ID là gì? Làm REAL ID ở Mỹ cần giấy tờ gì |
| /vi/blog/gui-tien-ve-viet-nam-thue-my | 85 | 6,5 | 0% | gửi tiền về việt nam có phải đóng thuế không | Gửi tiền về Việt Nam có phải đóng thuế Mỹ không? |
| /vi/blog/lam-passport-my-lan-dau | 86 | 6,6 | 0% | làm hộ chiếu mất bao nhiêu tiền | Làm passport Mỹ lần đầu: phí $165, giấy tờ, chờ bao lâu |
| /vi/blog/lam-the-ssn-lan-dau-thay-the-ssn | 47 | 9,1 | 0% | ssn, social security id là gì | SSN là gì? Làm thẻ SSN lần đầu và xin lại khi mất |
| /vi/blog/giay-khai-sinh-my-xin-ban-sao | 34 | 5,8 | 0% | — | Xin bản sao giấy khai sinh Mỹ (certified copy) ở đâu |
| /en/blog/single-status-certificate-marry-in-vietnam | 142 | 7,3 | 0,7% | công hàm độc thân ở mỹ | Single Status Certificate to Marry in Vietnam (Công Hàm Độc Thân) |
| /en/blog/having-a-baby-in-the-us-paperwork | 71 | 9,4 | 0% | birth certificate and ssn for newborn | Newborn Paperwork in the U.S.: Birth Certificate, SSN, Passport |
| /en/blog/eb3-other-workers-wait-time | 41 | 6,6 | 0% | eb 3 other workers | EB-3 Other Workers Wait Time: December 2026 Visa Bulletin |
| /en/blog/sending-money-to-vietnam-us-taxes | 343 | 5,5 | 2,0% | — | Đang tốt; chỉ rút title còn ≤ 60 ký tự |

Lưu ý con số phí/thời gian trong title phải khớp nội dung và nguồn chính thức — kiểm tra lại trước khi đăng.

### P2 — "Gần top" (tuần 2–4): bài VI ở vị trí 8–20, thêm nội dung trả lời đúng câu hỏi

Cách làm: lấy các truy vấn trong GSC của từng trang → mỗi câu hỏi lớn = một H2 trả lời ngay câu đầu; câu nhỏ → FAQ. Chỉ đổi ngày "Updated" khi nội dung thật sự thay đổi đáng kể — Google coi việc đổi ngày giả là dấu hiệu xấu.

Trước khi viết lại mỗi bài: tìm từ khoá chính trên Google, xem top 10 là loại trang gì (bài viết, trang chính phủ, video, diễn đàn) và họ có gì mình thiếu (bảng phí, file tải về, công cụ). Nếu top 10 toàn trang khác loại thì đổi từ khoá, đừng đánh bóng sai trang.

1. ✅ (1/12) **/vi/blog/bao-lanh-vo-chong-sang-my** (283 hiển thị, vị trí 17, 7 click). Người ta hỏi: *bao nhiêu tiền*, *mất bao lâu*, *hồ sơ cần giấy tờ gì*, *điều kiện tài chính*, *bảo lãnh chồng / vợ qua Mỹ*, *thủ tục*. → Thêm bảng chi phí (lệ phí nhà nước từng bước), bảng thời gian (công dân vs thẻ xanh), checklist giấy tờ, mục I-864 điều kiện tài chính. Title: "Bảo lãnh vợ chồng sang Mỹ 2026: chi phí, mất bao lâu, hồ sơ".
2. ✅ (1/12) **/vi/blog/bao-lanh-cha-me-sang-my** (338, vị trí 12,6, 7 click). Hỏi: *con bảo lãnh cha mẹ là diện gì*, *mất bao lâu*, *con rể bảo lãnh cha mẹ vợ*, *có thẻ xanh bảo lãnh cha mẹ được không*. → H2 cho từng câu (trả lời rõ: thẻ xanh thì không bảo lãnh cha mẹ được; con rể không bảo lãnh được, phải là vợ).
3. ✅ (1/12, PDF song ngữ có logo) **/vi/blog/thi-quoc-tich-my** (151, vị trí 9,2) + **/vi/blog/128-cau-hoi-thi-quoc-tich-my**: có click từ "128 câu thi quốc tịch mỹ 2026 pdf" → thêm **file PDF tải về** (song ngữ) — vừa là lý do click, vừa dễ được trang khác link tới, vừa dẫn sang N400 Ready.
4. ✅ (1/12) **/vi/blog/mo-tai-khoan-ngan-hang-lan-dau-o-my** (152, vị trí 18, 0 click). Hỏi: *mở tài khoản ngân hàng tại Mỹ*, *từ Việt Nam*, *thủ tục*. → Thêm H2 "Mở tài khoản ngân hàng Mỹ khi đang ở Việt Nam được không".
5. ✅ (1/12) **/vi/blog/xin-ein-cho-llc** (81, vị trí 10,4). Hỏi: *mã số ein tại mỹ*, *ein là gì*. → Đoạn mở đầu định nghĩa "EIN là gì" 2 câu; title "EIN là gì? Cách xin mã số EIN cho LLC miễn phí".
6. ✅ (1/12) **/vi/blog/cong-ham-doc-than** — bài tốt nhất (8 click, CTR 4%). Hỏi thêm: *làm giấy công hàm độc thân ở Mỹ*, *dịch vụ làm công hàm độc thân* → có người tìm dịch vụ: thêm CTA dịch vụ rõ ràng (nếu MannaOS làm được).

### P3 — Chiến lược tiếng Anh (tháng 12–1) ✅ phần title làm 1/12 (49 title ≤ 60 ký tự)

Đừng cố thắng từ khoá đầu ("green card renewal", "texas llc formation") — vị trí 50–90, đối thủ là chính phủ. Chuyển sang **góc "người nhập cư"** mà GSC đã cho thấy có nhu cầu:

- **open-bank-account-us-first-time**: rất nhiều biến thể "do you need an SSN to open a bank account", "open bank account with passport / ITIN", "without SSN". → Title: "Open a U.S. Bank Account Without an SSN (Passport or ITIN)". Đưa câu trả lời lên đầu bài.
- **citizenship-test-over-65** (318 hiển thị, vị trí 29 — trong khi bản VI ở vị trí 5,8): hỏi "citizenship test for over 65", "65/20", "citizenship exam exemption", "civics questions for the 65/20 exemption 2026". → Thêm danh sách đầy đủ câu hỏi 65/20 ngay trong bài (hoặc trang riêng), rút title: "Citizenship Test Over 65: The 65/20 Exemption & Questions".
- **renew-green-card-i-90 / remove-conditions-i-751 / us-birth-certificate / how-to-form-llc-texas**: giữ, không viết thêm bài EN cùng chủ đề. Sửa title cho gọn và nhắm long-tail ("i-90 fee 2026", "i-751 filing fee"). Bỏ qua truy vấn "ontario" (người Canada).
- Bài EN mới chỉ viết khi có góc riêng cho người Việt/nhập cư.

### P4 — Bài mới (VI trước), lấy từ khoảng trống trong truy vấn ✅ 4 bài song ngữ đăng 1/12 (con, anh chị em, K-1, I-130 làm bài tổng hợp); 65/20: không viết bài riêng (tránh tranh từ khoá với bài trên 65 tuổi), thay bằng PDF 128 câu + 65/20

Cụm "Bảo lãnh gia đình" đang là cụm mạnh nhất → hoàn thiện cụm:

| Bài mới | Bằng chứng trong GSC |
|---|---|
| Cha mẹ bảo lãnh con sang Mỹ (dưới 21, trên 21, đã kết hôn — F1/F2B/F3/IR2) | "bao lanh con" 45 hiển thị vị trí 27, "bảo lãnh con", "ba mẹ bảo lãnh con trên 21 tuổi", "cha mẹ bảo lãnh con dưới 18 tuổi" — chưa có bài |
| Bảo lãnh anh chị em sang Mỹ (F4) mất bao lâu | "bảo lãnh anh chị em sang mỹ mất bao lâu" |
| Bảo lãnh hôn thê/hôn phu (K-1) | "thủ tục bảo lãnh hôn thê sang mỹ" |
| Form I-130 là gì | "form i 130 la gi", "form i-130 price" |
| Trang tổng "Bảo lãnh gia đình sang Mỹ" (hub) link tới tất cả bài trên | gom sức mạnh cho cả cụm |
| 20 câu hỏi thi quốc tịch 65/20 (VI + EN, có PDF) | "400/65", "65/20", "test 65", "civics questions for the 65/20 exemption" |

Nhịp: 2 bài/tuần, mỗi bài viết bản VI trước.

### P5 — Index & uy tín (liên tục)

- **Trang bang N400 Ready** (112 trang cùng một khuôn, 56 bang × 2 ngôn ngữ): 40 trang chưa được crawl, vài trang "crawled not indexed". Với hơn 50 trang cùng khuôn, Google có thể coi là "doorway / nội dung hàng loạt". Phép thử: xoá tên bang khỏi trang — nếu phần còn lại dán sang bang khác vẫn đúng thì trang đó không có giá trị riêng.
  - **Không tạo thêm** trang theo khuôn này.
  - ✅ (1/12) 10 bang đông người Việt (CA, TX, WA, FL, VA, GA, PA, MA, NY, LA) có thêm mục "Văn phòng USCIS phỏng vấn N-400" từ file ZIP→văn phòng chính thức của USCIS (bản 28/8/2026; dữ liệu trong `apps/website/src/lib/n400/field-offices-data.ts`). Chưa thêm thời gian chờ theo văn phòng (trang Processing Times của USCIS chỉ hiện bằng JavaScript).
  - Bang nào sau 3 tháng vẫn 0 hiển thị và không qua được phép thử → cân nhắc `noindex` (vẫn giữ trang cho người dùng app).
- ✅ (1/12) **Link nội bộ**: mục "Bài viết liên quan" tự động (3 bài, theo hashtag + chủ đề) dưới mọi bài; trang chủ VI/EN có khối "Bài viết được đọc nhiều" (6 bài, danh sách trong `lib/blog/related.ts`). Mọi bài đã có link sang trang dịch vụ.
- **Backlink / nhắc tên**: video TikTok/Facebook dẫn link bài blog; đăng trả lời trong group Facebook người Việt ở Mỹ (kèm link khi hợp lệ); Google Business Profile; liên hệ báo/trang cộng đồng Việt ở Mỹ.
- **E-E-A-T**: trang tác giả có tên, kinh nghiệm, ảnh; mỗi bài dẫn nguồn USCIS/IRS/State Dept.
- **Bot AI**: đã kiểm tra 1/12 — robots.txt cho phép tất cả (chỉ chặn /api, /admin, /portal); giả user-agent OAI-SearchBot, Claude-SearchBot, PerplexityBot, bingbot đều nhận 200. Giả user-agent không chứng minh bot thật (từ IP của họ) qua được Vercel Firewall → owner xem Vercel → Firewall → log có challenge/chặn bot nào không.
- **GSC**: Settings → kiểm tra site được bật cho "Search generative AI features" (AI Overviews / AI Mode).

## 5. Đo lường

Mỗi tháng (đầu tháng) export lại GSC và so sánh:

- Click tổng, tách VI / EN (bỏ truy vấn "mannaos mannaos.io…").
- Vị trí + CTR của 15 trang trong P1/P2.
- Số trang indexed / Discovered.
- **Kiểm tra trích dẫn AI (mỗi tháng, ~30 phút):** 20 câu hỏi mục tiêu (vd "bảo lãnh vợ chồng sang Mỹ mất bao lâu", "công hàm độc thân làm ở đâu", "citizenship test over 65") → hỏi trên Google (AI Overview), ChatGPT, Perplexity, Copilot → ghi lại mannaos.com có được trích dẫn không.
- Số lượt tìm tên thương hiệu thật ("manna one", "mannaos" — trừ truy vấn bot).

Đối chiếu với skill `seo-geo` (audit-playbook) ngày 1/12: thứ tự Truy cập → Index → Đúng loại trang → Chất lượng → Bổ sung → Ngoài site. Tầng truy cập và index đã ổn (ngoại trừ 5 trang "crawled not indexed" cần xem); việc chính nằm ở tầng "đúng loại trang" và "chất lượng" — chính là P1–P4. Chủ đề di trú/thuế/bảo hiểm là YMYL: độ chính xác và nguồn chính thức quan trọng hơn mọi mẹo viết.

**Mục tiêu đến 28/2/2027 (ước tính, không phải cam kết):** ~150 click/tháng (gấp ~3 lần hiện tại), CTR blog VI ≥ 2,5%, 5 bài VI vào top 5, "Crawled/Discovered not indexed" < 20.
