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
Database chặn xóa (ON DELETE RESTRICT). Nếu admin đã đăng nhập vào CRM, cách đơn giản là đưa khách ra khỏi "Đã ký" ngay trong CRM (nút **Đưa khỏi Đã ký** trên trang khách, chỉ admin thấy) — liên kết tới client và hồ sơ EB-3 được xóa tự động — rồi xóa client trong app nội bộ. Khi sau đó đánh dấu lại khách đó "Đã ký", hệ thống dùng lại client cũ (nếu còn) và hồ sơ EB-3 mới nhất của client đó.

Còn nếu làm từ SQL editor: đóng vai admin bằng claims JWT trong cùng transaction, trigger sẽ cho phép và tự gỡ liên kết (không tắt trigger nào). Thay `<admin id>` (id profile admin của bạn: `SELECT id FROM public.profiles WHERE role = 'admin';`) và `<client id>`:

```sql
BEGIN;
SELECT set_config('request.jwt.claims', json_build_object('sub', '<admin id>', 'role', 'authenticated')::text, true);
UPDATE public.crm_prospects SET stage = 'deciding' WHERE converted_client_id = '<client id>';
COMMIT;
```

rồi trong app nội bộ xóa hồ sơ EB-3 của client trước, rồi mới xóa client (`eb3_cases.client_id` là RESTRICT nên thứ tự này bắt buộc).

Lưu ý khi đánh dấu lại "Đã ký": nếu client cũ còn được dùng lại thì họ tên, ngày sinh và đường dẫn nhập lúc đánh dấu lại bị bỏ qua; muốn sửa thì sửa client đó trong app nội bộ.

## Bật trợ lý AI
Trợ lý AI trong CRM (nút ✨ và phím ⌘J) để sale gõ tự nhiên, AI chuẩn bị sẵn thẻ để điền khách hoặc ghi lần nói chuyện. Chưa đặt đủ 2 biến môi trường dưới đây thì nút ✨ bị ẩn hoàn toàn.

1. Vercel → project `crm` → Settings → Environment Variables, thêm:
   - `OPENROUTER_API_KEY` — key OpenRouter của bạn.
   - `OPENROUTER_MODEL` — id model, ví dụ `vendor/model`. Model **phải hỗ trợ tool calling** (gọi hàm); không có model mặc định.
   - (tuỳ chọn) `AI_DAILY_LIMIT_PER_USER` — số lần hỏi mỗi người mỗi ngày, mặc định **100**. Con số được đếm theo từng server instance nên chỉ là chặn dùng quá tay, không phải hạn mức chính xác.
2. Vào Deployments → **Redeploy** để biến mới có hiệu lực.
3. Chạy script đánh giá (15 câu tiếng Việt giả, không dùng dữ liệu thật, không đụng Supabase; chỉ kiểm bước đầu tiên của model: chọn đúng công cụ và đúng giá trị chính):

   ```bash
   cd apps/crm
   OPENROUTER_API_KEY=... OPENROUTER_MODEL=vendor/model npx tsx scripts/ai-assistant-eval.ts
   ```

   Mỗi câu in PASS/FAIL, cuối cùng in tổng. Nên đạt gần hết trước khi cho sale dùng; model nào rớt nhiều thì đổi model.
4. Thử trên điện thoại: mở crm.mannaos.com, bấm ✨, gõ một câu, kiểm thẻ rồi bấm Lưu.

Quy tắc an toàn: AI không bao giờ tự đánh dấu **Đã ký**, chuyển thành client, giao/nhận khách hay xoá. Chỉ có 3 loại thẻ (tạo khách, sửa khách, ghi lần nói chuyện) và **không có gì được lưu cho tới khi sale bấm Lưu** trên thẻ.
