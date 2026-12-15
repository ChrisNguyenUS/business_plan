# Manna CRM — runbook cho owner

## Thứ tự deploy
Commit "fix(internal-app): let only admin and staff past the proxy" phải đã chạy trên app.mannaos.com trước khi tạo bất kỳ tài khoản sale nào. Kiểm tra: mở https://app.mannaos.com/login?error=sales_redirect → phải thấy banner dành cho sale.

## Tạo tài khoản sale
1. Supabase → Authentication → Users → **Add user** → nhập email của sale, đặt mật khẩu tạm (sale đổi sau), bật "Auto confirm".
2. SQL editor (https://supabase.com/dashboard/project/ffsrlmtqzlidnuitkdvw/sql/new), thay email rồi chạy:

   ```sql
   UPDATE public.profiles SET role = 'sales', full_name = 'Tên sale'
    WHERE id = (SELECT id FROM auth.users WHERE email = 'sale@example.com');
   SELECT id, full_name, role FROM public.profiles WHERE role IN ('admin', 'sales');
   ```

3. Kiểm tra: đăng nhập app.mannaos.com bằng tài khoản sale → phải thấy "Tài khoản sale đăng nhập tại crm.mannaos.com".

## Sale nghỉ việc
`UPDATE public.profiles SET role = 'client' WHERE id = '<id>';` rồi Authentication → Users → Ban/Delete user.
Khách họ phụ trách vẫn còn; đổi người phụ trách trong CRM.

## Xóa một client đã được chuyển từ CRM
Database chặn xóa (ON DELETE RESTRICT). Nếu admin đã đăng nhập vào CRM, cách đơn giản là đưa khách ra khỏi "Đã ký" ngay trong CRM — liên kết tới client và hồ sơ EB-3 được xóa tự động — rồi xóa client trong app nội bộ. Khi sau đó đánh dấu lại khách đó "Đã ký", hệ thống dùng lại client cũ (nếu còn) và hồ sơ EB-3 mới nhất của client đó.

Còn nếu làm từ SQL editor: trigger chỉ cho admin đã đăng nhập đưa khách ra khỏi Đã ký (SQL editor không có `auth.uid()`), nên phải tắt trigger tạm. Thay `<client id>`:

```sql
BEGIN;
ALTER TABLE public.crm_prospects DISABLE TRIGGER crm_prospects_guard_stage;
UPDATE public.crm_prospects
   SET stage = 'deciding', converted_client_id = NULL, converted_eb3_case_id = NULL
 WHERE converted_client_id = '<client id>';
ALTER TABLE public.crm_prospects ENABLE TRIGGER crm_prospects_guard_stage;
COMMIT;
```

rồi mới xóa client (và hồ sơ EB-3 của client đó) trong app nội bộ.
