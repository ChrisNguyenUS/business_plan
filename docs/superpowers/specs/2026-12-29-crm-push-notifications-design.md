# Manna CRM — Thông báo đẩy cho sale (thiết kế)

Ngày: 2026-12-29 · App: `apps/crm` · DB + Edge Function: `apps/internal_app/supabase` · Migration: **058, 059**
Dựa trên: `2026-12-14-eb3-sales-crm-design.md`, `2026-12-16-crm-activity-followups-design.md`, `docs/crm/chatbotx-sync-design.md`.
Trạng thái: **owner duyệt 2026-12-29**, với một thay đổi: khách chưa ai nhận chỉ báo admin. Code nằm trên nhánh `claude/crm-push`, chưa đưa lên thật.

## 1. Mục tiêu

Sale biết ngay trên điện thoại, không cần mở CRM, khi:

1. **Khách nhắn tin** và chưa có người nào trả lời.
2. **Follow-up tới giờ.**
3. **Lịch hẹn gặp** còn 30 phút (bước "Hẹn gặp").

Bấm thông báo là mở đúng khách đó trong CRM.

**Đạt khi:** trên một iPhone và một máy Android thật, đang khóa màn hình, thông báo tin khách tới trong khoảng 6 phút
từ lúc khách nhắn, thông báo follow-up tới trong khoảng 1 phút từ giờ hẹn, và một sự kiện không báo hai lần.

**Không làm ở bản này:** SMS, email, Telegram; hiện nội dung tin; nhắc lại việc đã quá hạn; báo "được giao khách mới";
báo gửi tin thất bại; trung tâm thông báo trong app; chọn từng loại thông báo; chỉnh giờ yên lặng; dùng CRM khi mất mạng.

## 2. Quy tắc báo

| Loại | Báo khi | Không báo khi |
|---|---|---|
| Tin khách | `last_inbound_at > last_human_reply_at` (đúng điều kiện "Cần trả lời khách"; bot trả lời không tính), khách đang mở, hoặc khách Mất nhắn lại sau khi đóng | tin cũ hơn 60 phút (kéo lịch sử, đồng bộ bị ngưng lâu); khách đã ký |
| Follow-up | `crm_follow_ups` còn `open`, `due_at` vừa tới trong 60 phút qua | khách đã ký / Mất |
| Lịch hẹn | bước `appointment`, `appointment_at` trong 30 phút tới | đã đổi bước hoặc đổi giờ |

**Ai nhận**
- Tin khách, lịch hẹn: `owner_id`. Follow-up: `assigned_to`, không có thì `owner_id`.
- Khách **chưa ai nhận** (`owner_id` trống): tin khách và lịch hẹn **chỉ báo admin** đã bật thông báo (owner 2026-12-29). Follow-up thì báo người được giao
  (`assigned_to`, thường là chính sale đã đặt lịch), không có ai được giao mới báo admin. Sale không bị báo tin của khách chưa nhận;
  họ vẫn thấy khách đó ở Hôm nay. Khách có người nhận rồi thì thông báo chưa gửi cho admin bị bỏ.
- Chỉ người có role `admin`/`sales`, tài khoản không bị khóa, và đã bật trên ít nhất một thiết bị.

**Chống làm phiền**
- Một khách nhắn nhiều tin liền nhau: mỗi sale nhận tối đa **1 thông báo / khách / 15 phút**. Còn tin mới sau đó mà vẫn chưa ai trả lời thì báo lại.
  Thông báo gửi đi tính là đã báo mọi tin tới lúc đó, nên tin tới trong lúc chờ gửi không gây báo lần hai.
- Thông báo tới giờ gửi mà quá 60 phút vẫn chưa gửi được (máy gửi hỏng) thì bỏ, không gửi tin cũ.
- Cùng một khách, thông báo mới **thay** thông báo cũ trên màn hình (cùng `tag`).
- Nhiều hơn 3 thông báo sẵn sàng cùng lúc cho một sale: gộp thành một, ví dụ "Có 7 việc đang chờ", mở `/today`. Dòng `test` không bị gộp.
- **Giờ yên lặng 21:00–08:00** theo `profiles.timezone` của từng sale, chỉ áp cho tin khách: giữ tới 08:00, lúc đó kiểm tra lại, khách nào đã được trả lời thì bỏ.
  Follow-up và lịch hẹn vẫn báo đúng giờ, vì chính sale đặt giờ đó.

**Nội dung** (màn hình khóa ai cũng thấy, nên chỉ có tên, không có tin nhắn, số điện thoại, ghi chú hay `next_action`):

| Loại | Tiêu đề | Dòng dưới | Mở |
|---|---|---|---|
| Tin khách | Khách nhắn tin | {tên} đang chờ trả lời | `/prospects/{id}?do=chat` |
| Follow-up | Tới giờ follow-up | {tên} | `/prospects/{id}` |
| Lịch hẹn | Sắp tới giờ hẹn | {tên} · {giờ theo múi giờ của sale} | `/prospects/{id}` |
| Gộp | Manna CRM | Có {n} việc đang chờ | `/today` |
| Thử | Manna CRM | Thông báo đã hoạt động | `/today` |

`?do=chat` là giá trị mới của tham số `do` đang có, chỉ để mở sẵn tab Tin nhắn trên điện thoại.

## 3. Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **A. Hàng đợi trong DB + Edge Function (chọn)** | Cùng kiểu với đồng bộ ChatbotX đang chạy; không đụng `crm_ingest_chat`; khóa bí mật chỉ nằm ở Supabase; gửi lỗi thì thử lại được | Thêm 2 bảng và 1 function |
| B. Gửi thẳng trong `crm-chatbotx-sync` | Ít phần hơn | Gửi chậm hoặc lỗi thì kéo theo cả đồng bộ tin; follow-up vẫn cần lịch riêng |
| C. Dịch vụ ngoài (OneSignal, FCM SDK) | Có sẵn màn hình quản lý | Danh sách sale và tên khách đi qua bên thứ ba; phải nới CSP |

## 4. Kiến trúc

```
pg_cron (mỗi phút) → crm_push_tick()                       [trong DB]
   ├─ tìm việc cần báo → thêm vào crm_push_queue (trùng thì bỏ qua)
   └─ có dòng tới giờ gửi? → pg_net → Edge Function crm-push-send
         ├─ crm_push_claim()   nhận dòng, kiểm tra lại còn đúng không, trả tên + thiết bị
         ├─ mã hóa + ký VAPID → Apple / Google / Mozilla / Microsoft
         └─ crm_push_finish()  ghi kết quả, xóa thiết bị đã chết
Điện thoại: /sw.js nhận → hiện thông báo → bấm → mở CRM
```

Không có gì để gửi thì chỉ có một câu SQL trong DB, không gọi Edge Function.
Dò theo **trạng thái** khách (không dùng trigger trên `crm_messages`), nên lỡ một nhịp thì nhịp sau bắt lại.
Tin khách trễ tối đa ~6 phút: 5 phút của đồng bộ + 1 phút của hàng đợi.

## 5. Database

### 058 `crm_push_notifications`

**`crm_push_subscriptions`** — mỗi dòng một thiết bị
| Cột | Ghi chú |
|---|---|
| `id` uuid PK, `user_id` → profiles ON DELETE CASCADE | index `user_id` |
| `endpoint` text UNIQUE ≤ 1000 | chỉ nhận `https` tới máy chủ push đã biết (mục 8) |
| `p256dh` ≤ 200, `auth` ≤ 100 | khóa mã hóa của thiết bị |
| `session_id` uuid NOT NULL | phiên đăng nhập đã bật thông báo (`auth.jwt() ->> 'session_id'`), cập nhật mỗi lần mở CRM |
| `created_at`, `last_seen_at` | cập nhật mỗi lần mở CRM |

**`crm_push_queue`** — hàng đợi và nhật ký
| Cột | Ghi chú |
|---|---|
| `id` uuid PK, `user_id` → profiles, `prospect_id` → crm_prospects (null với `test`), cả hai ON DELETE CASCADE | |
| `kind` | `chat` · `follow_up` · `appointment` · `test` |
| `dedupe_key` | UNIQUE (`user_id`, `dedupe_key`): `chat:{prospect}:{last_inbound_at}`, `fu:{follow_up_id}`, `appt:{prospect}:{appointment_at}`, `test:{phút}` |
| `event_at` | giờ của tin / follow-up / lịch hẹn, để kiểm tra lại lúc gửi |
| `send_after` | bình thường = now(); `chat` trong giờ yên lặng = 08:00 kế tiếp của sale |
| `status` | `pending` · `sending` · `sent` · `skipped` · `failed` |
| `attempts`, `claimed_at`, `sent_at`, `last_error` ≤ 200 | `last_error` chỉ ghi mã lỗi |

Hai bảng: bật RLS, `REVOKE ALL FROM PUBLIC, anon, authenticated`, `GRANT ALL TO service_role`, **không policy nào**. App chỉ đi qua RPC.

**Hàm** (tất cả `SECURITY DEFINER SET search_path = public`, `REVOKE … FROM PUBLIC, anon`)

| Hàm | Ai gọi | Việc |
|---|---|---|
| `crm_push_save(endpoint, p256dh, auth)` | authenticated + `is_crm_user()` | Thêm hoặc chuyển thiết bị sang người đang đăng nhập. Tối đa 10 thiết bị/người, bỏ cái lâu không dùng nhất. Đổi chủ thì dòng `pending` của người cũ không tới máy này vì thiết bị tra theo `user_id` lúc gửi |
| `crm_push_remove(endpoint)` | authenticated | Xóa thiết bị của chính mình |
| `crm_push_test()` | authenticated + `is_crm_user()` | Thêm một dòng `test`; bấm nhiều lần trong một phút chỉ tính một; máy chưa bật thì báo `crm_push_no_device` |
| `crm_push_collect()` | nội bộ | Tìm việc theo mục 2, thêm vào hàng đợi `ON CONFLICT DO NOTHING`; bỏ qua `chat` khi sale đó đang có dòng `chat` chưa gửi hoặc vừa gửi trong 15 phút cho cùng khách; xóa dòng cũ hơn 30 ngày |
| `crm_push_tick()` | pg_cron | `crm_push_collect()` rồi gọi Edge Function nếu có dòng tới giờ |
| `crm_push_authorized(secret)` | service_role | So với vault secret `crm_push_secret` (tạo ngẫu nhiên trong migration, không ai đọc; giống 048) |
| `crm_push_claim(limit)` | service_role | `FOR UPDATE SKIP LOCKED`: nhận dòng `pending` tới giờ, và dòng `sending` kẹt quá 5 phút; tăng `attempts`; kiểm tra lại; trả tên khách, múi giờ, danh sách thiết bị |
| `crm_push_finish(ids, status, error)` | service_role | Ghi kết quả |
| `crm_push_forget(endpoint)` | service_role | Xóa thiết bị đã chết |

`crm_push_claim` chuyển dòng thành `skipped` khi: đã có người trả lời, follow-up không còn `open`, lịch hẹn đã đổi hoặc đã qua,
khách đã có người khác nhận, sale mất role, tài khoản bị khóa (`auth.users.banned_until > now()`), hoặc không còn thiết bị nào.

### 059 `crm_push_cron`
`cron.schedule('crm-push', '* * * * *', 'SELECT public.crm_push_tick()')`. Tách riêng để chỉ bật sau khi function đã chạy thử đạt.
Tắt khẩn cấp: `SELECT cron.unschedule('crm-push')`.

## 6. Edge Function `crm-push-send`

- `verify_jwt` tắt, kiểm header `x-push-secret` bằng `crm_push_authorized` (giống `crm-chatbotx-sync`).
- File: `index.ts` (nối I/O), `send.ts` (gộp, dựng nội dung, xử lý kết quả; test được), `webpush.ts` (mã hóa + ký).
- Kết quả từ máy chủ push: `2xx` → đạt; `404/410` → xóa thiết bị; `429/5xx`/quá 10 giây → về `pending`, thử lại, tối đa 3 lần rồi `failed`; `4xx` khác → `failed`.
- Sale có nhiều máy: một máy nhận được là `sent`. Thử lại có thể gửi lặp, nhưng cùng `tag` nên máy chỉ hiện một thông báo.
- `TTL` 1 giờ (tin khách, follow-up), 30 phút (lịch hẹn): máy tắt lâu thì không nhận thông báo đã cũ.
- Chỉ ghi log số lượng và mã lỗi, không ghi tên, endpoint hay khóa.
- **Rủi ro thư viện:** có báo cáo trái ngược về `npm:web-push` trên Edge Runtime của Supabase (chạy được ở máy, có nơi bị 504).
  Chạy thử ở máy ngày 2026-12-29 thì mã hóa đúng và máy chủ Google nhận. Bước 1 phải thử trên Supabase thật; không đạt thì dùng `@negrel/webpush` (JSR) hoặc tự viết bằng WebCrypto, `webpush.ts` giữ nguyên giao diện.

## 7. App CRM

**Để điện thoại coi CRM là app**
- `src/app/manifest.ts`: tên "Manna CRM", `display: standalone`, `start_url: /today`, `id: /`, màu `#247A71`; icon mới 192 và 512 (bản hiện có lớn nhất là 256).
- `public/sw.js`: chỉ xử lý `push` và `notificationclick`. **Không lưu cache gì**, nên không có dữ liệu khách nằm lại trên máy.
  Khi bấm, chỉ mở đường dẫn cùng tên miền. Nó hỏi từng cửa sổ CRM đang mở "có đang xem khách này không" (địa chỉ mà service worker
  tự thấy là địa chỉ lúc tải trang, đã cũ nếu người dùng chuyển trang bên trong app). Cửa sổ nào trả lời có thì chuyển tới đó, tải dữ liệu mới
  và mở tab Tin nhắn nếu là tin khách;
  không thì mở cửa sổ mới, không đổi trang của cửa sổ đang mở để khỏi mất ghi chú đang gõ dở.
- `src/proxy.ts`: loại `/sw.js` và `/manifest.webmanifest` khỏi matcher. Hiện cả hai sẽ bị chuyển về `/login` khi chưa đăng nhập, làm hỏng việc cài app.
- `next.config.ts`: `/sw.js` trả `Cache-Control: no-cache`. CSP không phải đổi (`worker-src` và `manifest-src` đã cho `'self'`).

**Nút chuông** ở header điện thoại và sidebar, mở hộp thoại "Thông báo trên máy này":

| Tình trạng | Hiện |
|---|---|
| iPhone, chưa thêm vào Màn hình chính | 3 bước: Chia sẻ → Thêm vào MH chính → mở từ icon |
| Chưa bật | Nút **Bật thông báo** (trình duyệt chỉ cho hỏi quyền khi người dùng bấm) |
| Đang bật | "Đang bật" + **Gửi thử** (tới trong ~1 phút) + **Tắt** |
| Đã chặn | Cách mở lại trong Cài đặt của máy |
| Trình duyệt không hỗ trợ | "Trình duyệt này không hỗ trợ thông báo" |

Chuông có chấm nhỏ khi máy này chưa bật. Không tự bật hộp thoại.

- `src/lib/push/state.ts`: hàm thuần, từ tình trạng trình duyệt ra một trong năm dòng trên.
- `src/lib/push/client.ts`: đăng ký, hủy. `src/actions/push.ts`: gọi RPC. `src/components/push/`: chuông + hộp thoại. Chữ ở `src/i18n/vi.ts`.
- **Mỗi lần mở CRM:** nếu đã cho phép thì kiểm tra lại đăng ký và lưu lại, vì iPhone có thể làm mất đăng ký mà không báo.
- **Đăng xuất:** hủy đăng ký trên máy và xóa ở DB trước khi đăng xuất. Lỗi bước này không được chặn việc đăng xuất.

## 8. Bảo mật

- Endpoint do trình duyệt gửi lên, còn Edge Function thì gọi tới nó, nên phải chặn địa chỉ lạ. Cho phép: `fcm.googleapis.com`,
  `*.push.apple.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com`. Kiểm ở cả DB lẫn function; function không theo redirect.
- Nội dung được mã hóa từ Edge Function tới máy (RFC 8291); Apple/Google không đọc được tên khách.
- Thiết bị chỉ được tính khi phiên đăng nhập của nó còn trong `auth.sessions`. Đăng xuất ở máy khác, admin đổi mật khẩu hay mất điện thoại
  thì máy đó ngừng nhận tên khách, dù nút Đăng xuất trên máy chưa hề chạy. Đăng nhập lại trên máy đó là nhận tiếp.
- Khóa VAPID riêng chỉ nằm trong secret Supabase. Khóa công khai nằm ở Vercel.
- Không ai đọc được bảng thiết bị hay hàng đợi của người khác, kể cả admin qua app.

## 9. Kiểm tra

- **SQL (chạy thử rồi tự hoàn tác):** ma trận vai trò admin / sales / staff / client / anon cho 2 bảng và mọi hàm; từng dòng "báo khi" và "không báo khi" ở mục 2;
  hai lần `collect` liền nhau không tạo trùng; khách chưa ai nhận rồi có người nhận; giờ yên lặng ở `America/Chicago` và `Asia/Ho_Chi_Minh`; tài khoản bị khóa; endpoint lạ bị từ chối.
- **Deno test:** gộp trên 3, nội dung không chứa tin nhắn, 404/410 xóa thiết bị, 5xx thử lại, tối đa 3 lần, không theo redirect.
- **Jest:** năm tình trạng của nút chuông, đăng xuất vẫn chạy khi hủy đăng ký lỗi, matcher bỏ qua hai file mới, `sw.js` không mở địa chỉ ngoài.
- **Máy thật:** iPhone và Android, đang khóa màn hình, đủ 3 loại + gửi thử + bấm mở đúng khách + đăng xuất rồi thì không nhận nữa.

## 10. Thứ tự làm

| Bước | Nội dung | Xong khi |
|---|---|---|
| 1 | `crm-push-send` + một function thử tạm trên Supabase thật (khóa và thiết bị giả, xóa sau đó) | Biết chắc dùng thư viện nào |
| 2 | 058 + test SQL | Ma trận sạch, owner áp lên prod |
| 3 | Manifest, `sw.js`, nút chuông, đăng xuất | Test và build đạt |
| 4 | Khóa VAPID, deploy, gửi thử tới máy thật | Bật, thử, tắt được trên iPhone và Android |
| 5 | 059, owner dùng một mình 1–2 ngày | Đúng giờ, không trùng, không quá nhiều |
| 6 | Hướng dẫn sale bật | Mỗi sale nhận được tin thử |

**Việc của owner**
1. Tạo cặp khóa VAPID (một lệnh, ghi trong kế hoạch). Khóa riêng → Supabase secret `VAPID_PRIVATE_KEY`; khóa công khai → Supabase secret
   `VAPID_PUBLIC_KEY` và Vercel project crm `NEXT_PUBLIC_VAPID_PUBLIC_KEY`. Đổi khóa sau này thì mọi sale phải bật lại.
2. Áp 058 và 059 bằng SQL editor.
3. Thử trên iPhone (iOS 16.4 trở lên) và Android.

## 11. Giới hạn đã biết

- iPhone: chỉ nhận khi CRM được thêm vào Màn hình chính. Đây là quy định của Apple.
- Android của một số hãng tự tắt Chrome chạy nền nên thông báo có thể trễ.
- Đồng bộ ChatbotX ngưng quá 60 phút thì tin trong lúc đó không báo; khách vẫn nằm ở "Cần trả lời khách".
- Phiên đăng nhập đã hết hạn thì bấm thông báo ra trang đăng nhập, xong về Hôm nay chứ chưa về đúng khách.
- Khách chỉ nói chuyện với bot cũng gây báo, vì "Cần trả lời khách" đang tính như vậy. Nếu ồn quá thì xem lại ở bước 5.
