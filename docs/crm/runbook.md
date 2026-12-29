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

## Thông báo trên điện thoại

**Sale bật trên iPhone (iOS 16.4 trở lên)**
1. Mở crm.mannaos.com bằng Safari → nút Chia sẻ → **Thêm vào MH chính**.
2. Mở Manna CRM từ biểu tượng mới, đăng nhập.
3. Bấm chuông → **Bật thông báo** → Cho phép → **Gửi thử**. Thông báo tới trong khoảng 1 phút.

**Sale bật trên Android:** mở crm.mannaos.com bằng Chrome, đăng nhập, rồi làm bước 3.

Mỗi điện thoại bật riêng. Đăng xuất là máy đó ngừng nhận. Đăng xuất trên bất kỳ thiết bị nào (kể cả máy tính) là đăng xuất người đó ở mọi nơi, nên điện thoại của họ cũng ngừng nhận cho tới khi họ đăng nhập lại trên đó.

**Báo gì**
- Khách nhắn mà chưa ai trả lời (trễ tối đa ~6 phút; từ 21:00 đến 08:00 thì giữ tới 08:00), follow-up tới giờ, hẹn gặp còn 30 phút.
- Khách chưa ai nhận: tin nhắn và hẹn gặp chỉ báo admin; follow-up báo người được giao.
- Khách nhắn thêm thì không reo lại trong 15 phút. Hơn 3 việc cùng lúc thì gộp thành một: "Có N việc đang chờ".
- Khóa tài khoản một sale thì nhớ chuyển khách của họ cho người khác, không thì khi các khách đó nhắn sẽ không ai được báo.

### Mất điện thoại
Admin đặt mật khẩu mới cho người đó: app nội bộ → **Tài khoản nhân sự** → **Đặt mật khẩu mới**. Việc này đăng xuất họ ở mọi nơi, nên máy bị mất ngừng nhận. Trang này không đổi được mật khẩu của tài khoản Quản trị: người đó tự đăng xuất CRM trên một thiết bị khác, máy bị mất cũng bị đăng xuất theo.

Cần ngừng ngay mà chưa đổi được mật khẩu, chạy trong SQL editor (thay dấu `…` bằng họ tên của người đó):

    DELETE FROM public.crm_push_subscriptions WHERE user_id = (SELECT id FROM public.profiles WHERE full_name = '…' AND role IN ('admin', 'sales')) RETURNING id;

Không trả về dòng nào nghĩa là gõ sai tên hoặc máy đã ngừng sẵn. Câu này xóa mọi điện thoại của người đó, và **không đăng xuất** máy bị mất: ai mở CRM trên máy đó thì thông báo bật lại. Vì vậy vẫn phải đổi mật khẩu (hoặc đăng xuất từ thiết bị khác). Thông báo đã chuyển cho Apple hoặc Google rồi thì vẫn có thể tới trong tối đa một giờ.

### Không ai nhận được gì
1. Xem lịch chạy, trong SQL editor:

       SELECT jobname, active FROM cron.job WHERE jobname = 'crm-push';

   Không có dòng nào là lịch đang tắt. Bật lại:

       SELECT cron.schedule('crm-push', '* * * * *', 'SELECT public.crm_push_tick()');

   Có dòng nhưng `active` = `false` là lịch đang tạm dừng. Câu bật lại ở trên không mở được lịch tạm dừng, dùng câu này:

       SELECT cron.alter_job(jobid, active := true) FROM cron.job WHERE jobname = 'crm-push';

2. Chạy câu xem hàng đợi ở mục dưới. Nhiều dòng `pending` quá vài phút là hệ thống gửi đang tắt hoặc hỏng (trừ tin khách nhắn ban đêm, giữ tới 08:00). Xem Supabase → Edge Functions → `crm-push-send` → Logs, và cả tab Invocations bên cạnh. Nhiều dòng `failed` với `http 403` ở tất cả mọi người là lỗi khóa.

### Một người không nhận được

    SELECT p.full_name, q.kind, q.status, q.attempts, q.last_error,
           q.created_at AT TIME ZONE p.timezone AS "Tạo lúc (giờ của sale)",
           q.sent_at    AT TIME ZONE p.timezone AS "Gửi lúc (giờ của sale)"
      FROM public.crm_push_queue q JOIN public.profiles p ON p.id = q.user_id
     -- Muốn lọc một người: xóa hai dấu -- ở đầu dòng dưới, thay chữ tên bằng tên người đó.
     -- WHERE p.full_name ILIKE '%tên%'
     ORDER BY q.created_at DESC LIMIT 20;

**Không có dòng nào** cho việc đó, thường là bình thường:
- Điện thoại của người đó chưa bật thông báo.
- Điện thoại đó đã bị đăng xuất (người đó đăng xuất ở một thiết bị bất kỳ, hoặc admin đặt mật khẩu mới). Đăng nhập lại trên điện thoại, rồi bấm chuông xem thông báo đã bật chưa.
- Khách do người khác phụ trách.
- Đã có người trả lời khách.
- Khách ở bước **Đã ký** hoặc **Không tiếp tục** (khách Không tiếp tục mà nhắn lại thì vẫn báo).
- Lúc hệ thống thấy thì việc đã cũ hơn 60 phút.

**Có dòng**, xem cột `status`:
- `pending`, `sending`: đang chờ gửi. Kẹt quá vài phút thì xem mục "Không ai nhận được gì".
- `sent`: ít nhất một điện thoại của người đó đã được gửi tới. Không thấy gì thì:
  - Mở CRM trên điện thoại đó, bấm chuông xem có đang bật không.
  - Vào Cài đặt của điện thoại, kiểm tra thông báo được cho phép.
  - Kiểm tra chế độ Tập trung / Không làm phiền.
- `skipped`: tới lúc gửi thì việc đã xong, đã chuyển người khác hoặc đổi giờ, điện thoại đã tắt thông báo hoặc bị đăng xuất, hoặc hệ thống gửi hỏng quá 60 phút.
- `failed`: xem cột `last_error`.
  - `http 404`, `http 410`: điện thoại không còn bật thông báo (đã tắt, hoặc gỡ app). Bấm chuông → **Tắt** (nếu đang bật) → **Bật thông báo**. iPhone mất biểu tượng thì làm lại từ bước 1.
  - `http 403`, `encrypt`: lỗi khóa, báo người kỹ thuật.
  - Chữ khác: báo người kỹ thuật.

### Tắt khẩn cấp cho mọi người

    SELECT cron.unschedule('crm-push');

Bật lại:

    SELECT cron.schedule('crm-push', '* * * * *', 'SELECT public.crm_push_tick()');

### Khóa VAPID: đừng đổi nếu không bị lộ
Khóa nằm ở ba chỗ, đổi thì đổi cả ba, không thì giữ nguyên cả ba:
- Supabase → secrets của Edge Functions: `VAPID_PUBLIC_KEY` và `VAPID_PRIVATE_KEY`.
- Vercel → project `crm`: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (cùng giá trị với `VAPID_PUBLIC_KEY`), rồi **Redeploy**.

Vercel thiếu khóa thì CRM không hiện chuông. Đổi khóa thì thông báo ngừng tới khi từng sale mở lại CRM. Không ghi giá trị khóa vào tài liệu hay tin nhắn.
