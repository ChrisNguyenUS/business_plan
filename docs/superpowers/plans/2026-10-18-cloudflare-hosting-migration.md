# Plan: chuyển hosting Vercel → Cloudflare Workers (2026-10-18)

> Trạng thái: **bản nháp, chưa làm gì**. Chưa đụng code, chưa đổi DNS.
> Cần owner chốt 4 câu hỏi ở mục 0 trước khi bắt đầu Bước 1.

## Hiện trạng (đã kiểm trong repo 2026-10-18)

| | `apps/website` (mannaos.com + N400Ready) | `apps/internal_app` |
|---|---|---|
| Next.js | 16.2.4, React 19.2 | 16.2.3, React 19.2 |
| Vercel-only | `@vercel/analytics`, `@vercel/speed-insights` (2 layout) | Vercel Cron `/api/cron/sales-ready` 13:00 UTC |
| `next/image` | 33 file, remote: Supabase Storage + dicebear | 1 file |
| ISR / revalidate | 5 file | 6 file |
| middleware.ts | có (locale/auth) | có (auth) |
| Node `fs` lúc chạy | không (chỉ trong test) | không |
| Khác | Sentry (`instrumentation.ts`), Resend, Service Worker `/sw-n400.js` | Resend, service-role key |
| Static | 1.250 file / 102 MB, không file nào > 5 MB | nhỏ |

Kết luận: không có gì chặn cứng. Rủi ro chính là **kích thước bundle server** (`.next/server` = 37 MB chưa nén; giới hạn Workers trả phí là 10 MB sau nén) và **Sentry** trên runtime Workers.

## 0. Owner chốt trước

1. **Lý do chuyển:** tiết kiệm chi phí, hay Vercel Hobby (gói này cấm dùng thương mại), hay muốn edge/CDN? Lý do quyết định có nên chuyển cả 2 app hay chỉ website.
2. **DNS mannaos.com** đang ở đâu? Nếu đã ở Cloudflare thì đỡ một bước.
3. **Gói Workers Paid ($5/tháng)**: bắt buộc, vì gói free giới hạn bundle 3 MB, app Next không vừa.
4. **Ảnh:** dùng Cloudflare Images (tính tiền theo số lần biến đổi, có hạn mức free) hay tắt tối ưu ảnh (`unoptimized`) và tự nén sẵn ảnh trong `public/`?

## 1. Spike (nửa ngày, nhánh riêng, không deploy prod)

- Thêm `@opennextjs/cloudflare` + `wrangler` vào **internal_app trước** (app nhỏ, ít rủi ro).
- `opennextjs-cloudflare build` → đo kích thước bundle nén, chạy `preview` local.
- Lặp lại cho website. Nếu bundle > 10 MB: tìm thủ phạm (Sentry, thư viện lớn), cân nhắc bỏ Sentry server.
- Kiểm OpenNext đã hỗ trợ đúng Next 16.2 + middleware hiện tại chưa.
- **Gate:** cả 2 app build được, preview local chạy trang chính + đăng nhập Supabase. Không qua gate → dừng, ở lại Vercel hoặc xét Railway/Render (xem mục Phương án khác).

## 2. Thay các phần chỉ có ở Vercel (mỗi mục một commit)

- **Analytics:** bỏ `@vercel/analytics` + `speed-insights`, dùng Cloudflare Web Analytics (free, không cookie). GA4 + Meta Pixel giữ nguyên.
- **Cron:** `triggers.crons` trong `wrangler.jsonc`. Worker do OpenNext sinh ra không tự xử lý `scheduled`, nên viết một worker entry nhỏ gọi `/api/cron/sales-ready` kèm `CRON_SECRET` (giữ nguyên logic claim-before-send, không sửa route).
- **ISR/revalidate:** cấu hình incremental cache của OpenNext (R2 cho cache + Durable Object queue cho revalidate). Kiểm 11 file đang dùng revalidate.
- **Ảnh:** theo quyết định ở 0.4 (binding `IMAGES` hoặc `unoptimized`).
- **Sentry:** client giữ nguyên; server thử `@sentry/cloudflare`, không ổn thì tạm tắt Sentry server.
- **Header + CSP:** `headers()` trong next.config vẫn chạy qua OpenNext; kiểm lại `Cache-Control` của `/sw-n400.js` sau deploy.

## 3. Môi trường + bí mật

- Chép biến từ Vercel sang `wrangler secret` / dashboard: `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `RESEND_API_KEY`, Meta CAPI token, Sentry DSN...
- `NEXT_PUBLIC_*` được nhúng **lúc build**: phải có sẵn trong môi trường build (Workers Builds hoặc GitHub Action), không chỉ là secret runtime.
- `NEXT_PUBLIC_SITE_URL` của internal app = URL thật (đang thiếu trên Vercel, xem ROADMAP).

## 4. Deploy song song (chưa đổi DNS)

- Deploy lên `*.workers.dev` hoặc subdomain tạm (vd. `cf.mannaos.com`), thêm URL này vào Supabase Auth Redirect URLs.
- Chạy smoke test: form liên hệ (lead vào `contact_submissions` + mail Resend), đăng nhập/portal, N400Ready (học, thi thử, giọng nói trên iPhone), 56 trang bang, sitemap/robots/hreflang, Meta Pixel + CAPI, cron chạy thử 1 lần.
- So Lighthouse/LCP mobile với bản Vercel.
- CI: thêm job deploy preview (GitHub Action + `wrangler deploy`), giữ typecheck + vitest như cũ.

## 5. Cắt chuyển

- Hạ TTL DNS trước 1 ngày → trỏ `mannaos.com` / `www` về Worker (Custom Domain). Giữ redirect 308 apex → www như hiện tại.
- Internal app: gắn domain (`app.mannaos.com` nếu owner chốt).
- **Giữ project Vercel 1–2 tuần** để quay lại bằng cách đổi DNS nếu có sự cố.
- Sau ổn định: Facebook Sharing Debugger scrape lại, GSC kiểm crawl lỗi, tắt Vercel Cron (tránh gửi mail Sales-Ready 2 lần).

## 6. Dọn dẹp

- Xóa `vercel.json` (gốc + 2 app), cập nhật `docs/DEPLOYMENT_TROUBLESHOOTING.md`, PRD (mục hosting), ROADMAP.
- Xóa nhánh bot `vercel/install-vercel-web-analytics-*`.

## Phương án khác (nếu spike không qua)

| Nơi | Hợp với | Ưu | Nhược |
|---|---|---|---|
| **Vercel Pro** ($20/người/tháng) | ở lại | không phải làm gì, Next chạy tốt nhất | đắt dần theo traffic |
| **Netlify** | website | adapter Next chính thức, có ISR + ảnh | gói free tính theo credit, dễ hết khi chạy ads |
| **Railway / Render** (~$5–7/tháng) | internal app | chạy `next start` = tương thích 100%, cron có sẵn | 1 region, không CDN edge (thêm Cloudflare CDN phía trước được) |
| **Fly.io** | cả 2 | container, chọn region gần Supabase | phải tự viết Dockerfile, tự lo scale |
| **VPS + Coolify** (Hetzner ~€5) | cả 2 | rẻ nhất, toàn quyền | tự lo bảo mật, cập nhật, uptime |
| **AWS (SST/Amplify)** | khi lớn | mạnh, rẻ ở quy mô lớn | cấu hình phức tạp, quá sức cho giai đoạn này |
