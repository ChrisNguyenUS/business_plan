# Manna CRM — ghi chú giao diện theo mock

Mock gốc: `docs/crm/ui-mock.webp` (owner gửi 2026-12-15). Mock quyết định **giao diện**;
**phạm vi tính năng** vẫn theo Plan 2.1 (`docs/superpowers/plans/2026-12-15-crm-plan-2-app.md`).
Chỗ mock và plan khác nhau được ghi ở mục "Quyết định" bên dưới.

## Phong cách chung
- Màu nhấn **tím** (thay cho teal của plan): Tailwind `violet-600` cho nút chính / tab đang chọn / mục nav đang chọn
  (`bg-violet-600 text-white`, hover `violet-700`); nền nhạt `violet-50`, chữ `violet-700`.
- Nền trang `neutral-50`; thẻ trắng `rounded-xl border border-neutral-200 bg-white`; chữ chính `neutral-900`, phụ `neutral-500`.
- Font Inter. Tiêu đề trang `text-2xl font-semibold`, có dòng phụ xám bên dưới.
- Logo: chữ "Manna CRM" đậm + dòng nhỏ "EB-3 Sales CRM"; icon hình thoi tím (lucide `Diamond` hoặc SVG đơn giản).

## Pill bước (stage) — nền nhạt + chữ đậm màu
| Bước | Nhãn (theo mock) | Màu |
|---|---|---|
| new | Mới | amber-50 / amber-700 |
| consulting | Tư vấn | sky-50 / sky-700 |
| hot | Quan tâm cao | rose-50 / rose-700 |
| appointment | Đã có hẹn | emerald-50 / emerald-700 |
| deciding | Đang quyết định | violet-50 / violet-700 |
| signed | Đã ký | teal-50 / teal-700 |
| lost | Không tiếp tục | neutral-100 / neutral-600 |

## Màu follow-up — chấm tròn + chữ
`Đỏ · 6 ngày` (chấm `red-500`, chữ `red-600`), `Vàng · 0 ngày` (amber-400 / amber-700),
`Xanh · Đã hẹn` hoặc `Xanh · 2 ngày` (emerald-500 / emerald-700). Mức `ok` hiển thị là **Xanh** (thay cho "Ổn").

## Bố cục
- **Desktop (≥ 768px):** sidebar trái rộng ~240px nền trắng: logo; nav có icon (Hôm nay `CalendarCheck`,
  Khách hàng `Users`, Thêm khách `Plus`); mục đang chọn nền `violet-50` chữ `violet-700`.
  Dưới cùng: avatar tròn chữ tắt (vd "NT") + họ tên + vai trò ("Sale"/"Admin") + đăng xuất.
- **Điện thoại (< 768px):** header trên (logo + avatar); thanh tab dưới cố định: Hôm nay, Khách hàng,
  nút tròn tím ở giữa "+" (Thêm khách). Nội dung chừa chỗ cho thanh tab (`pb-24`).

## Trang Hôm nay
- Tiêu đề "Hôm nay", dòng phụ "Công việc cần xử lý hôm nay · Giờ: America/Chicago"; chip ngày bên phải
  "Thứ Ba, 14/01/2026 (Chicago)".
- 4 thẻ số (icon trong ô vuông màu nhạt + số lớn + nhãn):
  - "Cần xử lý" = số khách ở Quá hạn + Đến hạn + Chưa ai nhận
  - "Cần gọi lại" = số khách có lý do `follow_up_today` hoặc `follow_up_overdue`
  - "Có lịch hẹn" = số khách ở Lịch hẹn hôm nay
  - "Quan tâm cao" = số khách đang mở ở bước `hot`
  (đều tính từ kết quả `buildToday`/danh sách đã tải, không truy vấn thêm).
- Bộ chọn Của tôi / Tất cả giữ như plan (nút pill nhỏ cạnh chip ngày).
- Các nhóm của plan (Lịch hẹn hôm nay → Chưa ai nhận → Quá hạn → Đến hạn) hiển thị dạng **tab gạch chân tím**
  có số đếm, tab mặc định là nhóm đầu tiên có khách. Mỗi tab là bảng (desktop) / thẻ (điện thoại).
- Dòng/ thẻ: tên đậm + số điện thoại nhỏ có icon; pill bước; cột "Việc cần làm": chấm màu + "Đỏ · 6 ngày" +
  dòng xám phía dưới là câu "khách hỏi gì" gần nhất (hoặc "Liên lạc lần cuối … (chưa nói chuyện được)");
  nút gọi = ô vuông bo tròn nền `violet-50` icon `Phone` tím (`tel:`); trên điện thoại thêm mũi tên `ChevronRight`.

## Trang Khách hàng (danh sách)
- Tiêu đề "Danh sách khách hàng", dòng phụ "Quản lý toàn bộ khách hàng tiềm năng"; nút tím "+ Thêm khách" bên phải.
- Hàng bộ lọc là các select bo tròn ("Bước: Tất cả", "Nguồn: Tất cả", "Người phụ trách: Tất cả", "Màu: Tất cả");
  ô tìm kiếm có icon kính lúp "Tìm trong danh sách…" (chỉ lọc trên máy, như plan).
- Bảng: Khách hàng (tên + số điện thoại) · Bước (pill) · Nguồn (chữ, icon nhỏ nếu có) · Theo dõi (chấm + chữ) ·
  Người phụ trách (avatar chữ tắt tròn nhỏ + tên). Dòng bấm được → chi tiết. Dòng cuối: "Hiển thị N khách".

## Trang chi tiết khách
- "‹ Khách hàng" (link về danh sách) ở trên; tên lớn + pill bước; dòng dưới: số điện thoại, nguồn,
  "Người phụ trách: …" (hoặc nút Nhận khách / ô chọn của admin).
- Nút tím "Ghi lần nói chuyện" ở góc phải trên (desktop); trên điện thoại vẫn là thanh cố định dưới đáy như plan.
- Lưới 2 cột (desktop), 1 cột (điện thoại):
  - Trái: thẻ "Thông tin cơ bản" (link "Sửa" tím) và thẻ "Gia đình (N người)" (cảnh báo vàng Age-Out / CSPA có icon tam giác), thẻ "Ghi chú".
  - Phải: thẻ "Pipeline & Follow-up": thanh bước ngang các bước mở (chấm tròn, bước hiện tại tô tím, tên bước dưới chấm),
    dưới là chấm màu follow-up + mô tả ("Chưa liên hệ 6 ngày (từ 08/01/2026)") + nút viền "Đổi bước" (mở StageControl).
    Thẻ "Thông tin nhanh": Tổng số lần trao đổi · Lần cuối · Lịch hẹn. Sau đó "Lịch sử trao đổi" (Timeline).
- Không làm tab (Tổng quan/Lịch sử/Gia đình…): một trang cuộn, thứ tự như trên.

## Hộp "Ghi lần nói chuyện"
- Desktop: modal giữa màn hình (Dialog) rộng ~480px; điện thoại: bottom sheet như plan.
- Thứ tự trường giữ theo plan; "Kết quả liên hệ" đứng đầu; "Ngày theo dõi" = `next_follow_up_on`.
- Chân hộp: nút "Hủy" viền + "Lưu" tím.

## Hộp "Chuyển thành client"
- Dòng giải thích; khối "Thông tin người nộp chính": Họ, Tên (2 ô, như plan), Ngày sinh, Đường đi;
  ô thông tin xanh nhạt "Thông tin này sẽ được tạo trong hồ sơ client và EB-3 case."; nút "Hủy" + "Chuyển thành client" tím.

## Quyết định (mock khác plan)
1. Màu tím thay teal; nhãn bước theo mock (Tư vấn, Đã có hẹn, Đang quyết định); mức ok gọi là "Xanh".
2. Nav "Báo cáo", "Cài đặt", thông báo (chuông): **không làm** (GĐ 6 / chưa có trong plan).
3. Checkbox chọn nhiều, "Sắp xếp", phân trang, nút "⋯" mỗi dòng: **không làm** (YAGNI; danh sách sắp theo độ gấp, tối đa 2000).
4. Hộp chuyển client: mock có 1 ô "Họ và tên (theo passport)" và "Gia đình đi kèm" — **giữ 2 ô Họ/Tên** (RPC cần tách)
   và **chưa làm người nộp kèm có cấu trúc** (spec §9 GĐ 5b).
5. Hộp ghi nói chuyện: mock có "Nội dung trao đổi" bắt buộc + "Hành động tiếp theo" — giữ các trường của plan
   (kênh, nhãn, khách hỏi gì, cần lưu ý, ngày theo dõi); không có trường "hành động tiếp theo" riêng.
6. Thẻ số trên Hôm nay và thanh bước ở trang chi tiết: **làm** (chỉ hiển thị dữ liệu sẵn có, không thêm truy vấn).
7. Trang chi tiết không chia tab; một trang cuộn.
