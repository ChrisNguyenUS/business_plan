# Hiệu suất tìm kiếm tháng 12/2026 (mannaos.com)

Nguồn: Google Search Console, tài sản sc-domain:mannaos.com, lấy ngày 2/1/2027. So sánh 1–31/12 với 1–30/11/2026.

## 1. Tổng quan

| Chỉ số | Tháng 11 | Tháng 12 | Thay đổi |
|---|---|---|---|
| Lượt bấm | 48 | 153 | x3,2 |
| Lượt hiển thị | 5.220 | 13.100 | x2,5 |
| CTR trung bình | 0,9% | 1,2% | +0,3 điểm |
| Vị trí trung bình | 18,5 | 12,0 | lên 6,5 bậc |

Theo ngôn ngữ:

| | Bấm T11 | Bấm T12 | Hiển thị T12 | CTR T12 |
|---|---|---|---|---|
| Trang tiếng Việt | 34 | 112 | 6.503 | 1,7% |
| Trang tiếng Anh | 13 | 42 | 6.769 | 0,6% |

Trang tiếng Việt mang về 73% lượt bấm. Trang tiếng Anh có nhiều lượt hiển thị hơn nhưng phần lớn đứng hạng 15–40, nơi các trang chính phủ chiếm chỗ.

Lưu ý khi đọc số: Google ẩn các từ khóa ít người gõ để bảo vệ riêng tư, nên bảng từ khóa chỉ cộng ra khoảng 10 lượt bấm dù tổng là 153. Bảng theo trang mới đầy đủ.

Lượt hiển thị của trang /en giảm (336 xuống 134) vì các truy vấn tự động "mannaos mannaos.io…" (244 lượt hiển thị ở tháng 11) đã biến mất. Đây không phải mất khách thật.

## 2. Trang mang về lượt bấm

| Trang | Bấm T12 (T11) | Hiển thị T12 | Vị trí |
|---|---|---|---|
| /vi/blog/cong-ham-doc-than | 16 (7) | 390 | 6,6 |
| /vi/blog/thi-quoc-tich-my | 15 (3) | 699 | 7,4 |
| /vi/blog/lam-passport-my-lan-dau | 15 (0) | 420 | 7,0 |
| /en (trang chủ) | 15 (2) | 134 | 7,5 |
| /en/blog/single-status-certificate-marry-in-vietnam | 8 (1) | 611 | 7,8 |
| /en/blog/having-a-baby-in-the-us-paperwork | 6 (0) | 1.832 | 11,4 |
| /vi/blog/gui-tien-ve-viet-nam-thue-my | 5 (0) | 442 | 6,1 |
| /vi/blog/bao-lanh-cha-me-sang-my | 5 (4) | 363 | 8,0 |
| /vi/blog/giay-uy-quyen-dung-o-viet-nam-apostille | 5 (0) | 69 | 5,1 |

Nhóm công hàm độc thân (bài VI + EN) mang về 24 lượt bấm, nhiều nhất site, và khớp đúng dịch vụ Manna làm.

## 3. AI của Google (GEO/AEO)

Báo cáo "Generative AI on Search results" trong Search Console:

| | Tháng 11 | Tháng 12 |
|---|---|---|
| Lượt bấm từ tính năng AI | 12 | 49 |
| Lượt hiển thị | 543 | 2.020 |
| CTR | 2,2% | 2,4% |

- 49 trên 153 lượt bấm (32%) đến từ câu trả lời AI của Google (AI Overviews, AI Mode).
- CTR từ AI (2,4%) gấp đôi CTR chung của site (1,2%). Khi AI trích nguồn Manna, người đọc bấm vào nhiều hơn.
- Trang được AI trích nhiều nhất: single-status-certificate (EN), having-a-baby (EN), sending-money-to-vietnam (EN), thi-quoc-tich-my, cong-ham-doc-than, eb3-other-workers-wait-time.
- Có truy vấn dạng hỏi AI, ví dụ "which immigration firms have the highest eb-3 perm approval rates?", đứng vị trí 1. Đây là dấu hiệu AI Mode đang kéo trang EB-3 của Manna vào câu trả lời.
- robots.txt cho phép mọi bot, kể cả bot AI. Không có gì cần sửa.

## 4. Vấn đề chính

### 4.1 Trang dịch vụ gần như vô hình
| Trang dịch vụ | Hiển thị T12 |
|---|---|
| /en/services/immigration/eb3 | 2 |
| /vi/services/immigration/eb3 | 1 |
| /en/services/immigration | 2 |
| /vi/services/personal-documents/single-status-certificate | 0 (trang mới) |

Khách tìm thấy Manna qua blog, không qua trang dịch vụ. Vậy blog phải đưa người đọc sang trang dịch vụ. Hiện tại hộp kêu gọi liên hệ cuối bài (postCta) chỉ có cho bài EB-3 và N-400. Bài công hàm độc thân, hộ chiếu, apostille (nhóm mang nhiều lượt bấm nhất) không có hộp này.

### 4.2 Đứng trang 1 nhưng 0 lượt bấm
social security number là gì (166 hiển thị, vị trí 8,4), notary public là gì (96, 3,9), itin (64, 6,2), perm là gì (53, 8,9), 400/65 (26, 9,7). Đã sửa tiêu đề và mô tả 5 bài ngày 2/1/2027 (commit 9db4bcf3). Xem lại vào đầu tháng 2.

### 4.3 Từ khóa ra tiền đang ở trang 2–3
| Nhóm | Hiển thị T12 | Vị trí |
|---|---|---|
| eb3 visa attorney fee / cost / fees (các biến thể) | khoảng 230 | 18–32 |
| eb3 lừa đảo / lừa đảo eb3 | 39 | 19–30 |
| hồ sơ bảo lãnh vợ chồng … cần giấy tờ gì / bao nhiêu tiền / mất bao lâu | 111 | 15–17 |

Nhóm bảo lãnh vợ chồng tăng mạnh so với tháng 11 và khớp dịch vụ làm hồ sơ di trú.

## 5. Việc nên làm (xếp theo ưu tiên)

**Tuần này**
1. Xin index nốt 18 trang còn lại, mỗi ngày 10 trang.
2. Thêm hộp "Manna làm trọn gói công hàm độc thân / giấy tờ" cuối các bài nhóm giấy tờ (công hàm, giấy xác nhận không kết hôn, apostille, giấy ủy quyền, hộ chiếu), dẫn sang trang dịch vụ. Sửa code nhỏ trong post-cta.ts.
3. Bài bảo lãnh vợ chồng: thêm 3 phần trả lời thẳng 3 câu người ta gõ (cần giấy tờ gì, tốn bao nhiêu phí chính phủ có nguồn, mất bao lâu có link USCIS).

**Trong tháng 1**
4. Bài EN having-a-baby (1.832 hiển thị, vị trí 11,4): sửa tiêu đề và mô tả theo câu "documents to apply for a newborn", "birth certificate and ssn for newborn".
5. Bài xin EIN cho LLC: "ein là gì", "ll ein" đứng vị trí 3–7 mà ít người bấm; sửa tiêu đề và mô tả.
6. Nhóm chi phí EB-3 bản EN: đợi Google đọc bản vừa sửa (đã xin index 30/12), xem lại ngày 1/2.

**Việc anh tự làm**
7. Google Business Profile cho Manna (Houston): giúp tên "Manna One Solution" có mặt trong bản đồ và AI.
8. Chia sẻ bài công hàm, bảo lãnh vợ chồng, EB-3 lừa đảo vào nhóm Facebook người Việt: thêm lượt truy cập và tên thương hiệu.
9. Mỗi tháng hỏi ChatGPT, Perplexity, Copilot 10 câu chính (công hàm độc thân ở Mỹ, chi phí EB-3, bảo lãnh vợ chồng…) và ghi lại Manna có được trích không.

**Không nên đuổi theo**: "us birth certificate" (vị trí 24, trang chính phủ chiếm), "1485" (gõ sai I-485, vị trí 70), "govplus birth certificate" (người ta tìm công ty khác).

## 6. Mốc kiểm tra lại
- 1/2/2027: so tháng 1 với tháng 12; kiểm tra CTR 5 bài vừa sửa tiêu đề, nhóm EB-3 cost, 24 bài mới đã index chưa.
