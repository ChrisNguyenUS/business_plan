# Manna CRM — Plan 2: app `apps/crm` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng app CRM riêng ở `apps/crm` (crm.mannaos.com) để sale: xem trang Hôm nay, danh sách khách, thêm/sửa khách, ghi lần nói chuyện, đổi bước, và chuyển khách đã ký thành client. App chạy trên database đã làm xong ở Plan 1.

**Architecture:** Next.js 16 App Router, cùng stack với internal_app. Chia 3 lớp rõ ràng. (1) `src/lib/crm/*` và `src/lib/followup/*` là logic thuần, không I/O, có test đầy đủ. (2) `src/lib/crm/db.ts` là nơi duy nhất gọi Supabase, nhận client làm tham số. (3) `src/actions/*` là server action mỏng (kiểm tra → gọi db → revalidate); `src/app/**` là trang server component; `src/components/**` là giao diện. Màu follow-up tính lúc hiển thị bằng `followUpStatus()`.

**Tech Stack:** Next.js 16.4.5, React 19.2.4, `@supabase/ssr`, Tailwind 4, Radix (`radix-ui`), lucide-react, jest + ts-jest (`next/jest`), pnpm workspace.

**Spec:** `docs/superpowers/specs/2026-12-14-eb3-sales-crm-design.md` (§2, §3, §4.1, §4.2, §5, §6, §7). **Phụ thuộc:** `docs/superpowers/plans/2026-12-15-crm-plan-1-database.md` phải xong (037–039 trên prod).

## Global Constraints

- Chỉ sửa file trong `apps/crm/` và `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `docs/`. Không sửa `apps/internal_app` hay `apps/website`. Được **chép** file từ internal_app sang, nhưng không import chéo.
- Giao diện tiếng Việt; mọi chuỗi để trong `src/i18n/vi.ts`.
- Ưu tiên điện thoại: bố cục chuẩn ở 375px, vùng chạm ≥ 44px (`min-h-11`). Dạng bảng chỉ dùng ở ≥ 768px (`md:`).
- Múi giờ hiển thị và đếm ngày: `America/Chicago`.
- Màu follow-up luôn đi kèm chữ ("Đỏ · 6 ngày"), không chỉ dùng màu.
- Không đưa dữ liệu khách (số điện thoại, tên, tuổi) vào URL hay log. Bộ lọc trên URL chỉ chứa key và uuid.
- Không chạy `shadcn init`. Component UI chép tay từ `apps/internal_app/src/components/ui/`.
- Phiên bản thư viện: lấy **đúng** phiên bản đang ghi trong `apps/internal_app/package.json` cho mọi gói trùng tên.
- Key DB (khớp 038): bước `new, consulting, hot, appointment, deciding, signed, lost`; kênh `call, messenger, zalo, in_person`; nhãn `cost, wait_time, documents, employer, location, dependents, visa_bulletin, other`; lý do `not_eligible, declined, no_response, price, other`; nguồn `fb_ads, tiktok, referral, chatbotx, website, other`.
- RPC (từ Plan 1): `crm_team()`, `crm_log_interaction(p_prospect_id, p_interaction, p_stage)`, `crm_convert_prospect(p_prospect_id, p_first_name, p_last_name, p_dob, p_path)`.
- Lệnh: `cd apps/crm && npx jest <path>`; `npx tsc --noEmit`; `npx eslint <files>`; `pnpm --filter crm build`. Chạy riêng từng lệnh, không nối `&&`. `react-hooks/set-state-in-effect` là lỗi lint: không setState trong `useEffect`.
- Commit nhỏ, message kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Khách mới tạo hôm nay chưa nói chuyện lần nào** → hiện 🟡 ngay (bước Mới có mốc vàng = 0 ngày), qua ngày hôm sau theo giờ Chicago thì 🔴. Task 3 có test.
2. **Lần nói chuyện lúc 23:30 tối giờ Chicago** (đã sang ngày mới theo UTC) → vẫn tính là cùng ngày. Task 3 có test.
3. **Ô tuổi các con gõ "14, 22," hoặc "14 22" hoặc có chữ** → hai dạng đầu ra `[14, 22]`, có chữ thì báo lỗi tại ô. Task 4 có test.
4. **Sale chọn bước Đã ký ở chỗ đổi bước** → không gọi update thẳng mà mở form Chuyển thành client. Task 9 + Task 10 nối đúng; Task 4 test `parseStageChange` từ chối `signed`.
5. **Mất mạng / lỗi DB khi ghi lần nói chuyện** → form giữ nguyên chữ đã nhập và hiện lỗi tiếng Việt. Task 9 giữ state khi `!result.ok`; Task 5 test `dbErrorMessage`.

---

## File Structure

```
apps/crm/
  package.json, tsconfig.json, next.config.ts, postcss.config.mjs, eslint.config.mjs,
  jest.config.ts, jest.setup.ts, components.json, next-env.d.ts (Next tự tạo)
  src/
    proxy.ts                         chặn vai trò khác admin/sales
    app/
      globals.css                    chép từ internal_app
      layout.tsx                     font Inter, lang="vi"
      page.tsx                       redirect /today
      (auth)/login/page.tsx          đăng nhập
      api/auth/signout/route.ts      đăng xuất
      (crm)/layout.tsx               header + nav
      (crm)/today/page.tsx           Hôm nay
      (crm)/prospects/page.tsx       Danh sách
      (crm)/prospects/new/page.tsx   Thêm khách
      (crm)/prospects/[id]/page.tsx  Chi tiết
    actions/
      prospects.ts                   createProspect, updateProspect, checkDuplicates, claimProspect, changeStage
      interactions.ts                logInteraction
      convert.ts                     convertProspect
    lib/
      auth/crm-gate.ts               hàm thuần gate vai trò
      crm/stages.ts                  key + nhãn (khớp 038)
      crm/types.ts                   kiểu dữ liệu + Result
      crm/phone.ts                   normalizePhone, telHref
      crm/family.ts                  totalApplicants, agedOutChildren, ageFromBirthYear
      crm/validate.ts                parseProspectInput, parseInteractionInput, parseStageChange, parseConvertInput
      crm/errors.ts                  dbErrorMessage
      crm/today.ts                   buildToday
      crm/list.ts                    filterProspects, sortByUrgency, parseListFilters
      crm/format.ts                  formatChicago, daysLabel
      crm/db.ts                      mọi truy vấn Supabase
      followup/thresholds.ts         mốc vàng/đỏ
      followup/status.ts             chicagoDay, followUpStatus
      supabase/server.ts, client.ts  chép từ internal_app
    components/
      ui/button.tsx, input.tsx, dialog.tsx, sheet.tsx   chép từ internal_app
      layout/CrmHeader.tsx
      followup/FollowUpBadge.tsx
      prospects/ProspectCard.tsx, ProspectTable.tsx, ProspectFilters.tsx,
      prospects/ProspectForm.tsx, Timeline.tsx, StageControl.tsx,
      prospects/LogInteractionSheet.tsx, ConvertDialog.tsx, OwnerControl.tsx
    i18n/vi.ts
  __tests__/ (cùng cấu trúc với src/lib)
```

---

### Task 1: Dựng khung `apps/crm` (build được, có security headers)

**Files:**
- Create: toàn bộ file cấu hình ở trên, `src/app/globals.css`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts`, `src/components/ui/{button,input,dialog,sheet}.tsx`, `src/i18n/vi.ts`
- Modify: `pnpm-workspace.yaml`
- Test: `apps/crm/__tests__/next-config-headers.test.ts`

**Interfaces:**
- Produces: `createClient()` (server, async) ở `@/lib/supabase/server`; `createClient()` (browser) ở `@/lib/supabase/client`; `vi` (object chuỗi) ở `@/i18n/vi`; `Button`, `Input`, `Dialog*`, `Sheet*` ở `@/components/ui/*`.

- [ ] **Step 1: Thêm workspace và package.json**

`pnpm-workspace.yaml`: thêm dòng `  - "apps/crm"` dưới `  - "apps/internal_app"`.

`apps/crm/package.json` (thay `<v>` bằng đúng phiên bản trong `apps/internal_app/package.json`):

```json
{
  "name": "crm",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev --port 3002",
    "build": "next build",
    "start": "next start",
    "lint": "eslint",
    "type-check": "tsc --noEmit",
    "test": "jest"
  },
  "dependencies": {
    "@supabase/ssr": "<v>",
    "@supabase/supabase-js": "<v>",
    "class-variance-authority": "<v>",
    "cn": "<v>",
    "lucide-react": "<v>",
    "next": "<v>",
    "radix-ui": "<v>",
    "react": "<v>",
    "react-dom": "<v>",
    "tw-animate-css": "<v>"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "<v>",
    "@testing-library/jest-dom": "<v>",
    "@types/jest": "<v>",
    "@types/node": "<v>",
    "@types/react": "<v>",
    "@types/react-dom": "<v>",
    "eslint": "<v>",
    "eslint-config-next": "<v>",
    "jest": "<v>",
    "jest-environment-jsdom": "<v>",
    "tailwindcss": "<v>",
    "ts-jest": "<v>",
    "ts-node": "<v>",
    "typescript": "<v>"
  }
}
```

- [ ] **Step 2: Chép file cấu hình**

Chép **nguyên văn** từ `apps/internal_app/` sang `apps/crm/`: `tsconfig.json`, `postcss.config.mjs`, `eslint.config.mjs`, `jest.setup.ts`, `components.json`, `src/app/globals.css`, `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts`, `src/components/ui/button.tsx`, `src/components/ui/input.tsx`, `src/components/ui/dialog.tsx`, `src/components/ui/sheet.tsx`.

Trong `apps/crm/src/components/ui/sheet.tsx` (và `dialog.tsx` nếu có `useT`): xóa dòng `import { useT } from "@/i18n/client"` và dòng `const t = useT()`, rồi thay `{t.common.close}` bằng `Đóng`.

`apps/crm/jest.config.ts`:

```ts
import type { Config } from 'jest'
import nextJest from 'next/jest'

const createJestConfig = nextJest({ dir: './' })

const config: Config = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testEnvironment: 'jest-environment-jsdom',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testMatch: ['<rootDir>/__tests__/**/*.test.ts', '<rootDir>/__tests__/**/*.test.tsx'],
}

export default createJestConfig(config)
```

- [ ] **Step 3: Viết test headers (sẽ fail)**

```ts
// apps/crm/__tests__/next-config-headers.test.ts
/** @jest-environment node */
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server'
import nextConfig from '../next.config'

// The CRM holds prospects' phone numbers, ages and family details: same
// hardening as internal_app, no framing at all, never indexed.
async function headersFor(path: string) {
  const res = await unstable_getResponseFromNextConfig({ url: `https://crm.example.com${path}`, nextConfig })
  return res.headers
}

describe('security headers from next.config', () => {
  it.each(['/today', '/login', '/prospects/abc'])('are set on %s', async (path) => {
    const h = await headersFor(path)
    expect(h.get('x-frame-options')).toBe('DENY')
    expect(h.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(h.get('x-content-type-options')).toBe('nosniff')
    expect(h.get('referrer-policy')).toBe('same-origin')
    expect(h.get('strict-transport-security')).toMatch(/max-age=\d+/)
    expect(h.get('x-robots-tag')).toBe('noindex, nofollow')
  })
})
```

Run: `cd apps/crm && npx jest __tests__/next-config-headers.test.ts`
Expected: FAIL (`Cannot find module '../next.config'`). Nếu báo thiếu gói thì chạy Step 5 trước rồi quay lại.

- [ ] **Step 4: next.config.ts, layout, trang gốc, chuỗi**

```ts
// apps/crm/next.config.ts
import type { NextConfig } from 'next'
import path from 'path'

const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
]

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(process.cwd(), '../../'),
  turbopack: { root: path.join(process.cwd(), '../../') },
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
}

export default nextConfig
```

```tsx
// apps/crm/src/app/layout.tsx
import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'

const inter = Inter({ subsets: ['latin', 'vietnamese'], display: 'swap', variable: '--font-inter' })

export const metadata: Metadata = {
  title: 'Manna CRM',
  description: 'CRM bán hàng EB-3',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={inter.variable}>
      <body className="min-h-dvh bg-neutral-50 text-neutral-900 antialiased">{children}</body>
    </html>
  )
}
```

```tsx
// apps/crm/src/app/page.tsx
import { redirect } from 'next/navigation'

export default function Home() {
  redirect('/today')
}
```

```ts
// apps/crm/src/i18n/vi.ts
// Every UI string of the CRM. Vietnamese only for now; keys stay stable so an
// en.ts can be added later without touching components.
export const vi = {
  appName: 'Manna CRM',
  nav: { today: 'Hôm nay', prospects: 'Khách', add: 'Thêm khách', signOut: 'Đăng xuất' },
  login: {
    title: 'Đăng nhập CRM',
    email: 'Email',
    password: 'Mật khẩu',
    submit: 'Đăng nhập',
    notCrm: 'Tài khoản này không dùng CRM. Nhân viên văn phòng đăng nhập tại app.mannaos.com.',
  },
  stage: {
    new: 'Mới', consulting: 'Đang tư vấn', hot: 'Quan tâm cao', appointment: 'Hẹn gặp / gọi',
    deciding: 'Chờ quyết định', signed: 'Đã ký', lost: 'Không tiếp tục',
  },
  channel: { call: 'Gọi điện', messenger: 'Messenger', zalo: 'Zalo', in_person: 'Gặp trực tiếp' },
  topic: {
    cost: 'Chi phí', wait_time: 'Thời gian chờ', documents: 'Giấy tờ', employer: 'Công việc/chủ lao động',
    location: 'Bang/nơi làm', dependents: 'Người nộp kèm', visa_bulletin: 'Visa Bulletin', other: 'Khác',
  },
  lostReason: {
    not_eligible: 'Không đủ điều kiện', declined: 'Từ chối', no_response: 'Mất liên lạc', price: 'Chi phí', other: 'Khác',
  },
  source: { fb_ads: 'Quảng cáo FB', tiktok: 'TikTok', referral: 'Giới thiệu', chatbotx: 'ChatbotX', website: 'Website', other: 'Khác' },
  residence: { vn: 'Việt Nam', us: 'Mỹ' },
  follow: { red: 'Đỏ', yellow: 'Vàng', ok: 'Ổn', none: '' },
  today: {
    title: 'Hôm nay',
    mine: 'Của tôi',
    all: 'Tất cả',
    appointments: 'Lịch hẹn hôm nay',
    unclaimed: 'Khách mới chưa ai nhận',
    followUp: 'Cần follow-up',
    empty: 'Không có ai cần gọi hôm nay 🎉',
    neverContacted: 'Chưa nói chuyện lần nào',
    daysSince: (n: number) => (n === 0 ? 'Nói chuyện hôm nay' : `${n} ngày chưa nói chuyện`),
  },
  list: {
    title: 'Khách',
    search: 'Tìm tên, số điện thoại, tên Facebook',
    allStages: 'Mọi bước', allOwners: 'Mọi người', me: 'Của tôi', noOwner: 'Chưa ai nhận',
    allColors: 'Mọi màu', allSources: 'Mọi nguồn', empty: 'Không có khách nào khớp bộ lọc.',
    lastContact: 'Nói chuyện lần cuối', owner: 'Phụ trách', stageCol: 'Bước', name: 'Tên',
  },
  form: {
    newTitle: 'Thêm khách', editTitle: 'Sửa thông tin', save: 'Lưu', cancel: 'Hủy', saving: 'Đang lưu…',
    fullName: 'Họ tên', phone: 'Số điện thoại', email: 'Email', facebookName: 'Tên Facebook', facebookUrl: 'Link Facebook',
    birthYear: 'Năm sinh', city: 'Thành phố', stateRegion: 'Bang / tỉnh', residence: 'Đang ở', hasSpouse: 'Vợ/chồng nộp kèm',
    childrenAges: 'Tuổi các con (cách nhau bằng dấu phẩy)', source: 'Nguồn', sourceDetail: 'Chi tiết nguồn (vd: ai giới thiệu)',
    owner: 'Người phụ trách', notes: 'Ghi chú chung', none: '—',
    duplicate: 'Khách này có thể đã tồn tại:', duplicateConfirm: 'Vẫn lưu khách mới',
  },
  detail: {
    lastContact: (n: number | null) => (n === null ? 'Chưa nói chuyện lần nào' : n === 0 ? 'Nói chuyện hôm nay' : `Nói chuyện lần cuối cách đây ${n} ngày`),
    info: 'Thông tin', family: 'Gia đình', notes: 'Ghi chú chung', timeline: 'Lịch sử', edit: 'Sửa',
    applicants: (n: number) => `${n} người nộp`,
    agedOut: (age: number) => `Con ${age} tuổi: từ 21 tuổi trở lên, không đi kèm được`,
    age: (n: number) => `~${n} tuổi`,
    claim: 'Nhận khách', unclaimed: 'Chưa ai nhận', call: 'Gọi',
    converted: '✅ Đã chuyển thành client', openEb3: 'Mở hồ sơ EB-3',
    convertedNote: 'Đã chuyển — sửa hồ sơ trong app nội bộ.',
    stageChanged: (from: string, to: string) => `Đổi bước: ${from} → ${to}`,
    created: 'Tạo khách',
    by: (name: string) => `bởi ${name}`,
    questions: 'Khách hỏi gì', remember: 'Cần lưu ý', minutes: (n: number) => `${n} phút`,
  },
  log: {
    open: '+ Ghi lần nói chuyện', title: 'Ghi lần nói chuyện', when: 'Lúc nào', duration: 'Bao lâu (phút)',
    channel: 'Kênh', topics: 'Khách hỏi về', questions: 'Khách hỏi gì', questionsHint: 'vd: con 14 tuổi có đi kịp không?',
    remember: 'Cần lưu ý', rememberHint: 'vd: ngân sách, tính cách, điều không nên nói', changeStage: 'Đổi bước (không bắt buộc)',
    keepStage: 'Giữ bước hiện tại', appointmentAt: 'Ngày giờ hẹn', lostReason: 'Lý do', lostNote: 'Ghi chú lý do',
  },
  stageControl: { change: 'Đổi bước', save: 'Lưu bước' },
  convert: {
    title: 'Chuyển thành client', firstName: 'Tên', lastName: 'Họ', dob: 'Ngày sinh', path: 'Đường đi',
    vn_consular: 'Lãnh sự (đang ở Việt Nam)', us_aos: 'Nộp tại Mỹ (đang ở Mỹ)', submit: 'Xác nhận chuyển',
    help: 'Tạo client + hồ sơ EB-3 trong app nội bộ. Người nộp kèm được ghi vào ghi chú của hồ sơ.',
  },
  errors: {
    generic: 'Có lỗi, thử lại.',
    forbidden: 'Bạn không có quyền làm việc này.',
    notFound: 'Không tìm thấy khách.',
    invalid: 'Thông tin chưa hợp lệ.',
    useConvert: 'Muốn chuyển sang Đã ký, dùng nút Chuyển thành client.',
    unsignAdminOnly: 'Chỉ admin được đưa khách ra khỏi Đã ký.',
    prospectLost: 'Khách đang ở Không tiếp tục — đổi bước trước khi chuyển.',
    required: 'Bắt buộc',
    tooLong: (n: number) => `Tối đa ${n} ký tự`,
    year: 'Năm từ 1900 đến năm nay',
    ages: 'Chỉ nhập số tuổi 0–60, cách nhau bằng dấu phẩy (tối đa 15)',
    email: 'Email chưa đúng',
    future: 'Không được ở tương lai',
    minutes: 'Từ 0 đến 600 phút',
    dob: 'Ngày sinh chưa đúng',
  },
} as const
```

- [ ] **Step 5: Cài gói, chạy test, build**

Run: `cd "/Users/anhnguyen/Obsidian/Business planning" && pnpm install`
Expected: cài xong, `pnpm-lock.yaml` có mục `apps/crm`.
Run: `cd apps/crm && npx jest __tests__/next-config-headers.test.ts`
Expected: PASS
Run: `cd "/Users/anhnguyen/Obsidian/Business planning" && pnpm --filter crm build`
Expected: build thành công (trang `/` redirect). Thiếu env Supabase thì vẫn build được vì chưa có trang nào gọi Supabase lúc build.

- [ ] **Step 6: Commit**

```bash
git add pnpm-workspace.yaml pnpm-lock.yaml apps/crm
git commit -m "feat(crm): scaffold the CRM app with security headers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Đăng nhập, proxy chặn vai trò, header

**Files:**
- Create: `apps/crm/src/lib/auth/crm-gate.ts`, `apps/crm/src/proxy.ts`, `apps/crm/src/app/(auth)/login/page.tsx`, `apps/crm/src/app/api/auth/signout/route.ts`, `apps/crm/src/app/(crm)/layout.tsx`, `apps/crm/src/components/layout/CrmHeader.tsx`
- Test: `apps/crm/__tests__/lib/auth/crm-gate.test.ts`

**Interfaces:**
- Produces: `gateCrm(role: string | null | undefined, isAuthPage: boolean): GateResult` với `GateResult = { kind: 'pass' } | { kind: 'redirect'; to: string }`.

- [ ] **Step 1: Viết test (sẽ fail)**

```ts
// apps/crm/__tests__/lib/auth/crm-gate.test.ts
import { gateCrm } from '@/lib/auth/crm-gate'

describe('gateCrm', () => {
  it.each(['admin', 'sales'])('lets %s in', (role) => {
    expect(gateCrm(role, false)).toEqual({ kind: 'pass' })
  })
  it.each(['admin', 'sales'])('sends a signed-in %s from /login to /today', (role) => {
    expect(gateCrm(role, true)).toEqual({ kind: 'redirect', to: '/today' })
  })
  it.each(['staff', 'client', 'ultimate_admin'])('sends %s to the login banner', (role) => {
    expect(gateCrm(role, false)).toEqual({ kind: 'redirect', to: '/login?error=not_crm' })
  })
  it.each(['staff', 'client'])('shows /login to %s without redirecting again', (role) => {
    expect(gateCrm(role, true)).toEqual({ kind: 'pass' })
  })
  it('sends a user without a role to /login', () => {
    expect(gateCrm(undefined, false)).toEqual({ kind: 'redirect', to: '/login' })
    expect(gateCrm(null, true)).toEqual({ kind: 'redirect', to: '/login' })
  })
})
```

Run: `cd apps/crm && npx jest __tests__/lib/auth/crm-gate.test.ts`
Expected: FAIL (module not found)

- [ ] **Step 2: Hàm gate**

```ts
// apps/crm/src/lib/auth/crm-gate.ts
// Allowlist: only admin and sales use the CRM. The database enforces the
// same rule (is_crm_user), this only keeps others off empty pages.
export type GateResult = { kind: 'pass' } | { kind: 'redirect'; to: string }

const CRM_ROLES = new Set(['admin', 'sales'])

export function gateCrm(role: string | null | undefined, isAuthPage: boolean): GateResult {
  if (role && CRM_ROLES.has(role)) {
    return isAuthPage ? { kind: 'redirect', to: '/today' } : { kind: 'pass' }
  }
  if (!role) return { kind: 'redirect', to: '/login' }
  return isAuthPage ? { kind: 'pass' } : { kind: 'redirect', to: '/login?error=not_crm' }
}
```

Run: `cd apps/crm && npx jest __tests__/lib/auth/crm-gate.test.ts`
Expected: PASS

- [ ] **Step 3: proxy.ts**

```ts
// apps/crm/src/proxy.ts
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { gateCrm } from '@/lib/auth/crm-gate'

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
        },
      },
    },
  )

  const { data: claimsData } = await supabase.auth.getClaims()
  const userId = claimsData?.claims?.sub
  const pathname = request.nextUrl.pathname
  const isAuthPage = pathname.startsWith('/login')

  if (!userId) {
    return isAuthPage ? supabaseResponse : NextResponse.redirect(new URL('/login', request.url))
  }

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', userId).single()
  const gate = gateCrm(profile?.role as string | undefined, isAuthPage)
  if (gate.kind === 'redirect') {
    const target = new URL(gate.to, request.url)
    if (target.pathname + target.search !== pathname + request.nextUrl.search) {
      return NextResponse.redirect(target)
    }
  }
  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
```

- [ ] **Step 4: Trang đăng nhập + đăng xuất**

```tsx
// apps/crm/src/app/(auth)/login/page.tsx
'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { vi } from '@/i18n/vi'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const notCrm = searchParams.get('error') === 'not_crm'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (error) {
      setError(error.message)
      return
    }
    router.replace('/today')
    router.refresh()
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">{vi.login.title}</h1>
      {notCrm && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{vi.login.notCrm}</p>}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          {vi.login.email}
          <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="min-h-11" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          {vi.login.password}
          <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="min-h-11" />
        </label>
        {error && <p className="text-sm font-medium text-red-600">{error}</p>}
        <Button type="submit" disabled={loading} className="min-h-11">{vi.login.submit}</Button>
      </form>
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
```

```ts
// apps/crm/src/app/api/auth/signout/route.ts
import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  await supabase.auth.signOut()
  return NextResponse.redirect(new URL('/login', request.url), { status: 303 })
}
```

- [ ] **Step 5: Layout có header**

```tsx
// apps/crm/src/components/layout/CrmHeader.tsx
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { vi } from '@/i18n/vi'

export function CrmHeader({ userName }: { userName: string }) {
  return (
    <header className="sticky top-0 z-20 border-b bg-white">
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2">
        <Link href="/today" className="mr-2 font-semibold text-teal-700">{vi.appName}</Link>
        <nav className="flex flex-1 items-center gap-1 text-sm">
          <Link href="/today" className="rounded-md px-3 py-2 hover:bg-neutral-100">{vi.nav.today}</Link>
          <Link href="/prospects" className="rounded-md px-3 py-2 hover:bg-neutral-100">{vi.nav.prospects}</Link>
        </nav>
        <Link href="/prospects/new" aria-label={vi.nav.add} className="flex min-h-11 items-center gap-1 rounded-md bg-teal-600 px-3 text-sm font-medium text-white">
          <Plus className="size-4" /> <span className="hidden sm:inline">{vi.nav.add}</span>
        </Link>
        <form action="/api/auth/signout" method="POST" className="hidden sm:block">
          <button type="submit" className="min-h-11 px-2 text-sm text-neutral-500" title={userName}>{vi.nav.signOut}</button>
        </form>
      </div>
    </header>
  )
}
```

```tsx
// apps/crm/src/app/(crm)/layout.tsx
import { CrmHeader } from '@/components/layout/CrmHeader'
import { createClient } from '@/lib/supabase/server'
import { getMe } from '@/lib/crm/db'

export const dynamic = 'force-dynamic'

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe(await createClient())
  return (
    <>
      <CrmHeader userName={me?.full_name ?? ''} />
      <main className="mx-auto max-w-5xl px-4 pb-28 pt-4">{children}</main>
    </>
  )
}
```

`getMe` được viết ở Task 6. Trong lúc này tạm tạo `apps/crm/src/lib/crm/db.ts` chỉ có:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'

export type TeamMember = { id: string; full_name: string | null; role: 'admin' | 'sales' }

export async function getTeam(client: SupabaseClient): Promise<TeamMember[]> {
  const { data, error } = await client.rpc('crm_team')
  if (error) throw error
  return (data ?? []) as TeamMember[]
}

export async function getMe(client: SupabaseClient): Promise<TeamMember | null> {
  const { data } = await client.auth.getClaims()
  const id = data?.claims?.sub
  if (!id) return null
  return (await getTeam(client)).find((m) => m.id === id) ?? null
}
```

Task 6 sẽ dời `TeamMember` sang `types.ts` và thêm các hàm khác vào file này.

- [ ] **Step 6: Typecheck, lint, commit**

Run: `cd apps/crm && npx tsc --noEmit`
Expected: không lỗi
Run: `npx eslint src`
Expected: 0 lỗi

```bash
git add apps/crm
git commit -m "feat(crm): sign-in, admin/sales gate and header

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Key bước + màu follow-up (logic thuần)

**Files:**
- Create: `apps/crm/src/lib/crm/stages.ts`, `apps/crm/src/lib/followup/thresholds.ts`, `apps/crm/src/lib/followup/status.ts`
- Test: `apps/crm/__tests__/lib/crm/stages.test.ts`, `apps/crm/__tests__/lib/followup/status.test.ts`

**Interfaces:**
- Produces:
  - `STAGES`, `OPEN_STAGES`, `CHANNELS`, `TOPICS`, `LOST_REASONS`, `SOURCES`, `RESIDENCES` (readonly tuple) và kiểu `Stage`, `Channel`, `Topic`, `LostReason`, `Source`, `Residence`; `isStage(x: unknown): x is Stage` (tương tự `isChannel`, `isTopic`, `isLostReason`, `isSource`, `isResidence`).
  - `chicagoDay(d: Date): number`
  - `type FollowLevel = 'none' | 'ok' | 'yellow' | 'red'`
  - `type FollowUp = { level: FollowLevel; days: number | null; reason: 'closed' | 'appointment_today' | 'appointment_overdue' | 'stale' | 'fresh' }`
  - `followUpStatus(p: { stage: Stage; last_contacted_at: string | null; created_at: string; appointment_at: string | null }, now: Date): FollowUp`. `days` = số ngày lịch Chicago kể từ lần nói chuyện cuối (hoặc từ lúc tạo nếu chưa nói chuyện); `null` khi `closed`.

- [ ] **Step 1: Test key khớp migration 038 (sẽ fail)**

```ts
// apps/crm/__tests__/lib/crm/stages.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHANNELS, LOST_REASONS, OPEN_STAGES, SOURCES, STAGES, TOPICS, isStage } from '@/lib/crm/stages'
import { vi } from '@/i18n/vi'

const sql = readFileSync(join(__dirname, '../../../../internal_app/supabase/migrations/038_crm_core.sql'), 'utf8')

function quotedList(re: RegExp): string[] {
  const m = re.exec(sql)
  if (!m) throw new Error(`not found in 038: ${re}`)
  return m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

describe('CRM keys match migration 038', () => {
  it('stages', () => expect(quotedList(/crm_prospects_stage_known CHECK \(stage IN \(([^)]*)\)\)/)).toEqual([...STAGES]))
  it('channels', () => expect(quotedList(/channel\s+text NOT NULL CHECK \(channel IN \(([^)]*)\)\)/)).toEqual([...CHANNELS]))
  it('topics', () => expect(quotedList(/topics <@ ARRAY\[([^\]]*)\]::text\[\]/)).toEqual([...TOPICS]))
  it('lost reasons', () => expect(quotedList(/lost_reason IN \(([^)]*)\)/)).toEqual([...LOST_REASONS]))
  it('sources', () => expect(quotedList(/source IN \(([^)]*)\)/)).toEqual([...SOURCES]))
})

describe('stages', () => {
  it('open stages are all but signed and lost', () => {
    expect([...OPEN_STAGES]).toEqual(['new', 'consulting', 'hot', 'appointment', 'deciding'])
  })
  it('every key has a Vietnamese label', () => {
    for (const s of STAGES) expect(vi.stage[s]).toBeTruthy()
    for (const c of CHANNELS) expect(vi.channel[c]).toBeTruthy()
    for (const t of TOPICS) expect(vi.topic[t]).toBeTruthy()
    for (const r of LOST_REASONS) expect(vi.lostReason[r]).toBeTruthy()
    for (const s of SOURCES) expect(vi.source[s]).toBeTruthy()
  })
  it('isStage rejects unknown values', () => {
    expect(isStage('hot')).toBe(true)
    expect(isStage('HOT')).toBe(false)
    expect(isStage(null)).toBe(false)
  })
})
```

Run: `cd apps/crm && npx jest __tests__/lib/crm/stages.test.ts`
Expected: FAIL (module not found)

- [ ] **Step 2: stages.ts**

```ts
// apps/crm/src/lib/crm/stages.ts
// Mirrors the CHECK lists of internal_app migration 038 (tested against it).
export const STAGES = ['new', 'consulting', 'hot', 'appointment', 'deciding', 'signed', 'lost'] as const
export const OPEN_STAGES = ['new', 'consulting', 'hot', 'appointment', 'deciding'] as const
export const CHANNELS = ['call', 'messenger', 'zalo', 'in_person'] as const
export const TOPICS = ['cost', 'wait_time', 'documents', 'employer', 'location', 'dependents', 'visa_bulletin', 'other'] as const
export const LOST_REASONS = ['not_eligible', 'declined', 'no_response', 'price', 'other'] as const
export const SOURCES = ['fb_ads', 'tiktok', 'referral', 'chatbotx', 'website', 'other'] as const
export const RESIDENCES = ['vn', 'us'] as const

export type Stage = (typeof STAGES)[number]
export type OpenStage = (typeof OPEN_STAGES)[number]
export type Channel = (typeof CHANNELS)[number]
export type Topic = (typeof TOPICS)[number]
export type LostReason = (typeof LOST_REASONS)[number]
export type Source = (typeof SOURCES)[number]
export type Residence = (typeof RESIDENCES)[number]

const member = <T extends string>(list: readonly T[]) => (x: unknown): x is T =>
  typeof x === 'string' && (list as readonly string[]).includes(x)

export const isStage = member(STAGES)
export const isOpenStage = member(OPEN_STAGES)
export const isChannel = member(CHANNELS)
export const isTopic = member(TOPICS)
export const isLostReason = member(LOST_REASONS)
export const isSource = member(SOURCES)
export const isResidence = member(RESIDENCES)
```

Run: `cd apps/crm && npx jest __tests__/lib/crm/stages.test.ts`
Expected: PASS

- [ ] **Step 3: Test follow-up (sẽ fail)**

```ts
// apps/crm/__tests__/lib/followup/status.test.ts
import { chicagoDay, followUpStatus } from '@/lib/followup/status'

// 2026-12-15 10:00 in Chicago (CST, UTC-6) = 16:00Z
const NOW = new Date('2026-12-15T16:00:00Z')
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString()
const base = { last_contacted_at: null as string | null, created_at: daysAgo(30), appointment_at: null as string | null }

describe('chicagoDay', () => {
  it('counts a late-evening Chicago time as the same calendar day', () => {
    // 23:30 CST on Dec 14 = 05:30Z on Dec 15
    expect(chicagoDay(new Date('2026-12-15T05:30:00Z'))).toBe(chicagoDay(new Date('2026-12-14T12:00:00Z')))
  })
  it('moves to the next day after Chicago midnight', () => {
    expect(chicagoDay(new Date('2026-12-15T06:30:00Z')) - chicagoDay(new Date('2026-12-14T12:00:00Z'))).toBe(1)
  })
})

describe('followUpStatus', () => {
  it.each(['signed', 'lost'] as const)('never nags about %s', (stage) => {
    expect(followUpStatus({ ...base, stage }, NOW)).toEqual({ level: 'none', days: null, reason: 'closed' })
  })

  it('a new prospect created today and never contacted is yellow', () => {
    expect(followUpStatus({ ...base, stage: 'new', created_at: daysAgo(0) }, NOW)).toEqual({ level: 'yellow', days: 0, reason: 'stale' })
  })
  it('a new prospect created yesterday is red', () => {
    expect(followUpStatus({ ...base, stage: 'new', created_at: daysAgo(1) }, NOW).level).toBe('red')
  })

  it.each([
    ['consulting', 4, 'ok'], ['consulting', 5, 'yellow'], ['consulting', 9, 'yellow'], ['consulting', 10, 'red'],
    ['hot', 1, 'ok'], ['hot', 2, 'yellow'], ['hot', 4, 'red'],
    ['deciding', 1, 'ok'], ['deciding', 2, 'yellow'], ['deciding', 5, 'red'],
  ] as const)('%s contacted %i days ago is %s', (stage, days, level) => {
    expect(followUpStatus({ ...base, stage, last_contacted_at: daysAgo(days) }, NOW)).toMatchObject({ level, days })
  })

  it('uses created_at when there is no conversation yet', () => {
    expect(followUpStatus({ ...base, stage: 'consulting', created_at: daysAgo(6) }, NOW)).toMatchObject({ level: 'yellow', days: 6 })
  })

  it('an appointment later today is yellow with its own reason', () => {
    const appt = new Date('2026-12-15T21:00:00Z').toISOString() // 15:00 Chicago
    expect(followUpStatus({ ...base, stage: 'appointment', appointment_at: appt, last_contacted_at: daysAgo(3) }, NOW))
      .toMatchObject({ level: 'yellow', reason: 'appointment_today' })
  })
  it('an appointment in the future is ok even if the last talk was long ago', () => {
    expect(followUpStatus({ ...base, stage: 'appointment', appointment_at: daysAgo(-3), last_contacted_at: daysAgo(20) }, NOW))
      .toMatchObject({ level: 'ok', reason: 'fresh' })
  })
  it('a missed appointment with no talk since is red', () => {
    expect(followUpStatus({ ...base, stage: 'appointment', appointment_at: daysAgo(1), last_contacted_at: daysAgo(3) }, NOW))
      .toMatchObject({ level: 'red', reason: 'appointment_overdue' })
  })
  it('a past appointment followed by a talk falls back to hot thresholds', () => {
    expect(followUpStatus({ ...base, stage: 'appointment', appointment_at: daysAgo(3), last_contacted_at: daysAgo(2) }, NOW))
      .toMatchObject({ level: 'yellow', days: 2, reason: 'stale' })
  })
  it('an appointment stage without a date uses hot thresholds', () => {
    expect(followUpStatus({ ...base, stage: 'appointment', last_contacted_at: daysAgo(4) }, NOW)).toMatchObject({ level: 'red' })
  })
  it('a talk logged a few minutes in the future (clock skew) counts as today', () => {
    expect(followUpStatus({ ...base, stage: 'hot', last_contacted_at: new Date(NOW.getTime() + 120_000).toISOString() }, NOW))
      .toMatchObject({ level: 'ok', days: 0 })
  })
})
```

Run: `cd apps/crm && npx jest __tests__/lib/followup/status.test.ts`
Expected: FAIL (module not found)

- [ ] **Step 4: thresholds.ts + status.ts**

```ts
// apps/crm/src/lib/followup/thresholds.ts
// Calendar days (America/Chicago) since the last conversation. Spec §3.
// Change freely: nothing in the database depends on these numbers.
import type { OpenStage } from '@/lib/crm/stages'

export type Threshold = { yellow: number; red: number }

export const THRESHOLDS: Record<OpenStage, Threshold> = {
  new: { yellow: 0, red: 1 },
  consulting: { yellow: 5, red: 10 },
  hot: { yellow: 2, red: 4 },
  appointment: { yellow: 2, red: 4 }, // used only when there is no date, or after a talk past the date
  deciding: { yellow: 2, red: 5 },
}
```

```ts
// apps/crm/src/lib/followup/status.ts
import type { Stage } from '@/lib/crm/stages'
import { THRESHOLDS } from './thresholds'

export type FollowLevel = 'none' | 'ok' | 'yellow' | 'red'
export type FollowUp = {
  level: FollowLevel
  days: number | null
  reason: 'closed' | 'appointment_today' | 'appointment_overdue' | 'stale' | 'fresh'
}

const CHICAGO_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' })

/** Day number of the Chicago calendar date of `d` (days since 1970-01-01). */
export function chicagoDay(d: Date): number {
  const [y, m, day] = CHICAGO_DATE.format(d).split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, day) / 86_400_000)
}

export function followUpStatus(
  p: { stage: Stage; last_contacted_at: string | null; created_at: string; appointment_at: string | null },
  now: Date,
): FollowUp {
  if (p.stage === 'signed' || p.stage === 'lost') return { level: 'none', days: null, reason: 'closed' }

  const today = chicagoDay(now)
  const since = p.last_contacted_at ?? p.created_at
  const days = Math.max(0, today - chicagoDay(new Date(since)))

  if (p.stage === 'appointment' && p.appointment_at) {
    const appt = new Date(p.appointment_at)
    const apptDay = chicagoDay(appt)
    if (apptDay > today) return { level: 'ok', days, reason: 'fresh' }
    if (apptDay === today) return { level: 'yellow', days, reason: 'appointment_today' }
    const talkedAfter = p.last_contacted_at !== null && new Date(p.last_contacted_at) >= appt
    if (!talkedAfter) return { level: 'red', days, reason: 'appointment_overdue' }
  }

  const t = THRESHOLDS[p.stage]
  if (days >= t.red) return { level: 'red', days, reason: 'stale' }
  if (days >= t.yellow) return { level: 'yellow', days, reason: 'stale' }
  return { level: 'ok', days, reason: 'fresh' }
}
```

Run: `cd apps/crm && npx jest __tests__/lib/followup/status.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/crm/src/lib/crm/stages.ts apps/crm/src/lib/followup apps/crm/__tests__/lib/crm/stages.test.ts apps/crm/__tests__/lib/followup
git commit -m "feat(crm): stage keys and follow-up colours by Chicago calendar day

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Kiểu dữ liệu, số điện thoại, gia đình, kiểm tra form

**Files:**
- Create: `apps/crm/src/lib/crm/types.ts`, `phone.ts`, `family.ts`, `validate.ts`
- Test: `apps/crm/__tests__/lib/crm/phone.test.ts`, `family.test.ts`, `validate.test.ts`

**Interfaces:**
- Produces:
  - `types.ts`: `Result<T>`, `Prospect`, `ProspectInput`, `Interaction`, `InteractionInput`, `StageChange`, `StageEvent`, `ConvertInput`, `TeamMember` (đúng như code bên dưới).
  - `normalizePhone(s: string | null | undefined): string | null`; `telHref(phone: string): string`.
  - `totalApplicants(hasSpouse: boolean, childrenAges: number[]): number`; `agedOutChildren(childrenAges: number[]): number[]`; `ageFromBirthYear(year: number | null, now: Date): number | null`.
  - `parseProspectInput(raw: FormLike): Result<ProspectInput>`; `parseInteractionInput(raw: FormLike, now: Date): Result<InteractionInput>`; `parseStageChange(raw: FormLike): Result<StageChange | null>`; `parseConvertInput(raw: FormLike, today: Date): Result<ConvertInput>`; `type FormLike = Record<string, unknown>` (lấy từ `Object.fromEntries(formData)`; nhãn chọn nhiều đi qua key `topics` dạng mảng).

- [ ] **Step 1: types.ts (không cần test riêng)**

```ts
// apps/crm/src/lib/crm/types.ts
import type { Channel, LostReason, Residence, Source, Stage, Topic } from './stages'

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> }

export type TeamMember = { id: string; full_name: string | null; role: 'admin' | 'sales' }

/** Hand-entered columns of crm_prospects (the only ones authenticated may write). */
export type ProspectInput = {
  full_name: string
  phone: string | null
  email: string | null
  facebook_name: string | null
  facebook_url: string | null
  birth_year: number | null
  city: string | null
  state_region: string | null
  residence: Residence | null
  has_spouse: boolean
  children_ages: number[]
  source: Source | null
  source_detail: string | null
  owner_id: string | null
  notes: string | null
}

export type Prospect = ProspectInput & {
  id: string
  stage: Stage
  appointment_at: string | null
  lost_reason: LostReason | null
  lost_note: string | null
  last_contacted_at: string | null
  last_inbound_at: string | null
  stage_changed_at: string
  converted_client_id: string | null
  converted_eb3_case_id: string | null
  created_at: string
}

export type InteractionInput = {
  occurred_at: string
  duration_minutes: number | null
  channel: Channel
  topics: Topic[]
  customer_questions: string | null
  notes_to_remember: string | null
}

export type Interaction = InteractionInput & { id: string; prospect_id: string; author_id: string | null; created_at: string }

export type StageChange =
  | { stage: 'new' | 'consulting' | 'hot' | 'deciding' }
  | { stage: 'appointment'; appointment_at: string | null }
  | { stage: 'lost'; lost_reason: LostReason; lost_note: string | null }

export type StageEvent = { id: string; prospect_id: string; from_stage: Stage | null; to_stage: Stage; author_id: string | null; created_at: string }

export type ConvertInput = { first_name: string; last_name: string; dob: string; path: 'vn_consular' | 'us_aos' }
```

- [ ] **Step 2: Test phone + family (sẽ fail)**

```ts
// apps/crm/__tests__/lib/crm/phone.test.ts
import { normalizePhone, telHref } from '@/lib/crm/phone'

describe('normalizePhone', () => {
  it('keeps digits only, like the generated phone_normalized column', () => {
    expect(normalizePhone('(713) 555-0100')).toBe('7135550100')
    expect(normalizePhone('+84 912 345 678')).toBe('84912345678')
  })
  it('is null when there are no digits', () => {
    expect(normalizePhone('')).toBeNull()
    expect(normalizePhone('  -- ')).toBeNull()
    expect(normalizePhone(null)).toBeNull()
  })
})

describe('telHref', () => {
  it('keeps a leading plus and the digits, nothing else', () => {
    expect(telHref('+84 912-345-678')).toBe('tel:+84912345678')
    expect(telHref('(713) 555-0100')).toBe('tel:7135550100')
  })
})
```

```ts
// apps/crm/__tests__/lib/crm/family.test.ts
import { ageFromBirthYear, agedOutChildren, totalApplicants } from '@/lib/crm/family'

describe('family', () => {
  it('counts the principal, the spouse and every child', () => {
    expect(totalApplicants(false, [])).toBe(1)
    expect(totalApplicants(true, [14, 22])).toBe(4)
  })
  it('flags children aged 21 or more', () => {
    expect(agedOutChildren([20, 21, 14, 25])).toEqual([21, 25])
    expect(agedOutChildren([])).toEqual([])
  })
  it('estimates age from the birth year', () => {
    expect(ageFromBirthYear(1985, new Date('2026-12-15T12:00:00Z'))).toBe(41)
    expect(ageFromBirthYear(null, new Date())).toBeNull()
  })
})
```

Run: `cd apps/crm && npx jest __tests__/lib/crm/phone.test.ts __tests__/lib/crm/family.test.ts`
Expected: FAIL (module not found)

- [ ] **Step 3: phone.ts + family.ts**

```ts
// apps/crm/src/lib/crm/phone.ts
/** Same rule as crm_prospects.phone_normalized: digits only, or null. */
export function normalizePhone(s: string | null | undefined): string | null {
  const digits = (s ?? '').replace(/\D/g, '')
  return digits === '' ? null : digits
}

/** tel: link without guessing a country code (VN and US numbers both appear). */
export function telHref(phone: string): string {
  return `tel:${phone.trim().replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '')}`
}
```

```ts
// apps/crm/src/lib/crm/family.ts
export const AGE_OUT = 21

export function totalApplicants(hasSpouse: boolean, childrenAges: number[]): number {
  return 1 + (hasSpouse ? 1 : 0) + childrenAges.length
}

export function agedOutChildren(childrenAges: number[]): number[] {
  return childrenAges.filter((a) => a >= AGE_OUT)
}

export function ageFromBirthYear(year: number | null, now: Date): number | null {
  return year === null ? null : now.getUTCFullYear() - year
}
```

Run: `cd apps/crm && npx jest __tests__/lib/crm/phone.test.ts __tests__/lib/crm/family.test.ts`
Expected: PASS

- [ ] **Step 4: Test validate (sẽ fail)**

```ts
// apps/crm/__tests__/lib/crm/validate.test.ts
import { parseConvertInput, parseInteractionInput, parseProspectInput, parseStageChange } from '@/lib/crm/validate'

const NOW = new Date('2026-12-15T16:00:00Z')
const OWNER = '11111111-1111-4111-8111-111111111111'

describe('parseProspectInput', () => {
  it('requires a name and trims everything', () => {
    const r = parseProspectInput({ full_name: '  Nguyễn Văn An ', phone: ' 713 555 0100 ', email: '' })
    expect(r).toMatchObject({ ok: true, value: { full_name: 'Nguyễn Văn An', phone: '713 555 0100', email: null, has_spouse: false, children_ages: [] } })
  })
  it('reports the missing name on its field', () => {
    const r = parseProspectInput({ full_name: '   ' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors?.full_name).toBe('Bắt buộc')
  })
  it.each([['14, 22', [14, 22]], ['14 22', [14, 22]], ['14,22,', [14, 22]], ['', []]])('reads children ages %p', (text, ages) => {
    const r = parseProspectInput({ full_name: 'A', children_ages: text })
    expect(r).toMatchObject({ ok: true, value: { children_ages: ages } })
  })
  it.each(['mười bốn', '14, 61', '-1', '1.5'])('rejects children ages %p on the field', (text) => {
    const r = parseProspectInput({ full_name: 'A', children_ages: text })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors?.children_ages).toBeTruthy()
  })
  it('rejects more than 15 children', () => {
    const r = parseProspectInput({ full_name: 'A', children_ages: Array(16).fill('1').join(',') })
    expect(r.ok).toBe(false)
  })
  it('reads the spouse checkbox, birth year, keys and owner', () => {
    const r = parseProspectInput({ full_name: 'A', has_spouse: 'on', birth_year: '1985', residence: 'vn', source: 'fb_ads', owner_id: OWNER })
    expect(r).toMatchObject({ ok: true, value: { has_spouse: true, birth_year: 1985, residence: 'vn', source: 'fb_ads', owner_id: OWNER } })
  })
  it('rejects unknown keys, bad years, bad owner ids and bad emails', () => {
    const r = parseProspectInput({ full_name: 'A', residence: 'jp', source: 'radio', birth_year: '1850', owner_id: 'x', email: 'no-at' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual(['birth_year', 'email', 'owner_id', 'residence', 'source'])
  })
  it('enforces the database length limits', () => {
    const r = parseProspectInput({ full_name: 'A'.repeat(201) })
    expect(r.ok).toBe(false)
  })
})

describe('parseInteractionInput', () => {
  it('defaults the time to now and needs a channel', () => {
    const r = parseInteractionInput({ channel: 'call' }, NOW)
    expect(r).toMatchObject({ ok: true, value: { occurred_at: NOW.toISOString(), channel: 'call', topics: [], duration_minutes: null } })
    expect(parseInteractionInput({}, NOW).ok).toBe(false)
  })
  it('keeps known topics only once and the free text', () => {
    const r = parseInteractionInput({ channel: 'zalo', topics: ['cost', 'dependents', 'cost'], customer_questions: ' Con 14 tuổi đi kịp không? ', duration_minutes: '15' }, NOW)
    expect(r).toMatchObject({ ok: true, value: { topics: ['cost', 'dependents'], customer_questions: 'Con 14 tuổi đi kịp không?', duration_minutes: 15 } })
  })
  it('accepts a single topic sent as a string', () => {
    expect(parseInteractionInput({ channel: 'call', topics: 'cost' }, NOW)).toMatchObject({ ok: true, value: { topics: ['cost'] } })
  })
  it('rejects unknown topics, future times and silly durations', () => {
    expect(parseInteractionInput({ channel: 'call', topics: ['weather'] }, NOW).ok).toBe(false)
    expect(parseInteractionInput({ channel: 'call', occurred_at: '2026-12-15T17:00:00Z' }, NOW).ok).toBe(false)
    expect(parseInteractionInput({ channel: 'call', duration_minutes: '601' }, NOW).ok).toBe(false)
  })
  it('allows five minutes of clock skew', () => {
    expect(parseInteractionInput({ channel: 'call', occurred_at: '2026-12-15T16:04:00Z' }, NOW).ok).toBe(true)
  })
})

describe('parseStageChange', () => {
  it('is null when the stage is left alone', () => {
    expect(parseStageChange({ stage: '' })).toEqual({ ok: true, value: null })
    expect(parseStageChange({})).toEqual({ ok: true, value: null })
  })
  it('refuses signed: that goes through Convert', () => {
    const r = parseStageChange({ stage: 'signed' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toBe('Muốn chuyển sang Đã ký, dùng nút Chuyển thành client.')
  })
  it('needs a reason for lost', () => {
    expect(parseStageChange({ stage: 'lost' }).ok).toBe(false)
    expect(parseStageChange({ stage: 'lost', lost_reason: 'price', lost_note: ' đắt ' })).toEqual({ ok: true, value: { stage: 'lost', lost_reason: 'price', lost_note: 'đắt' } })
  })
  it('keeps an optional appointment time', () => {
    expect(parseStageChange({ stage: 'appointment', appointment_at: '2026-12-18T15:00:00.000Z' })).toEqual({ ok: true, value: { stage: 'appointment', appointment_at: '2026-12-18T15:00:00.000Z' } })
    expect(parseStageChange({ stage: 'appointment' })).toEqual({ ok: true, value: { stage: 'appointment', appointment_at: null } })
  })
})

describe('parseConvertInput', () => {
  it('needs both names, a past date of birth and a path', () => {
    expect(parseConvertInput({ first_name: ' An ', last_name: 'Nguyen', dob: '1985-03-02', path: 'vn_consular' }, NOW))
      .toEqual({ ok: true, value: { first_name: 'An', last_name: 'Nguyen', dob: '1985-03-02', path: 'vn_consular' } })
    expect(parseConvertInput({ first_name: 'An', last_name: 'Nguyen', dob: '2026-12-15', path: 'vn_consular' }, NOW).ok).toBe(false)
    expect(parseConvertInput({ first_name: 'An', last_name: '', dob: '1985-03-02', path: 'us_aos' }, NOW).ok).toBe(false)
    expect(parseConvertInput({ first_name: 'An', last_name: 'N', dob: '1985-02-30', path: 'us_aos' }, NOW).ok).toBe(false)
    expect(parseConvertInput({ first_name: 'An', last_name: 'N', dob: '1985-03-02', path: 'mars' }, NOW).ok).toBe(false)
  })
})
```

Run: `cd apps/crm && npx jest __tests__/lib/crm/validate.test.ts`
Expected: FAIL (module not found)

- [ ] **Step 5: validate.ts**

```ts
// apps/crm/src/lib/crm/validate.ts
// Mirrors the CHECK constraints of migration 038/039 so errors show on the
// field, in Vietnamese, before the database has to refuse anything.
import { vi } from '@/i18n/vi'
import { isChannel, isLostReason, isResidence, isSource, isTopic, type Topic } from './stages'
import type { ConvertInput, InteractionInput, ProspectInput, Result, StageChange } from './types'

export type FormLike = Record<string, unknown>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SKEW_MS = 5 * 60 * 1000

function text(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t === '' ? null : t
}

function fail<T>(fieldErrors: Record<string, string>): Result<T> {
  return { ok: false, error: vi.errors.invalid, fieldErrors }
}

function limited(errors: Record<string, string>, key: string, value: string | null, max: number): string | null {
  if (value !== null && value.length > max) errors[key] = vi.errors.tooLong(max)
  return value
}

function parseAges(v: unknown): number[] | null {
  const t = text(v)
  if (t === null) return []
  const parts = t.split(/[\s,;]+/).filter(Boolean)
  if (parts.length > 15 || !parts.every((p) => /^\d{1,2}$/.test(p))) return null
  const ages = parts.map(Number)
  return ages.every((a) => a >= 0 && a <= 60) ? ages : null
}

export function parseProspectInput(raw: FormLike): Result<ProspectInput> {
  const e: Record<string, string> = {}
  const full_name = text(raw.full_name)
  if (full_name === null) e.full_name = vi.errors.required
  limited(e, 'full_name', full_name, 200)

  const email = limited(e, 'email', text(raw.email), 200)
  if (email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = vi.errors.email

  const yearText = text(raw.birth_year)
  let birth_year: number | null = null
  if (yearText !== null) {
    birth_year = /^\d{4}$/.test(yearText) ? Number(yearText) : NaN
    if (!(birth_year >= 1900 && birth_year <= new Date().getUTCFullYear())) e.birth_year = vi.errors.year
  }

  const residence = text(raw.residence)
  if (residence !== null && !isResidence(residence)) e.residence = vi.errors.invalid
  const source = text(raw.source)
  if (source !== null && !isSource(source)) e.source = vi.errors.invalid
  const owner_id = text(raw.owner_id)
  if (owner_id !== null && !UUID.test(owner_id)) e.owner_id = vi.errors.invalid

  const children_ages = parseAges(raw.children_ages)
  if (children_ages === null) e.children_ages = vi.errors.ages

  const value: ProspectInput = {
    full_name: full_name ?? '',
    phone: limited(e, 'phone', text(raw.phone), 40),
    email,
    facebook_name: limited(e, 'facebook_name', text(raw.facebook_name), 200),
    facebook_url: limited(e, 'facebook_url', text(raw.facebook_url), 500),
    birth_year,
    city: limited(e, 'city', text(raw.city), 100),
    state_region: limited(e, 'state_region', text(raw.state_region), 100),
    residence: residence as ProspectInput['residence'],
    has_spouse: raw.has_spouse === 'on' || raw.has_spouse === true || raw.has_spouse === 'true',
    children_ages: children_ages ?? [],
    source: source as ProspectInput['source'],
    source_detail: limited(e, 'source_detail', text(raw.source_detail), 200),
    owner_id,
    notes: limited(e, 'notes', text(raw.notes), 10000),
  }
  return Object.keys(e).length ? fail(e) : { ok: true, value }
}

export function parseInteractionInput(raw: FormLike, now: Date): Result<InteractionInput> {
  const e: Record<string, string> = {}
  const channel = text(raw.channel)
  if (!isChannel(channel)) e.channel = vi.errors.required

  const whenText = text(raw.occurred_at)
  let occurred_at = now.toISOString()
  if (whenText !== null) {
    const d = new Date(whenText)
    if (Number.isNaN(d.getTime())) e.occurred_at = vi.errors.invalid
    else if (d.getTime() > now.getTime() + SKEW_MS) e.occurred_at = vi.errors.future
    else occurred_at = d.toISOString()
  }

  const durText = text(raw.duration_minutes)
  let duration_minutes: number | null = null
  if (durText !== null) {
    duration_minutes = /^\d{1,3}$/.test(durText) ? Number(durText) : NaN
    if (!(duration_minutes >= 0 && duration_minutes <= 600)) e.duration_minutes = vi.errors.minutes
  }

  const rawTopics = Array.isArray(raw.topics) ? raw.topics : raw.topics == null ? [] : [raw.topics]
  if (!rawTopics.every(isTopic)) e.topics = vi.errors.invalid
  const topics = [...new Set(rawTopics.filter(isTopic))] as Topic[]

  const value: InteractionInput = {
    occurred_at,
    duration_minutes,
    channel: channel as InteractionInput['channel'],
    topics,
    customer_questions: limited(e, 'customer_questions', text(raw.customer_questions), 5000),
    notes_to_remember: limited(e, 'notes_to_remember', text(raw.notes_to_remember), 5000),
  }
  return Object.keys(e).length ? fail(e) : { ok: true, value }
}

export function parseStageChange(raw: FormLike): Result<StageChange | null> {
  const stage = text(raw.stage)
  if (stage === null) return { ok: true, value: null }
  switch (stage) {
    case 'new':
    case 'consulting':
    case 'hot':
    case 'deciding':
      return { ok: true, value: { stage } }
    case 'appointment': {
      const at = text(raw.appointment_at)
      if (at !== null && Number.isNaN(new Date(at).getTime())) return fail({ appointment_at: vi.errors.invalid })
      return { ok: true, value: { stage, appointment_at: at === null ? null : new Date(at).toISOString() } }
    }
    case 'lost': {
      const reason = text(raw.lost_reason)
      if (!isLostReason(reason)) return fail({ lost_reason: vi.errors.required })
      const e: Record<string, string> = {}
      const lost_note = limited(e, 'lost_note', text(raw.lost_note), 1000)
      return Object.keys(e).length ? fail(e) : { ok: true, value: { stage, lost_reason: reason, lost_note } }
    }
    case 'signed':
      return { ok: false, error: vi.errors.useConvert }
    default:
      return fail({ stage: vi.errors.invalid })
  }
}

export function parseConvertInput(raw: FormLike, today: Date): Result<ConvertInput> {
  const e: Record<string, string> = {}
  const first_name = text(raw.first_name)
  const last_name = text(raw.last_name)
  if (first_name === null) e.first_name = vi.errors.required
  if (last_name === null) e.last_name = vi.errors.required
  limited(e, 'first_name', first_name, 100)
  limited(e, 'last_name', last_name, 100)

  const dob = text(raw.dob)
  const d = dob !== null && /^\d{4}-\d{2}-\d{2}$/.test(dob) ? new Date(`${dob}T00:00:00Z`) : null
  const real = d !== null && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === dob
  if (!real || d!.getUTCFullYear() < 1900 || dob! >= today.toISOString().slice(0, 10)) e.dob = vi.errors.dob

  const path = text(raw.path)
  if (path !== 'vn_consular' && path !== 'us_aos') e.path = vi.errors.required

  return Object.keys(e).length
    ? fail(e)
    : { ok: true, value: { first_name: first_name!, last_name: last_name!, dob: dob!, path: path as ConvertInput['path'] } }
}
```

Run: `cd apps/crm && npx jest __tests__/lib/crm`
Expected: PASS (mọi test trong thư mục)

- [ ] **Step 6: Commit**

```bash
git add apps/crm/src/lib/crm apps/crm/__tests__/lib/crm
git commit -m "feat(crm): prospect, interaction, stage and convert validation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Lỗi DB → tiếng Việt, định dạng ngày, Hôm nay, lọc danh sách

**Files:**
- Create: `apps/crm/src/lib/crm/errors.ts`, `format.ts`, `today.ts`, `list.ts`
- Test: `apps/crm/__tests__/lib/crm/errors.test.ts`, `today.test.ts`, `list.test.ts`, `format.test.ts`

**Interfaces:**
- Consumes: `followUpStatus`, `chicagoDay` (Task 3); `Prospect` (Task 4).
- Produces:
  - `dbErrorMessage(error: { code?: string; message?: string } | null | undefined): string`
  - `formatChicago(iso: string): string` (vd `15/12 10:00`); `formatChicagoDate(iso: string): string` (vd `15/12/2026`); `toLocalInputValue(d: Date): string` (giá trị cho `<input type="datetime-local">` theo giờ máy).
  - `type TodayRow = { prospect: Prospect; follow: FollowUp; lastQuestion: string | null }`; `type TodaySections = { appointments: TodayRow[]; unclaimed: TodayRow[]; followUp: TodayRow[] }`; `buildToday(prospects: Prospect[], lastQuestions: Map<string, string>, now: Date, mineOnly: string | null): TodaySections`
  - `type ListFilters = { stage: Stage | null; owner: 'me' | 'none' | string | null; color: 'red' | 'yellow' | 'ok' | null; source: Source | null; q: string }`; `parseListFilters(sp: Record<string, string | string[] | undefined>): ListFilters`; `filterProspects(rows: Prospect[], f: ListFilters, now: Date, meId: string | null): Prospect[]`; `sortByUrgency(rows: Prospect[], now: Date): Prospect[]`

- [ ] **Step 1: Viết test (sẽ fail)**

```ts
// apps/crm/__tests__/lib/crm/errors.test.ts
import { dbErrorMessage } from '@/lib/crm/errors'

describe('dbErrorMessage', () => {
  it.each([
    [{ message: 'crm_signed_only_by_convert' }, 'Muốn chuyển sang Đã ký, dùng nút Chuyển thành client.'],
    [{ message: 'crm_use_convert' }, 'Muốn chuyển sang Đã ký, dùng nút Chuyển thành client.'],
    [{ message: 'crm_unsign_admin_only' }, 'Chỉ admin được đưa khách ra khỏi Đã ký.'],
    [{ message: 'prospect_lost' }, 'Khách đang ở Không tiếp tục — đổi bước trước khi chuyển.'],
    [{ message: 'not_found' }, 'Không tìm thấy khách.'],
    [{ message: 'crm_not_found' }, 'Không tìm thấy khách.'],
    [{ code: '42501', message: 'new row violates row-level security policy' }, 'Bạn không có quyền làm việc này.'],
    [{ message: 'not_allowed' }, 'Bạn không có quyền làm việc này.'],
    [{ code: '23514', message: 'violates check constraint' }, 'Thông tin chưa hợp lệ.'],
    [{ message: 'bad_input' }, 'Thông tin chưa hợp lệ.'],
    [{ message: 'fetch failed' }, 'Có lỗi, thử lại.'],
    [null, 'Có lỗi, thử lại.'],
  ])('%p → %s', (err, msg) => {
    expect(dbErrorMessage(err)).toBe(msg)
  })
})
```

```ts
// apps/crm/__tests__/lib/crm/format.test.ts
import { formatChicago, formatChicagoDate } from '@/lib/crm/format'

describe('format', () => {
  it('shows Chicago wall time, day first', () => {
    expect(formatChicago('2026-12-15T05:30:00Z')).toBe('14/12 23:30')
    expect(formatChicagoDate('2026-12-15T05:30:00Z')).toBe('14/12/2026')
  })
})
```

```ts
// apps/crm/__tests__/lib/crm/fixtures.ts
import type { Prospect } from '@/lib/crm/types'

export const NOW = new Date('2026-12-15T16:00:00Z')
export const ME = '11111111-1111-4111-8111-111111111111'
export const OTHER = '22222222-2222-4222-8222-222222222222'
export const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString()

let seq = 0
export function prospect(over: Partial<Prospect> = {}): Prospect {
  seq += 1
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    full_name: `Khách ${seq}`, phone: null, email: null, facebook_name: null, facebook_url: null,
    birth_year: null, city: null, state_region: null, residence: null, has_spouse: false, children_ages: [],
    source: null, source_detail: null, owner_id: ME, notes: null,
    stage: 'consulting', appointment_at: null, lost_reason: null, lost_note: null,
    last_contacted_at: daysAgo(1), last_inbound_at: null, stage_changed_at: daysAgo(10),
    converted_client_id: null, converted_eb3_case_id: null, created_at: daysAgo(30),
    ...over,
  }
}
```

Thêm `'<rootDir>/__tests__/**/fixtures.ts'` vào `testPathIgnorePatterns` không cần, vì `testMatch` chỉ bắt `*.test.ts`.

```ts
// apps/crm/__tests__/lib/crm/today.test.ts
import { buildToday } from '@/lib/crm/today'
import { ME, NOW, OTHER, daysAgo, prospect } from './fixtures'

describe('buildToday', () => {
  const apptToday = prospect({ stage: 'appointment', appointment_at: '2026-12-15T21:00:00Z', full_name: 'Hẹn' })
  const unclaimed = prospect({ stage: 'new', owner_id: null, created_at: daysAgo(2), full_name: 'Chưa nhận' })
  const red = prospect({ stage: 'hot', last_contacted_at: daysAgo(6), full_name: 'Đỏ 6' })
  const redOlder = prospect({ stage: 'consulting', last_contacted_at: daysAgo(12), full_name: 'Đỏ 12' })
  const yellow = prospect({ stage: 'consulting', last_contacted_at: daysAgo(5), full_name: 'Vàng' })
  const fine = prospect({ stage: 'consulting', last_contacted_at: daysAgo(1), full_name: 'Ổn' })
  const lost = prospect({ stage: 'lost', lost_reason: 'price', last_contacted_at: daysAgo(40) })
  const othersRed = prospect({ stage: 'hot', owner_id: OTHER, last_contacted_at: daysAgo(9), full_name: 'Đỏ của người khác' })
  const all = [fine, yellow, red, lost, unclaimed, apptToday, redOlder, othersRed]

  it('splits into appointments, unclaimed and follow-ups without repeating anyone', () => {
    const s = buildToday(all, new Map([[red.id, 'Con 14 tuổi?']]), NOW, null)
    expect(s.appointments.map((r) => r.prospect.full_name)).toEqual(['Hẹn'])
    expect(s.unclaimed.map((r) => r.prospect.full_name)).toEqual(['Chưa nhận'])
    expect(s.followUp.map((r) => r.prospect.full_name)).toEqual(['Đỏ 12', 'Đỏ của người khác', 'Đỏ 6', 'Vàng'])
    expect(s.followUp.find((r) => r.prospect.id === red.id)?.lastQuestion).toBe('Con 14 tuổi?')
  })

  it('"mine" keeps my prospects and unclaimed ones, drops other people’s', () => {
    const s = buildToday(all, new Map(), NOW, ME)
    expect(s.followUp.map((r) => r.prospect.full_name)).toEqual(['Đỏ 12', 'Đỏ 6', 'Vàng'])
    expect(s.unclaimed).toHaveLength(1)
  })

  it('is empty when everyone is fine or closed', () => {
    const s = buildToday([fine, lost], new Map(), NOW, null)
    expect(s).toEqual({ appointments: [], unclaimed: [], followUp: [] })
  })
})
```

```ts
// apps/crm/__tests__/lib/crm/list.test.ts
import { filterProspects, parseListFilters, sortByUrgency } from '@/lib/crm/list'
import { ME, NOW, OTHER, daysAgo, prospect } from './fixtures'

describe('parseListFilters', () => {
  it('keeps only known values', () => {
    expect(parseListFilters({ stage: 'hot', owner: 'me', color: 'red', source: 'tiktok', q: ' an ' }))
      .toEqual({ stage: 'hot', owner: 'me', color: 'red', source: 'tiktok', q: 'an' })
    expect(parseListFilters({ stage: 'x', owner: 'not-a-uuid', color: 'blue', source: ['a', 'b'] }))
      .toEqual({ stage: null, owner: null, color: null, source: null, q: '' })
  })
})

describe('filterProspects', () => {
  const an = prospect({ full_name: 'Nguyễn Văn An', phone: '(713) 555-0100', facebook_name: 'An Nguyen', stage: 'hot', last_contacted_at: daysAgo(5), source: 'tiktok' })
  const binh = prospect({ full_name: 'Trần Bình', owner_id: OTHER, stage: 'consulting', last_contacted_at: daysAgo(1) })
  const chi = prospect({ full_name: 'Lê Chi', owner_id: null, stage: 'new', created_at: daysAgo(0), last_contacted_at: null })
  const rows = [an, binh, chi]
  const none = { stage: null, owner: null, color: null, source: null, q: '' }

  it('searches name without accents, phone digits and Facebook name', () => {
    expect(filterProspects(rows, { ...none, q: 'nguyen van' }, NOW, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, q: '555 0100' }, NOW, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, q: 'binh' }, NOW, ME)).toEqual([binh])
  })
  it('filters by owner me / none / id', () => {
    expect(filterProspects(rows, { ...none, owner: 'me' }, NOW, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, owner: 'none' }, NOW, ME)).toEqual([chi])
    expect(filterProspects(rows, { ...none, owner: OTHER }, NOW, ME)).toEqual([binh])
  })
  it('filters by stage, colour and source', () => {
    expect(filterProspects(rows, { ...none, stage: 'hot' }, NOW, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, color: 'red' }, NOW, ME)).toEqual([an])
    expect(filterProspects(rows, { ...none, color: 'yellow' }, NOW, ME)).toEqual([chi])
    expect(filterProspects(rows, { ...none, source: 'tiktok' }, NOW, ME)).toEqual([an])
  })
})

describe('sortByUrgency', () => {
  it('puts red first (oldest first), then yellow, ok, and closed last', () => {
    const closed = prospect({ stage: 'signed', converted_client_id: 'c' })
    const ok = prospect({ stage: 'consulting', last_contacted_at: daysAgo(1) })
    const yellow = prospect({ stage: 'consulting', last_contacted_at: daysAgo(6) })
    const red4 = prospect({ stage: 'hot', last_contacted_at: daysAgo(4) })
    const red20 = prospect({ stage: 'consulting', last_contacted_at: daysAgo(20) })
    expect(sortByUrgency([closed, ok, yellow, red4, red20], NOW)).toEqual([red20, red4, yellow, ok, closed])
  })
})
```

Run: `cd apps/crm && npx jest __tests__/lib/crm/errors.test.ts __tests__/lib/crm/format.test.ts __tests__/lib/crm/today.test.ts __tests__/lib/crm/list.test.ts`
Expected: FAIL (module not found)

- [ ] **Step 2: errors.ts + format.ts**

```ts
// apps/crm/src/lib/crm/errors.ts
import { vi } from '@/i18n/vi'

// Raised by migration 038/039 (RAISE EXCEPTION '<key>'). Order matters: the
// specific keys before the generic SQLSTATE fallbacks.
const BY_MESSAGE: [string, string][] = [
  ['crm_signed_only_by_convert', vi.errors.useConvert],
  ['crm_use_convert', vi.errors.useConvert],
  ['crm_unsign_admin_only', vi.errors.unsignAdminOnly],
  ['prospect_lost', vi.errors.prospectLost],
  ['crm_not_found', vi.errors.notFound],
  ['not_found', vi.errors.notFound],
  ['not_allowed', vi.errors.forbidden],
  ['bad_input', vi.errors.invalid],
]

export function dbErrorMessage(error: { code?: string; message?: string } | null | undefined): string {
  if (!error) return vi.errors.generic
  const msg = error.message ?? ''
  for (const [key, text] of BY_MESSAGE) if (msg.includes(key)) return text
  if (error.code === '42501') return vi.errors.forbidden
  if (error.code === '23514' || error.code === '22023' || error.code === '23502') return vi.errors.invalid
  return vi.errors.generic
}
```

```ts
// apps/crm/src/lib/crm/format.ts
const TZ = 'America/Chicago'
const SHORT = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' })

/** "14/12 23:30" in Chicago time. */
export function formatChicago(iso: string): string {
  return SHORT.format(new Date(iso)).replace(',', '')
}

/** "14/12/2026" in Chicago time. */
export function formatChicagoDate(iso: string): string {
  return DATE.format(new Date(iso))
}

/** Value for <input type="datetime-local"> in the device's own time zone. */
export function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
```

- [ ] **Step 3: today.ts + list.ts**

```ts
// apps/crm/src/lib/crm/today.ts
import { followUpStatus, type FollowUp } from '@/lib/followup/status'
import type { Prospect } from './types'

export type TodayRow = { prospect: Prospect; follow: FollowUp; lastQuestion: string | null }
export type TodaySections = { appointments: TodayRow[]; unclaimed: TodayRow[]; followUp: TodayRow[] }

export function buildToday(prospects: Prospect[], lastQuestions: Map<string, string>, now: Date, mineOnly: string | null): TodaySections {
  const rows: TodayRow[] = prospects
    .filter((p) => p.stage !== 'signed' && p.stage !== 'lost')
    .filter((p) => mineOnly === null || p.owner_id === mineOnly || p.owner_id === null)
    .map((p) => ({ prospect: p, follow: followUpStatus(p, now), lastQuestion: lastQuestions.get(p.id) ?? null }))

  const appointments = rows
    .filter((r) => r.follow.reason === 'appointment_today')
    .sort((a, b) => (a.prospect.appointment_at ?? '').localeCompare(b.prospect.appointment_at ?? ''))
  const taken = new Set(appointments.map((r) => r.prospect.id))

  const unclaimed = rows
    .filter((r) => !taken.has(r.prospect.id) && r.prospect.owner_id === null)
    .sort((a, b) => a.prospect.created_at.localeCompare(b.prospect.created_at))
  for (const r of unclaimed) taken.add(r.prospect.id)

  const rank = { red: 0, yellow: 1 } as const
  const followUp = rows
    .filter((r) => !taken.has(r.prospect.id) && (r.follow.level === 'red' || r.follow.level === 'yellow'))
    .sort((a, b) => rank[a.follow.level as 'red' | 'yellow'] - rank[b.follow.level as 'red' | 'yellow'] || (b.follow.days ?? 0) - (a.follow.days ?? 0))

  return { appointments, unclaimed, followUp }
}
```

```ts
// apps/crm/src/lib/crm/list.ts
import { followUpStatus } from '@/lib/followup/status'
import { normalizePhone } from './phone'
import { isSource, isStage, type Source, type Stage } from './stages'
import type { Prospect } from './types'

export type ListFilters = {
  stage: Stage | null
  owner: 'me' | 'none' | string | null
  color: 'red' | 'yellow' | 'ok' | null
  source: Source | null
  q: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined)

export function parseListFilters(sp: Record<string, string | string[] | undefined>): ListFilters {
  const owner = one(sp.owner)
  const color = one(sp.color)
  return {
    stage: isStage(one(sp.stage)) ? (one(sp.stage) as Stage) : null,
    owner: owner === 'me' || owner === 'none' || (owner && UUID.test(owner)) ? owner : null,
    color: color === 'red' || color === 'yellow' || color === 'ok' ? color : null,
    source: isSource(one(sp.source)) ? (one(sp.source) as Source) : null,
    q: (one(sp.q) ?? '').trim(),
  }
}

/** Lowercase, no Vietnamese accents (đ → d), single spaces. */
function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function filterProspects(rows: Prospect[], f: ListFilters, now: Date, meId: string | null): Prospect[] {
  const q = fold(f.q)
  const qDigits = normalizePhone(f.q)
  return rows.filter((p) => {
    if (f.stage && p.stage !== f.stage) return false
    if (f.source && p.source !== f.source) return false
    if (f.owner === 'me' && p.owner_id !== meId) return false
    if (f.owner === 'none' && p.owner_id !== null) return false
    if (f.owner && f.owner !== 'me' && f.owner !== 'none' && p.owner_id !== f.owner) return false
    if (f.color && followUpStatus(p, now).level !== f.color) return false
    if (q) {
      const inName = fold(p.full_name).includes(q) || fold(p.facebook_name ?? '').includes(q)
      const inPhone = qDigits !== null && qDigits.length >= 4 && (normalizePhone(p.phone) ?? '').includes(qDigits)
      if (!inName && !inPhone) return false
    }
    return true
  })
}

const RANK = { red: 0, yellow: 1, ok: 2, none: 3 } as const

export function sortByUrgency(rows: Prospect[], now: Date): Prospect[] {
  return rows
    .map((p) => ({ p, f: followUpStatus(p, now) }))
    .sort((a, b) => RANK[a.f.level] - RANK[b.f.level] || (b.f.days ?? -1) - (a.f.days ?? -1))
    .map(({ p }) => p)
}
```

Run: `cd apps/crm && npx jest __tests__/lib`
Expected: PASS (toàn bộ)

- [ ] **Step 4: Commit**

```bash
git add apps/crm/src/lib/crm apps/crm/__tests__/lib/crm
git commit -m "feat(crm): today sections, list filters, dates and Vietnamese DB errors

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Lớp database + server actions

**Files:**
- Modify: `apps/crm/src/lib/crm/db.ts` (thay toàn bộ nội dung tạm của Task 2)
- Create: `apps/crm/src/actions/prospects.ts`, `apps/crm/src/actions/interactions.ts`, `apps/crm/src/actions/convert.ts`
- Test: `apps/crm/__tests__/lib/crm/db.test.ts`

**Interfaces:**
- Consumes: kiểu ở `types.ts`, `dbErrorMessage`, các hàm `parse*`, RPC của Plan 1.
- Produces:
  - `db.ts`: `getTeam`, `getMe` (giữ chữ ký Task 2, `TeamMember` import từ `types.ts`), `listProspects(client): Promise<Prospect[]>`, `getProspectDetail(client, id): Promise<{ prospect: Prospect; interactions: Interaction[]; events: StageEvent[] } | null>`, `lastQuestions(client, prospectIds: string[]): Promise<Map<string, string>>`, `findDuplicates(client, phone: string | null, facebookUrl: string | null, excludeId: string | null): Promise<{ id: string; full_name: string }[]>`, `insertProspect(client, input: ProspectInput): Promise<Result<{ id: string }>>`, `updateProspect(client, id, patch: Partial<ProspectInput>): Promise<Result<null>>`, `applyStageChange(client, id, change: StageChange): Promise<Result<null>>`, `logInteractionRpc(client, prospectId, input: InteractionInput, change: StageChange | null): Promise<Result<{ id: string }>>`, `convertRpc(client, prospectId, input: ConvertInput): Promise<Result<{ client_id: string; eb3_case_id: string; already: boolean }>>`.
  - Actions (tất cả `'use server'`, trả `Result`): `createProspect(form: FormData)`, `saveProspect(id: string, form: FormData)`, `checkDuplicates(phone: string, facebookUrl: string, excludeId: string | null)`, `claimProspect(id: string)`, `changeStage(id: string, form: FormData)`, `logInteraction(prospectId: string, form: FormData)`, `convertProspect(prospectId: string, form: FormData)`.

- [ ] **Step 1: Viết test (sẽ fail)**

Test dùng một Supabase giả tối giản, ghi lại các lệnh được gọi.

```ts
// apps/crm/__tests__/lib/crm/db.test.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import { applyStageChange, convertRpc, findDuplicates, lastQuestions, logInteractionRpc } from '@/lib/crm/db'

type Call = { op: string; args: unknown[] }

function fake(result: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const calls: Call[] = []
  const chain: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'neq', 'in', 'or', 'not', 'order', 'limit', 'update', 'insert', 'single', 'maybeSingle']) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ op, args })
      return chain
    }
  }
  chain.then = (resolve: (v: unknown) => void) => resolve({ data: result.data ?? null, error: result.error ?? null })
  const client = {
    from: (t: string) => {
      calls.push({ op: 'from', args: [t] })
      return chain
    },
    rpc: (fn: string, params: unknown) => {
      calls.push({ op: 'rpc', args: [fn, params] })
      return Promise.resolve({ data: result.data ?? null, error: result.error ?? null })
    },
  } as unknown as SupabaseClient
  return { client, calls }
}

const PID = '11111111-1111-4111-8111-111111111111'

describe('logInteractionRpc', () => {
  it('sends the interaction and the stage change to crm_log_interaction', async () => {
    const { client, calls } = fake({ data: 'new-id' })
    const r = await logInteractionRpc(client, PID,
      { occurred_at: '2026-12-15T16:00:00.000Z', duration_minutes: 10, channel: 'call', topics: ['cost'], customer_questions: 'Q', notes_to_remember: null },
      { stage: 'lost', lost_reason: 'price', lost_note: null })
    expect(r).toEqual({ ok: true, value: { id: 'new-id' } })
    expect(calls).toEqual([{ op: 'rpc', args: ['crm_log_interaction', {
      p_prospect_id: PID,
      p_interaction: { occurred_at: '2026-12-15T16:00:00.000Z', duration_minutes: 10, channel: 'call', topics: ['cost'], customer_questions: 'Q', notes_to_remember: null },
      p_stage: { stage: 'lost', lost_reason: 'price', lost_note: null },
    }] }])
  })
  it('turns a database refusal into Vietnamese', async () => {
    const { client } = fake({ error: { code: '23514', message: 'crm_use_convert' } })
    const r = await logInteractionRpc(client, PID, { occurred_at: 'x', duration_minutes: null, channel: 'call', topics: [], customer_questions: null, notes_to_remember: null }, null)
    expect(r).toEqual({ ok: false, error: 'Muốn chuyển sang Đã ký, dùng nút Chuyển thành client.' })
  })
})

describe('applyStageChange', () => {
  it('clears the lost fields when moving to another stage', async () => {
    const { client, calls } = fake({ data: [{ id: PID }] })
    await applyStageChange(client, PID, { stage: 'hot' })
    expect(calls.find((c) => c.op === 'update')?.args[0]).toEqual({ stage: 'hot', lost_reason: null, lost_note: null })
  })
  it('keeps the appointment time for appointment', async () => {
    const { client, calls } = fake({ data: [{ id: PID }] })
    await applyStageChange(client, PID, { stage: 'appointment', appointment_at: '2026-12-18T15:00:00.000Z' })
    expect(calls.find((c) => c.op === 'update')?.args[0]).toEqual({ stage: 'appointment', appointment_at: '2026-12-18T15:00:00.000Z', lost_reason: null, lost_note: null })
  })
  it('reports a hidden or missing row as not found', async () => {
    const { client } = fake({ data: [] })
    expect(await applyStageChange(client, PID, { stage: 'hot' })).toEqual({ ok: false, error: 'Không tìm thấy khách.' })
  })
})

describe('convertRpc', () => {
  it('passes the form to crm_convert_prospect and returns its ids', async () => {
    const { client, calls } = fake({ data: { client_id: 'c', eb3_case_id: 'e', already: false } })
    const r = await convertRpc(client, PID, { first_name: 'An', last_name: 'Nguyen', dob: '1985-03-02', path: 'vn_consular' })
    expect(r).toEqual({ ok: true, value: { client_id: 'c', eb3_case_id: 'e', already: false } })
    expect(calls[0]).toEqual({ op: 'rpc', args: ['crm_convert_prospect', { p_prospect_id: PID, p_first_name: 'An', p_last_name: 'Nguyen', p_dob: '1985-03-02', p_path: 'vn_consular' }] })
  })
})

describe('findDuplicates', () => {
  it('asks nothing when there is no phone or link to compare', async () => {
    const { client, calls } = fake({ data: [] })
    expect(await findDuplicates(client, '  ', null, null)).toEqual([])
    expect(calls).toEqual([])
  })
  it('matches on normalised phone and exact Facebook link', async () => {
    const { client, calls } = fake({ data: [{ id: 'x', full_name: 'An' }] })
    expect(await findDuplicates(client, '(713) 555-0100', 'https://facebook.com/an', PID)).toEqual([{ id: 'x', full_name: 'An' }])
    expect(calls.find((c) => c.op === 'or')?.args[0]).toBe('phone_normalized.eq.7135550100,facebook_url.eq."https://facebook.com/an"')
    expect(calls.find((c) => c.op === 'neq')?.args).toEqual(['id', PID])
  })
})

describe('lastQuestions', () => {
  it('keeps the newest question per prospect', async () => {
    const { client } = fake({ data: [
      { prospect_id: 'a', customer_questions: 'mới' },
      { prospect_id: 'a', customer_questions: 'cũ' },
      { prospect_id: 'b', customer_questions: 'b1' },
    ] })
    expect(await lastQuestions(client, ['a', 'b'])).toEqual(new Map([['a', 'mới'], ['b', 'b1']]))
  })
  it('does not query for an empty list', async () => {
    const { client, calls } = fake({ data: [] })
    expect(await lastQuestions(client, [])).toEqual(new Map())
    expect(calls).toEqual([])
  })
})
```

Run: `cd apps/crm && npx jest __tests__/lib/crm/db.test.ts`
Expected: FAIL (các hàm chưa có)

- [ ] **Step 2: db.ts**

```ts
// apps/crm/src/lib/crm/db.ts
// The only file that talks to Supabase. Every function takes the client, so
// pages and actions decide which one (server, per request) is used.
import type { SupabaseClient } from '@supabase/supabase-js'
import { dbErrorMessage } from './errors'
import { normalizePhone } from './phone'
import type { ConvertInput, Interaction, InteractionInput, Prospect, ProspectInput, Result, StageChange, StageEvent, TeamMember } from './types'
import { vi } from '@/i18n/vi'

export type { TeamMember }

const PROSPECT_COLUMNS =
  'id, full_name, phone, email, facebook_name, facebook_url, birth_year, city, state_region, residence, has_spouse, children_ages, source, source_detail, stage, appointment_at, lost_reason, lost_note, owner_id, notes, last_contacted_at, last_inbound_at, stage_changed_at, converted_client_id, converted_eb3_case_id, created_at'

export async function getTeam(client: SupabaseClient): Promise<TeamMember[]> {
  const { data, error } = await client.rpc('crm_team')
  if (error) throw error
  return (data ?? []) as TeamMember[]
}

export async function getMe(client: SupabaseClient): Promise<TeamMember | null> {
  const { data } = await client.auth.getClaims()
  const id = data?.claims?.sub
  if (!id) return null
  return (await getTeam(client)).find((m) => m.id === id) ?? null
}

/** All prospects, newest first. A team of two stays well under the cap. */
export async function listProspects(client: SupabaseClient): Promise<Prospect[]> {
  const { data, error } = await client.from('crm_prospects').select(PROSPECT_COLUMNS).order('created_at', { ascending: false }).limit(2000)
  if (error) throw error
  return (data ?? []) as Prospect[]
}

export async function getProspectDetail(client: SupabaseClient, id: string) {
  const [p, i, e] = await Promise.all([
    client.from('crm_prospects').select(PROSPECT_COLUMNS).eq('id', id).maybeSingle(),
    client.from('crm_interactions').select('id, prospect_id, occurred_at, duration_minutes, channel, topics, customer_questions, notes_to_remember, author_id, created_at').eq('prospect_id', id).order('occurred_at', { ascending: false }),
    client.from('crm_stage_events').select('id, prospect_id, from_stage, to_stage, author_id, created_at').eq('prospect_id', id).order('created_at', { ascending: false }),
  ])
  if (p.error) throw p.error
  if (i.error) throw i.error
  if (e.error) throw e.error
  if (!p.data) return null
  return { prospect: p.data as Prospect, interactions: (i.data ?? []) as Interaction[], events: (e.data ?? []) as StageEvent[] }
}

export async function lastQuestions(client: SupabaseClient, prospectIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (prospectIds.length === 0) return out
  const { data, error } = await client
    .from('crm_interactions')
    .select('prospect_id, customer_questions')
    .in('prospect_id', prospectIds)
    .not('customer_questions', 'is', null)
    .order('occurred_at', { ascending: false })
    .limit(2000)
  if (error) throw error
  for (const row of (data ?? []) as { prospect_id: string; customer_questions: string }[]) {
    if (!out.has(row.prospect_id)) out.set(row.prospect_id, row.customer_questions)
  }
  return out
}

export async function findDuplicates(client: SupabaseClient, phone: string | null, facebookUrl: string | null, excludeId: string | null) {
  const digits = normalizePhone(phone)
  const url = facebookUrl?.trim() || null
  const ors = [digits && `phone_normalized.eq.${digits}`, url && `facebook_url.eq."${url.replace(/"/g, '')}"`].filter(Boolean)
  if (ors.length === 0) return []
  let q = client.from('crm_prospects').select('id, full_name').or(ors.join(','))
  if (excludeId) q = q.neq('id', excludeId)
  const { data, error } = await q.limit(5)
  if (error) throw error
  return (data ?? []) as { id: string; full_name: string }[]
}

export async function insertProspect(client: SupabaseClient, input: ProspectInput): Promise<Result<{ id: string }>> {
  const { data, error } = await client.from('crm_prospects').insert(input).select('id').single()
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: { id: (data as { id: string }).id } }
}

export async function updateProspect(client: SupabaseClient, id: string, patch: Partial<ProspectInput>): Promise<Result<null>> {
  const { data, error } = await client.from('crm_prospects').update(patch).eq('id', id).select('id')
  if (error) return { ok: false, error: dbErrorMessage(error) }
  if (!data || (data as unknown[]).length === 0) return { ok: false, error: vi.errors.notFound }
  return { ok: true, value: null }
}

export async function applyStageChange(client: SupabaseClient, id: string, change: StageChange): Promise<Result<null>> {
  const patch: Record<string, unknown> = { stage: change.stage, lost_reason: null, lost_note: null }
  if (change.stage === 'appointment') patch.appointment_at = change.appointment_at
  if (change.stage === 'lost') {
    patch.lost_reason = change.lost_reason
    patch.lost_note = change.lost_note
  }
  const { data, error } = await client.from('crm_prospects').update(patch).eq('id', id).select('id')
  if (error) return { ok: false, error: dbErrorMessage(error) }
  if (!data || (data as unknown[]).length === 0) return { ok: false, error: vi.errors.notFound }
  return { ok: true, value: null }
}

export async function logInteractionRpc(client: SupabaseClient, prospectId: string, input: InteractionInput, change: StageChange | null): Promise<Result<{ id: string }>> {
  const { data, error } = await client.rpc('crm_log_interaction', { p_prospect_id: prospectId, p_interaction: input, p_stage: change })
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: { id: data as string } }
}

export async function convertRpc(client: SupabaseClient, prospectId: string, input: ConvertInput): Promise<Result<{ client_id: string; eb3_case_id: string; already: boolean }>> {
  const { data, error } = await client.rpc('crm_convert_prospect', {
    p_prospect_id: prospectId, p_first_name: input.first_name, p_last_name: input.last_name, p_dob: input.dob, p_path: input.path,
  })
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: data as { client_id: string; eb3_case_id: string; already: boolean } }
}
```

Run: `cd apps/crm && npx jest __tests__/lib/crm/db.test.ts`
Expected: PASS

- [ ] **Step 3: Server actions**

```ts
// apps/crm/src/actions/prospects.ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { applyStageChange, findDuplicates, getMe, insertProspect, updateProspect } from '@/lib/crm/db'
import { parseProspectInput, parseStageChange } from '@/lib/crm/validate'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const UNKNOWN = { ok: false, error: vi.errors.notFound } as const

function refresh(id?: string) {
  revalidatePath('/today')
  revalidatePath('/prospects')
  if (id) revalidatePath(`/prospects/${id}`)
}

export async function createProspect(form: FormData): Promise<Result<{ id: string }>> {
  const parsed = parseProspectInput(Object.fromEntries(form))
  if (!parsed.ok) return parsed
  const result = await insertProspect(await createClient(), parsed.value)
  if (result.ok) refresh()
  return result
}

export async function saveProspect(id: string, form: FormData): Promise<Result<null>> {
  if (!UUID.test(id)) return UNKNOWN
  const parsed = parseProspectInput(Object.fromEntries(form))
  if (!parsed.ok) return parsed
  const result = await updateProspect(await createClient(), id, parsed.value)
  if (result.ok) refresh(id)
  return result
}

export async function checkDuplicates(phone: string, facebookUrl: string, excludeId: string | null): Promise<{ id: string; full_name: string }[]> {
  if (excludeId !== null && !UUID.test(excludeId)) return []
  return findDuplicates(await createClient(), phone.slice(0, 40), facebookUrl.slice(0, 500), excludeId)
}

export async function claimProspect(id: string): Promise<Result<null>> {
  if (!UUID.test(id)) return UNKNOWN
  const client = await createClient()
  const me = await getMe(client)
  if (!me) return { ok: false, error: vi.errors.forbidden }
  const result = await updateProspect(client, id, { owner_id: me.id })
  if (result.ok) refresh(id)
  return result
}

export async function setOwner(id: string, ownerId: string | null): Promise<Result<null>> {
  if (!UUID.test(id) || (ownerId !== null && !UUID.test(ownerId))) return UNKNOWN
  const result = await updateProspect(await createClient(), id, { owner_id: ownerId })
  if (result.ok) refresh(id)
  return result
}

export async function changeStage(id: string, form: FormData): Promise<Result<null>> {
  if (!UUID.test(id)) return UNKNOWN
  const parsed = parseStageChange(Object.fromEntries(form))
  if (!parsed.ok) return parsed
  if (parsed.value === null) return { ok: true, value: null }
  const result = await applyStageChange(await createClient(), id, parsed.value)
  if (result.ok) refresh(id)
  return result
}
```

```ts
// apps/crm/src/actions/interactions.ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { logInteractionRpc } from '@/lib/crm/db'
import { parseInteractionInput, parseStageChange } from '@/lib/crm/validate'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function logInteraction(prospectId: string, form: FormData): Promise<Result<{ id: string }>> {
  if (!UUID.test(prospectId)) return { ok: false, error: vi.errors.notFound }
  const raw = { ...Object.fromEntries(form), topics: form.getAll('topics') }
  const interaction = parseInteractionInput(raw, new Date())
  const stage = parseStageChange(raw)
  if (!interaction.ok || !stage.ok) {
    return {
      ok: false,
      error: !stage.ok && !stage.fieldErrors ? stage.error : vi.errors.invalid,
      fieldErrors: { ...(interaction.ok ? {} : interaction.fieldErrors), ...(stage.ok ? {} : stage.fieldErrors) },
    }
  }
  const result = await logInteractionRpc(await createClient(), prospectId, interaction.value, stage.value)
  if (result.ok) {
    revalidatePath('/today')
    revalidatePath('/prospects')
    revalidatePath(`/prospects/${prospectId}`)
  }
  return result
}
```

```ts
// apps/crm/src/actions/convert.ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { convertRpc } from '@/lib/crm/db'
import { parseConvertInput } from '@/lib/crm/validate'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function convertProspect(prospectId: string, form: FormData): Promise<Result<{ client_id: string; eb3_case_id: string; already: boolean }>> {
  if (!UUID.test(prospectId)) return { ok: false, error: vi.errors.notFound }
  const parsed = parseConvertInput(Object.fromEntries(form), new Date())
  if (!parsed.ok) return parsed
  const result = await convertRpc(await createClient(), prospectId, parsed.value)
  if (result.ok) {
    revalidatePath('/today')
    revalidatePath('/prospects')
    revalidatePath(`/prospects/${prospectId}`)
  }
  return result
}
```

Lưu ý: `saveProspect` gửi đủ mọi cột nhập tay, kể cả `owner_id` từ form, nên form sửa phải có ô người phụ trách (Task 8).

- [ ] **Step 4: Typecheck, lint, test, commit**

Run: `cd apps/crm && npx tsc --noEmit`
Expected: không lỗi
Run: `npx eslint src`
Expected: 0 lỗi
Run: `npx jest`
Expected: PASS

```bash
git add apps/crm/src/lib/crm/db.ts apps/crm/src/actions apps/crm/__tests__/lib/crm/db.test.ts
git commit -m "feat(crm): database layer and server actions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Trang Hôm nay + Danh sách

**Files:**
- Create: `apps/crm/src/components/followup/FollowUpBadge.tsx`, `apps/crm/src/components/prospects/ProspectCard.tsx`, `ProspectTable.tsx`, `ProspectFilters.tsx`, `apps/crm/src/app/(crm)/today/page.tsx`, `apps/crm/src/app/(crm)/prospects/page.tsx`

**Interfaces:**
- Consumes: `listProspects`, `lastQuestions`, `getTeam`, `getMe` (Task 6); `buildToday` (Task 5); `filterProspects`, `parseListFilters`, `sortByUrgency` (Task 5); `followUpStatus` (Task 3); `telHref` (Task 4); `formatChicago` (Task 5).
- Produces: `<FollowUpBadge follow={FollowUp} />`, `<ProspectCard prospect follow lastQuestion ownerName />`.

- [ ] **Step 1: FollowUpBadge + ProspectCard**

```tsx
// apps/crm/src/components/followup/FollowUpBadge.tsx
import type { FollowUp } from '@/lib/followup/status'
import { vi } from '@/i18n/vi'

const STYLE = {
  red: 'bg-red-50 text-red-700 ring-red-200',
  yellow: 'bg-amber-50 text-amber-800 ring-amber-200',
  ok: 'bg-neutral-50 text-neutral-600 ring-neutral-200',
} as const
const DOT = { red: 'bg-red-500', yellow: 'bg-amber-400', ok: 'bg-neutral-300' } as const

export function FollowUpBadge({ follow }: { follow: FollowUp }) {
  if (follow.level === 'none') return null
  const label = follow.reason === 'appointment_today' ? 'Hẹn hôm nay' : follow.reason === 'appointment_overdue' ? 'Trễ hẹn' : `${follow.days} ngày`
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${STYLE[follow.level]}`}>
      <span className={`size-2 rounded-full ${DOT[follow.level]}`} aria-hidden />
      {vi.follow[follow.level]} · {label}
    </span>
  )
}
```

```tsx
// apps/crm/src/components/prospects/ProspectCard.tsx
import Link from 'next/link'
import { Phone } from 'lucide-react'
import { FollowUpBadge } from '@/components/followup/FollowUpBadge'
import type { FollowUp } from '@/lib/followup/status'
import type { Prospect } from '@/lib/crm/types'
import { telHref } from '@/lib/crm/phone'
import { formatChicago } from '@/lib/crm/format'
import { vi } from '@/i18n/vi'

export function ProspectCard({ prospect: p, follow, lastQuestion, ownerName }: { prospect: Prospect; follow: FollowUp; lastQuestion: string | null; ownerName: string | null }) {
  return (
    <li className="flex items-stretch gap-2 rounded-xl border bg-white">
      <Link href={`/prospects/${p.id}`} className="flex min-w-0 flex-1 flex-col gap-1 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-medium">{p.full_name}</span>
          <FollowUpBadge follow={follow} />
        </div>
        <div className="text-xs text-neutral-500">
          {vi.stage[p.stage]}
          {p.stage === 'appointment' && p.appointment_at ? ` · ${formatChicago(p.appointment_at)}` : ''}
          {' · '}
          {p.last_contacted_at === null ? vi.today.neverContacted : vi.today.daysSince(follow.days ?? 0)}
          {ownerName ? ` · ${ownerName}` : ''}
        </div>
        {lastQuestion && <p className="line-clamp-2 text-sm text-neutral-700">“{lastQuestion}”</p>}
      </Link>
      {p.phone && (
        <a href={telHref(p.phone)} aria-label={`${vi.detail.call} ${p.full_name}`} className="flex w-14 items-center justify-center border-l text-teal-700">
          <Phone className="size-5" />
        </a>
      )}
    </li>
  )
}
```

- [ ] **Step 2: Trang Hôm nay**

```tsx
// apps/crm/src/app/(crm)/today/page.tsx
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getMe, getTeam, lastQuestions, listProspects } from '@/lib/crm/db'
import { buildToday, type TodayRow } from '@/lib/crm/today'
import { ProspectCard } from '@/components/prospects/ProspectCard'
import { vi } from '@/i18n/vi'

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const { scope } = await searchParams
  const client = await createClient()
  const [prospects, team, me] = await Promise.all([listProspects(client), getTeam(client), getMe(client)])
  const open = prospects.filter((p) => p.stage !== 'signed' && p.stage !== 'lost')
  const questions = await lastQuestions(client, open.map((p) => p.id))
  const mineOnly = scope === 'all' ? null : (me?.id ?? null)
  const s = buildToday(prospects, questions, new Date(), mineOnly)
  const names = new Map(team.map((m) => [m.id, m.full_name]))

  const section = (title: string, rows: TodayRow[]) =>
    rows.length > 0 && (
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-neutral-600">{title} ({rows.length})</h2>
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <ProspectCard key={r.prospect.id} prospect={r.prospect} follow={r.follow} lastQuestion={r.lastQuestion} ownerName={r.prospect.owner_id ? (names.get(r.prospect.owner_id) ?? null) : null} />
          ))}
        </ul>
      </section>
    )

  const empty = s.appointments.length + s.unclaimed.length + s.followUp.length === 0
  const tab = (key: 'mine' | 'all', label: string) => (
    <Link
      href={key === 'all' ? '/today?scope=all' : '/today'}
      className={`rounded-full px-4 py-2 text-sm ${(key === 'all') === (scope === 'all') ? 'bg-teal-600 text-white' : 'bg-white ring-1 ring-neutral-200'}`}
    >
      {label}
    </Link>
  )

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{vi.today.title}</h1>
        <div className="flex gap-2">{tab('mine', vi.today.mine)}{tab('all', vi.today.all)}</div>
      </div>
      {empty ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-white p-8 text-center">
          <p>{vi.today.empty}</p>
          <Link href="/prospects/new" className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white">{vi.nav.add}</Link>
        </div>
      ) : (
        <>
          {section(vi.today.appointments, s.appointments)}
          {section(vi.today.unclaimed, s.unclaimed)}
          {section(vi.today.followUp, s.followUp)}
        </>
      )}
    </div>
  )
}
```

- [ ] **Step 3: Bộ lọc + bảng + trang Danh sách**

```tsx
// apps/crm/src/components/prospects/ProspectFilters.tsx
'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'
import { SOURCES, STAGES } from '@/lib/crm/stages'
import type { TeamMember } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const selectCls = 'min-h-11 rounded-md border bg-white px-2 text-sm'

export function ProspectFilters({ team }: { team: TeamMember[] }) {
  const router = useRouter()
  const sp = useSearchParams()
  const [, startTransition] = useTransition()

  function set(key: string, value: string) {
    const next = new URLSearchParams(sp.toString())
    if (value) next.set(key, value)
    else next.delete(key)
    startTransition(() => router.replace(`/prospects${next.size ? `?${next}` : ''}`))
  }

  return (
    <div className="flex flex-col gap-2 md:flex-row md:flex-wrap">
      <input
        type="search"
        defaultValue={sp.get('q') ?? ''}
        placeholder={vi.list.search}
        onChange={(e) => set('q', e.target.value)}
        className="min-h-11 flex-1 rounded-md border bg-white px-3 text-sm"
      />
      <div className="grid grid-cols-2 gap-2 md:flex">
        <select aria-label={vi.list.stageCol} className={selectCls} value={sp.get('stage') ?? ''} onChange={(e) => set('stage', e.target.value)}>
          <option value="">{vi.list.allStages}</option>
          {STAGES.map((s) => <option key={s} value={s}>{vi.stage[s]}</option>)}
        </select>
        <select aria-label={vi.list.owner} className={selectCls} value={sp.get('owner') ?? ''} onChange={(e) => set('owner', e.target.value)}>
          <option value="">{vi.list.allOwners}</option>
          <option value="me">{vi.list.me}</option>
          <option value="none">{vi.list.noOwner}</option>
          {team.map((m) => <option key={m.id} value={m.id}>{m.full_name ?? m.id.slice(0, 8)}</option>)}
        </select>
        <select aria-label="Màu" className={selectCls} value={sp.get('color') ?? ''} onChange={(e) => set('color', e.target.value)}>
          <option value="">{vi.list.allColors}</option>
          <option value="red">{vi.follow.red}</option>
          <option value="yellow">{vi.follow.yellow}</option>
          <option value="ok">{vi.follow.ok}</option>
        </select>
        <select aria-label={vi.form.source} className={selectCls} value={sp.get('source') ?? ''} onChange={(e) => set('source', e.target.value)}>
          <option value="">{vi.list.allSources}</option>
          {SOURCES.map((s) => <option key={s} value={s}>{vi.source[s]}</option>)}
        </select>
      </div>
    </div>
  )
}
```

Ô tìm kiếm gửi `q` lên URL. Đây là chữ sale gõ (có thể là số điện thoại) nằm trên URL của chính app, không gửi ra ngoài; header `Referrer-Policy: same-origin` giữ nó không lọt sang site khác.

```tsx
// apps/crm/src/components/prospects/ProspectTable.tsx
import Link from 'next/link'
import { FollowUpBadge } from '@/components/followup/FollowUpBadge'
import { followUpStatus } from '@/lib/followup/status'
import type { Prospect } from '@/lib/crm/types'
import { formatChicagoDate } from '@/lib/crm/format'
import { vi } from '@/i18n/vi'

export function ProspectTable({ rows, names, now }: { rows: Prospect[]; names: Map<string, string | null>; now: Date }) {
  return (
    <table className="hidden w-full overflow-hidden rounded-xl border bg-white text-sm md:table">
      <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
        <tr>
          <th className="p-3">{vi.list.name}</th>
          <th className="p-3">{vi.list.stageCol}</th>
          <th className="p-3">{vi.list.lastContact}</th>
          <th className="p-3">{vi.list.owner}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.id} className="border-t hover:bg-neutral-50">
            <td className="p-3"><Link href={`/prospects/${p.id}`} className="font-medium hover:underline">{p.full_name}</Link></td>
            <td className="p-3">{vi.stage[p.stage]}</td>
            <td className="p-3">
              <div className="flex items-center gap-2">
                <FollowUpBadge follow={followUpStatus(p, now)} />
                <span className="text-neutral-500">{p.last_contacted_at ? formatChicagoDate(p.last_contacted_at) : '—'}</span>
              </div>
            </td>
            <td className="p-3">{p.owner_id ? (names.get(p.owner_id) ?? '—') : vi.list.noOwner}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
```

```tsx
// apps/crm/src/app/(crm)/prospects/page.tsx
import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getMe, getTeam, listProspects } from '@/lib/crm/db'
import { filterProspects, parseListFilters, sortByUrgency } from '@/lib/crm/list'
import { followUpStatus } from '@/lib/followup/status'
import { ProspectCard } from '@/components/prospects/ProspectCard'
import { ProspectFilters } from '@/components/prospects/ProspectFilters'
import { ProspectTable } from '@/components/prospects/ProspectTable'
import { vi } from '@/i18n/vi'

export default async function ProspectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseListFilters(await searchParams)
  const client = await createClient()
  const [all, team, me] = await Promise.all([listProspects(client), getTeam(client), getMe(client)])
  const now = new Date()
  const rows = sortByUrgency(filterProspects(all, filters, now, me?.id ?? null), now)
  const names = new Map(team.map((m) => [m.id, m.full_name]))

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{vi.list.title} ({rows.length})</h1>
      <Suspense>
        <ProspectFilters team={team} />
      </Suspense>
      {rows.length === 0 ? (
        <p className="rounded-xl border bg-white p-6 text-center text-neutral-500">{vi.list.empty}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2 md:hidden">
            {rows.map((p) => (
              <ProspectCard key={p.id} prospect={p} follow={followUpStatus(p, now)} lastQuestion={null} ownerName={p.owner_id ? (names.get(p.owner_id) ?? null) : null} />
            ))}
          </ul>
          <ProspectTable rows={rows} names={names} now={now} />
        </>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Typecheck, lint, build, commit**

Run: `cd apps/crm && npx tsc --noEmit`
Expected: không lỗi
Run: `npx eslint src`
Expected: 0 lỗi
Run: `cd "/Users/anhnguyen/Obsidian/Business planning" && pnpm --filter crm build`
Expected: build thành công

```bash
git add apps/crm/src/components apps/crm/src/app/\(crm\)/today apps/crm/src/app/\(crm\)/prospects/page.tsx
git commit -m "feat(crm): today page and prospect list with filters

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Thêm khách + form sửa (có cảnh báo trùng)

**Files:**
- Create: `apps/crm/src/components/prospects/ProspectForm.tsx`, `apps/crm/src/app/(crm)/prospects/new/page.tsx`

**Interfaces:**
- Consumes: `createProspect`, `saveProspect`, `checkDuplicates` (Task 6); `getTeam`, `getMe`.
- Produces: `<ProspectForm mode="new" | "edit" team={TeamMember[]} meId={string|null} initial?={Prospect} onDone?={() => void} />`. Mode `new` chuyển sang trang chi tiết sau khi lưu; mode `edit` gọi `onDone`.

- [ ] **Step 1: ProspectForm**

```tsx
// apps/crm/src/components/prospects/ProspectForm.tsx
'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { checkDuplicates, createProspect, saveProspect } from '@/actions/prospects'
import { Button } from '@/components/ui/button'
import { RESIDENCES, SOURCES } from '@/lib/crm/stages'
import type { Prospect, TeamMember } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const field = 'min-h-11 w-full rounded-md border bg-white px-3 text-base'

function Field({ label, name, error, children }: { label: string; name: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium" htmlFor={name}>
      {label}
      {children}
      {error && <span className="text-xs font-normal text-red-600">{error}</span>}
    </label>
  )
}

export function ProspectForm({ mode, team, meId, initial, onDone }: { mode: 'new' | 'edit'; team: TeamMember[]; meId: string | null; initial?: Prospect; onDone?: () => void }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [dupes, setDupes] = useState<{ id: string; full_name: string }[]>([])
  const [dupesConfirmed, setDupesConfirmed] = useState(false)

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    startTransition(async () => {
      setError('')
      setFieldErrors({})
      if (!dupesConfirmed) {
        const found = await checkDuplicates(String(form.get('phone') ?? ''), String(form.get('facebook_url') ?? ''), initial?.id ?? null)
        if (found.length > 0) {
          setDupes(found)
          return
        }
      }
      const result = mode === 'new' ? await createProspect(form) : await saveProspect(initial!.id, form)
      if (!result.ok) {
        setError(result.error)
        setFieldErrors(result.fieldErrors ?? {})
        return
      }
      if (mode === 'new' && result.value && 'id' in result.value) router.push(`/prospects/${result.value.id}`)
      else onDone?.()
    })
  }

  const v = initial
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field label={`${vi.form.fullName} *`} name="full_name" error={fieldErrors.full_name}>
        <input id="full_name" name="full_name" required maxLength={200} defaultValue={v?.full_name} className={field} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={vi.form.phone} name="phone" error={fieldErrors.phone}>
          <input id="phone" name="phone" type="tel" inputMode="tel" maxLength={40} defaultValue={v?.phone ?? ''} onChange={() => setDupesConfirmed(false)} className={field} />
        </Field>
        <Field label={vi.form.email} name="email" error={fieldErrors.email}>
          <input id="email" name="email" type="email" maxLength={200} defaultValue={v?.email ?? ''} className={field} />
        </Field>
        <Field label={vi.form.facebookName} name="facebook_name" error={fieldErrors.facebook_name}>
          <input id="facebook_name" name="facebook_name" maxLength={200} defaultValue={v?.facebook_name ?? ''} className={field} />
        </Field>
        <Field label={vi.form.facebookUrl} name="facebook_url" error={fieldErrors.facebook_url}>
          <input id="facebook_url" name="facebook_url" type="url" maxLength={500} defaultValue={v?.facebook_url ?? ''} onChange={() => setDupesConfirmed(false)} className={field} />
        </Field>
        <Field label={vi.form.source} name="source" error={fieldErrors.source}>
          <select id="source" name="source" defaultValue={v?.source ?? ''} className={field}>
            <option value="">{vi.form.none}</option>
            {SOURCES.map((s) => <option key={s} value={s}>{vi.source[s]}</option>)}
          </select>
        </Field>
        <Field label={vi.form.sourceDetail} name="source_detail" error={fieldErrors.source_detail}>
          <input id="source_detail" name="source_detail" maxLength={200} defaultValue={v?.source_detail ?? ''} className={field} />
        </Field>
        <Field label={vi.form.owner} name="owner_id" error={fieldErrors.owner_id}>
          <select id="owner_id" name="owner_id" defaultValue={v ? (v.owner_id ?? '') : (meId ?? '')} className={field}>
            <option value="">{vi.detail.unclaimed}</option>
            {team.map((m) => <option key={m.id} value={m.id}>{m.full_name ?? m.id.slice(0, 8)}</option>)}
          </select>
        </Field>
        <Field label={vi.form.birthYear} name="birth_year" error={fieldErrors.birth_year}>
          <input id="birth_year" name="birth_year" inputMode="numeric" maxLength={4} defaultValue={v?.birth_year ?? ''} className={field} />
        </Field>
        <Field label={vi.form.city} name="city" error={fieldErrors.city}>
          <input id="city" name="city" maxLength={100} defaultValue={v?.city ?? ''} className={field} />
        </Field>
        <Field label={vi.form.stateRegion} name="state_region" error={fieldErrors.state_region}>
          <input id="state_region" name="state_region" maxLength={100} defaultValue={v?.state_region ?? ''} className={field} />
        </Field>
        <Field label={vi.form.residence} name="residence" error={fieldErrors.residence}>
          <select id="residence" name="residence" defaultValue={v?.residence ?? ''} className={field}>
            <option value="">{vi.form.none}</option>
            {RESIDENCES.map((r) => <option key={r} value={r}>{vi.residence[r]}</option>)}
          </select>
        </Field>
        <Field label={vi.form.childrenAges} name="children_ages" error={fieldErrors.children_ages}>
          <input id="children_ages" name="children_ages" inputMode="numeric" placeholder="14, 22" defaultValue={v?.children_ages.join(', ') ?? ''} className={field} />
        </Field>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input type="checkbox" name="has_spouse" defaultChecked={v?.has_spouse ?? false} className="size-5" />
        {vi.form.hasSpouse}
      </label>
      <Field label={vi.form.notes} name="notes" error={fieldErrors.notes}>
        <textarea id="notes" name="notes" rows={4} maxLength={10000} defaultValue={v?.notes ?? ''} className="w-full rounded-md border bg-white p-3 text-base" />
      </Field>

      {dupes.length > 0 && !dupesConfirmed && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">{vi.form.duplicate}</p>
          <ul className="my-2 list-disc pl-5">
            {dupes.map((d) => <li key={d.id}><Link href={`/prospects/${d.id}`} className="underline">{d.full_name}</Link></li>)}
          </ul>
          <button type="button" className="min-h-11 underline" onClick={() => setDupesConfirmed(true)}>{vi.form.duplicateConfirm}</button>
        </div>
      )}
      {error && <p className="text-sm font-medium text-red-600">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="min-h-11 flex-1">{pending ? vi.form.saving : vi.form.save}</Button>
        {mode === 'edit' && <Button type="button" variant="outline" className="min-h-11" onClick={onDone}>{vi.form.cancel}</Button>}
      </div>
    </form>
  )
}
```

Nếu `Button` chép từ internal_app không có `variant="outline"`, dùng tên variant mà file đó định nghĩa cho nút viền.

Sau khi bấm "Vẫn lưu khách mới", `dupesConfirmed = true` nên lần bấm Lưu kế tiếp bỏ qua bước dò trùng.

- [ ] **Step 2: Trang Thêm khách**

```tsx
// apps/crm/src/app/(crm)/prospects/new/page.tsx
import { createClient } from '@/lib/supabase/server'
import { getMe, getTeam } from '@/lib/crm/db'
import { ProspectForm } from '@/components/prospects/ProspectForm'
import { vi } from '@/i18n/vi'

export default async function NewProspectPage() {
  const client = await createClient()
  const [team, me] = await Promise.all([getTeam(client), getMe(client)])
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{vi.form.newTitle}</h1>
      <ProspectForm mode="new" team={team} meId={me?.id ?? null} />
    </div>
  )
}
```

- [ ] **Step 3: Typecheck, lint, commit**

Run: `cd apps/crm && npx tsc --noEmit`
Expected: không lỗi
Run: `npx eslint src`
Expected: 0 lỗi

```bash
git add apps/crm/src/components/prospects/ProspectForm.tsx "apps/crm/src/app/(crm)/prospects/new"
git commit -m "feat(crm): add-prospect form with duplicate warning

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Trang chi tiết + Ghi lần nói chuyện + đổi bước

**Files:**
- Create: `apps/crm/src/components/prospects/Timeline.tsx`, `StageControl.tsx`, `OwnerControl.tsx`, `LogInteractionSheet.tsx`, `ProspectDetailCards.tsx`, `apps/crm/src/app/(crm)/prospects/[id]/page.tsx`

**Interfaces:**
- Consumes: `getProspectDetail`, `getTeam`, `getMe` (Task 6); `logInteraction`, `changeStage`, `claimProspect`, `setOwner` (Task 6); `followUpStatus`, `totalApplicants`, `agedOutChildren`, `ageFromBirthYear`, `formatChicago`, `toLocalInputValue`; `ProspectForm` (Task 8); `ConvertDialog` (Task 10: Task này tạo nút gọi `onPickSigned`, Task 10 cắm dialog vào).
- Produces: `<StageControl prospect onPickSigned={() => void} />` (gọi `onPickSigned` khi chọn Đã ký, không gửi gì lên server).

- [ ] **Step 1: Timeline**

```tsx
// apps/crm/src/components/prospects/Timeline.tsx
import type { Interaction, StageEvent, TeamMember } from '@/lib/crm/types'
import { formatChicago } from '@/lib/crm/format'
import { vi } from '@/i18n/vi'

type Item = { kind: 'talk'; at: string; row: Interaction } | { kind: 'stage'; at: string; row: StageEvent }

export function Timeline({ interactions, events, team }: { interactions: Interaction[]; events: StageEvent[]; team: TeamMember[] }) {
  const names = new Map(team.map((m) => [m.id, m.full_name ?? '']))
  const items: Item[] = [
    ...interactions.map((row) => ({ kind: 'talk' as const, at: row.occurred_at, row })),
    ...events.map((row) => ({ kind: 'stage' as const, at: row.created_at, row })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  return (
    <ol className="flex flex-col gap-3">
      {items.map((it) =>
        it.kind === 'stage' ? (
          <li key={`s-${it.row.id}`} className="text-xs text-neutral-500">
            {formatChicago(it.at)} · {it.row.from_stage ? vi.detail.stageChanged(vi.stage[it.row.from_stage], vi.stage[it.row.to_stage]) : vi.detail.created}
            {it.row.author_id && names.get(it.row.author_id) ? ` · ${vi.detail.by(names.get(it.row.author_id)!)}` : ''}
          </li>
        ) : (
          <li key={`t-${it.row.id}`} className="rounded-xl border bg-white p-3">
            <div className="text-xs text-neutral-500">
              {formatChicago(it.at)} · {vi.channel[it.row.channel]}
              {it.row.duration_minutes !== null ? ` · ${vi.detail.minutes(it.row.duration_minutes)}` : ''}
              {it.row.author_id && names.get(it.row.author_id) ? ` · ${vi.detail.by(names.get(it.row.author_id)!)}` : ''}
            </div>
            {it.row.topics.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {it.row.topics.map((t) => <span key={t} className="rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800">{vi.topic[t]}</span>)}
              </div>
            )}
            {it.row.customer_questions && (
              <p className="mt-2 text-sm"><span className="font-medium">{vi.detail.questions}: </span>{it.row.customer_questions}</p>
            )}
            {it.row.notes_to_remember && (
              <p className="mt-1 text-sm"><span className="font-medium">{vi.detail.remember}: </span>{it.row.notes_to_remember}</p>
            )}
          </li>
        ),
      )}
    </ol>
  )
}
```

- [ ] **Step 2: Chọn bước dùng chung (đổi bước nhanh và trong form ghi)**

```tsx
// apps/crm/src/components/prospects/StageFields.tsx
'use client'

import { useState } from 'react'
import { LOST_REASONS, OPEN_STAGES, type Stage } from '@/lib/crm/stages'
import { vi } from '@/i18n/vi'

const field = 'min-h-11 w-full rounded-md border bg-white px-3 text-base'

/**
 * Stage picker plus the extra fields a stage needs. Renders the inputs the
 * server reads: stage, appointment_at (ISO, converted from local time),
 * lost_reason, lost_note. Picking "signed" calls onPickSigned instead.
 */
export function StageFields({ current, allowKeep, onPickSigned, errors }: { current: Stage; allowKeep: boolean; onPickSigned: () => void; errors: Record<string, string> }) {
  const [stage, setStage] = useState<string>(allowKeep ? '' : current)
  const [apptLocal, setApptLocal] = useState('')

  return (
    <div className="flex flex-col gap-3">
      <select
        name="stage"
        value={stage}
        onChange={(e) => {
          if (e.target.value === 'signed') {
            onPickSigned()
            return
          }
          setStage(e.target.value)
        }}
        className={field}
        aria-label={vi.log.changeStage}
      >
        {allowKeep && <option value="">{vi.log.keepStage} ({vi.stage[current]})</option>}
        {OPEN_STAGES.map((s) => <option key={s} value={s}>{vi.stage[s]}</option>)}
        {current !== 'signed' && <option value="signed">{vi.stage.signed} →</option>}
        <option value="lost">{vi.stage.lost}</option>
      </select>
      {stage === 'appointment' && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          {vi.log.appointmentAt}
          <input type="datetime-local" value={apptLocal} onChange={(e) => setApptLocal(e.target.value)} className={field} />
          <input type="hidden" name="appointment_at" value={apptLocal ? new Date(apptLocal).toISOString() : ''} />
          {errors.appointment_at && <span className="text-xs text-red-600">{errors.appointment_at}</span>}
        </label>
      )}
      {stage === 'lost' && (
        <>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.log.lostReason} *
            <select name="lost_reason" required defaultValue="" className={field}>
              <option value="" disabled>—</option>
              {LOST_REASONS.map((r) => <option key={r} value={r}>{vi.lostReason[r]}</option>)}
            </select>
            {errors.lost_reason && <span className="text-xs text-red-600">{errors.lost_reason}</span>}
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.log.lostNote}
            <input name="lost_note" maxLength={1000} className={field} />
          </label>
        </>
      )}
    </div>
  )
}
```

Thêm `apps/crm/src/components/prospects/StageFields.tsx` vào danh sách Files của task này.

```tsx
// apps/crm/src/components/prospects/StageControl.tsx
'use client'

import { useState, useTransition } from 'react'
import { changeStage } from '@/actions/prospects'
import { Button } from '@/components/ui/button'
import { StageFields } from './StageFields'
import type { Prospect } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

export function StageControl({ prospect, onPickSigned }: { prospect: Prospect; onPickSigned: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  if (prospect.stage === 'signed') return <span className="rounded-full bg-teal-600 px-3 py-1 text-sm text-white">{vi.stage.signed}</span>
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 rounded-full bg-white px-3 text-sm ring-1 ring-neutral-300">
        {vi.stage[prospect.stage]} ▾
      </button>
    )
  }
  return (
    <form
      className="flex w-full flex-col gap-2 rounded-xl border bg-white p-3"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        startTransition(async () => {
          const r = await changeStage(prospect.id, form)
          if (!r.ok) {
            setError(r.error)
            setFieldErrors(r.fieldErrors ?? {})
            return
          }
          setOpen(false)
        })
      }}
    >
      <StageFields current={prospect.stage} allowKeep={false} onPickSigned={() => { setOpen(false); onPickSigned() }} errors={fieldErrors} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="min-h-11 flex-1">{vi.stageControl.save}</Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(false)}>{vi.form.cancel}</Button>
      </div>
    </form>
  )
}
```

- [ ] **Step 3: Người phụ trách**

```tsx
// apps/crm/src/components/prospects/OwnerControl.tsx
'use client'

import { useTransition } from 'react'
import { claimProspect, setOwner } from '@/actions/prospects'
import type { TeamMember } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

export function OwnerControl({ prospectId, ownerId, team }: { prospectId: string; ownerId: string | null; team: TeamMember[] }) {
  const [pending, startTransition] = useTransition()
  if (ownerId === null) {
    return (
      <button type="button" disabled={pending} onClick={() => startTransition(async () => { await claimProspect(prospectId) })} className="min-h-11 rounded-full bg-teal-600 px-4 text-sm font-medium text-white">
        {vi.detail.claim}
      </button>
    )
  }
  return (
    <select
      aria-label={vi.form.owner}
      disabled={pending}
      value={ownerId}
      onChange={(e) => startTransition(async () => { await setOwner(prospectId, e.target.value || null) })}
      className="min-h-11 rounded-full bg-white px-3 text-sm ring-1 ring-neutral-300"
    >
      <option value="">{vi.detail.unclaimed}</option>
      {team.map((m) => <option key={m.id} value={m.id}>{m.full_name ?? m.id.slice(0, 8)}</option>)}
    </select>
  )
}
```

- [ ] **Step 4: Khung Ghi lần nói chuyện**

```tsx
// apps/crm/src/components/prospects/LogInteractionSheet.tsx
'use client'

import { useState, useTransition } from 'react'
import { logInteraction } from '@/actions/interactions'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { CHANNELS, TOPICS, type Stage } from '@/lib/crm/stages'
import { toLocalInputValue } from '@/lib/crm/format'
import { StageFields } from './StageFields'
import { vi } from '@/i18n/vi'

const field = 'min-h-11 w-full rounded-md border bg-white px-3 text-base'

export function LogInteractionSheet({ prospectId, stage, onPickSigned }: { prospectId: string; stage: Stage; onPickSigned: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [whenLocal, setWhenLocal] = useState('')
  const [formKey, setFormKey] = useState(0)

  function openSheet() {
    setWhenLocal(toLocalInputValue(new Date()))
    setError('')
    setFieldErrors({})
    setOpen(true)
  }

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-white/95 p-3 backdrop-blur">
        <Button type="button" onClick={openSheet} className="mx-auto flex min-h-12 w-full max-w-5xl text-base">{vi.log.open}</Button>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{vi.log.title}</SheetTitle>
          </SheetHeader>
          <form
            key={formKey}
            className="flex flex-col gap-4 p-4"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              form.set('occurred_at', whenLocal ? new Date(whenLocal).toISOString() : '')
              startTransition(async () => {
                const r = await logInteraction(prospectId, form)
                if (!r.ok) {
                  setError(r.error)
                  setFieldErrors(r.fieldErrors ?? {})
                  return // keep what was typed
                }
                setOpen(false)
                setFormKey((k) => k + 1)
              })
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-sm font-medium">
                {vi.log.when}
                <input type="datetime-local" value={whenLocal} onChange={(e) => setWhenLocal(e.target.value)} className={field} />
                {fieldErrors.occurred_at && <span className="text-xs text-red-600">{fieldErrors.occurred_at}</span>}
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">
                {vi.log.duration}
                <input name="duration_minutes" inputMode="numeric" maxLength={3} className={field} />
                {fieldErrors.duration_minutes && <span className="text-xs text-red-600">{fieldErrors.duration_minutes}</span>}
              </label>
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">{vi.log.channel} *</legend>
              <div className="grid grid-cols-2 gap-2">
                {CHANNELS.map((c, i) => (
                  <label key={c} className="flex min-h-11 items-center justify-center rounded-md border text-sm has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50 has-[:checked]:font-medium">
                    <input type="radio" name="channel" value={c} defaultChecked={i === 0} className="sr-only" />
                    {vi.channel[c]}
                  </label>
                ))}
              </div>
              {fieldErrors.channel && <span className="text-xs text-red-600">{fieldErrors.channel}</span>}
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">{vi.log.topics}</legend>
              <div className="flex flex-wrap gap-2">
                {TOPICS.map((t) => (
                  <label key={t} className="flex min-h-10 items-center rounded-full border px-3 text-sm has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50">
                    <input type="checkbox" name="topics" value={t} className="sr-only" />
                    {vi.topic[t]}
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.log.questions}
              <textarea name="customer_questions" rows={3} maxLength={5000} placeholder={vi.log.questionsHint} className="w-full rounded-md border p-3 text-base" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.log.remember}
              <textarea name="notes_to_remember" rows={3} maxLength={5000} placeholder={vi.log.rememberHint} className="w-full rounded-md border p-3 text-base" />
            </label>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">{vi.log.changeStage}</span>
              <StageFields current={stage} allowKeep onPickSigned={() => { setOpen(false); onPickSigned() }} errors={fieldErrors} />
            </div>

            {error && <p className="text-sm font-medium text-red-600">{error}</p>}
            <Button type="submit" disabled={pending} className="min-h-12 text-base">{pending ? vi.form.saving : vi.form.save}</Button>
          </form>
        </SheetContent>
      </Sheet>
    </>
  )
}
```

Nếu `SheetContent` chép từ internal_app không nhận `side="bottom"`, xem các giá trị `side` mà file đó hỗ trợ. Nếu không có `bottom` thì thêm nhánh `bottom` theo đúng mẫu của nhánh `right` trong file (`inset-x-0 bottom-0 border-t rounded-t-2xl` và animation `slide-in-from-bottom`).

- [ ] **Step 5: Thẻ thông tin + trang chi tiết**

```tsx
// apps/crm/src/components/prospects/ProspectDetailCards.tsx
'use client'

import { useState } from 'react'
import { ProspectForm } from './ProspectForm'
import type { Prospect, TeamMember } from '@/lib/crm/types'
import { ageFromBirthYear, agedOutChildren, totalApplicants } from '@/lib/crm/family'
import { vi } from '@/i18n/vi'

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="flex justify-between gap-4 py-1 text-sm">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  )
}

export function ProspectDetailCards({ prospect: p, team, meId, readOnly }: { prospect: Prospect; team: TeamMember[]; meId: string | null; readOnly: boolean }) {
  const [editing, setEditing] = useState(false)
  if (editing) {
    return (
      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-3 font-semibold">{vi.form.editTitle}</h2>
        <ProspectForm mode="edit" team={team} meId={meId} initial={p} onDone={() => setEditing(false)} />
      </section>
    )
  }
  const age = ageFromBirthYear(p.birth_year, new Date())
  const agedOut = agedOutChildren(p.children_ages)
  return (
    <>
      <section className="rounded-xl border bg-white p-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">{vi.detail.info}</h2>
          {!readOnly && <button type="button" onClick={() => setEditing(true)} className="min-h-11 px-2 text-sm text-teal-700">{vi.detail.edit}</button>}
        </div>
        <dl>
          <Row label={vi.form.phone} value={p.phone} />
          <Row label={vi.form.email} value={p.email} />
          <Row label={vi.form.facebookName} value={p.facebook_name} />
          <Row label={vi.form.facebookUrl} value={p.facebook_url && <a href={p.facebook_url} target="_blank" rel="noopener noreferrer" className="text-teal-700 underline">Facebook</a>} />
          <Row label={vi.form.birthYear} value={p.birth_year && `${p.birth_year} (${vi.detail.age(age!)})`} />
          <Row label={vi.form.city} value={[p.city, p.state_region].filter(Boolean).join(', ')} />
          <Row label={vi.form.residence} value={p.residence && vi.residence[p.residence]} />
          <Row label={vi.form.source} value={p.source && `${vi.source[p.source]}${p.source_detail ? ` — ${p.source_detail}` : ''}`} />
        </dl>
      </section>
      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-2 font-semibold">{vi.detail.family} · {vi.detail.applicants(totalApplicants(p.has_spouse, p.children_ages))}</h2>
        <dl>
          <Row label={vi.form.hasSpouse} value={p.has_spouse ? 'Có' : 'Không'} />
          <Row label="Con" value={p.children_ages.length ? p.children_ages.map((a) => `${a} tuổi`).join(', ') : 'Không'} />
        </dl>
        {agedOut.map((a, i) => (
          <p key={`${a}-${i}`} className="mt-2 rounded-md bg-red-50 p-2 text-sm text-red-700">⚠ {vi.detail.agedOut(a)}</p>
        ))}
      </section>
      {p.notes && (
        <section className="rounded-xl border bg-white p-4">
          <h2 className="mb-2 font-semibold">{vi.detail.notes}</h2>
          <p className="whitespace-pre-wrap text-sm">{p.notes}</p>
        </section>
      )}
    </>
  )
}
```

```tsx
// apps/crm/src/app/(crm)/prospects/[id]/page.tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getMe, getProspectDetail, getTeam } from '@/lib/crm/db'
import { ProspectHeader } from '@/components/prospects/ProspectHeader'
import { ProspectDetailCards } from '@/components/prospects/ProspectDetailCards'
import { Timeline } from '@/components/prospects/Timeline'
import { vi } from '@/i18n/vi'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export default async function ProspectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const client = await createClient()
  const [detail, team, me] = await Promise.all([getProspectDetail(client, id), getTeam(client), getMe(client)])
  if (!detail) notFound()
  const { prospect, interactions, events } = detail
  const converted = prospect.converted_client_id !== null

  return (
    <div className="flex flex-col gap-4">
      <ProspectHeader prospect={prospect} team={team} isAdmin={me?.role === 'admin'} />
      {converted && <p className="text-sm text-neutral-500">{vi.detail.convertedNote}</p>}
      <ProspectDetailCards prospect={prospect} team={team} meId={me?.id ?? null} readOnly={converted} />
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{vi.detail.timeline}</h2>
        <Timeline interactions={interactions} events={events} team={team} />
      </section>
    </div>
  )
}
```

```tsx
// apps/crm/src/components/prospects/ProspectHeader.tsx
'use client'

import { useState } from 'react'
import { Phone } from 'lucide-react'
import { FollowUpBadge } from '@/components/followup/FollowUpBadge'
import { followUpStatus } from '@/lib/followup/status'
import { telHref } from '@/lib/crm/phone'
import type { Prospect, TeamMember } from '@/lib/crm/types'
import { StageControl } from './StageControl'
import { OwnerControl } from './OwnerControl'
import { LogInteractionSheet } from './LogInteractionSheet'
import { vi } from '@/i18n/vi'

export function ProspectHeader({ prospect: p, team, isAdmin }: { prospect: Prospect; team: TeamMember[]; isAdmin: boolean }) {
  const [convertOpen, setConvertOpen] = useState(false)
  // eslint-disable-next-line react-hooks/purity -- render-time clock is intended: colours follow "now"
  const follow = followUpStatus(p, new Date())
  return (
    <header className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">{p.full_name}</h1>
          <p className="text-sm text-neutral-500">{vi.detail.lastContact(p.last_contacted_at === null ? null : follow.days)}</p>
        </div>
        {p.phone && (
          <a href={telHref(p.phone)} className="flex min-h-11 items-center gap-1 rounded-full bg-teal-600 px-4 text-sm font-medium text-white">
            <Phone className="size-4" /> {vi.detail.call}
          </a>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StageControl prospect={p} onPickSigned={() => setConvertOpen(true)} />
        <FollowUpBadge follow={follow} />
        <OwnerControl prospectId={p.id} ownerId={p.owner_id} team={team} />
      </div>
      {/* Task 10 renders the ConvertDialog / converted banner here, using convertOpen, setConvertOpen and isAdmin. */}
      {p.stage !== 'signed' && <LogInteractionSheet prospectId={p.id} stage={p.stage} onPickSigned={() => setConvertOpen(true)} />}
      <span hidden data-convert-open={convertOpen} data-admin={isAdmin} />
    </header>
  )
}
```

Thêm `ProspectHeader.tsx` vào danh sách Files. Dòng `<span hidden ...>` chỉ để biến `convertOpen`/`isAdmin` không bị lint báo "unused" cho tới khi Task 10 thay bằng dialog thật. Nếu lint không có rule `react-hooks/purity` thì bỏ dòng comment eslint-disable.

- [ ] **Step 6: Typecheck, lint, build, commit**

Run: `cd apps/crm && npx tsc --noEmit`
Expected: không lỗi
Run: `npx eslint src`
Expected: 0 lỗi
Run: `cd "/Users/anhnguyen/Obsidian/Business planning" && pnpm --filter crm build`
Expected: build thành công

```bash
git add apps/crm/src/components/prospects "apps/crm/src/app/(crm)/prospects/[id]"
git commit -m "feat(crm): prospect page, timeline, stage control and log-a-conversation sheet

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Chuyển thành client

**Files:**
- Create: `apps/crm/src/components/prospects/ConvertDialog.tsx`
- Modify: `apps/crm/src/components/prospects/ProspectHeader.tsx` (thay dòng `<span hidden ...>` và comment Task 10)

**Interfaces:**
- Consumes: `convertProspect` (Task 6), `Dialog` (internal_app copy, nhận prop `title`).
- Produces: `<ConvertDialog prospect open onOpenChange />`; banner "✅ Đã chuyển thành client" + link admin `https://app.mannaos.com/eb3/<converted_eb3_case_id>`.

- [ ] **Step 1: ConvertDialog**

Mở `apps/crm/src/components/ui/dialog.tsx` để xem tên export (vd `Dialog`, `DialogContent` với prop `title`). Code dưới giả định `Dialog` (Root) và `DialogContent` nhận `title`; đổi tên cho khớp file thật.

```tsx
// apps/crm/src/components/prospects/ConvertDialog.tsx
'use client'

import { useState, useTransition } from 'react'
import { convertProspect } from '@/actions/convert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import type { Prospect } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const field = 'min-h-11 w-full rounded-md border bg-white px-3 text-base'

/** Best guess at "Họ" / "Tên" from a Vietnamese full name: first word = họ, last word = tên. */
function splitName(full: string): { last: string; first: string } {
  const parts = full.trim().split(/\s+/)
  return parts.length < 2 ? { last: '', first: parts[0] ?? '' } : { last: parts[0], first: parts[parts.length - 1] }
}

export function ConvertDialog({ prospect, open, onOpenChange }: { prospect: Prospect; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const guess = splitName(prospect.full_name)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={vi.convert.title}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            startTransition(async () => {
              const r = await convertProspect(prospect.id, form)
              if (!r.ok) {
                setError(r.error)
                setFieldErrors(r.fieldErrors ?? {})
                return
              }
              onOpenChange(false)
            })
          }}
        >
          <p className="text-sm text-neutral-600">{vi.convert.help}</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.convert.lastName} *
              <input name="last_name" required maxLength={100} defaultValue={guess.last} className={field} />
              {fieldErrors.last_name && <span className="text-xs text-red-600">{fieldErrors.last_name}</span>}
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.convert.firstName} *
              <input name="first_name" required maxLength={100} defaultValue={guess.first} className={field} />
              {fieldErrors.first_name && <span className="text-xs text-red-600">{fieldErrors.first_name}</span>}
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.convert.dob} *
            <input type="date" name="dob" required min="1900-01-01" className={field} />
            {fieldErrors.dob && <span className="text-xs text-red-600">{fieldErrors.dob}</span>}
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.convert.path} *
            <select name="path" defaultValue={prospect.residence === 'us' ? 'us_aos' : 'vn_consular'} className={field}>
              <option value="vn_consular">{vi.convert.vn_consular}</option>
              <option value="us_aos">{vi.convert.us_aos}</option>
            </select>
          </label>
          {error && <p className="text-sm font-medium text-red-600">{error}</p>}
          <Button type="submit" disabled={pending} className="min-h-11">{pending ? vi.form.saving : vi.convert.submit}</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **Step 2: Cắm vào ProspectHeader**

Trong `ProspectHeader.tsx`: thêm `import { ConvertDialog } from './ConvertDialog'`, rồi thay dòng comment `{/* Task 10 ... */}` và dòng `<span hidden ... />` bằng:

```tsx
      {p.converted_client_id !== null ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900">
          <span>{vi.detail.converted}</span>
          {isAdmin && p.converted_eb3_case_id && (
            <a href={`https://app.mannaos.com/eb3/${p.converted_eb3_case_id}`} target="_blank" rel="noopener noreferrer" className="underline">
              {vi.detail.openEb3}
            </a>
          )}
        </div>
      ) : (
        <ConvertDialog prospect={p} open={convertOpen} onOpenChange={setConvertOpen} />
      )}
```

- [ ] **Step 3: Typecheck, lint, test, build, commit**

Run: `cd apps/crm && npx tsc --noEmit`
Expected: không lỗi
Run: `npx eslint src`
Expected: 0 lỗi
Run: `npx jest`
Expected: PASS
Run: `cd "/Users/anhnguyen/Obsidian/Business planning" && pnpm --filter crm build`
Expected: build thành công

```bash
git add apps/crm/src/components/prospects/ConvertDialog.tsx apps/crm/src/components/prospects/ProspectHeader.tsx
git commit -m "feat(crm): convert a signed prospect into client and EB-3 case

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Chạy thử thật, deploy, ROADMAP

**Files:**
- Create: `apps/crm/.env.local` (không commit; `.gitignore` của monorepo đã bỏ qua `.env*.local`; kiểm tra bằng `git check-ignore apps/crm/.env.local`)
- Create: `.claude/launch.json` entry cho `crm` (file đang untracked; chỉ thêm configuration, không commit nếu owner chưa muốn)
- Modify: `docs/ROADMAP.md`, `docs/crm/runbook.md`

- [ ] **Step 1: Env local**

Chép hai dòng `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_ANON_KEY` từ `apps/internal_app/.env.local` sang `apps/crm/.env.local` (không in giá trị ra chat). Chạy `git check-ignore apps/crm/.env.local`, phải in ra đường dẫn.

- [ ] **Step 2: Mở app trong browser pane**

Thêm vào `.claude/launch.json` (giữ các configuration sẵn có):

```json
{ "name": "crm", "runtimeExecutable": "pnpm", "runtimeArgs": ["--filter", "crm", "dev"], "port": 3002 }
```

Gọi `preview_start` với `{ name: "crm" }`. Owner đăng nhập bằng tài khoản admin của mình trong pane (Claude không nhập mật khẩu).

- [ ] **Step 3: Kịch bản kiểm tra (owner đã đăng nhập)**

Dùng `read_page` / `get_page_text`, chỉ chụp màn hình để làm bằng chứng:

1. `/today` hiện "Không có ai cần gọi hôm nay 🎉".
2. Thêm khách "Khách Test CRM", số `0000000000`, con `14, 22`, vợ/chồng ✔ → chuyển sang trang chi tiết; thẻ gia đình ghi "4 người nộp" và cảnh báo "Con 22 tuổi".
3. Thêm khách thứ hai cùng số `0000000000` → hiện cảnh báo trùng có link tới khách đầu.
4. Trên khách đầu: Ghi lần nói chuyện (Zalo, nhãn Chi phí + Người nộp kèm, "Con 14 tuổi đi kịp không?", đổi bước Quan tâm cao) → dòng mới trên dòng thời gian, bước = Quan tâm cao, "Nói chuyện hôm nay".
5. `/today` (Tất cả): khách thứ hai (Mới, chưa nói chuyện) nằm trong "Cần follow-up" màu Vàng.
6. Đổi bước khách đầu → chọn "Đã ký →" → dialog Chuyển thành client mở; điền ngày sinh `1985-03-02` → xác nhận → banner "✅ Đã chuyển thành client" + link "Mở hồ sơ EB-3" (admin).
7. `read_console_messages` với `onlyErrors: true`: không có lỗi.
8. `resize_window` preset `mobile` → chụp `/today` và trang chi tiết (nút "+ Ghi lần nói chuyện" cố định ở đáy), rồi preset `desktop` → chụp `/prospects` (dạng bảng). Đặt lại `desktop` khi xong.

- [ ] **Step 4: Dọn dữ liệu thử trên prod**

Khách test đã tạo client + EB-3 case thật. Dọn bằng MCP `execute_sql` theo thứ tự (dùng `UPDATE ... SET converted_* = NULL` vì RESTRICT), chỉ nhắm đúng hai khách test:

```sql
WITH t AS (SELECT id, converted_client_id, converted_eb3_case_id FROM public.crm_prospects WHERE phone_normalized = '0000000000')
SELECT count(*) AS prospects, count(converted_client_id) AS clients FROM t;
```

Báo owner con số, rồi **xin phép trước khi xóa** (xóa vĩnh viễn trên prod). Khi owner đồng ý, owner chạy trong SQL editor (trigger chặn đưa khách khỏi Đã ký khi không có admin đăng nhập, nên tắt tạm trong transaction):

```sql
BEGIN;
ALTER TABLE public.crm_prospects DISABLE TRIGGER crm_prospects_guard_stage;
CREATE TEMP TABLE crm_test AS
  SELECT id, converted_client_id AS client_id, converted_eb3_case_id AS case_id
    FROM public.crm_prospects WHERE phone_normalized = '0000000000';
UPDATE public.crm_prospects SET stage = 'deciding', converted_client_id = NULL, converted_eb3_case_id = NULL
 WHERE id IN (SELECT id FROM crm_test);
DELETE FROM public.eb3_cases WHERE id IN (SELECT case_id FROM crm_test);
DELETE FROM public.clients WHERE id IN (SELECT client_id FROM crm_test);
DELETE FROM public.crm_prospects WHERE id IN (SELECT id FROM crm_test);
ALTER TABLE public.crm_prospects ENABLE TRIGGER crm_prospects_guard_stage;
COMMIT;
```

Sau đó kiểm tra: `SELECT count(*) FROM public.crm_prospects WHERE phone_normalized = '0000000000';` → `0`.

- [ ] **Step 5: Deploy (owner làm, mình hướng dẫn)**

Ghi vào `docs/crm/runbook.md` mục mới "Deploy crm.mannaos.com":
1. Vercel → Add New Project → cùng repo → Root Directory `apps/crm` → Framework Next.js (Vercel tự nhận pnpm workspace).
2. Environment Variables (Production + Preview): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (giống internal_app).
3. Domains → thêm `crm.mannaos.com` → tạo bản ghi CNAME theo hướng dẫn Vercel ở nhà cung cấp DNS.
4. Mở `https://crm.mannaos.com/login`, đăng nhập admin → thấy trang Hôm nay. Mở bằng tài khoản staff → thấy thông báo "Tài khoản này không dùng CRM".
5. Tạo tài khoản sale theo mục "Tạo tài khoản sale".

Sau khi owner báo đã deploy: `curl -sI https://crm.mannaos.com/login | grep -i -E "x-robots-tag|x-frame-options|content-security-policy"` phải ra `noindex, nofollow`, `DENY`, `frame-ancestors 'none'`.

- [ ] **Step 6: ROADMAP + commit**

`docs/ROADMAP.md`: dòng CRM trong bảng app đổi trạng thái thành `App xong (Plan 2); chờ owner deploy crm.mannaos.com + tạo tài khoản sale` (hoặc `Live` nếu đã deploy); thêm `- [x] CRM Plan 2: app apps/crm (Hôm nay, Danh sách, Thêm/Sửa, Ghi lần nói chuyện, Chuyển thành client)`; trong 📌 owner: `- [ ] CRM: tạo Vercel project + domain crm.mannaos.com (docs/crm/runbook.md)`. Ghi tiếp các việc sau: `CRM GĐ 5 nối ChatbotX (chờ chốt nguồn)`, `CRM GĐ 6 báo cáo`.

```bash
git add docs/ROADMAP.md docs/crm/runbook.md
git commit -m "docs(crm): deploy steps, test-data cleanup and roadmap

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
