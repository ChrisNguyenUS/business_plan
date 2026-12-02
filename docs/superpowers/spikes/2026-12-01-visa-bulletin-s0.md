# Spike S0 — Visa Bulletin: nguồn dữ liệu + đọc bảng

**Date:** 2026-12-01 · **Spec:** `docs/superpowers/specs/2026-12-01-website-visa-bulletin-design.md`
**Kết luận:** làm được. Nạp lùi bằng PDF của AILA cho 130/135 tháng; 5 tháng nhập tay. Tháng mới lấy từ travel.state.gov qua admin. Cron đọc trang USCIS được.

## 1. Dữ liệu đã có

- `data/visa-bulletin/aila-pdf/YYYY-MM.pdf` — 134 file, 10/2015 → 12/2026 (thư mục gitignore, không commit).
- Mỗi file đã được **kiểm tháng bằng chữ trong PDF** ("Visa Bulletin for <tháng> <năm>"), không tin tên link.
  - Bài học: đường dẫn AILA không đều (`visa-bulletin-for-…`, `visa-bulletin-…`, `dos-visa-bulletin-…`, có cái thêm `-` ở cuối); danh sách đúng lấy từ sitemap `https://www.aila.org/sitemap.xml`. Một trang AILA có nhiều link PDF (cả bulletin tháng khác ở mục liên quan) → phải chọn file theo nội dung.
  - Bẫy shell: zsh đánh số mảng từ 1 → script tải dùng `bash` rõ ràng.
- **Thiếu / hỏng (5 tháng, nhập tay từ travel.state.gov):**

| Tháng | Vấn đề |
|---|---|
| 2022-12 | AILA không có PDF đúng tháng |
| 2024-03 | PDF lỗi mã font, rút chữ ra toàn ký hiệu `/i255/12/13…` |
| 2017-10 | PDF scan + OCR: `0 1MAR9 6`, `10CT03` (chữ O thay số 0), `c` thường |
| 2021-11 | Số bị tách giữa chừng: `15SEP 05`, `08FEB 99` |
| 2015-10 | Có bản "Revised" — đã lấy bản revised; cần đối chiếu lại với travel.state.gov |

## 2. Cấu trúc bảng qua các năm

Mỗi bulletin có 4 bảng theo thứ tự: Gia đình FA → Gia đình DFF → Việc làm FA → Việc làm DFF. Sau đó là phần DV (không dùng; tiêu đề "All DV Chargeability" — parser phải bỏ qua).

**Cột quốc gia thay đổi:**

| Giai đoạn | Cột bảng Việc làm |
|---|---|
| 10/2015 – 4/2016 | ALL, CN, IN, MX, PH |
| 5/2016 – 3/2023 | + EL SALVADOR/GUATEMALA/HONDURAS (1 cột chung) |
| **5/2018 – 9/2021** | + **VIETNAM** (chỉ bảng **Việc làm FA**; bảng DFF không có) |
| 4/2023 → nay | ALL, CN, IN, MX, PH |

Bảng Gia đình luôn 5 cột: ALL, CN, IN, MX, PH.

**Dòng EB-5 thay đổi:**

| Giai đoạn | Dòng EB-5 |
|---|---|
| → 4/2022 | `5th Non-Regional Center (C5 and T5)`, `5th Regional Center (I5 and R5)` (có tháng chỉ còn 1 dòng Regional Center khi chương trình hết hạn) |
| 5/2022 → 9/2025 | `5th Unreserved`, `5th Set Aside: Rural (20%)`, `… High Unemployment (10%)`, `… Infrastructure (2%)` (Infrastructure có thể vắng ở vài tháng — kiểm khi parse) |
| 10/2025 → nay | như trên, đủ 4 dòng |

Các dòng cố định: `1st`, `2nd`, `3rd`, `Other Workers`, `4th`, `Certain Religious Workers` (nhãn bị xuống dòng: `Certain` / `Religious` / `Workers`).

## 3. Cách đọc bảng (cho `parse.ts`)

Đọc theo **luồng từ** (token), không theo dòng:
1. Chuẩn hóa: bỏ chân trang `AILA Doc. No. … (Posted …)` (nó dính vào số cuối: `01FEB01AILA`); sửa `O` → `0` ở đầu mã ngày (`O8AUG06` có thật trong bulletin 6/2020).
2. Tìm 4 tiêu đề bảng (chữ "Chargeability"/"Except Those Listed", bỏ "DV Chargeability"); loại bảng xác định bằng chữ ngay trước đó (Family/Employment, Final Action/Filing).
3. Đếm cột từ tên quốc gia trong tiêu đề → N.
4. Lấy giá trị (`C`, `U`, `DDMMMYY`) theo nhóm N; gán nhãn dòng theo **thứ tự mẫu của giai đoạn** (xác định bằng từ khóa `Unreserved` / `Non-Regional` / `Regional`) và kiểm từ khóa nhãn trong đoạn chữ quanh nhóm.
5. Kiểm: đủ số dòng × N; mọi ngày hợp lệ; tháng trong tiêu đề khớp; không thì báo lỗi, không đoán.
6. Ghi chú F2A ("numbers EXEMPT … earlier than 22MAY26") nằm ngay sau bảng — dừng đọc khi đủ số dòng, không lấy nhầm.

Test phải có ít nhất 1 bulletin mỗi giai đoạn ở §2 + 3 file lỗi ở §1 (để chắc parser **báo lỗi** chứ không ra số sai).

## 4. Thư viện PDF phía Node

`unpdf` (`extractText(pdf, { mergePages: true })`) cho ra dòng giống pypdf: `F1 22JAN21 22JAN21 22JAN21 22SEP08 01NOV13`, `Other Workers 01JUN22 01OCT19 22JAN14 01JUN22 01JAN22`. Dùng được cho màn admin tải PDF lên và script nạp lùi. Thêm vào `apps/website` ở S1/S2.

## 5. Trang USCIS (cron S5)

`https://www.uscis.gov/green-card/green-card-processes-and-procedures/visa-availability-priority-dates/adjustment-of-status-filing-charts-from-the-visa-bulletin`
- Từ máy owner: HTTP 200, không bị chặn. **Chưa kiểm từ Vercel** — làm ở S5 bằng chính route cron trên preview.
- Câu cố định, dễ đọc: "Current Month's … For all family-sponsored preference categories, you **must use the Dates for Filing chart** in the Department of State Visa Bulletin for November 2026" và mục "Next Month's …" cho tháng sau. → cron đọc mục "Next Month" để biết bulletin mới đã ra + bảng USCIS chọn.
- Trang có link lưu trữ từng tháng từ 2021 → nạp lùi được lựa chọn của USCIS (các tháng trước 2021 lấy từ trang AILA "USCIS Adjustment of Status Filing Dates for …").
