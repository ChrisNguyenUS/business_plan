# Manna CRM — runbook cho owner

## Thứ tự deploy
Commit "fix(internal-app): let only admin and staff past the proxy" phải đã chạy trên app.mannaos.com trước khi tạo bất kỳ tài khoản sale nào. Kiểm tra: mở https://app.mannaos.com/login?error=sales_redirect → phải thấy banner dành cho sale.

## Tạo tài khoản sale
1. Supabase → Authentication → Users → **Add user** → nhập email của sale rồi chọn "Send invitation" (hoặc tạo user rồi bấm "Send password recovery"), để sale tự đặt mật khẩu — owner không bao giờ biết mật khẩu của sale (không dùng mật khẩu mặc định).
2. SQL editor (https://supabase.com/dashboard/project/ffsrlmtqzlidnuitkdvw/sql/new), thay email rồi chạy:

   ```sql
   UPDATE public.profiles SET role = 'sales', full_name = 'Tên sale'
    WHERE id = (SELECT id FROM auth.users WHERE email = 'sale@example.com');
   SELECT id, full_name, role FROM public.profiles WHERE role IN ('admin', 'sales');
   ```

3. Kiểm tra: đăng nhập app.mannaos.com bằng tài khoản sale → phải thấy "Tài khoản sale đăng nhập tại crm.mannaos.com".

## Sale nghỉ việc
1. Giao lại khách trước:
   ```sql
   UPDATE public.crm_prospects SET owner_id = '<id người mới>' WHERE owner_id = '<id sale cũ>';
   ```
2. Đổi vai trò: `UPDATE public.profiles SET role = 'client' WHERE id = '<id sale cũ>';` — có hiệu lực ngay lập tức (mọi truy vấn đều đọc lại role).
3. Authentication → Users → **Ban** user. Đừng **Delete**: xóa sẽ xóa luôn profile, làm mất tên người tạo các tương tác/lịch sử chuyển giai đoạn của họ, và có thể lỗi do audit_log.

## Xóa một client đã được chuyển từ CRM
Database chặn xóa (ON DELETE RESTRICT). Nếu admin đã đăng nhập vào CRM, cách đơn giản là đưa khách ra khỏi "Đã ký" ngay trong CRM (khi app CRM có nút này — Plan 2) — liên kết tới client và hồ sơ EB-3 được xóa tự động — rồi xóa client trong app nội bộ. Khi sau đó đánh dấu lại khách đó "Đã ký", hệ thống dùng lại client cũ (nếu còn) và hồ sơ EB-3 mới nhất của client đó.

Còn nếu làm từ SQL editor: trigger chỉ cho admin đã đăng nhập đưa khách ra khỏi Đã ký (SQL editor không có `auth.uid()`), nên phải tắt trigger tạm. Thay `<client id>`:

```sql
BEGIN;
ALTER TABLE public.crm_prospects DISABLE TRIGGER crm_prospects_guard_stage;
UPDATE public.crm_prospects
   SET stage = 'deciding', stage_changed_at = now(), converted_client_id = NULL, converted_eb3_case_id = NULL
 WHERE converted_client_id = '<client id>';
ALTER TABLE public.crm_prospects ENABLE TRIGGER crm_prospects_guard_stage;
COMMIT;
```

rồi trong app nội bộ xóa hồ sơ EB-3 của client trước, rồi mới xóa client (`eb3_cases.client_id` là RESTRICT nên thứ tự này bắt buộc).

Lưu ý khi đánh dấu lại "Đã ký": nếu client cũ còn được dùng lại thì họ tên, ngày sinh và đường dẫn nhập lúc đánh dấu lại bị bỏ qua; muốn sửa thì sửa client đó trong app nội bộ.
