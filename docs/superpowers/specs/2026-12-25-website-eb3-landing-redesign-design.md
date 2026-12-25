# Trang EB-3 mới — thiết kế (2026-12-25)

Owner duyệt hướng thiết kế trong chat (bản mẫu: `docs/ui_prototypes/website_eb3/index.html`) và chọn **hiện tên chủ lao động**, làm lên website.

## Mục tiêu
Khách nhìn thấy công việc cụ thể (việc gì, bang nào, lương, chủ lao động), hiểu quy trình và thời gian, rồi gửi form. Trang `/[locale]/services/immigration/eb3`, VI + EN.

## Phần của trang
1. Hero: bản đồ Mỹ, mỗi bang có việc là một ảnh ghim; chọn ghim xem việc.
2. Danh sách việc: lọc theo ngành; Đang tuyển / Sắp mở / Đã đóng; nút hỏi điền sẵn việc vào form.
3. Chủ lao động: tên (hoặc logo nếu có), suy ra từ các việc chưa đóng. Không có bảng riêng.
4. Quy trình theo cơ quan + biểu đồ thời gian; đổi theo Việt Nam / Mỹ.
5. Gia đình đi cùng, chi phí, form, hỏi đáp, disclaimer.

## Dữ liệu
- Bảng `eb3_jobs` (website_06): admin ghi, khách chỉ đọc dòng `published`. Bucket `eb3-jobs` (ảnh, logo): đọc công khai, admin ghi, 2 MB, JPG/PNG/WebP.
- PERM lấy từ `dol_processing_snapshots`, hàng chờ lấy từ `visa_bulletins` (EB3_OW, Final Action). Thiếu dữ liệu thì ẩn con số. I-140 là hằng số có ngày kiểm tra.
- Không có việc nào (hoặc bảng chưa tạo): trang vẫn chạy, ẩn phần chủ lao động, mời nhắn Messenger. **Không bao giờ hiện dữ liệu mẫu trên website.**
- Lưu trong admin, đăng DOL hoặc Visa Bulletin → `revalidatePath` trang EB-3 (không hạ `revalidate`).

## Form
Bắt buộc: họ tên, nơi ở, liên hệ (VN: Zalo hoặc Facebook; Mỹ: số điện thoại), xác nhận không phải hãng luật. Các câu còn lại không bắt buộc, nằm trong phần mở thêm. Việc khách chọn được ghi vào đầu tin nhắn gửi nhân viên.

## Ràng buộc
- Không nêu tên đối tác white label. Chỉ nhập công ty đã cho phép dùng tên/logo.
- Copy không hứa thời gian hay kết quả; vẫn giữ disclaimer.
