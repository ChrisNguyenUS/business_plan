# Nhật ký thay đổi SEO (mannaos.com)

Mỗi dòng ghi: ngày, trang, thay đổi, lý do (số liệu Search Console lúc sửa), commit. Dùng để đo kết quả ở lần kiểm tra sau.

## Kiểm tra lại ngày 1/2/2027
So tháng 1/2027 với tháng 12/2026 cho từng trang dưới đây: lượt bấm, CTR, vị trí.

## 2026-12-30
| Trang | Thay đổi | Lý do | Commit |
|---|---|---|---|
| 12 bài mới (công hàm, apostille, EB-3, I-539, F-1, AR-11…) | Đăng bài, ảnh bìa | Lấp chỗ trống cụm công hàm độc thân và EB-3 | e4c30ab8, 8623d732 |
| bao-lanh-vo-chong-sang-my, chi-phi-eb3, bao-lanh-cha-me, lua-dao-eb3, the-xanh-2-nam, cong-ham-doc-than… | Viết lại: trả lời thẳng "cần giấy tờ gì / bao nhiêu tiền / mất bao lâu", phí có nguồn | Từ khóa vị trí 15–25 | e4c30ab8 |
| bao-lanh-con-sang-my, form-i-130-la-gi (VI+EN) | Bỏ con số "13 tháng" (nguồn Boundless), thay bằng link USCIS Processing Times | Số không có nguồn chính thức | c937e4d2 |

## 2027-01-02
| Trang | Cũ | Mới | Lý do (GSC tháng 12) | Commit |
|---|---|---|---|---|
| vi/cong-chung-o-my-notary-public | Công chứng ở Mỹ (notary public): khác Việt Nam thế nào, phí ở Texas | Notary public là gì? Công chứng ở Mỹ khác Việt Nam ra sao | "notary public là gì" 96 hiển thị, vị trí 3,9, 0 bấm | 9db4bcf3 |
| vi/lam-the-ssn-lan-dau-thay-the-ssn | (giữ tiêu đề) | Chỉ đổi mô tả: miễn phí, thẻ về sau 5–10 ngày | "social security number là gì" 166 hiển thị, vị trí 8,4, 0 bấm | 9db4bcf3 |
| vi/itin-la-gi-xin-w7 | ITIN là gì? Cách xin bằng Form W-7 cho vợ chồng và người phụ thuộc | ITIN là gì? Mã số thuế cho người không có SSN, xin bằng W-7 | "itin" 64 hiển thị, vị trí 6,2, 0 bấm | 9db4bcf3 |
| vi/perm-la-gi-cac-buoc-eb3 | PERM là gì? 3 bước xin chứng nhận lao động cho EB-3 | PERM là gì? Chứng nhận lao động EB-3: 3 bước, chờ bao lâu | "perm là gì" 53, vị trí 8,9, 0 bấm | 9db4bcf3 |
| vi/thi-quoc-tich-my-cho-nguoi-tren-65-tuoi | Thi quốc tịch Mỹ trên 65 tuổi: miễn tiếng Anh, học 20 câu | Thi quốc tịch Mỹ trên 65 tuổi (N-400 diện 65/20): học 20 câu | "400/65", "400-65" 40 hiển thị, vị trí 9, 0 bấm | 9db4bcf3 |
| en/having-a-baby-in-the-us-paperwork | Newborn Birth Certificate and SSN: Steps and Wait Times | Newborn Documents: Birth Certificate, SSN, How Long It Takes | 1.832 hiển thị, 6 bấm; "documents to apply for a newborn" vị trí 25,7 | 057f7c06 |
| vi/xin-ein-cho-llc | EIN là gì? Cách xin EIN cho LLC miễn phí trên IRS | EIN là gì? Mã số thuế công ty ở Mỹ, xin miễn phí cho LLC | "mã số ein tại mỹ" vị trí 15,6; "ein là gì" 7,4 ít bấm | 057f7c06 |
| 4 bài công hàm độc thân (VI+EN) | Hộp N400 Ready cuối bài (sai dịch vụ) | Hộp "Công hàm độc thân để về Việt Nam kết hôn" → trang dịch vụ công hàm | Nhóm mang nhiều bấm nhất, không dẫn sang dịch vụ | 9fd2481f |
| Các bài mục Giấy tờ (documents) | Không có hộp liên hệ | Hộp "Giấy Tờ & Thủ Tục Cá Nhân" → trang dịch vụ | Trang dịch vụ gần 0 hiển thị | 9fd2481f |
| GSC | Xin index 10 trang mới; gửi lại sitemap | 24 trang mới chưa được Google biết | (không có commit) |

Còn 18 trang chưa xin index: danh sách ở memory (đợt 2 trừ gia-han, đợt 3).
