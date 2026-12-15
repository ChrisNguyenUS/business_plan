# Manna CRM — Plan 1: vai trò `sales` + database Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thêm vai trò `sales`, chặn sale khỏi internal_app, rồi tạo toàn bộ database của CRM (bảng `crm_*`, trigger, RLS, RPC ghi lần nói chuyện, RPC chuyển thành client) trên Supabase dùng chung. Mỗi migration được kiểm tra quyền trên prod trước khi qua bước kế.

**Architecture:** Ba migration nối tiếp trong `apps/internal_app/supabase/migrations/` (037 vai trò, 038 bảng CRM, 039 chuyển thành client). Logic chặn vai trò của internal_app tách thành một hàm thuần có test, `proxy.ts` chỉ gọi hàm đó. Mỗi migration có một file test đọc nội dung SQL để khóa các danh sách key và các lệnh REVOKE quan trọng. Quyền thật được kiểm tra bằng một khối `DO` chạy trên prod rồi tự rollback, không để lại dữ liệu.

**Tech Stack:** Postgres (Supabase), plpgsql, Next.js 16 proxy, jest (ts-jest qua `next/jest`).

**Spec:** `docs/superpowers/specs/2026-12-14-eb3-sales-crm-design.md` (§3, §6, §8, §9) và `docs/superpowers/specs/crm-L4.md` (§B).

**Sau plan này:** Plan 2 (`2026-12-15-crm-plan-2-app.md`) dựng `apps/crm` trên database này.

## Global Constraints

- Migration chỉ nằm trong `apps/internal_app/supabase/migrations/`, số tiếp theo là **037**, rồi 038, 039. Không thêm file vào `supabase/migrations/` ở root hay vào `apps/website/supabase/migrations/`.
- Supabase project: `ffsrlmtqzlidnuitkdvw`. Áp migration bằng MCP `apply_migration`. Nếu bị từ chối thì owner chạy file trong SQL editor; khi chép vào clipboard dùng `LC_ALL=en_US.UTF-8 pbcopy < file` và so `pbpaste | md5` với `md5 < file`.
- MCP `execute_sql` từ chối mọi đoạn có chữ `DROP` (kể cả trong comment). Các khối kiểm tra không được chứa chữ đó.
- Mọi hàm SECURITY DEFINER: `SET search_path = public` và kết thúc bằng `REVOKE EXECUTE ... FROM PUBLIC, anon`. Thêm `authenticated` nếu chỉ trigger gọi.
- Mọi bảng mới: `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, rồi chỉ GRANT đúng lệnh/cột cần. Policy luôn `TO authenticated` và gọi helper dạng `(SELECT public.is_crm_user())`.
- `authenticated` ≠ staff: end-user N400 và client portal cũng là `authenticated`. Không bao giờ dùng `auth.role()` làm điều kiện quyền.
- Key bước: `new, consulting, hot, appointment, deciding, signed, lost` (đúng thứ tự này).
- Key kênh: `call, messenger, zalo, in_person`. Key nhãn hỏi: `cost, wait_time, documents, employer, location, dependents, visa_bulletin, other`. Key lý do: `not_eligible, declined, no_response, price, other`. Key nguồn: `fb_ads, tiktok, referral, chatbotx, website, other`. Key provider: `facebook, zalo, chatbotx, other`.
- Commit nhỏ, một việc một commit, kết thúc message bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Chạy test internal_app: `cd apps/internal_app && npx jest <path>`; typecheck: `npx tsc --noEmit`; lint: `npx eslint <files>` (chạy riêng từng lệnh, không nối bằng `&&`).

## Review Focus

1. **Sale đăng nhập ở trang `/login` của internal_app** → phải thấy trang đăng nhập kèm thông báo "dùng crm.mannaos.com", không bị vòng lặp redirect. Task 1 có test `gateInternalApp('sales', true)`.
2. **Sale tự sửa cột `converted_client_id` / `last_contacted_at` qua API** → bị từ chối (quyền theo cột). Task 3 có probe trong khối kiểm tra.
3. **Sale đặt thẳng `stage = 'signed'`** (không qua RPC chuyển đổi) → bị từ chối. Task 3 có probe.
4. **Sửa hoặc xóa một lần nói chuyện** → `last_contacted_at` tính lại đúng bằng max còn lại (xóa hết thì NULL). Task 3 có probe.
5. **Bấm "Chuyển thành client" hai lần** → lần hai trả `already: true`, không có client thứ hai. Task 4 có probe.

---

## File Structure

| File | Trách nhiệm |
|---|---|
| `apps/internal_app/src/lib/auth/internal-app-gate.ts` (mới) | Hàm thuần: vai trò + có đang ở trang đăng nhập → cho qua / redirect đi đâu |
| `apps/internal_app/src/proxy.ts` (sửa) | Gọi hàm gate thay cho khối `if (role === 'client')` |
| `apps/internal_app/src/app/(auth)/login/page.tsx` (sửa) | Banner cho `error=sales_redirect` |
| `apps/internal_app/src/i18n/vi.ts`, `en.ts` (sửa) | Chuỗi `salesPrefix` |
| `apps/internal_app/supabase/migrations/037_crm_sales_role.sql` (mới) | Vai trò `sales`, `is_crm_user()` |
| `apps/internal_app/supabase/migrations/038_crm_core.sql` (mới) | 4 bảng `crm_*`, `clients.source_prospect_id`, trigger, RLS, `crm_team()`, `crm_log_interaction()` |
| `apps/internal_app/supabase/migrations/039_crm_convert.sql` (mới) | `crm_convert_prospect()` |
| `apps/internal_app/__tests__/lib/auth/internal-app-gate.test.ts` (mới) | Test hàm gate |
| `apps/internal_app/__tests__/lib/crm/migration-037.test.ts`, `-038`, `-039` (mới) | Khóa nội dung SQL |
| `docs/crm/runbook.md` (mới) | Hướng dẫn owner: tạo tài khoản sale, xóa client đã chuyển |
| `docs/ROADMAP.md` (sửa) | Đánh dấu tiến độ |

---

### Task 1: Chặn mọi vai trò khác admin/staff khỏi internal_app

**Files:**
- Create: `apps/internal_app/src/lib/auth/internal-app-gate.ts`
- Modify: `apps/internal_app/src/proxy.ts` (khối từ `// No profile row means unknown user` tới hết khối `if (role === 'client') {...}` và khối `if (isAuthPage) {...}`)
- Modify: `apps/internal_app/src/app/(auth)/login/page.tsx:18` và banner ở dòng ~78
- Modify: `apps/internal_app/src/i18n/vi.ts:85`, `apps/internal_app/src/i18n/en.ts:87`
- Test: `apps/internal_app/__tests__/lib/auth/internal-app-gate.test.ts`

**Interfaces:**
- Produces: `gateInternalApp(role: string | null | undefined, isAuthPage: boolean): GateResult` với `type GateResult = { kind: 'pass' } | { kind: 'redirect'; to: string }`.

Lỗi hiện tại: proxy chỉ chặn `client`, nên một vai trò mới như `sales` sẽ lọt vào. Ngoài ra `client` đang bị redirect về `/login?error=client_redirect` **cả khi đang ở `/login`**, có thể gây vòng lặp. Hàm gate sửa cả hai.

- [ ] **Step 1: Viết test (sẽ fail)**

```ts
// apps/internal_app/__tests__/lib/auth/internal-app-gate.test.ts
import { gateInternalApp } from '@/lib/auth/internal-app-gate'

describe('gateInternalApp', () => {
  it.each(['admin', 'staff'])('lets %s into app pages', (role) => {
    expect(gateInternalApp(role, false)).toEqual({ kind: 'pass' })
  })

  it.each(['admin', 'staff'])('sends a signed-in %s away from /login to the dashboard', (role) => {
    expect(gateInternalApp(role, true)).toEqual({ kind: 'redirect', to: '/dashboard' })
  })

  it('sends a client to the login banner for the website', () => {
    expect(gateInternalApp('client', false)).toEqual({ kind: 'redirect', to: '/login?error=client_redirect' })
  })

  it('sends a sales user to the login banner for the CRM', () => {
    expect(gateInternalApp('sales', false)).toEqual({ kind: 'redirect', to: '/login?error=sales_redirect' })
  })

  it.each(['client', 'sales', 'ultimate_admin', 'something_new'])(
    'shows /login to %s instead of redirecting again (no loop)',
    (role) => {
      expect(gateInternalApp(role, true)).toEqual({ kind: 'pass' })
    },
  )

  it('blocks any role it does not know, even if it sounds powerful', () => {
    expect(gateInternalApp('ultimate_admin', false)).toEqual({ kind: 'redirect', to: '/login' })
    expect(gateInternalApp('something_new', false)).toEqual({ kind: 'redirect', to: '/login' })
  })

  it('sends a user without a profile role to /login', () => {
    expect(gateInternalApp(undefined, false)).toEqual({ kind: 'redirect', to: '/login' })
    expect(gateInternalApp(null, false)).toEqual({ kind: 'redirect', to: '/login' })
    expect(gateInternalApp('', false)).toEqual({ kind: 'redirect', to: '/login' })
  })
})
```

- [ ] **Step 2: Chạy test, phải fail**

Run: `cd apps/internal_app && npx jest __tests__/lib/auth/internal-app-gate.test.ts`
Expected: FAIL, `Cannot find module '@/lib/auth/internal-app-gate'`

- [ ] **Step 3: Viết hàm gate**

```ts
// apps/internal_app/src/lib/auth/internal-app-gate.ts
// Allowlist, not blocklist: a role this file does not name never gets in.
// (Until 2026-12 the proxy only blocked 'client', so a new role such as
// 'sales' would have walked straight in.)
export type GateResult = { kind: 'pass' } | { kind: 'redirect'; to: string }

const INTERNAL_APP_ROLES = new Set(['admin', 'staff'])

const BANNER: Record<string, string> = {
  client: '/login?error=client_redirect',
  sales: '/login?error=sales_redirect',
}

export function gateInternalApp(role: string | null | undefined, isAuthPage: boolean): GateResult {
  if (role && INTERNAL_APP_ROLES.has(role)) {
    return isAuthPage ? { kind: 'redirect', to: '/dashboard' } : { kind: 'pass' }
  }
  // Wrong app (or no role): /login itself must render, or we loop.
  if (isAuthPage && role) return { kind: 'pass' }
  return { kind: 'redirect', to: (role && BANNER[role]) || '/login' }
}
```

Lưu ý: người không có `role` mà đang ở `/login` thì proxy hiện tại đã cho qua từ nhánh `!userId`. Còn người đã đăng nhập mà không có profile thì `gateInternalApp(undefined, true)` trả `/login`. Để không lặp, proxy chỉ gọi redirect khi `to` khác trang hiện tại (Step 4).

- [ ] **Step 4: Cho proxy dùng hàm gate**

Trong `apps/internal_app/src/proxy.ts`, thêm import ở đầu file:

```ts
import { gateInternalApp } from '@/lib/auth/internal-app-gate'
```

Thay toàn bộ đoạn từ `// No profile row means unknown user — send to login` tới hết khối `if (isAuthPage) { return NextResponse.redirect(new URL('/dashboard', request.url)) }` bằng:

```ts
  const gate = gateInternalApp(role, isAuthPage)
  if (gate.kind === 'redirect') {
    const target = new URL(gate.to, request.url)
    // Never redirect a page to itself (a profile-less user already on /login).
    if (target.pathname + target.search !== pathname + request.nextUrl.search) {
      return NextResponse.redirect(target)
    }
    return supabaseResponse
  }
```

Giữ nguyên khối `STAFF_BLOCKED` và phần gắn header `x-user-role` phía sau.

- [ ] **Step 5: Banner cho sale ở trang đăng nhập**

`apps/internal_app/src/i18n/vi.ts`, ngay dưới dòng `clientPrefix: 'Tài khoản khách hàng đăng nhập tại',` thêm:

```ts
    salesPrefix: 'Tài khoản sale đăng nhập tại',
```

`apps/internal_app/src/i18n/en.ts`, ngay dưới `clientPrefix: 'Client accounts sign in at',` thêm:

```ts
    salesPrefix: 'Sales accounts sign in at',
```

`apps/internal_app/src/app/(auth)/login/page.tsx`: dưới dòng 18 thêm

```ts
  const isSalesRedirect = searchParams.get('error') === 'sales_redirect'
```

và ngay sau khối `{isClientRedirect && (...)}` thêm:

```tsx
          {isSalesRedirect && (
            <div className="w-full mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-sm text-amber-700 font-medium">
                {t.salesPrefix}{' '}
                <a href="https://crm.mannaos.com" className="underline font-medium">
                  crm.mannaos.com
                </a>
                .
              </p>
            </div>
          )}
```

Nếu có test i18n kiểm tra vi/en cùng key (`__tests__/i18n`), chạy lại nó ở Step 6.

- [ ] **Step 6: Chạy test, typecheck, lint**

Run: `cd apps/internal_app && npx jest __tests__/lib/auth __tests__/i18n`
Expected: PASS
Run: `npx tsc --noEmit`
Expected: không có lỗi
Run: `npx eslint src/lib/auth/internal-app-gate.ts src/proxy.ts "src/app/(auth)/login/page.tsx" src/i18n/vi.ts src/i18n/en.ts`
Expected: 0 lỗi

- [ ] **Step 7: Commit**

```bash
git add apps/internal_app/src/lib/auth/internal-app-gate.ts apps/internal_app/src/proxy.ts "apps/internal_app/src/app/(auth)/login/page.tsx" apps/internal_app/src/i18n/vi.ts apps/internal_app/src/i18n/en.ts apps/internal_app/__tests__/lib/auth/internal-app-gate.test.ts
git commit -m "fix(internal-app): let only admin and staff past the proxy

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

**Phải deploy (push main, Vercel build xong) trước khi áp migration 037 ở Task 2.** Nếu làm ngược thứ tự thì sẽ có một khoảng thời gian vai trò `sales` tồn tại mà cổng chưa chặn.

---

### Task 2: Migration 037: vai trò `sales` và `is_crm_user()`

**Files:**
- Create: `apps/internal_app/supabase/migrations/037_crm_sales_role.sql`
- Test: `apps/internal_app/__tests__/lib/crm/migration-037.test.ts`

**Interfaces:**
- Produces: `profiles.role` chấp nhận `'sales'`; hàm `public.is_crm_user() RETURNS boolean` (true khi `auth.uid()` có role `admin` hoặc `sales`), EXECUTE cho `authenticated`.

- [ ] **Step 1: Viết test (sẽ fail)**

```ts
// apps/internal_app/__tests__/lib/crm/migration-037.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/037_crm_sales_role.sql'), 'utf8')

describe('migration 037 sales role', () => {
  it('adds sales to the role check and keeps the three old roles', () => {
    expect(sql).toMatch(/CHECK \(role IN \('admin', 'staff', 'client', 'sales'\)\)/)
  })

  it('lets only admin and sales count as CRM users', () => {
    expect(sql).toMatch(/WHERE id = auth\.uid\(\) AND role IN \('admin', 'sales'\)/)
  })

  it('runs is_crm_user as definer with a fixed search_path and no anon access', () => {
    expect(sql).toMatch(/FUNCTION public\.is_crm_user\(\)[\s\S]*SECURITY DEFINER[\s\S]*SET search_path = public/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.is_crm_user\(\) FROM PUBLIC, anon;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.is_crm_user\(\) TO authenticated;/)
  })

  it('leaves is_staff_or_admin alone, so sales gets nothing from the old tables', () => {
    expect(sql).not.toMatch(/is_staff_or_admin/)
  })
})
```

- [ ] **Step 2: Chạy test, phải fail**

Run: `cd apps/internal_app && npx jest __tests__/lib/crm/migration-037.test.ts`
Expected: FAIL, `ENOENT ... 037_crm_sales_role.sql`

- [ ] **Step 3: Viết migration**

```sql
-- 037_crm_sales_role.sql
--
-- Manna CRM, phase 0. Spec: docs/superpowers/specs/2026-12-14-eb3-sales-crm-design.md §6
--
-- New role 'sales': signs in to crm.mannaos.com only. It gets NOTHING from the
-- existing tables, because every old policy calls is_staff_or_admin(), which
-- is an allowlist of ('admin','staff'). internal_app's proxy was switched to
-- an admin/staff allowlist first (commit "let only admin and staff past the
-- proxy"); this migration must not be applied before that deploy.
--
-- is_crm_user() mirrors is_staff_or_admin() (n400_29) and its grant posture.

BEGIN;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('admin', 'staff', 'client', 'sales'));

CREATE OR REPLACE FUNCTION public.is_crm_user()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('admin', 'sales')
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_crm_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_crm_user() TO authenticated;

COMMIT;
```

- [ ] **Step 4: Chạy test, phải pass**

Run: `cd apps/internal_app && npx jest __tests__/lib/crm/migration-037.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Thử trên prod bằng khối tự rollback (chưa áp thật)**

Qua MCP `execute_sql`. Khối này không đổi ràng buộc thật: nó tạo một bản sao ràng buộc (NOT VALID) và một bản sao hàm, chạy thử, rồi tự rollback bằng `RAISE EXCEPTION`:

```sql
DO $$
DECLARE
  v_sales uuid;
  out text := '';
  n int;
  t text;
BEGIN
  -- the real constraint stays; a NOT VALID twin proves 'sales' would pass it
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check_037 CHECK (role IN ('admin', 'staff', 'client', 'sales')) NOT VALID;
  CREATE OR REPLACE FUNCTION public.is_crm_user_037() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
    $f$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin','sales')) $f$;
  GRANT EXECUTE ON FUNCTION public.is_crm_user_037() TO authenticated;

  -- old tables as a would-be sales user: borrow a client profile (role stays 'client'
  -- here because the live CHECK forbids 'sales'; the old policies only ever
  -- allow admin/staff, so client and sales are equivalent for them)
  SELECT id INTO v_sales FROM public.profiles WHERE role = 'client' LIMIT 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_sales, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  FOREACH t IN ARRAY ARRAY['clients', 'eb3_cases', 'payments', 'documents'] LOOP
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
      out := out || format('%s=%s ', t, n);
    EXCEPTION WHEN insufficient_privilege THEN out := out || format('%s=DENIED ', t);
    END;
  END LOOP;
  out := out || format('is_crm_user(client)=%s ', public.is_crm_user_037());
  PERFORM set_config('role', 'postgres', true);
  RAISE EXCEPTION 'RESULT %', out;
END $$;
```

Expected: lỗi `RESULT clients=0 eb3_cases=0 payments=0 documents=0 is_crm_user(client)=false`. Con số > 0 ở bảng nào nghĩa là client hiện tại vẫn đọc được bảng đó (ví dụ `clients=1` nếu profile mượn là chủ của một client row; khi đó chọn profile client khác không có client row và chạy lại). Dừng lại và báo owner nếu `payments` hoặc `documents` > 0.

- [ ] **Step 6: Áp migration**

Xác nhận commit Task 1 đã deploy: `vercel` không dùng được (xem memory). Owner xác nhận deployment main mới nhất của internal_app đã `Ready`, hoặc mở `https://app.mannaos.com/login?error=sales_redirect` thấy banner "Tài khoản sale đăng nhập tại crm.mannaos.com".

Sau đó MCP `apply_migration` với name `crm_sales_role` và nội dung file 037. Nếu bị từ chối, owner chạy trong SQL editor theo Global Constraints.

- [ ] **Step 7: Kiểm tra sau khi áp**

MCP `execute_sql`:

```sql
SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'profiles_role_check';
SELECT has_function_privilege('anon', 'public.is_crm_user()', 'EXECUTE') AS anon_exec,
       has_function_privilege('authenticated', 'public.is_crm_user()', 'EXECUTE') AS auth_exec;
```

Expected: `CHECK ((role = ANY (ARRAY['admin'::text, 'staff'::text, 'client'::text, 'sales'::text])))`; `anon_exec = false`, `auth_exec = true`.

Rồi MCP `get_advisors` loại `security`: không có cảnh báo mới nhắc tới `is_crm_user` (lint 0028/0029).

- [ ] **Step 8: Commit**

```bash
git add apps/internal_app/supabase/migrations/037_crm_sales_role.sql apps/internal_app/__tests__/lib/crm/migration-037.test.ts
git commit -m "feat(db): add sales role and is_crm_user helper (037)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Migration 038: bảng CRM, trigger, RLS, `crm_team()`, `crm_log_interaction()`

**Files:**
- Create: `apps/internal_app/supabase/migrations/038_crm_core.sql`
- Test: `apps/internal_app/__tests__/lib/crm/migration-038.test.ts`

**Interfaces:**
- Consumes: `public.is_crm_user()` (037), `public.is_admin()` (006/008), `public.clients`, `public.eb3_cases`, `public.profiles`.
- Produces (Plan 2 dùng đúng các tên này):
  - Bảng `public.crm_prospects`, `public.crm_interactions`, `public.crm_stage_events`, `public.crm_channel_links` với các cột như SQL bên dưới.
  - Cột `public.clients.source_prospect_id uuid`.
  - `public.crm_team() RETURNS TABLE (id uuid, full_name text, role text)`: danh sách admin + sales, rỗng nếu người gọi không phải CRM user.
  - `public.crm_log_interaction(p_prospect_id uuid, p_interaction jsonb, p_stage jsonb DEFAULT NULL) RETURNS uuid`. `p_interaction`: `{occurred_at?: ISO, duration_minutes?: int, channel: key, topics?: key[], customer_questions?: string, notes_to_remember?: string}`. `p_stage`: `{stage: key (≠ signed), appointment_at?: ISO, lost_reason?: key, lost_note?: string}`. Mã lỗi: `crm_use_convert` (đặt signed), `crm_not_found`.
  - Lỗi trigger: `crm_signed_only_by_convert`, `crm_unsign_admin_only` (SQLSTATE 23514).

- [ ] **Step 1: Viết test (sẽ fail)**

```ts
// apps/internal_app/__tests__/lib/crm/migration-038.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/038_crm_core.sql'), 'utf8')

function quotedList(re: RegExp): string[] {
  const match = re.exec(sql)
  if (!match) throw new Error(`not found in 038: ${re}`)
  return match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

// The CRM app (Plan 2) keeps its own copy in apps/crm/src/lib/crm/stages.ts and
// tests it against this same file; these literals pin the database side.
const STAGES = ['new', 'consulting', 'hot', 'appointment', 'deciding', 'signed', 'lost']
const CHANNELS = ['call', 'messenger', 'zalo', 'in_person']
const TOPICS = ['cost', 'wait_time', 'documents', 'employer', 'location', 'dependents', 'visa_bulletin', 'other']
const LOST = ['not_eligible', 'declined', 'no_response', 'price', 'other']
const SOURCES = ['fb_ads', 'tiktok', 'referral', 'chatbotx', 'website', 'other']
const PROVIDERS = ['facebook', 'zalo', 'chatbotx', 'other']

describe('migration 038 keys', () => {
  it('knows the seven stages, in order', () => {
    expect(quotedList(/crm_prospects_stage_known CHECK \(stage IN \(([^)]*)\)\)/)).toEqual(STAGES)
  })
  it('knows the four channels', () => {
    expect(quotedList(/channel\s+text NOT NULL CHECK \(channel IN \(([^)]*)\)\)/)).toEqual(CHANNELS)
  })
  it('knows the eight topics', () => {
    expect(quotedList(/topics <@ ARRAY\[([^\]]*)\]::text\[\]/)).toEqual(TOPICS)
  })
  it('knows the lost reasons, sources and providers', () => {
    expect(quotedList(/lost_reason IN \(([^)]*)\)/)).toEqual(LOST)
    expect(quotedList(/source IN \(([^)]*)\)/)).toEqual(SOURCES)
    expect(quotedList(/provider\s+text NOT NULL CHECK \(provider IN \(([^)]*)\)\)/)).toEqual(PROVIDERS)
  })
})

describe('migration 038 access', () => {
  const tables = ['crm_prospects', 'crm_interactions', 'crm_stage_events', 'crm_channel_links']

  it.each(tables)('turns on RLS for %s', (t) => {
    expect(sql).toMatch(new RegExp(`ALTER TABLE public\\.${t}\\s+ENABLE ROW LEVEL SECURITY;`))
  })

  it('revokes everything from PUBLIC, anon and authenticated before granting', () => {
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.crm_prospects, public\.crm_interactions, public\.crm_stage_events, public\.crm_channel_links FROM PUBLIC, anon, authenticated;/)
  })

  it('never grants the system columns of crm_prospects to authenticated', () => {
    const grants = sql.match(/GRANT (?:INSERT|UPDATE) \(([^)]*)\) ON TABLE public\.crm_prospects TO authenticated;/g) ?? []
    expect(grants).toHaveLength(2)
    for (const g of grants) {
      for (const col of ['converted_client_id', 'converted_eb3_case_id', 'last_contacted_at', 'last_inbound_at', 'stage_changed_at', 'created_by', 'phone_normalized']) {
        expect(g).not.toContain(col)
      }
    }
  })

  it('never lets authenticated move an interaction to another prospect or rewrite its author', () => {
    const upd = /GRANT UPDATE \(([^)]*)\) ON TABLE public\.crm_interactions TO authenticated;/.exec(sql)
    expect(upd).not.toBeNull()
    expect(upd![1]).not.toContain('prospect_id')
    expect(upd![1]).not.toContain('author_id')
  })

  it('gates every policy on is_crm_user or is_admin, never on auth.role()', () => {
    expect(sql).not.toMatch(/auth\.role\(\)/)
    const policies = sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []
    expect(policies.length).toBeGreaterThanOrEqual(12)
    for (const p of policies) {
      expect(p).toMatch(/TO authenticated/)
      expect(p).toMatch(/is_crm_user\(\)|is_admin\(\)/)
    }
  })

  it('closes every definer function to anon', () => {
    // [^$]*? stops at the function body ($$), so a non-definer function never
    // borrows the SECURITY DEFINER of the next one.
    const definers = [...sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION public\.(\w+)\([^)]*\)\s*RETURNS[^$]*?SECURITY DEFINER/g)].map((m) => m[1])
    expect(definers.sort()).toEqual(['crm_log_stage_change', 'crm_team', 'crm_touch_last_contacted'])
    for (const fn of definers) {
      expect(sql).toMatch(new RegExp(`REVOKE EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) FROM PUBLIC, anon`))
    }
  })

  it('keeps signed reachable only through the convert function', () => {
    expect(sql).toMatch(/current_setting\('crm\.converting', true\)/)
    expect(sql).toMatch(/RAISE EXCEPTION 'crm_signed_only_by_convert'/)
    expect(sql).toMatch(/RAISE EXCEPTION 'crm_unsign_admin_only'/)
    expect(sql).toMatch(/CONSTRAINT crm_prospects_signed_has_client CHECK \(stage <> 'signed' OR converted_client_id IS NOT NULL\)/)
  })

  it('refuses to delete a client that a prospect was converted into', () => {
    expect(sql).toMatch(/converted_client_id\s+uuid UNIQUE REFERENCES public\.clients\(id\) ON DELETE RESTRICT/)
  })
})
```

- [ ] **Step 2: Chạy test, phải fail**

Run: `cd apps/internal_app && npx jest __tests__/lib/crm/migration-038.test.ts`
Expected: FAIL, `ENOENT ... 038_crm_core.sql`

- [ ] **Step 3: Viết migration**

```sql
-- 038_crm_core.sql
--
-- Manna CRM, phase 1. Spec: docs/superpowers/specs/2026-12-14-eb3-sales-crm-design.md §6
--
--   admin + sales  crm_prospects       SELECT / INSERT / UPDATE (hand-entered columns only)
--                  crm_interactions    SELECT / INSERT; UPDATE own (admin: all)
--                  crm_stage_events    SELECT (rows come from a trigger)
--                  crm_channel_links   SELECT / INSERT / UPDATE display_name
--   admin          DELETE on all four
--   anyone else    nothing (staff, client, N400 end-users are `authenticated` too)
--
-- System columns (converted_*, last_contacted_at, last_inbound_at,
-- stage_changed_at, created_by) are not granted to authenticated: only
-- definer triggers / functions write them, so a sales user cannot attach a
-- random client uuid to get past crm_prospects_signed_has_client.
-- 'signed' is set only by crm_convert_prospect (039), which raises the
-- crm.converting flag for the guard trigger; only admin may leave 'signed'.
-- Key lists mirror apps/crm/src/lib/crm/stages.ts; both sides are tested
-- against this file.

BEGIN;

-- ── tables ───────────────────────────────────────────────────────────────
CREATE TABLE public.crm_prospects (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name              text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 200),
  phone                  text CHECK (phone IS NULL OR char_length(phone) <= 40),
  phone_normalized       text GENERATED ALWAYS AS (NULLIF(regexp_replace(COALESCE(phone, ''), '\D', '', 'g'), '')) STORED,
  email                  text CHECK (email IS NULL OR char_length(email) <= 200),
  facebook_name          text CHECK (facebook_name IS NULL OR char_length(facebook_name) <= 200),
  facebook_url           text CHECK (facebook_url IS NULL OR char_length(facebook_url) <= 500),
  birth_year             smallint CHECK (birth_year IS NULL OR birth_year BETWEEN 1900 AND 2100),
  city                   text CHECK (city IS NULL OR char_length(city) <= 100),
  state_region           text CHECK (state_region IS NULL OR char_length(state_region) <= 100),
  residence              text CHECK (residence IS NULL OR residence IN ('vn', 'us')),
  has_spouse             boolean NOT NULL DEFAULT false,
  children_ages          smallint[] NOT NULL DEFAULT '{}' CHECK (
                           cardinality(children_ages) <= 15
                           AND array_position(children_ages, NULL) IS NULL
                           AND 0 <= ALL (children_ages) AND 60 >= ALL (children_ages)),
  source                 text CHECK (source IS NULL OR source IN ('fb_ads', 'tiktok', 'referral', 'chatbotx', 'website', 'other')),
  source_detail          text CHECK (source_detail IS NULL OR char_length(source_detail) <= 200),
  stage                  text NOT NULL DEFAULT 'new',
  appointment_at         timestamptz,
  lost_reason            text CHECK (lost_reason IS NULL OR lost_reason IN ('not_eligible', 'declined', 'no_response', 'price', 'other')),
  lost_note              text CHECK (lost_note IS NULL OR char_length(lost_note) <= 1000),
  owner_id               uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes                  text CHECK (notes IS NULL OR char_length(notes) <= 10000),
  last_contacted_at      timestamptz,
  last_inbound_at        timestamptz,
  stage_changed_at       timestamptz NOT NULL DEFAULT now(),
  converted_client_id    uuid UNIQUE REFERENCES public.clients(id) ON DELETE RESTRICT,
  converted_eb3_case_id  uuid REFERENCES public.eb3_cases(id) ON DELETE SET NULL,
  created_by             uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_prospects_stage_known CHECK (stage IN ('new', 'consulting', 'hot', 'appointment', 'deciding', 'signed', 'lost')),
  CONSTRAINT crm_prospects_lost_has_reason CHECK (stage <> 'lost' OR lost_reason IS NOT NULL),
  CONSTRAINT crm_prospects_signed_has_client CHECK (stage <> 'signed' OR converted_client_id IS NOT NULL)
);

CREATE INDEX crm_prospects_stage_owner_idx    ON public.crm_prospects (stage, owner_id);
CREATE INDEX crm_prospects_owner_id_idx       ON public.crm_prospects (owner_id);
CREATE INDEX crm_prospects_created_by_idx     ON public.crm_prospects (created_by);
CREATE INDEX crm_prospects_phone_norm_idx     ON public.crm_prospects (phone_normalized);
CREATE INDEX crm_prospects_facebook_url_idx   ON public.crm_prospects (facebook_url);
CREATE INDEX crm_prospects_eb3_case_idx       ON public.crm_prospects (converted_eb3_case_id);

CREATE TABLE public.crm_interactions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id         uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  occurred_at         timestamptz NOT NULL DEFAULT now() CHECK (occurred_at <= now() + interval '5 minutes'),
  duration_minutes    smallint CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 0 AND 600),
  channel             text NOT NULL CHECK (channel IN ('call', 'messenger', 'zalo', 'in_person')),
  topics              text[] NOT NULL DEFAULT '{}' CHECK (topics <@ ARRAY['cost', 'wait_time', 'documents', 'employer', 'location', 'dependents', 'visa_bulletin', 'other']::text[]),
  customer_questions  text CHECK (customer_questions IS NULL OR char_length(customer_questions) <= 5000),
  notes_to_remember   text CHECK (notes_to_remember IS NULL OR char_length(notes_to_remember) <= 5000),
  author_id           uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_interactions_prospect_occurred_idx ON public.crm_interactions (prospect_id, occurred_at DESC);
CREATE INDEX crm_interactions_author_id_idx         ON public.crm_interactions (author_id);

CREATE TABLE public.crm_stage_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id  uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  from_stage   text,
  to_stage     text NOT NULL,
  author_id    uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_stage_events_prospect_idx  ON public.crm_stage_events (prospect_id, created_at DESC);
CREATE INDEX crm_stage_events_author_id_idx ON public.crm_stage_events (author_id);

CREATE TABLE public.crm_channel_links (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id   uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  provider      text NOT NULL CHECK (provider IN ('facebook', 'zalo', 'chatbotx', 'other')),
  external_id   text NOT NULL CHECK (char_length(btrim(external_id)) BETWEEN 1 AND 200),
  display_name  text CHECK (display_name IS NULL OR char_length(display_name) <= 200),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_channel_links_provider_external_key UNIQUE (provider, external_id)
);

CREATE INDEX crm_channel_links_prospect_idx ON public.crm_channel_links (prospect_id);

-- A label, not an access grant (same idea as clients.source_lead_id, 015).
ALTER TABLE public.clients
  ADD COLUMN source_prospect_id uuid REFERENCES public.crm_prospects(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX clients_source_prospect_id_key
  ON public.clients (source_prospect_id) WHERE source_prospect_id IS NOT NULL;

-- ── triggers ─────────────────────────────────────────────────────────────
CREATE FUNCTION public.crm_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_touch_updated_at() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_touch
  BEFORE UPDATE ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_touch_updated_at();
CREATE TRIGGER crm_interactions_touch
  BEFORE UPDATE ON public.crm_interactions
  FOR EACH ROW EXECUTE FUNCTION public.crm_touch_updated_at();

-- Runs as the caller (no definer): is_admin() must see the real auth.uid().
CREATE FUNCTION public.crm_guard_stage()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    IF NEW.stage = 'signed' AND COALESCE(current_setting('crm.converting', true), '') <> 'on' THEN
      RAISE EXCEPTION 'crm_signed_only_by_convert' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.stage = 'signed' AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'crm_unsign_admin_only' USING ERRCODE = 'check_violation';
    END IF;
    NEW.stage_changed_at := now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_guard_stage() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_guard_stage
  BEFORE UPDATE OF stage ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_guard_stage();

-- Definer: crm_stage_events has no INSERT grant for anyone.
CREATE FUNCTION public.crm_log_stage_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.crm_stage_events (prospect_id, from_stage, to_stage)
    VALUES (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.stage END, NEW.stage);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_log_stage_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_log_stage
  AFTER INSERT OR UPDATE OF stage ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_log_stage_change();

-- Definer: last_contacted_at is not granted to authenticated. Recomputed as
-- max(occurred_at), so editing or deleting an interaction stays correct.
-- prospect_id of an interaction cannot change (no UPDATE grant on it).
CREATE FUNCTION public.crm_touch_last_contacted()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prospect uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_prospect := OLD.prospect_id;
  ELSE
    v_prospect := NEW.prospect_id;
  END IF;
  UPDATE public.crm_prospects
     SET last_contacted_at = (SELECT max(occurred_at) FROM public.crm_interactions WHERE prospect_id = v_prospect)
   WHERE id = v_prospect;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_touch_last_contacted() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_interactions_touch_prospect
  AFTER INSERT OR UPDATE OF occurred_at OR DELETE ON public.crm_interactions
  FOR EACH ROW EXECUTE FUNCTION public.crm_touch_last_contacted();

-- ── access ───────────────────────────────────────────────────────────────
ALTER TABLE public.crm_prospects     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_interactions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_stage_events  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_channel_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.crm_prospects, public.crm_interactions, public.crm_stage_events, public.crm_channel_links FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.crm_prospects, public.crm_interactions, public.crm_stage_events, public.crm_channel_links TO service_role;

GRANT SELECT, DELETE ON TABLE public.crm_prospects TO authenticated;
GRANT INSERT (full_name, phone, email, facebook_name, facebook_url, birth_year, city, state_region, residence, has_spouse, children_ages, source, source_detail, stage, appointment_at, lost_reason, lost_note, owner_id, notes) ON TABLE public.crm_prospects TO authenticated;
GRANT UPDATE (full_name, phone, email, facebook_name, facebook_url, birth_year, city, state_region, residence, has_spouse, children_ages, source, source_detail, stage, appointment_at, lost_reason, lost_note, owner_id, notes) ON TABLE public.crm_prospects TO authenticated;

GRANT SELECT, DELETE ON TABLE public.crm_interactions TO authenticated;
GRANT INSERT (prospect_id, occurred_at, duration_minutes, channel, topics, customer_questions, notes_to_remember) ON TABLE public.crm_interactions TO authenticated;
GRANT UPDATE (occurred_at, duration_minutes, channel, topics, customer_questions, notes_to_remember) ON TABLE public.crm_interactions TO authenticated;

GRANT SELECT, DELETE ON TABLE public.crm_stage_events TO authenticated;

GRANT SELECT, DELETE ON TABLE public.crm_channel_links TO authenticated;
GRANT INSERT (prospect_id, provider, external_id, display_name) ON TABLE public.crm_channel_links TO authenticated;
GRANT UPDATE (display_name) ON TABLE public.crm_channel_links TO authenticated;

CREATE POLICY "crm_prospects crm read" ON public.crm_prospects
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_prospects crm insert" ON public.crm_prospects
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_crm_user()));
CREATE POLICY "crm_prospects crm update" ON public.crm_prospects
  FOR UPDATE TO authenticated USING ((SELECT public.is_crm_user())) WITH CHECK ((SELECT public.is_crm_user()));
CREATE POLICY "crm_prospects admin delete" ON public.crm_prospects
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

CREATE POLICY "crm_interactions crm read" ON public.crm_interactions
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_interactions crm insert own" ON public.crm_interactions
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_crm_user()) AND author_id = (SELECT auth.uid()));
CREATE POLICY "crm_interactions author or admin update" ON public.crm_interactions
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()) OR ((SELECT public.is_crm_user()) AND author_id = (SELECT auth.uid())))
  WITH CHECK ((SELECT public.is_admin()) OR ((SELECT public.is_crm_user()) AND author_id = (SELECT auth.uid())));
CREATE POLICY "crm_interactions admin delete" ON public.crm_interactions
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

CREATE POLICY "crm_stage_events crm read" ON public.crm_stage_events
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_stage_events admin delete" ON public.crm_stage_events
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

CREATE POLICY "crm_channel_links crm read" ON public.crm_channel_links
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_channel_links crm insert" ON public.crm_channel_links
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_crm_user()));
CREATE POLICY "crm_channel_links crm update" ON public.crm_channel_links
  FOR UPDATE TO authenticated USING ((SELECT public.is_crm_user())) WITH CHECK ((SELECT public.is_crm_user()));
CREATE POLICY "crm_channel_links admin delete" ON public.crm_channel_links
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── functions ────────────────────────────────────────────────────────────
-- Owner picker + author names. profiles RLS only shows a user their own row,
-- so the CRM reads names through here. Empty for non-CRM callers.
CREATE FUNCTION public.crm_team()
RETURNS TABLE (id uuid, full_name text, role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name, p.role
    FROM public.profiles p
   WHERE public.is_crm_user() AND p.role IN ('admin', 'sales')
   ORDER BY p.full_name NULLS LAST, p.id;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_team() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_team() TO authenticated;

-- One transaction for "log a conversation and maybe move the stage".
-- INVOKER: RLS and column grants apply to the caller as usual.
CREATE FUNCTION public.crm_log_interaction(p_prospect_id uuid, p_interaction jsonb, p_stage jsonb DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_stage text := p_stage ->> 'stage';
BEGIN
  IF v_stage = 'signed' THEN
    RAISE EXCEPTION 'crm_use_convert' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.crm_interactions (prospect_id, occurred_at, duration_minutes, channel, topics, customer_questions, notes_to_remember)
  VALUES (
    p_prospect_id,
    COALESCE((p_interaction ->> 'occurred_at')::timestamptz, now()),
    (p_interaction ->> 'duration_minutes')::smallint,
    p_interaction ->> 'channel',
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_interaction -> 'topics', '[]'::jsonb))),
    NULLIF(btrim(p_interaction ->> 'customer_questions'), ''),
    NULLIF(btrim(p_interaction ->> 'notes_to_remember'), '')
  )
  RETURNING id INTO v_id;

  IF v_stage IS NOT NULL THEN
    UPDATE public.crm_prospects
       SET stage          = v_stage,
           appointment_at = CASE WHEN v_stage = 'appointment' THEN (p_stage ->> 'appointment_at')::timestamptz ELSE appointment_at END,
           lost_reason    = CASE WHEN v_stage = 'lost' THEN p_stage ->> 'lost_reason' END,
           lost_note      = CASE WHEN v_stage = 'lost' THEN NULLIF(btrim(p_stage ->> 'lost_note'), '') END
     WHERE id = p_prospect_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'crm_not_found' USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_log_interaction(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_log_interaction(uuid, jsonb, jsonb) TO authenticated;

COMMIT;
```

- [ ] **Step 4: Chạy test, phải pass**

Run: `cd apps/internal_app && npx jest __tests__/lib/crm/migration-038.test.ts`
Expected: PASS

- [ ] **Step 5: Áp migration**

MCP `apply_migration` name `crm_core`, nội dung file 038. Nếu bị từ chối thì owner chạy trong SQL editor. Migration này chỉ tạo mới, chưa có dữ liệu, nên không cần chạy thử trước. Ma trận ở Step 6 chạy trên bảng thật và tự rollback.

- [ ] **Step 6: Ma trận quyền trên prod (tự rollback, không để lại dữ liệu)**

MCP `execute_sql`:

```sql
DO $$
DECLARE
  v_admin  uuid := (SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1);
  v_staff  uuid := (SELECT id FROM public.profiles WHERE role = 'staff' LIMIT 1);
  v_client uuid := (SELECT id FROM public.profiles WHERE role = 'client' ORDER BY created_at LIMIT 1);
  v_sales  uuid := (SELECT id FROM public.profiles WHERE role = 'client' ORDER BY created_at DESC LIMIT 1);
  v_pid uuid;
  v_iid uuid;
  who text;
  uid uuid;
  t text;
  n int;
  ts timestamptz;
  out text := '';
BEGIN
  UPDATE public.profiles SET role = 'sales' WHERE id = v_sales;  -- borrowed for this block only
  INSERT INTO public.crm_prospects (full_name, phone) VALUES ('Matrix test', '(713) 555-0100') RETURNING id INTO v_pid;
  out := out || format('norm=%s ', (SELECT phone_normalized FROM public.crm_prospects WHERE id = v_pid));

  -- 1. who can see what
  FOREACH who IN ARRAY ARRAY['admin', 'sales', 'staff', 'client', 'anon'] LOOP
    uid := CASE who WHEN 'admin' THEN v_admin WHEN 'sales' THEN v_sales WHEN 'staff' THEN v_staff WHEN 'client' THEN v_client END;
    PERFORM set_config('request.jwt.claims', CASE WHEN uid IS NULL THEN '' ELSE json_build_object('sub', uid, 'role', 'authenticated')::text END, true);
    PERFORM set_config('role', CASE WHEN who = 'anon' THEN 'anon' ELSE 'authenticated' END, true);
    FOREACH t IN ARRAY ARRAY['crm_prospects', 'crm_interactions', 'crm_stage_events', 'crm_channel_links', 'clients', 'eb3_cases', 'payments'] LOOP
      BEGIN
        EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
        out := out || format('%s:%s=%s ', who, t, n);
      EXCEPTION WHEN insufficient_privilege THEN out := out || format('%s:%s=DENIED ', who, t);
      END;
    END LOOP;
    BEGIN
      INSERT INTO public.crm_prospects (full_name) VALUES ('Matrix insert');
      out := out || format('%s:insert=OK ', who);
    EXCEPTION WHEN insufficient_privilege THEN out := out || format('%s:insert=DENIED ', who);
    END;
    BEGIN
      SELECT count(*) INTO n FROM public.crm_team();
      out := out || format('%s:team=%s ', who, n);
    EXCEPTION WHEN insufficient_privilege THEN out := out || format('%s:team=DENIED ', who);
    END;
    PERFORM set_config('role', 'postgres', true);
  END LOOP;

  -- 2. sales: system columns, signed, interactions, last_contacted_at, stage log
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_sales, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  BEGIN
    UPDATE public.crm_prospects SET converted_client_id = gen_random_uuid() WHERE id = v_pid;
    out := out || 'sales:set_converted=ALLOWED!! ';
  EXCEPTION WHEN insufficient_privilege THEN out := out || 'sales:set_converted=DENIED ';
  END;
  BEGIN
    UPDATE public.crm_prospects SET stage = 'signed' WHERE id = v_pid;
    out := out || 'sales:set_signed=ALLOWED!! ';
  EXCEPTION WHEN check_violation THEN out := out || format('sales:set_signed=%s ', SQLERRM);
  END;
  v_iid := public.crm_log_interaction(v_pid, jsonb_build_object('channel', 'call', 'occurred_at', now() - interval '2 days', 'topics', jsonb_build_array('cost', 'dependents'), 'customer_questions', 'Con 14 tuổi đi kịp không?'), jsonb_build_object('stage', 'hot'));
  PERFORM public.crm_log_interaction(v_pid, jsonb_build_object('channel', 'zalo', 'occurred_at', now() - interval '1 day'));
  BEGIN
    PERFORM public.crm_log_interaction(v_pid, jsonb_build_object('channel', 'call'), jsonb_build_object('stage', 'signed'));
    out := out || 'sales:rpc_signed=ALLOWED!! ';
  EXCEPTION WHEN check_violation THEN out := out || format('sales:rpc_signed=%s ', SQLERRM);
  END;
  BEGIN
    PERFORM public.crm_log_interaction(v_pid, jsonb_build_object('channel', 'fax'));
    out := out || 'sales:bad_channel=ALLOWED!! ';
  EXCEPTION WHEN check_violation THEN out := out || 'sales:bad_channel=REJECTED ';
  END;
  BEGIN
    PERFORM public.crm_log_interaction(v_pid, jsonb_build_object('channel', 'call', 'occurred_at', now() + interval '1 hour'));
    out := out || 'sales:future=ALLOWED!! ';
  EXCEPTION WHEN check_violation THEN out := out || 'sales:future=REJECTED ';
  END;
  BEGIN
    PERFORM public.crm_log_interaction(v_pid, jsonb_build_object('channel', 'call'), jsonb_build_object('stage', 'lost'));
    out := out || 'sales:lost_no_reason=ALLOWED!! ';
  EXCEPTION WHEN check_violation THEN out := out || 'sales:lost_no_reason=REJECTED ';
  END;
  BEGIN
    DELETE FROM public.crm_interactions WHERE id = v_iid;
    GET DIAGNOSTICS n = ROW_COUNT;
    out := out || format('sales:delete_interaction_rows=%s ', n);
  EXCEPTION WHEN insufficient_privilege THEN out := out || 'sales:delete_interaction=DENIED ';
  END;
  PERFORM set_config('role', 'postgres', true);

  SELECT last_contacted_at INTO ts FROM public.crm_prospects WHERE id = v_pid;
  out := out || format('last_contacted_is_1d=%s ', ts BETWEEN now() - interval '1 day 1 minute' AND now() - interval '23 hours 59 minutes');
  out := out || format('stage=%s events=%s ', (SELECT stage FROM public.crm_prospects WHERE id = v_pid), (SELECT string_agg(coalesce(from_stage, '-') || '>' || to_stage, ',' ORDER BY created_at) FROM public.crm_stage_events WHERE prospect_id = v_pid));

  -- 3. admin deletes an interaction → last_contacted_at recomputed; delete all → NULL
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  DELETE FROM public.crm_interactions WHERE id = v_iid;
  PERFORM set_config('role', 'postgres', true);
  out := out || format('after_del_is_1d=%s ', (SELECT last_contacted_at BETWEEN now() - interval '1 day 1 minute' AND now() - interval '23 hours 59 minutes' FROM public.crm_prospects WHERE id = v_pid));
  DELETE FROM public.crm_interactions WHERE prospect_id = v_pid;
  out := out || format('after_del_all=%s ', coalesce((SELECT last_contacted_at::text FROM public.crm_prospects WHERE id = v_pid), 'NULL'));

  RAISE EXCEPTION 'RESULT %', out;
END $$;
```

Expected (đọc trong thông báo lỗi `RESULT ...`):

| Mục | Phải thấy |
|---|---|
| `norm` | `7135550100` |
| admin | `crm_prospects=1`, các bảng crm khác ≥ 0, `insert=OK`, `team` ≥ 2 |
| sales | `crm_prospects` ≥ 1, `clients=0`, `eb3_cases=0`, `payments=0`, `insert=OK`, `team` ≥ 2 |
| staff | mọi bảng `crm_*` `=0`, `insert=DENIED`, `team=0` |
| client | mọi bảng `crm_*` `=0`, `insert=DENIED`, `team=0` |
| anon | mọi bảng `=DENIED`, `insert=DENIED`, `team=DENIED` |
| sales:set_converted | `DENIED` |
| sales:set_signed | `crm_signed_only_by_convert` |
| sales:rpc_signed | `crm_use_convert` |
| sales:bad_channel / future / lost_no_reason | `REJECTED` |
| sales:delete_interaction_rows | `0` (RLS ẩn, không xóa được) |
| last_contacted_is_1d | `t` (lần mới nhất là 1 ngày trước, không phải 2) |
| stage / events | `stage=hot events=->new,new>hot` |
| after_del_is_1d | `t` |
| after_del_all | `NULL` |

Bất kỳ dòng nào có `ALLOWED!!`, hoặc staff/client thấy số > 0 ở bảng `crm_*`, là **lỗi bảo mật**: dừng lại, sửa migration bằng một migration mới, chạy lại ma trận. Không qua Task 4.

Sau đó xác nhận không để lại gì:

```sql
SELECT (SELECT count(*) FROM public.crm_prospects) AS prospects,
       (SELECT count(*) FROM public.profiles WHERE role = 'sales') AS sales_users;
```

Expected: `0, 0`.

- [ ] **Step 7: Advisors**

MCP `get_advisors` loại `security` và `performance`. Expected: không có cảnh báo mới về bảng/hàm `crm_*` (RLS bật đủ, không có FK thiếu index, không có hàm definer mở cho anon). Nếu có cảnh báo "unindexed foreign key" cho một FK `crm_*` thì thêm index trong migration sửa tiếp theo.

- [ ] **Step 8: Commit**

```bash
git add apps/internal_app/supabase/migrations/038_crm_core.sql apps/internal_app/__tests__/lib/crm/migration-038.test.ts
git commit -m "feat(db): CRM prospects, interactions, stage log and channel links (038)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Migration 039: `crm_convert_prospect()`

**Files:**
- Create: `apps/internal_app/supabase/migrations/039_crm_convert.sql`
- Test: `apps/internal_app/__tests__/lib/crm/migration-039.test.ts`

**Interfaces:**
- Consumes: bảng/cột/trigger của 038 (`crm.converting`, `clients.source_prospect_id`), `public.eb3_cases`, `public.eb3_events` (kind `note`).
- Produces: `public.crm_convert_prospect(p_prospect_id uuid, p_first_name text, p_last_name text, p_dob date, p_path text) RETURNS jsonb` → `{client_id: uuid, eb3_case_id: uuid, already: boolean}`. Mã lỗi (`SQLERRM`): `not_allowed` (42501), `bad_input` (22023), `not_found` (P0002), `prospect_lost` (P0001).

- [ ] **Step 1: Viết test (sẽ fail)**

```ts
// apps/internal_app/__tests__/lib/crm/migration-039.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/039_crm_convert.sql'), 'utf8')
const body = /AS \$\$([\s\S]*?)\$\$;/.exec(sql)?.[1] ?? ''

describe('migration 039 convert', () => {
  it('is a definer function closed to anon and open to authenticated', () => {
    expect(sql).toMatch(/SECURITY DEFINER SET search_path = public/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_convert_prospect\(uuid, text, text, date, text\) FROM PUBLIC, anon;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_convert_prospect\(uuid, text, text, date, text\) TO authenticated;/)
  })

  it('checks is_crm_user before touching any table', () => {
    const guard = body.indexOf('IF NOT public.is_crm_user()')
    expect(guard).toBeGreaterThan(-1)
    for (const write of ['SELECT * INTO', 'INSERT INTO public.clients', 'INSERT INTO public.eb3_cases']) {
      expect(body.indexOf(write)).toBeGreaterThan(guard)
    }
  })

  it('locks the prospect row and returns the earlier result on a second call', () => {
    expect(body).toMatch(/FOR UPDATE;/)
    expect(body).toMatch(/IF v_row\.converted_client_id IS NOT NULL THEN[\s\S]*'already', true/)
  })

  it('raises the converting flag only around its own update', () => {
    const on = body.indexOf("set_config('crm.converting', 'on', true)")
    const upd = body.indexOf("SET stage = 'signed'")
    const off = body.indexOf("set_config('crm.converting', 'off', true)")
    expect(on).toBeGreaterThan(-1)
    expect(upd).toBeGreaterThan(on)
    expect(off).toBeGreaterThan(upd)
  })

  it('starts the EB-3 case at screening on a known path', () => {
    expect(body).toMatch(/p_path NOT IN \('vn_consular', 'us_aos'\)/)
    expect(body).toMatch(/VALUES \(v_client, 'screening', p_path\)/)
  })
})
```

- [ ] **Step 2: Chạy test, phải fail**

Run: `cd apps/internal_app && npx jest __tests__/lib/crm/migration-039.test.ts`
Expected: FAIL, `ENOENT ... 039_crm_convert.sql`

- [ ] **Step 3: Viết migration**

```sql
-- 039_crm_convert.sql
--
-- Manna CRM, phase 4. Spec §4.2 + docs/superpowers/specs/crm-L4.md §B.
--
-- Sales cannot read or write clients / eb3_cases, so "Đã ký" goes through this
-- one definer function: it checks is_crm_user() first, locks the prospect
-- row, and either returns the earlier result (double click, retry) or creates
-- client + EB-3 case + a timeline note and marks the prospect signed, all in
-- the caller's transaction. Dependents are NOT created (eb3_dependents needs
-- full names); their count and ages go into the note.

BEGIN;

CREATE FUNCTION public.crm_convert_prospect(p_prospect_id uuid, p_first_name text, p_last_name text, p_dob date, p_path text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_row     public.crm_prospects;
  v_client  uuid;
  v_case    uuid;
  v_kids    text;
  v_total   int;
BEGIN
  IF NOT public.is_crm_user() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_path IS NULL OR p_path NOT IN ('vn_consular', 'us_aos')
     OR char_length(btrim(COALESCE(p_first_name, ''))) NOT BETWEEN 1 AND 100
     OR char_length(btrim(COALESCE(p_last_name, ''))) NOT BETWEEN 1 AND 100
     OR p_dob IS NULL OR p_dob < DATE '1900-01-01' OR p_dob >= current_date THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.crm_prospects WHERE id = p_prospect_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.converted_client_id IS NOT NULL THEN
    RETURN jsonb_build_object('client_id', v_row.converted_client_id, 'eb3_case_id', v_row.converted_eb3_case_id, 'already', true);
  END IF;
  IF v_row.stage = 'lost' THEN
    RAISE EXCEPTION 'prospect_lost' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.clients (first_name, last_name, date_of_birth, phone, email, address, source_prospect_id)
  VALUES (
    btrim(p_first_name),
    btrim(p_last_name),
    p_dob,
    v_row.phone,
    v_row.email,
    CASE WHEN v_row.city IS NULL AND v_row.state_region IS NULL THEN NULL
         ELSE jsonb_strip_nulls(jsonb_build_object('city', v_row.city, 'state', v_row.state_region)) END,
    v_row.id
  )
  RETURNING id INTO v_client;

  INSERT INTO public.eb3_cases (client_id, stage, path)
  VALUES (v_client, 'screening', p_path)
  RETURNING id INTO v_case;

  v_total := 1 + (CASE WHEN v_row.has_spouse THEN 1 ELSE 0 END) + cardinality(v_row.children_ages);
  v_kids := CASE WHEN cardinality(v_row.children_ages) = 0 THEN 'không'
                 ELSE array_to_string(v_row.children_ages, ', ') || ' tuổi' END;
  INSERT INTO public.eb3_events (eb3_case_id, kind, body)
  VALUES (v_case, 'note', format('Từ CRM: %s người nộp (vợ/chồng: %s; con: %s). Nguồn: %s.',
                                 v_total,
                                 CASE WHEN v_row.has_spouse THEN 'có' ELSE 'không' END,
                                 v_kids,
                                 COALESCE(v_row.source, 'không rõ')));

  PERFORM set_config('crm.converting', 'on', true);
  UPDATE public.crm_prospects
     SET stage = 'signed', converted_client_id = v_client, converted_eb3_case_id = v_case
   WHERE id = v_row.id;
  PERFORM set_config('crm.converting', 'off', true);

  RETURN jsonb_build_object('client_id', v_client, 'eb3_case_id', v_case, 'already', false);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.crm_convert_prospect(uuid, text, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_convert_prospect(uuid, text, text, date, text) TO authenticated;

COMMIT;
```

- [ ] **Step 4: Chạy test, phải pass**

Run: `cd apps/internal_app && npx jest __tests__/lib/crm/migration-039.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Áp migration**

MCP `apply_migration` name `crm_convert`, nội dung file 039 (fallback: SQL editor).

- [ ] **Step 6: Kiểm tra chuyển đổi trên prod (tự rollback)**

MCP `execute_sql`:

```sql
DO $$
DECLARE
  v_admin  uuid := (SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1);
  v_staff  uuid := (SELECT id FROM public.profiles WHERE role = 'staff' LIMIT 1);
  v_sales  uuid := (SELECT id FROM public.profiles WHERE role = 'client' ORDER BY created_at DESC LIMIT 1);
  v_pid uuid;
  v_lost uuid;
  r1 jsonb;
  r2 jsonb;
  n int;
  out text := '';
BEGIN
  UPDATE public.profiles SET role = 'sales' WHERE id = v_sales;
  INSERT INTO public.crm_prospects (full_name, phone, city, state_region, has_spouse, children_ages, source, stage)
  VALUES ('Convert test', '7135550100', 'Houston', 'TX', true, '{14,22}', 'fb_ads', 'deciding') RETURNING id INTO v_pid;
  INSERT INTO public.crm_prospects (full_name, stage, lost_reason) VALUES ('Lost test', 'lost', 'declined') RETURNING id INTO v_lost;

  -- staff and anon are refused
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  BEGIN
    PERFORM public.crm_convert_prospect(v_pid, 'An', 'Nguyen', DATE '1985-03-02', 'vn_consular');
    out := out || 'staff=ALLOWED!! ';
  EXCEPTION WHEN insufficient_privilege THEN out := out || format('staff=%s ', SQLERRM);
  END;
  PERFORM set_config('role', 'anon', true);
  BEGIN
    PERFORM public.crm_convert_prospect(v_pid, 'An', 'Nguyen', DATE '1985-03-02', 'vn_consular');
    out := out || 'anon=ALLOWED!! ';
  EXCEPTION WHEN insufficient_privilege THEN out := out || 'anon=DENIED ';
  END;
  PERFORM set_config('role', 'postgres', true);

  -- sales converts twice; bad input and lost are refused
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_sales, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  BEGIN
    PERFORM public.crm_convert_prospect(v_pid, 'An', 'Nguyen', current_date, 'vn_consular');
    out := out || 'future_dob=ALLOWED!! ';
  EXCEPTION WHEN invalid_parameter_value THEN out := out || format('future_dob=%s ', SQLERRM);
  END;
  BEGIN
    PERFORM public.crm_convert_prospect(v_lost, 'B', 'Tran', DATE '1980-01-01', 'us_aos');
    out := out || 'lost=ALLOWED!! ';
  EXCEPTION WHEN raise_exception THEN out := out || format('lost=%s ', SQLERRM);
  END;
  r1 := public.crm_convert_prospect(v_pid, ' An ', 'Nguyen', DATE '1985-03-02', 'vn_consular');
  r2 := public.crm_convert_prospect(v_pid, 'Other', 'Name', DATE '1990-01-01', 'us_aos');
  out := out || format('r1_already=%s r2_already=%s same_client=%s same_case=%s ',
                       r1 ->> 'already', r2 ->> 'already', r1 ->> 'client_id' = r2 ->> 'client_id', r1 ->> 'eb3_case_id' = r2 ->> 'eb3_case_id');
  SELECT count(*) INTO n FROM public.clients;
  out := out || format('sales_sees_clients=%s ', n);
  BEGIN
    UPDATE public.crm_prospects SET stage = 'hot' WHERE id = v_pid;
    out := out || 'sales_unsign=ALLOWED!! ';
  EXCEPTION WHEN check_violation THEN out := out || format('sales_unsign=%s ', SQLERRM);
  END;
  PERFORM set_config('role', 'postgres', true);

  out := out || format('clients_for_prospect=%s ', (SELECT count(*) FROM public.clients WHERE source_prospect_id = v_pid));
  out := out || format('client=%s ', (SELECT first_name || '|' || last_name || '|' || date_of_birth || '|' || coalesce(address::text, '-') FROM public.clients WHERE source_prospect_id = v_pid));
  out := out || format('case=%s ', (SELECT stage || '|' || path FROM public.eb3_cases WHERE id = (r1 ->> 'eb3_case_id')::uuid));
  out := out || format('note=%s ', (SELECT body FROM public.eb3_events WHERE eb3_case_id = (r1 ->> 'eb3_case_id')::uuid AND kind = 'note'));
  out := out || format('prospect=%s ', (SELECT stage FROM public.crm_prospects WHERE id = v_pid));
  out := out || format('events=%s ', (SELECT string_agg(coalesce(from_stage, '-') || '>' || to_stage, ',' ORDER BY created_at) FROM public.crm_stage_events WHERE prospect_id = v_pid));
  BEGIN
    DELETE FROM public.clients WHERE id = (r1 ->> 'client_id')::uuid;
    out := out || 'client_delete=ALLOWED!! ';
  EXCEPTION WHEN foreign_key_violation THEN out := out || 'client_delete=RESTRICTED ';
  END;

  -- admin may leave signed
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  UPDATE public.crm_prospects SET stage = 'deciding' WHERE id = v_pid;
  PERFORM set_config('role', 'postgres', true);
  out := out || format('admin_unsign=%s ', (SELECT stage FROM public.crm_prospects WHERE id = v_pid));

  RAISE EXCEPTION 'RESULT %', out;
END $$;
```

Expected:

| Mục | Phải thấy |
|---|---|
| staff | `not_allowed` |
| anon | `DENIED` |
| future_dob | `bad_input` |
| lost | `prospect_lost` |
| r1_already / r2_already | `false` / `true` |
| same_client / same_case | `t` / `t` |
| sales_sees_clients | `0` |
| sales_unsign | `crm_unsign_admin_only` |
| clients_for_prospect | `1` |
| client | `An\|Nguyen\|1985-03-02\|{"city": "Houston", "state": "TX"}` |
| case | `screening\|vn_consular` |
| note | `Từ CRM: 4 người nộp (vợ/chồng: có; con: 14, 22 tuổi). Nguồn: fb_ads.` |
| prospect | `signed` |
| events | `->deciding,deciding>signed` |
| client_delete | `RESTRICTED` |
| admin_unsign | `deciding` |

Nếu INSERT vào `clients` hoặc `eb3_cases` lỗi vì một ràng buộc/cột bắt buộc mà spec không biết, đọc lỗi, sửa hàm bằng một migration mới (`040_crm_convert_fix.sql`), chạy lại khối. Mọi dòng `ALLOWED!!` là lỗi bảo mật.

Sau đó xác nhận không để lại gì:

```sql
SELECT (SELECT count(*) FROM public.crm_prospects) AS prospects,
       (SELECT count(*) FROM public.clients WHERE source_prospect_id IS NOT NULL) AS converted_clients,
       (SELECT count(*) FROM public.profiles WHERE role = 'sales') AS sales_users;
```

Expected: `0, 0, 0`. Rồi `get_advisors` loại `security`: không có cảnh báo mới về `crm_convert_prospect`.

- [ ] **Step 7: Commit**

```bash
git add apps/internal_app/supabase/migrations/039_crm_convert.sql apps/internal_app/__tests__/lib/crm/migration-039.test.ts
git commit -m "feat(db): convert a CRM prospect into client and EB-3 case (039)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Runbook cho owner + ROADMAP

**Files:**
- Create: `docs/crm/runbook.md`
- Modify: `docs/ROADMAP.md` (mục 📌 Việc cần làm + bảng "Bản đồ 3 app")

- [ ] **Step 1: Viết runbook**

```markdown
# Manna CRM — runbook cho owner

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
Database chặn xóa (ON DELETE RESTRICT), và trigger chỉ cho admin đã đăng nhập đưa khách ra khỏi Đã ký (SQL editor không có `auth.uid()`). Trong SQL editor, thay `<client id>`:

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
```

- [ ] **Step 2: Cập nhật ROADMAP**

Trong `docs/ROADMAP.md`:
- Mục 📌 Việc cần làm, phần owner, thêm: `- [ ] CRM: tạo tài khoản sale theo docs/crm/runbook.md (sau khi Plan 2 deploy crm.mannaos.com)`.
- Thêm dòng `**CRM** (crm.mannaos.com)` vào bảng "Bản đồ 3 app" (đổi tên bảng thành "Bản đồ 4 app" nếu tiêu đề ghi số), cột trạng thái: `DB xong (037–039 trên prod, ma trận 5 vai trò sạch); app chưa dựng (Plan 2)`.
- Thêm vào danh sách giai đoạn: `- [x] CRM Plan 1: vai trò sales + DB (037–039)`.

- [ ] **Step 3: Commit**

```bash
git add docs/crm/runbook.md docs/ROADMAP.md
git commit -m "docs(crm): owner runbook and roadmap for the CRM database

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
