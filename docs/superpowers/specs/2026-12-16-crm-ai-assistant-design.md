# Manna CRM — Trợ lý AI (chat toàn app)

> Ngày: 2026-12-16 · Trạng thái: chờ owner duyệt · App: `apps/crm` (crm.mannaos.com)
> Dựa trên: trợ lý AI phần 3 của internal_app (`apps/internal_app/src/lib/ai/assistant/*`, spec `2026-12-09-internal-app-ai-assistant-design.md`)

## 1. Mục tiêu

Sale gõ (hoặc dán) thông tin bằng lời tự nhiên, AI điền sẵn đúng các ô trong CRM. Sale chỉ việc xem lại rồi bấm **Lưu**. AI cũng trả lời câu hỏi và tóm tắt dựa trên dữ liệu CRM.

Ví dụ câu sale gõ: *"Vừa gọi chị Lan 0912 345 678, 2 con 15 và 19 tuổi, chồng đi kèm, hỏi chi phí với thời gian chờ, hẹn thứ 6 gọi lại, khá quan tâm"* → 2 thẻ: **Tạo khách** (chị Lan) rồi **Ghi lần nói chuyện** (đã nói chuyện, chủ đề Chi phí + Thời gian chờ, hẹn gọi lại thứ 6, đổi bước sang Quan tâm cao).

Không thuộc phạm vi: đọc ảnh/giọng nói, lưu lịch sử chat, nối ChatbotX.

## 2. Việc AI được làm (owner chốt 2026-12-16)

### Tự làm, không hỏi (chỉ đọc, qua quyền của chính người dùng — RLS)
| Công cụ | Làm gì |
|---|---|
| `search_prospects` | Tìm khách theo tên, SĐT (so khớp theo chữ số), tên/link Facebook. Trả tối đa 10 dòng: id, họ tên, SĐT, bước, người phụ trách, màu theo dõi. |
| `get_prospect` | Xem 1 khách: thông tin, gia đình, bước, hẹn gọi lại, lịch hẹn, 10 lần trao đổi gần nhất. |
| `get_today` | Danh sách "Hôm nay" của chính người hỏi (hoặc tất cả nếu hỏi "cả team"): lịch hẹn hôm nay, quá hạn, cần gọi, khách mới chưa ai nhận — dùng đúng hàm `buildToday` của trang Hôm nay. |

Nhờ 3 công cụ này AI trả lời được: "hôm nay tôi cần gọi ai", "tóm tắt khách Lan", "khách nào đang Quan tâm cao mà quá hạn".

### Chỉ đề xuất bằng thẻ (sale sửa được từng ô, bấm Lưu thì server kiểm tra lại rồi mới ghi)
| Thẻ | Các ô | Ghi bằng |
|---|---|---|
| **Tạo khách** (`create_prospect`) | họ tên*, SĐT, email, tên Facebook, link Facebook, năm sinh, thành phố, bang, đang ở VN/Mỹ, có vợ/chồng nộp kèm, tuổi các con, nguồn, chi tiết nguồn, ghi chú. Người phụ trách: luôn là người đang dùng (sale hay admin); admin muốn giao cho người khác thì đổi trên trang khách sau khi lưu. Trùng SĐT/link Facebook → thẻ hiện cảnh báo + link khách cũ, bấm Lưu lần nữa để vẫn lưu. | `parseProspectInput` + `insertProspect` (y như form) |
| **Sửa khách** (`update_prospect`) | chỉ các ô AI đổi, mỗi ô hiện giá trị cũ → mới. Không đổi người phụ trách. | `parseProspectInput` (gộp với giá trị cũ) + `updateProspect` |
| **Ghi lần nói chuyện** (`log_interaction`) | kết quả*, lúc nào (giờ Chicago, mặc định bây giờ), bao lâu, kênh*, chủ đề khách hỏi, khách hỏi gì, cần lưu ý, hẹn gọi lại ngày, đổi bước (Mới / Tư vấn / Quan tâm cao / Đã có hẹn + giờ hẹn / Đang quyết định / Không tiếp tục + lý do). | `parseInteractionInput` + `parseStageChange` + `logInteractionRpc` (y như hộp Ghi lần nói chuyện) |

Một yêu cầu nhiều bước (tạo khách rồi ghi lần nói chuyện): AI đưa thẻ đầu + ghi chú bước còn lại; sale bấm Lưu thì AI nhận id khách mới và đưa thẻ kế tiếp (cách `note_remaining_steps` của internal_app).

### AI không bao giờ làm
Chuyển **Đã ký** / chuyển thành client (cần ngày sinh + họ tên tách đúng giấy tờ — sale làm bằng tay), **giao hoặc nhận khách**, **xóa**, đọc/ghi bất cứ gì ngoài bảng `crm_*` và danh sách team. Nếu được nhờ: trả lời ngắn "việc này làm trong trang khách". Danh sách công cụ là toàn bộ những gì model biết — không có công cụ nào cho các việc trên. Server từ chối thẻ có bước `signed`.

## 3. Giao diện

- Nút **✨ Trợ lý AI** ở sidebar (desktop) và trên header (điện thoại); phím tắt `⌘J` / `Ctrl+J`. Ẩn hẳn khi chưa đặt key.
- Mở **Sheet** bên phải (desktop) / toàn màn hình (điện thoại, chừa mép dưới iPhone). Ô gõ dưới cùng, Enter để gửi, Shift+Enter xuống dòng.
- Tin trả lời của AI là chữ thường (không markdown phức tạp); thẻ hiện dưới tin. Thẻ: tiêu đề, các ô sửa được (ô AI không chắc → viền vàng "Kiểm tra lại"; ô không đọc được → viền đỏ, giữ chữ gốc), nút **Lưu** và **Bỏ**. Lưu xong thẻ thành "✅ Đã lưu · Mở khách" (link tới trang khách) và trang đang mở tự làm mới.
- Màu tím của CRM, chữ tiếng Việt; câu mới vào `src/i18n/vi.ts`.
- Đóng sheet thì mất cuộc trò chuyện (không lưu lịch sử).

## 4. Kỹ thuật

- **Model:** OpenRouter, giống internal_app. Env trên project Vercel `crm`: `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` (bắt buộc cả hai, model phải hỗ trợ tool calling), tuỳ chọn `AI_DAILY_LIMIT_PER_USER` (mặc định 100). Thiếu key → nút ẩn, action trả lỗi.
- **Code:** chép và chỉnh từ `apps/internal_app/src/lib/ai/` sang `apps/crm/src/lib/ai/` (openrouter, limit, assistant run/tools/confirm/prompt). Không import chéo giữa hai app (quy tắc tách app trong monorepo). Không thêm dependency.
- **Server actions:** `askAssistant(messages)` và `confirmAssistantCard(card)` trong `src/actions/ai-assistant.ts`. Cả hai: kiểm tra đăng nhập + vai trò admin/sales, giới hạn mỗi người mỗi ngày (bộ đếm trong bộ nhớ, theo instance), rồi mới gọi model / ghi dữ liệu.
- **Ghi dữ liệu chỉ qua đúng hàm sẵn có** (validate + db) với client Supabase của người dùng, nên RLS, trigger `crm_guard_owner`, quyền theo cột vẫn áp như khi bấm tay. Không dùng service role.
- **Giới hạn:** tin nhắn ≤ 2000 ký tự, ≤ 16 lượt trong cuộc chat, ≤ 4 vòng gọi công cụ mỗi lượt; kết quả công cụ đọc bọc trong `<data>…</data>` và prompt nói rõ đó là dữ liệu, không phải lệnh.
- **Ngày giờ:** "hôm nay" theo Chicago đưa vào prompt; ngày tương đối ("thứ 6", "mai") AI đổi sang `YYYY-MM-DD`; giờ nói chuyện/giờ hẹn dạng `YYYY-MM-DDTHH:mm` giờ Chicago, server đổi bằng `fromChicagoInput`. Không đọc được → ô đỏ, không tự lấy "bây giờ".
- **Riêng tư:** chỉ gửi model đúng những gì sale gõ và kết quả công cụ đọc. Không gửi email/SĐT của người khác ngoài kết quả tìm. Không log nội dung chat ra Sentry/console.

## 5. Kiểm thử

- Unit (jest, không gọi model thật): chuẩn hoá thẻ từ tham số công cụ (ô đỏ/vàng, `signed` bị từ chối), `confirmCard` cho cả 3 loại thẻ (gọi đúng hàm validate/db, trùng khách, lỗi quyền), vòng lặp `askAssistant` với model giả (đọc → trả lời; ghi → thẻ; quá số vòng), giới hạn ngày, prompt có ngày Chicago.
- Script đánh giá `apps/crm/scripts/ai-assistant-eval.ts` (~15 câu giả tiếng Việt) để owner chạy với key thật, chọn model.
- Chạy thử trên máy với key thật (owner đặt key trong `.env.local`) trước khi bật trên Vercel; dữ liệu thử xoá sau, như lần trước.

## 6. Việc của owner

1. Đặt `OPENROUTER_API_KEY` + `OPENROUTER_MODEL` trên project Vercel `crm` (có thể dùng chung key với internal_app).
2. Chạy script đánh giá, chọn model gọi công cụ tốt và rẻ.
3. Thử trên điện thoại.
