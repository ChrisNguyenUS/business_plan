# CRM Push Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho owner:** 6 phần: (1) máy gửi thông báo, (2) database 058, (3) cho điện thoại cài CRM như app, (4) nút chuông bật/tắt/gửi thử, (5) lịch chạy 059 + hướng dẫn cho sale, (6) đưa lên thật. Phần 1–5 không ảnh hưởng CRM đang chạy: chưa đặt khóa thì nút chuông không hiện. Phần 6 cần owner tạo khóa, chạy 2 file SQL và thử trên điện thoại.

**Goal:** A salesperson's phone shows a notification when their customer writes, when a follow-up is due, and 30 minutes before an appointment.

**Architecture:** pg_cron calls `crm_push_tick()` every minute; it finds due events by state, queues them in `crm_push_queue`, and calls the Edge Function `crm-push-send` through pg_net only when something is ready. The function claims rows, encrypts and sends them with VAPID, and records the result. The CRM app adds a manifest, a push-only service worker and a bell to turn it on per device.

**Tech Stack:** Supabase (Postgres, pg_cron, pg_net, Vault, Edge Functions on Deno), `npm:web-push@3.6.7`, Next.js 16.4.5, React 19, Jest 29, Deno test + PGlite.

**Spec:** `docs/superpowers/specs/2026-12-29-crm-push-notifications-design.md`

All code below was drafted and run before this plan was written: Deno tests 15/15 (SQL) and 8/8 (function), CRM `tsc` and `eslint` clean, CRM jest passing with the new tests. A local run also reached Google's push server with a made-up device and got the expected `410`. Not yet proven: the hosted Edge Runtime (Task 1), `next build` (Task 4), real phones (Task 6).

## Corrections after review

The code blocks of Tasks 2 and 3 below are the first draft; the repository is right where they differ:

- Task 2: claim skips a row whose `send_after` is over 60 minutes old; a sent chat notification counts for every message up to that moment.
- Task 2: a device counts only while the sign-in that saved it still exists in `auth.sessions` (`session_id` column).
- Task 4: `client.ts` was reworked in review (sign-out never waits for the server; a running resync cannot undo "Tắt").
- Task 5: the runbook section was rewritten.
- Task 3: `sw.js` asks open windows which page they show instead of trusting `WindowClient.url`, and opens a full same-origin address.

## Global Constraints

- Monorepo isolation: app code only in `apps/crm`; database and Edge Functions only in `apps/internal_app/supabase`. Do not touch `apps/website`, `crm_ingest_chat` or `crm-chatbotx-sync`.
- Migrations are **058** and **059**. The owner runs them in the Supabase SQL editor; never apply them with a tool. No word `DROP` in them.
- Every `SECURITY DEFINER` function: `SET search_path = public` and `REVOKE EXECUTE … FROM PUBLIC, anon`. New tables: `REVOKE ALL … FROM PUBLIC, anon, authenticated`.
- A customer with no owner: chat and appointments are told to **admins only**; a follow-up goes to its assignee, or to admins when it has none.
- Notification text: customer name only. Never message text, phone number, notes or `next_action`.
- Logs: counts and error codes only. Never a name, endpoint, key or secret. Never print, ask for, or commit the VAPID private key.
- Quiet hours 21:00–08:00 in `profiles.timezone`, chat only. One chat notification per customer per person per 15 minutes. Nothing older than 60 minutes. More than 3 at once become one.
- UI strings live in `apps/crm/src/i18n/vi.ts`, Vietnamese, addressing the user as "bạn".
- No new dependency in any `package.json`. No CSP change.
- One logical change per commit, on branch `claude/crm-push` in the root folder. Commit messages end with the attribution line from the session. Push, deploy and merge only after the owner says so.

## Review Focus

- A customer with a blank or 200-character name: the notification still reads well (Task 1, `send_test.ts`).
- Two people sharing one phone where the first never signed out: the phone follows whoever is signed in now (Task 2, `save: moves a device…`).
- The night the clocks change: chat held overnight still arrives at 08:00 local (Task 2, `quiet hours…`).
- An empty or unreadable push: the phone still shows something, because iPhone cancels push for apps that stay silent (Task 3, `sw.test.ts`).
- Signing out with no network or a server that never answers: sign-out still finishes within seconds (Task 4, `client.test.ts`).

## File Structure

| File | Responsibility |
|---|---|
| `apps/internal_app/supabase/functions/crm-push-send/webpush.ts` | One encrypted, signed push to one device. Only file that knows the library |
| `apps/internal_app/supabase/functions/crm-push-send/send.ts` | Rows → notifications (words, grouping) → result per row. No I/O |
| `apps/internal_app/supabase/functions/crm-push-send/index.ts` | Auth, env, wiring to the database |
| `apps/internal_app/supabase/migrations/058_crm_push_notifications.sql` | Tables, rules, queue, access |
| `apps/internal_app/supabase/migrations/059_crm_push_cron.sql` | The schedule only |
| `apps/internal_app/supabase/tests/058_crm_push_test.ts` | 058's behaviour on an in-memory Postgres |
| `apps/crm/public/sw.js`, `src/app/manifest.ts`, `public/icon-*.png` | Installable app, receive and tap |
| `apps/crm/src/lib/push/state.ts` | What this device can do (pure) |
| `apps/crm/src/lib/push/client.ts` | This device's subscription |
| `apps/crm/src/actions/push.ts` | Server actions → RPC |
| `apps/crm/src/components/push/*` | Provider, bell, dialog |
| `apps/crm/src/components/layout/SignOutForm.tsx` | Stop notifications, then sign out |

---

### Task 1: Edge Function `crm-push-send`

**Files:**
- Create: `apps/internal_app/supabase/functions/crm-push-send/{deno.json,config.toml,webpush.ts,send.ts,index.ts}`
- Test: `apps/internal_app/supabase/functions/crm-push-send/{webpush_test.ts,send_test.ts}`
- Temporary, never committed: `apps/internal_app/supabase/functions/crm-push-probe/index.ts`

**Interfaces:**
- Consumes (from Task 2, by name only): RPCs `crm_push_authorized(p_secret text) → boolean`, `crm_push_claim() → rows {id, user_id, kind, prospect_id, full_name, event_at, timezone, devices}`, `crm_push_finish(p_ids uuid[], p_result text, p_error text)`, `crm_push_forget(p_endpoint text)`.
- Produces: `POST /functions/v1/crm-push-send` with header `x-push-secret`; payload `{title, body, url, tag}` read by `sw.js` (Task 3).

- [ ] **Step 1: Create the config files**

`deno.json`:

```json
{ "imports": { "@std/assert": "jsr:@std/assert@1", "web-push": "npm:web-push@3.6.7", "http_ece": "npm:http_ece@1.2.0" } }
```

`config.toml`:

```toml
# Auth is the x-push-secret header checked against the vault (migration 058), not a Supabase JWT.
# Deploy with: supabase functions deploy crm-push-send --no-verify-jwt
[functions.crm-push-send]
verify_jwt = false
```

- [ ] **Step 2: Write the failing tests**

`webpush_test.ts` (decrypts the message as a phone would):

```ts
import { assertEquals } from '@std/assert'
import { Buffer } from 'node:buffer'
import { createECDH, randomBytes } from 'node:crypto'
import ece from 'http_ece'
import webpush from 'web-push'
import { classify, isPushEndpoint, sendPush } from './webpush.ts'

const keys = webpush.generateVAPIDKeys()
const vapid = { ...keys, subject: 'https://crm.mannaos.com' }

function device(endpoint = 'https://web.push.apple.com/abc') {
  const ecdh = createECDH('prime256v1')
  const p256dh = ecdh.generateKeys('base64url')
  const auth = randomBytes(16).toString('base64url')
  return { ecdh, auth, device: { endpoint, p256dh, auth } }
}

Deno.test('sendPush: the device can decrypt it, and the headers are right', async () => {
  const d = device()
  const calls: { url: string; init: RequestInit }[] = []
  const fake = ((url: string, init: RequestInit) => { calls.push({ url, init }); return Promise.resolve(new Response(null, { status: 201 })) }) as unknown as typeof fetch
  assertEquals(await sendPush(d.device, '{"title":"Khách nhắn tin"}', 3600, vapid, fake), { outcome: 'ok', code: 'http 201' })
  const { url, init } = calls[0]
  const h = new Headers(init.headers)
  assertEquals(url, 'https://web.push.apple.com/abc')
  assertEquals([h.get('ttl'), h.get('urgency'), h.get('content-encoding')], ['3600', 'high', 'aes128gcm'])
  assertEquals(h.get('authorization')?.startsWith('vapid t='), true)
  assertEquals(init.redirect, 'manual')
  const plain = ece.decrypt(Buffer.from(init.body as Uint8Array), { version: 'aes128gcm', privateKey: d.ecdh, authSecret: d.auth })
  assertEquals(plain.toString('utf8'), '{"title":"Khách nhắn tin"}')
})

Deno.test('classify: a redirect is a failure, never followed', () => {
  const o = (s: number) => classify(s).outcome
  assertEquals([200, 201, 404, 410, 429, 500, 503, 400, 403, 413, 302].map(o),
    ['ok', 'ok', 'gone', 'gone', 'retry', 'retry', 'retry', 'failed', 'failed', 'failed', 'failed'])
})

Deno.test('sendPush: unknown host is never called, bad keys fail, a network error is retried', async () => {
  let called = 0
  const boom = (() => { called++; return Promise.reject(new Error('net')) }) as unknown as typeof fetch
  assertEquals((await sendPush(device('https://169.254.169.254/x').device, 'x', 60, vapid, boom)).outcome, 'gone')
  assertEquals((await sendPush({ ...device().device, p256dh: 'short' }, 'x', 60, vapid, boom)).outcome, 'failed')
  assertEquals(called, 0)
  assertEquals((await sendPush(device().device, 'x', 60, vapid, boom)).outcome, 'retry')
})

Deno.test('isPushEndpoint', () => {
  for (const good of ['https://fcm.googleapis.com/fcm/send/a:b', 'https://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-by3p.notify.windows.com/w/?token=a']) assertEquals(isPushEndpoint(good), true, good)
  for (const bad of ['http://fcm.googleapis.com/a', 'https://evilpush.apple.com/a', 'https://web.push.apple.com.evil.com/a', 'https://fcm.googleapis.com@evil.com/a', 'https://fcm.googleapis.com:8443/a', 'https://fcm.googleapis.com/']) assertEquals(isPushEndpoint(bad), false, bad)
})
```

`send_test.ts`:

```ts
import { assertEquals } from '@std/assert'
import { buildNotices, deliver, type Claimed } from './send.ts'
import type { Device, PushResult } from './webpush.ts'

const dev = (n: string): Device => ({ endpoint: `https://web.push.apple.com/${n}`, p256dh: 'k', auth: 'a' })
const row = (over: Partial<Claimed> = {}): Claimed => ({
  id: '1', user_id: 'u1', kind: 'chat', prospect_id: 'p1', full_name: 'Nguyễn Văn A',
  event_at: '2027-01-05T20:30:00Z', timezone: 'America/Chicago', devices: [dev('a')], ...over,
})

Deno.test('each kind has its own words and link', () => {
  const p = (r: Claimed) => buildNotices([r])[0].payload
  assertEquals(p(row()), { title: 'Khách nhắn tin', body: 'Nguyễn Văn A đang chờ trả lời', url: '/prospects/p1?do=chat', tag: 'prospect-p1' })
  assertEquals(p(row({ kind: 'follow_up' })), { title: 'Tới giờ follow-up', body: 'Nguyễn Văn A', url: '/prospects/p1', tag: 'prospect-p1' })
  assertEquals(p(row({ kind: 'appointment' })).body, 'Nguyễn Văn A · 14:30')
  assertEquals(p(row({ kind: 'appointment', timezone: 'Asia/Ho_Chi_Minh' })).body, 'Nguyễn Văn A · 03:30')
  assertEquals(p(row({ kind: 'test', prospect_id: null, full_name: null })).url, '/today')
  assertEquals(p(row({ full_name: '  ' })).body, 'Khách đang chờ trả lời')
  assertEquals(p(row({ kind: 'follow_up', full_name: 'x'.repeat(200) })).body.length, 80)
})

Deno.test('three stay separate, four become one, tests and other people are not counted', () => {
  const many = (n: number, user = 'u1') => Array.from({ length: n }, (_, i) => row({ id: `${user}-${i}`, user_id: user, prospect_id: `p${i}` }))
  assertEquals(buildNotices(many(3)).length, 3)
  const four = buildNotices([...many(4), row({ id: 't', kind: 'test' }), ...many(1, 'u2')])
  assertEquals(four.map((n) => n.payload.body), ['Thông báo đã hoạt động', 'Có 4 việc đang chờ', 'Nguyễn Văn A đang chờ trả lời'])
  assertEquals(four[1].ids, ['u1-0', 'u1-1', 'u1-2', 'u1-3'])
})

async function run(devices: Device[] | null, answers: Record<string, PushResult['outcome']>) {
  const done: unknown[] = []
  const forgotten: string[] = []
  const count = await deliver([row({ devices })], {
    push: (d) => Promise.resolve({ outcome: answers[d.endpoint.split('/').pop()!], code: `c-${d.endpoint.split('/').pop()}` }),
    finish: (ids, result, error) => { done.push([ids, result, error]); return Promise.resolve() },
    forget: (e) => { forgotten.push(e); return Promise.resolve() },
  })
  return { done, forgotten, count }
}

Deno.test('one device is enough; dead devices are forgotten', async () => {
  const r = await run([dev('a'), dev('b')], { a: 'gone', b: 'ok' })
  assertEquals(r.done, [[['1'], 'sent', null]])
  assertEquals(r.forgotten, ['https://web.push.apple.com/a'])
  assertEquals(r.count, { sent: 1, retry: 0, failed: 0, forgotten: 1 })
})

Deno.test('retry when one may still work, failed when none can', async () => {
  assertEquals((await run([dev('a'), dev('b')], { a: 'failed', b: 'retry' })).done, [[['1'], 'retry', 'c-a, c-b']])
  assertEquals((await run([dev('a')], { a: 'gone' })).done, [[['1'], 'failed', 'c-a']])
  assertEquals((await run(null, {})).done, [[['1'], 'failed', 'no device']])
})
```

- [ ] **Step 3: Run them to see them fail**

Run: `cd apps/internal_app/supabase/functions/crm-push-send && deno test --allow-env --allow-read .`
Expected: FAIL, `Module not found … webpush.ts` and `… send.ts`.

- [ ] **Step 4: Write `webpush.ts`**

```ts
// Sends one Web Push message: encryption (RFC 8291) and VAPID signature by npm:web-push, transport by fetch.
// The only file that knows the library, so it can be swapped without touching send.ts.
import webpush from 'web-push'

export interface Device { endpoint: string; p256dh: string; auth: string }
export interface Vapid { publicKey: string; privateKey: string; subject: string }
/** ok | gone (device no longer exists) | retry (try again later) | failed. `code` is safe to store. */
export interface PushResult { outcome: 'ok' | 'gone' | 'retry' | 'failed'; code: string }

const TIMEOUT_MS = 10_000

/** Mirrors the CHECK on crm_push_subscriptions.endpoint (058): this server only calls known push services. */
export function isPushEndpoint(endpoint: string): boolean {
  return /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)\/\S+$/.test(endpoint)
}

export function classify(status: number): PushResult {
  const code = `http ${status}`
  if (status >= 200 && status < 300) return { outcome: 'ok', code }
  if (status === 404 || status === 410) return { outcome: 'gone', code }
  if (status === 429 || status >= 500) return { outcome: 'retry', code }
  return { outcome: 'failed', code }
}

export async function sendPush(device: Device, payload: string, ttl: number, vapid: Vapid, fetchImpl: typeof fetch = fetch): Promise<PushResult> {
  if (!isPushEndpoint(device.endpoint)) return { outcome: 'gone', code: 'bad endpoint' }
  let req: { endpoint: string; method: string; headers: Record<string, string | number>; body: Uint8Array }
  try {
    req = webpush.generateRequestDetails(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      payload,
      { TTL: ttl, urgency: 'high', contentEncoding: 'aes128gcm', vapidDetails: vapid },
    )
  } catch {
    return { outcome: 'failed', code: 'encrypt' } // bad keys on the device, or a bad VAPID secret
  }
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (k.toLowerCase() !== 'content-length') headers.set(k, String(v))
  try {
    const res = await fetchImpl(req.endpoint, {
      method: 'POST', headers, body: new Uint8Array(req.body), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    await res.body?.cancel()
    return classify(res.status)
  } catch {
    return { outcome: 'retry', code: 'network' }
  }
}
```

- [ ] **Step 5: Write `send.ts`**

```ts
// Turns claimed queue rows into notifications and records what happened. All I/O is injected.
// The lock screen is public: only the customer's name, never message text, phone or notes.
import type { Device, PushResult } from './webpush.ts'

export interface Claimed {
  id: string
  user_id: string
  kind: 'chat' | 'follow_up' | 'appointment' | 'test'
  prospect_id: string | null
  full_name: string | null
  event_at: string
  timezone: string
  devices: Device[] | null
}
export interface Notice {
  ids: string[]
  devices: Device[]
  ttl: number
  payload: { title: string; body: string; url: string; tag: string }
}

/** More than this many at once for one person become one notification. */
export const GROUP_ABOVE = 3
const HOUR = 3600
const MAX_NAME = 80

const nameOf = (r: Claimed) => {
  const n = (r.full_name ?? '').trim() || 'Khách'
  return n.length > MAX_NAME ? `${n.slice(0, MAX_NAME - 1)}…` : n
}
const timeOf = (r: Claimed) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: r.timezone, hour: '2-digit', minute: '2-digit' }).format(new Date(r.event_at))

function single(r: Claimed): Notice {
  const base = { ids: [r.id], devices: r.devices ?? [] }
  const page = `/prospects/${r.prospect_id}`
  const tag = `prospect-${r.prospect_id}`
  switch (r.kind) {
    case 'chat':
      return { ...base, ttl: HOUR, payload: { title: 'Khách nhắn tin', body: `${nameOf(r)} đang chờ trả lời`, url: `${page}?do=chat`, tag } }
    case 'follow_up':
      return { ...base, ttl: HOUR, payload: { title: 'Tới giờ follow-up', body: nameOf(r), url: page, tag } }
    case 'appointment':
      return { ...base, ttl: HOUR / 2, payload: { title: 'Sắp tới giờ hẹn', body: `${nameOf(r)} · ${timeOf(r)}`, url: page, tag } }
    case 'test':
      return { ...base, ttl: HOUR, payload: { title: 'Manna CRM', body: 'Thông báo đã hoạt động', url: '/today', tag: 'test' } }
  }
}

export function buildNotices(rows: Claimed[]): Notice[] {
  const byUser = new Map<string, Claimed[]>()
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r])
  const out: Notice[] = []
  for (const list of byUser.values()) {
    const work = list.filter((r) => r.kind !== 'test')
    out.push(...list.filter((r) => r.kind === 'test').map(single))
    if (work.length <= GROUP_ABOVE) out.push(...work.map(single))
    else out.push({
      ids: work.map((r) => r.id),
      devices: work[0].devices ?? [],
      ttl: HOUR,
      payload: { title: 'Manna CRM', body: `Có ${work.length} việc đang chờ`, url: '/today', tag: 'summary' },
    })
  }
  return out
}

export interface Io {
  push(device: Device, payload: string, ttl: number): Promise<PushResult>
  finish(ids: string[], result: 'sent' | 'failed' | 'retry', error: string | null): Promise<void>
  forget(endpoint: string): Promise<void>
}

/** One device that got it is enough: the person was told. */
export async function deliver(rows: Claimed[], io: Io): Promise<{ sent: number; retry: number; failed: number; forgotten: number }> {
  const count = { sent: 0, retry: 0, failed: 0, forgotten: 0 }
  await Promise.all(buildNotices(rows).map(async (n) => {
    const body = JSON.stringify(n.payload)
    const results = await Promise.all(n.devices.map(async (d) => ({ d, r: await io.push(d, body, n.ttl) })))
    for (const { d, r } of results) {
      if (r.outcome !== 'gone') continue
      count.forgotten++
      await io.forget(d.endpoint)
    }
    const outcome = results.some((x) => x.r.outcome === 'ok') ? 'sent' : results.some((x) => x.r.outcome === 'retry') ? 'retry' : 'failed'
    count[outcome]++
    const error = outcome === 'sent' ? null : results.map((x) => x.r.code).join(', ').slice(0, 200) || 'no device'
    await io.finish(n.ids, outcome, error)
  }))
  return count
}
```

- [ ] **Step 6: Write `index.ts`**

```ts
// Edge Function crm-push-send: sends the queued CRM notifications (migration 058).
// Called by crm_push_tick() through pg_net. Auth is the vault secret in header x-push-secret
// (deploy with verify_jwt = false, see config.toml). Logs only counts and codes, never a name,
// an endpoint or a key.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { deliver, type Claimed } from './send.ts'
import { sendPush } from './webpush.ts'

const SUBJECT = 'https://crm.mannaos.com'
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 })

  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) return json(500, { error: 'not_configured' })
  const db = createClient(url, key, { auth: { persistSession: false } })

  const { data: ok, error: authErr } = await db.rpc('crm_push_authorized', { p_secret: req.headers.get('x-push-secret') ?? '' })
  if (authErr || ok !== true) return new Response(null, { status: 401 })

  // Before claiming, so a missing key does not use up attempts.
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  if (!publicKey || !privateKey) {
    console.error('push not configured')
    return json(500, { error: 'not_configured' })
  }
  const vapid = { publicKey, privateKey, subject: SUBJECT }

  const { data: rows, error: claimErr } = await db.rpc('crm_push_claim')
  if (claimErr) {
    console.error('claim failed', claimErr.code ?? 'error')
    return json(500, { error: 'claim_failed' })
  }

  const count = await deliver((rows ?? []) as Claimed[], {
    push: (device, payload, ttl) => sendPush(device, payload, ttl, vapid),
    // A failed write leaves the row 'sending'; crm_push_claim takes it again after 5 minutes.
    finish: async (ids, result, error) => {
      const { error: e } = await db.rpc('crm_push_finish', { p_ids: ids, p_result: result, p_error: error })
      if (e) console.error('finish failed', e.code ?? 'error')
    },
    forget: async (endpoint) => {
      const { error: e } = await db.rpc('crm_push_forget', { p_endpoint: endpoint })
      if (e) console.error('forget failed', e.code ?? 'error')
    },
  })
  if (count.retry || count.failed) console.error('push problems', JSON.stringify(count))
  return json(200, count)
})
```

- [ ] **Step 7: Run the tests and the type check**

Run: `cd apps/internal_app/supabase/functions/crm-push-send && deno test --allow-env --allow-read . && deno check index.ts`
Expected: `8 passed | 0 failed`, no type errors.

- [ ] **Step 8: Commit**

```bash
git add apps/internal_app/supabase/functions/crm-push-send
git commit -m "feat(crm): add the crm-push-send Edge Function"
```

- [ ] **Step 9: Prove the library on the hosted runtime (needs the owner's OK to deploy)**

People report both success and 504s for `npm:web-push` on Supabase, so test it there before building on it. The probe uses throwaway keys and a made-up device, touches no data, and keeps JWT checking on. Create `apps/internal_app/supabase/functions/crm-push-probe/index.ts`:

```ts
import webpush from 'npm:web-push@3.6.7'
import { createECDH, randomBytes } from 'node:crypto'

Deno.serve(async () => {
  const started = performance.now()
  const e = createECDH('prime256v1')
  const p256dh = e.generateKeys('base64url')
  const req = webpush.generateRequestDetails(
    { endpoint: 'https://fcm.googleapis.com/fcm/send/probe-not-a-device', keys: { p256dh, auth: randomBytes(16).toString('base64url') } },
    '{"title":"probe"}',
    { TTL: 60, contentEncoding: 'aes128gcm', vapidDetails: { ...webpush.generateVAPIDKeys(), subject: 'https://crm.mannaos.com' } },
  )
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (k.toLowerCase() !== 'content-length') headers.set(k, String(v))
  const res = await fetch(req.endpoint, { method: 'POST', headers, body: new Uint8Array(req.body) })
  return Response.json({ status: res.status, ms: Math.round(performance.now() - started) })
})
```

Deploy it (`mcp__supabase__deploy_edge_function`, or `supabase functions deploy crm-push-probe`), then call it three times with the project's publishable/anon key as the bearer token.
Expected: HTTP 200 with `{"status":410,"ms":<under 5000>}` (`404` is fine too). `410` means Google accepted the request format and only the device is unknown.

If the probe returns 5xx or times out: stop, and replace only `webpush.ts` with a WebCrypto version behind the same `sendPush` signature (`jsr:@negrel/webpush` is the first candidate). `webpush_test.ts` must pass unchanged.

- [ ] **Step 10: Remove the probe**

Delete the local folder, and ask the owner to delete `crm-push-probe` in Supabase → Edge Functions. `git status` shows nothing left.

---

### Task 2: Migration 058

**Files:**
- Create: `apps/internal_app/supabase/migrations/058_crm_push_notifications.sql`
- Test: `apps/internal_app/supabase/tests/058_crm_push_test.ts`
- Test: `apps/internal_app/__tests__/lib/crm/migration-058.test.ts`

**Interfaces:**
- Consumes: `is_crm_user()` (037), `crm_prospects` stamps (046), `crm_follow_ups` and `profiles.timezone` (041), `vault`, `net`.
- Produces: the four service_role RPCs listed in Task 1; for the app, `crm_push_save(p_endpoint, p_p256dh, p_auth)`, `crm_push_remove(p_endpoint)`, `crm_push_test()`, error key `crm_push_no_device`; for 059, `crm_push_tick()`.

- [ ] **Step 1: Write the failing behaviour test**

`apps/internal_app/supabase/tests/058_crm_push_test.ts`:

```ts
// Behaviour of migration 058 on an in-memory Postgres (PGlite). Only what 058 touches is stubbed.
// Run: deno test --allow-read --allow-env --allow-net apps/internal_app/supabase/tests/
import { PGlite } from 'npm:@electric-sql/pglite@0.3.14'
import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1'

const SQL = await Deno.readTextFile(new URL('../migrations/058_crm_push_notifications.sql', import.meta.url))

const ADMIN = 'a0000000-0000-4000-8000-000000000001'
const SALE = 'a0000000-0000-4000-8000-000000000002'
const SALE2 = 'a0000000-0000-4000-8000-000000000003'
const STAFF = 'a0000000-0000-4000-8000-000000000004'
const P1 = 'b0000000-0000-4000-8000-000000000001'

const STUBS = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA vault; CREATE SCHEMA net; CREATE SCHEMA extensions;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
CREATE TABLE auth.users (id uuid PRIMARY KEY, banned_until timestamptz);
CREATE TABLE vault.secrets (name text, secret text);
CREATE VIEW vault.decrypted_secrets AS SELECT name, secret AS decrypted_secret FROM vault.secrets;
CREATE FUNCTION vault.create_secret(s text, n text, d text) RETURNS void LANGUAGE sql AS $$ INSERT INTO vault.secrets VALUES (n, s) $$;
CREATE FUNCTION extensions.gen_random_bytes(n int) RETURNS bytea LANGUAGE sql AS $$ SELECT decode(repeat('ab', n), 'hex') $$;
CREATE TABLE net.calls (url text, headers jsonb);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO net.calls VALUES (url, headers); SELECT 1::bigint $$;
CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text, timezone text NOT NULL DEFAULT 'America/Chicago');
CREATE FUNCTION public.is_crm_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin','sales')) $$;
CREATE TABLE public.crm_prospects (
  id uuid PRIMARY KEY, full_name text NOT NULL, stage text NOT NULL DEFAULT 'new', owner_id uuid,
  appointment_at timestamptz, last_inbound_at timestamptz, last_human_reply_at timestamptz,
  stage_changed_at timestamptz NOT NULL DEFAULT now() - interval '1 day');
CREATE TABLE public.crm_follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), prospect_id uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  due_at timestamptz NOT NULL, assigned_to uuid, status text NOT NULL DEFAULT 'open');
`

const KEY = 'B'.repeat(87)
const SECRET = 'A'.repeat(22)
const ep = (n: string) => `https://web.push.apple.com/${n}`

/** Chicago's quiet hours are daytime in Vietnam and the other way round, so one of the two is always awake. */
async function awakeZone(db: PGlite) {
  const { rows } = await db.query<{ q: boolean }>(`SELECT public.crm_push_after_quiet(now(), 'America/Chicago') > now() AS q`)
  return rows[0].q ? 'Asia/Ho_Chi_Minh' : 'America/Chicago'
}

async function setup(devices: string[] = [ADMIN, SALE, SALE2]) {
  const db = new PGlite()
  await db.exec(STUBS)
  await db.exec(SQL)
  const tz = await awakeZone(db)
  for (const [id, role] of [[ADMIN, 'admin'], [SALE, 'sales'], [SALE2, 'sales'], [STAFF, 'staff']]) {
    await db.query(`INSERT INTO auth.users (id) VALUES ($1)`, [id])
    await db.query(`INSERT INTO public.profiles VALUES ($1, $2, $3)`, [id, role, tz])
  }
  for (const u of devices) await db.query(`INSERT INTO public.crm_push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)`, [u, ep(u), KEY, SECRET])
  return db
}
const prospect = (db: PGlite, extra: string, id = P1) =>
  db.exec(`INSERT INTO public.crm_prospects (id, full_name) VALUES ('${id}', 'Khách Thử'); UPDATE public.crm_prospects SET ${extra} WHERE id = '${id}'`)
const collect = async (db: PGlite) => (await db.query<{ n: number }>(`SELECT public.crm_push_collect() AS n`)).rows[0].n
type Claimed = { id: string; user_id: string; kind: string; full_name: string | null; devices: unknown[] }
const claim = async (db: PGlite) => (await db.query<Claimed>(`SELECT * FROM public.crm_push_claim()`)).rows
const statuses = async (db: PGlite) => (await db.query<{ status: string }>(`SELECT status FROM public.crm_push_queue ORDER BY created_at`)).rows.map((r) => r.status)
async function as(db: PGlite, role: string, uid: string | null, sql: string) {
  await db.exec(`SET test.uid = '${uid ?? ''}'; SET ROLE ${role}`)
  try { return await db.query(sql) } finally { await db.exec(`RESET ROLE; SET test.uid = ''`) }
}
const WAITING = `last_inbound_at = now() - interval '2 minutes'`

Deno.test('chat: the owner is told once, and repeated collects add nothing', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  assertEquals(await collect(db), 1)
  assertEquals(await collect(db), 0)
  const rows = await claim(db)
  assertEquals(rows.map((r) => [r.user_id, r.kind, r.full_name, r.devices.length]), [[SALE, 'chat', 'Khách Thử', 1]])
  assertEquals((await claim(db)).length, 0)
})

Deno.test('nobody owns the customer: only admins are told, for all three kinds', async () => {
  const db = await setup()
  await prospect(db, `stage = 'appointment', appointment_at = now() + interval '20 minutes', ${WAITING}`)
  await db.exec(`INSERT INTO public.crm_follow_ups (prospect_id, due_at) VALUES ('${P1}', now() - interval '1 minute')`)
  assertEquals(await collect(db), 3)
  const rows = await claim(db)
  assertEquals(new Set(rows.map((r) => r.user_id)), new Set([ADMIN]))
  assertEquals(rows.map((r) => r.kind).sort(), ['appointment', 'chat', 'follow_up'])
})

Deno.test('claimed by a sale before sending: the admin row is skipped', async () => {
  const db = await setup()
  await prospect(db, WAITING)
  await collect(db)
  await db.exec(`UPDATE public.crm_prospects SET owner_id = '${SALE}'`)
  assertEquals((await claim(db)).length, 0)
  assertEquals(await statuses(db), ['skipped'])
})

Deno.test('chat: not told when answered, old, or signed; told again when a lost customer returns', async () => {
  for (const [extra, n] of [
    [`${WAITING}, last_human_reply_at = now()`, 0],
    [`last_inbound_at = now() - interval '61 minutes'`, 0],
    [`stage = 'signed', ${WAITING}`, 0],
    [`stage = 'lost', stage_changed_at = now(), ${WAITING}`, 0],
    [`stage = 'lost', ${WAITING}`, 1],
  ] as const) {
    const db = await setup()
    await prospect(db, `owner_id = '${SALE}', ${extra}`)
    assertEquals(await collect(db), n, extra)
  }
})

Deno.test('chat: answered between collect and claim is skipped', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  await collect(db)
  await db.exec(`UPDATE public.crm_prospects SET last_human_reply_at = now()`)
  assertEquals((await claim(db)).length, 0)
})

Deno.test('chat: at most one per customer per 15 minutes, then the newer message is told', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  await collect(db)
  const [row] = await claim(db)
  await db.query(`SELECT public.crm_push_finish(ARRAY[$1::uuid], 'sent')`, [row.id])
  await db.exec(`UPDATE public.crm_prospects SET last_inbound_at = now()`)
  assertEquals(await collect(db), 0)
  await db.exec(`UPDATE public.crm_push_queue SET sent_at = now() - interval '16 minutes'`)
  assertEquals(await collect(db), 1)
})

Deno.test('quiet hours: 21:00-08:00 in each zone, and a held row is not claimed', async () => {
  const db = await setup()
  const at = async (t: string, tz: string) =>
    (await db.query<{ r: Date }>(`SELECT public.crm_push_after_quiet($1::timestamptz, $2) AS r`, [t, tz])).rows[0].r.toISOString()
  assertEquals(await at('2027-01-05T20:59:00-06:00', 'America/Chicago'), '2027-01-06T02:59:00.000Z')
  assertEquals(await at('2027-01-05T21:00:00-06:00', 'America/Chicago'), '2027-01-06T14:00:00.000Z')
  assertEquals(await at('2027-01-06T07:59:00-06:00', 'America/Chicago'), '2027-01-06T14:00:00.000Z')
  assertEquals(await at('2027-01-06T08:00:00-06:00', 'America/Chicago'), '2027-01-06T14:00:00.000Z')
  assertEquals(await at('2027-01-05T23:00:00+07:00', 'Asia/Ho_Chi_Minh'), '2027-01-06T01:00:00.000Z')
  // Clocks go forward at 02:00 on 2027-03-14: 08:00 is CDT (13:00Z), not CST.
  assertEquals(await at('2027-03-13T22:00:00-06:00', 'America/Chicago'), '2027-03-14T13:00:00.000Z')

  const other = (await awakeZone(db)) === 'America/Chicago' ? 'Asia/Ho_Chi_Minh' : 'America/Chicago'
  await db.exec(`UPDATE public.profiles SET timezone = '${other}'`)
  const asleep = (await db.query<{ q: boolean }>(`SELECT public.crm_push_after_quiet(now(), '${other}') > now() AS q`)).rows[0].q
  if (asleep) { // two hours a day both zones are awake; the fixed times above still cover the rule
    await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
    await db.exec(`INSERT INTO public.crm_follow_ups (prospect_id, due_at, assigned_to) VALUES ('${P1}', now(), '${SALE}')`)
    assertEquals(await collect(db), 2)
    assertEquals((await claim(db)).map((r) => r.kind), ['follow_up'])
  }
})

Deno.test('follow-up: told to the assignee, not when closed, moved, future or older than an hour', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}'`)
  await db.exec(`INSERT INTO public.crm_follow_ups (prospect_id, due_at, assigned_to) VALUES
    ('${P1}', now() - interval '1 minute', '${SALE2}'),
    ('${P1}', now() + interval '5 minutes', '${SALE2}'),
    ('${P1}', now() - interval '61 minutes', '${SALE2}')`)
  assertEquals(await collect(db), 1)
  await db.exec(`UPDATE public.crm_follow_ups SET status = 'rescheduled'`)
  assertEquals((await claim(db)).length, 0)

  const db2 = await setup()
  await prospect(db2, `owner_id = '${SALE}'`)
  await db2.exec(`INSERT INTO public.crm_follow_ups (prospect_id, due_at, assigned_to) VALUES ('${P1}', now(), '${SALE2}')`)
  await collect(db2)
  assertEquals((await claim(db2)).map((r) => r.user_id), [SALE2])
})

Deno.test('appointment: 30 minutes ahead; a changed time replaces the old row', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', stage = 'appointment', appointment_at = now() + interval '31 minutes'`)
  assertEquals(await collect(db), 0)
  await db.exec(`UPDATE public.crm_prospects SET appointment_at = now() + interval '29 minutes'`)
  assertEquals(await collect(db), 1)
  await db.exec(`UPDATE public.crm_prospects SET appointment_at = now() + interval '25 minutes'`)
  assertEquals(await collect(db), 1)
  assertEquals((await claim(db)).length, 1)
  assertEquals((await statuses(db)).sort(), ['sending', 'skipped'])
})

Deno.test('a locked account, a removed role and a user without a device get nothing', async () => {
  for (const change of [
    `UPDATE auth.users SET banned_until = now() + interval '100 years' WHERE id = '${SALE}'`,
    `UPDATE public.profiles SET role = 'client' WHERE id = '${SALE}'`,
    `DELETE FROM public.crm_push_subscriptions WHERE user_id = '${SALE}'`,
  ]) {
    const db = await setup()
    await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
    await collect(db)
    await db.exec(change)
    assertEquals((await claim(db)).length, 0, change)
  }
  const none = await setup([ADMIN])
  await prospect(none, `owner_id = '${SALE}', ${WAITING}`)
  assertEquals(await collect(none), 0)
})

Deno.test('retry goes back to pending twice, then fails; a stuck row is taken again', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  await collect(db)
  for (const expected of ['pending', 'pending', 'failed']) {
    await db.exec(`UPDATE public.crm_push_queue SET send_after = now()`)
    const [row] = await claim(db)
    await db.query(`SELECT public.crm_push_finish(ARRAY[$1::uuid], 'retry', 'http 503')`, [row.id])
    assertEquals(await statuses(db), [expected])
  }
  await db.exec(`UPDATE public.crm_push_queue SET status = 'sending', attempts = 1, claimed_at = now() - interval '6 minutes'`)
  assertEquals((await claim(db)).length, 1)
  await db.exec(`UPDATE public.crm_push_queue SET attempts = 3, claimed_at = now() - interval '6 minutes'`)
  assertEquals((await claim(db)).length, 0)
  assertEquals(await statuses(db), ['failed'])
})

Deno.test('tick calls the Edge Function only when something is ready', async () => {
  const db = await setup()
  const calls = async () => (await db.query<{ headers: Record<string, string> }>(`SELECT headers FROM net.calls`)).rows
  await db.exec(`SELECT public.crm_push_tick()`)
  assertEquals((await calls()).length, 0)
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  await db.exec(`SELECT public.crm_push_tick()`)
  assertEquals((await calls()).map((c) => c.headers['x-push-secret']), ['ab'.repeat(32)])
})

Deno.test('save: moves a device to the signed-in user, keeps 10, refuses unknown hosts', async () => {
  const db = await setup([])
  const save = (uid: string, e: string) => as(db, 'authenticated', uid, `SELECT public.crm_push_save('${e}', '${KEY}', '${SECRET}')`)
  await save(SALE, ep('phone'))
  await save(SALE2, ep('phone'))
  assertEquals((await db.query<{ user_id: string }>(`SELECT user_id FROM public.crm_push_subscriptions`)).rows.map((r) => r.user_id), [SALE2])
  for (let i = 0; i < 12; i++) await save(SALE, ep(`d${i}`))
  const kept = (await db.query<{ endpoint: string }>(`SELECT endpoint FROM public.crm_push_subscriptions WHERE user_id = '${SALE}'`)).rows.map((r) => r.endpoint)
  assertEquals(kept.length, 10)
  assert(kept.includes(ep('d11')) && !kept.includes(ep('d0')))
  for (const bad of ['http://web.push.apple.com/x', 'https://evil.com/x', 'https://web.push.apple.com.evil.com/x', 'https://evilpush.apple.com/x', 'https://fcm.googleapis.com@evil.com/x', 'https://fcm.googleapis.com:8443/x', 'https://169.254.169.254/x'])
    await assertRejects(() => save(SALE, bad), Error, undefined, bad)
  for (const good of ['https://fcm.googleapis.com/fcm/send/abc:def', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-by3p.notify.windows.com/w/?token=x'])
    await save(SALE, good)
})

Deno.test('remove only touches my own device; test needs a device and one per minute', async () => {
  const db = await setup([SALE])
  await as(db, 'authenticated', SALE2, `SELECT public.crm_push_remove('${ep(SALE)}')`)
  assertEquals((await db.query(`SELECT 1 FROM public.crm_push_subscriptions`)).rows.length, 1)
  await assertRejects(() => as(db, 'authenticated', SALE2, `SELECT public.crm_push_test()`), Error, 'crm_push_no_device')
  await as(db, 'authenticated', SALE, `SELECT public.crm_push_test()`)
  assertEquals((await claim(db)).map((r) => [r.kind, r.full_name]), [['test', null]])
  await as(db, 'authenticated', SALE, `SELECT public.crm_push_remove('${ep(SALE)}')`)
  assertEquals((await db.query(`SELECT 1 FROM public.crm_push_subscriptions`)).rows.length, 0)
})

Deno.test('access: tables closed to every app role; functions only for whom they are meant', async () => {
  const db = await setup()
  for (const [role, uid] of [['anon', null], ['authenticated', ADMIN], ['authenticated', SALE], ['authenticated', STAFF]] as const) {
    for (const t of ['crm_push_subscriptions', 'crm_push_queue'])
      await assertRejects(() => as(db, role, uid, `SELECT * FROM public.${t}`), Error, 'permission denied')
    for (const f of [`crm_push_collect()`, `crm_push_claim()`, `crm_push_tick()`, `crm_push_forget('x')`, `crm_push_authorized('x')`, `crm_push_finish('{}', 'sent')`])
      await assertRejects(() => as(db, role, uid, `SELECT public.${f}`), Error, 'permission denied')
  }
  for (const f of [`crm_push_save('${ep('x')}', '${KEY}', '${SECRET}')`, `crm_push_remove('x')`, `crm_push_test()`])
    await assertRejects(() => as(db, 'anon', null, `SELECT public.${f}`), Error, 'permission denied')
  for (const f of [`crm_push_save('${ep('x')}', '${KEY}', '${SECRET}')`, `crm_push_test()`])
    await assertRejects(() => as(db, 'authenticated', STAFF, `SELECT public.${f}`), Error, 'not_allowed')
  const ok = async (s: string) => ((await as(db, 'service_role', null, `SELECT public.crm_push_authorized('${s}') AS ok`)).rows[0] as { ok: boolean }).ok
  assertEquals([await ok('ab'.repeat(32)), await ok('wrong'), await ok('')], [true, false, false])
  await as(db, 'service_role', null, `SELECT * FROM public.crm_push_claim()`)
})
```

- [ ] **Step 2: Write the failing source test**

`apps/internal_app/__tests__/lib/crm/migration-058.test.ts` (keeps the access rules in the normal jest run):

```ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/058_crm_push_notifications.sql'), 'utf8')
const functions = [...sql.matchAll(/CREATE FUNCTION public\.(\w+)\(/g)].map((m) => m[1])

describe('migration 058: push notifications', () => {
  it('runs in one transaction and has no DROP', () => {
    expect(sql).toMatch(/^BEGIN;/m)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
    expect(sql).not.toMatch(/\bdrop\b/i)
  })
  it('closes both tables to app users', () => {
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.crm_push_subscriptions, public\.crm_push_queue FROM PUBLIC, anon, authenticated/)
    expect(sql).not.toMatch(/CREATE POLICY/)
    expect(sql).not.toMatch(/ON TABLE[^;]*TO authenticated/)
  })
  it('revokes every function from PUBLIC and anon, and opens only three to signed-in users', () => {
    expect(functions).toHaveLength(11)
    for (const f of functions) expect(sql).toMatch(new RegExp(`REVOKE EXECUTE ON FUNCTION public\\.${f}\\([^)]*\\)[ ]+FROM PUBLIC, anon`))
    const open = [...sql.matchAll(/GRANT EXECUTE ON FUNCTION public\.(\w+)\([^)]*\)\s+TO authenticated/g)].map((m) => m[1])
    expect(open.sort()).toEqual(['crm_push_remove', 'crm_push_save', 'crm_push_test'])
  })
  it('sets search_path on every function', () => {
    expect(sql.match(/SET search_path = public/g)).toHaveLength(functions.length)
  })
})
```

- [ ] **Step 3: Run both to see them fail**

Run: `deno test --allow-read --allow-env --allow-net apps/internal_app/supabase/tests/`
Expected: FAIL, `NotFound … 058_crm_push_notifications.sql`.
Run: `cd apps/internal_app && pnpm exec jest migration-058`
Expected: FAIL, `ENOENT … 058_crm_push_notifications.sql`.

- [ ] **Step 4: Write the migration**

```sql
-- 058_crm_push_notifications.sql
--
-- Manna CRM: push notifications to a salesperson's phone (customer wrote, follow-up due,
-- appointment in 30 minutes). Spec: docs/superpowers/specs/2026-12-29-crm-push-notifications-design.md
-- Builds on 041 (follow-ups, time zones), 046 (chat stamps), 048 (vault secret pattern).
--
--   crm_push_subscriptions   one row per device; written only through crm_push_save / _remove
--   crm_push_queue           what to send and what was sent; UNIQUE (user_id, dedupe_key)
--   crm_push_collect()       finds due events by STATE and queues them (no trigger on messages)
--   crm_push_tick()          collect, then call the Edge Function crm-push-send if anything is ready
--   crm_push_claim / _finish / _forget / _authorized   service_role only (the Edge Function)
--
-- A customer nobody owns goes to admins only (owner 2026-12-29).
-- Both tables: no grant and no policy for authenticated, so no app user can read an endpoint.
-- The owner runs this in the SQL editor. No schedule here: 059 adds it once a test push works.

BEGIN;

-- ── tables ───────────────────────────────────────────────────────────────
-- The endpoint is a URL the server will call, so only known push services are accepted.
-- Mirrored by isPushEndpoint() in functions/crm-push-send/webpush.ts.
CREATE TABLE public.crm_push_subscriptions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint      text NOT NULL UNIQUE CHECK (
                  char_length(endpoint) <= 1000
                  AND endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[^[:space:]]+$'),
  p256dh        text NOT NULL CHECK (p256dh ~ '^[A-Za-z0-9_-]{80,200}=*$'),
  auth          text NOT NULL CHECK (auth ~ '^[A-Za-z0-9_-]{16,100}=*$'),
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_push_subscriptions_user_idx ON public.crm_push_subscriptions (user_id);

CREATE TABLE public.crm_push_queue (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  prospect_id  uuid REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('chat', 'follow_up', 'appointment', 'test')),
  dedupe_key   text NOT NULL CHECK (char_length(dedupe_key) <= 200),
  event_at     timestamptz NOT NULL,
  send_after   timestamptz NOT NULL DEFAULT now(),
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'skipped', 'failed')),
  attempts     smallint NOT NULL DEFAULT 0,
  claimed_at   timestamptz,
  sent_at      timestamptz,
  last_error   text CHECK (last_error IS NULL OR char_length(last_error) <= 200),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_push_queue_dedupe UNIQUE (user_id, dedupe_key),
  CONSTRAINT crm_push_queue_has_prospect CHECK (kind = 'test' OR prospect_id IS NOT NULL)
);
CREATE INDEX crm_push_queue_ready_idx    ON public.crm_push_queue (send_after) WHERE status IN ('pending', 'sending');
CREATE INDEX crm_push_queue_prospect_idx ON public.crm_push_queue (prospect_id);
CREATE INDEX crm_push_queue_created_idx  ON public.crm_push_queue (created_at);

ALTER TABLE public.crm_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_push_queue         ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.crm_push_subscriptions, public.crm_push_queue FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.crm_push_subscriptions, public.crm_push_queue TO service_role;

-- ── shared secret between the cron job and the Edge Function (same as 048) ─
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'crm_push_secret') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'crm_push_secret',
      'Shared secret between pg_cron and the crm-push-send Edge Function'
    );
  END IF;
END
$$;

CREATE FUNCTION public.crm_push_authorized(p_secret text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(p_secret, '') <> ''
     AND EXISTS (SELECT 1 FROM vault.decrypted_secrets
                  WHERE name = 'crm_push_secret' AND decrypted_secret = p_secret);
$$;

-- ── rules ────────────────────────────────────────────────────────────────
-- Same rule as awaitingReply / isLostReturned in apps/crm/src/lib/crm/chat.ts.
CREATE FUNCTION public.crm_push_chat_waiting(p_stage text, p_inbound timestamptz, p_human timestamptz, p_stage_changed timestamptz)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p_inbound IS NOT NULL
     AND p_inbound > COALESCE(p_human, '-infinity'::timestamptz)
     AND (p_stage NOT IN ('signed', 'lost') OR (p_stage = 'lost' AND p_inbound > p_stage_changed));
$$;

-- Quiet hours 21:00-08:00 in the person's own zone: the next 08:00 there, else p_at itself.
CREATE FUNCTION public.crm_push_after_quiet(p_at timestamptz, p_tz text)
RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE
    WHEN (p_at AT TIME ZONE p_tz)::time >= time '21:00' THEN ((p_at AT TIME ZONE p_tz)::date + 1 + time '08:00') AT TIME ZONE p_tz
    WHEN (p_at AT TIME ZONE p_tz)::time <  time '08:00' THEN ((p_at AT TIME ZONE p_tz)::date + time '08:00') AT TIME ZONE p_tz
    ELSE p_at
  END;
$$;

-- ── collect ──────────────────────────────────────────────────────────────
-- Reads the current state, so a missed minute is caught by the next one. The 60-minute
-- limits keep a history import, a long outage or the first run from sending old news.
CREATE FUNCTION public.crm_push_collect()
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_added integer;
BEGIN
  DELETE FROM public.crm_push_queue WHERE created_at < now() - interval '30 days';

  WITH due AS (
    SELECT 'chat'::text AS kind, pr.id AS prospect_id, pr.owner_id AS who, pr.last_inbound_at AS event_at,
           'chat:' || pr.id || ':' || extract(epoch FROM pr.last_inbound_at) AS dedupe_key
      FROM public.crm_prospects pr
     WHERE pr.last_inbound_at > now() - interval '60 minutes'
       AND public.crm_push_chat_waiting(pr.stage, pr.last_inbound_at, pr.last_human_reply_at, pr.stage_changed_at)
    UNION ALL
    SELECT 'follow_up', f.prospect_id, COALESCE(f.assigned_to, pr.owner_id), f.due_at, 'fu:' || f.id
      FROM public.crm_follow_ups f
      JOIN public.crm_prospects pr ON pr.id = f.prospect_id
     WHERE f.status = 'open' AND f.due_at <= now() AND f.due_at > now() - interval '60 minutes'
       AND pr.stage NOT IN ('signed', 'lost')
    UNION ALL
    SELECT 'appointment', pr.id, pr.owner_id, pr.appointment_at,
           'appt:' || pr.id || ':' || extract(epoch FROM pr.appointment_at)
      FROM public.crm_prospects pr
     WHERE pr.stage = 'appointment' AND pr.appointment_at > now() AND pr.appointment_at <= now() + interval '30 minutes'
  ), people AS (
    SELECT p.id, p.role, p.timezone
      FROM public.profiles p
     WHERE p.role IN ('admin', 'sales')
       AND EXISTS (SELECT 1 FROM public.crm_push_subscriptions s WHERE s.user_id = p.id)
  )
  INSERT INTO public.crm_push_queue (user_id, prospect_id, kind, dedupe_key, event_at, send_after)
  SELECT u.id, d.prospect_id, d.kind, d.dedupe_key, d.event_at,
         CASE WHEN d.kind = 'chat' THEN public.crm_push_after_quiet(now(), u.timezone) ELSE now() END
    FROM due d
    JOIN people u ON (d.who = u.id OR (d.who IS NULL AND u.role = 'admin'))
   WHERE d.kind <> 'chat'
      OR NOT EXISTS (
           SELECT 1 FROM public.crm_push_queue q
            WHERE q.user_id = u.id AND q.prospect_id = d.prospect_id AND q.kind = 'chat'
              AND (q.status IN ('pending', 'sending') OR (q.status = 'sent' AND q.sent_at > now() - interval '15 minutes')))
  ON CONFLICT (user_id, dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;
  RETURN v_added;
END;
$$;

-- ── claim: take ready rows, re-check each one, hand back what is still true ─
CREATE FUNCTION public.crm_push_claim(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, user_id uuid, kind text, prospect_id uuid, full_name text, event_at timestamptz, timezone text, devices jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_ids uuid[];
BEGIN
  -- A run that died three times on the same row stops here.
  UPDATE public.crm_push_queue q SET status = 'failed', last_error = 'stuck'
   WHERE q.status = 'sending' AND q.claimed_at < now() - interval '5 minutes' AND q.attempts >= 3;

  WITH ready AS (
    SELECT q.id FROM public.crm_push_queue q
     WHERE (q.status = 'pending' AND q.send_after <= now())
        OR (q.status = 'sending' AND q.claimed_at < now() - interval '5 minutes')
     ORDER BY q.send_after
     LIMIT p_limit
     FOR UPDATE SKIP LOCKED
  ), taken AS (
    UPDATE public.crm_push_queue q SET status = 'sending', attempts = q.attempts + 1, claimed_at = now()
      FROM ready WHERE q.id = ready.id
    RETURNING q.id
  )
  SELECT array_agg(taken.id) INTO v_ids FROM taken;
  IF v_ids IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.crm_push_queue q SET status = 'skipped'
   WHERE q.id = ANY (v_ids)
     AND NOT (
       EXISTS (SELECT 1 FROM public.profiles p JOIN auth.users au ON au.id = p.id
                WHERE p.id = q.user_id AND p.role IN ('admin', 'sales')
                  AND (au.banned_until IS NULL OR au.banned_until <= now()))
       AND EXISTS (SELECT 1 FROM public.crm_push_subscriptions s WHERE s.user_id = q.user_id)
       AND (q.kind = 'test' OR EXISTS (
         SELECT 1
           FROM public.crm_prospects pr
           JOIN public.profiles me ON me.id = q.user_id
           LEFT JOIN public.crm_follow_ups f
             ON q.kind = 'follow_up' AND f.prospect_id = pr.id AND f.status = 'open' AND f.due_at = q.event_at
          WHERE pr.id = q.prospect_id
            AND CASE q.kind
                  WHEN 'chat' THEN public.crm_push_chat_waiting(pr.stage, pr.last_inbound_at, pr.last_human_reply_at, pr.stage_changed_at)
                  WHEN 'follow_up' THEN f.id IS NOT NULL AND pr.stage NOT IN ('signed', 'lost')
                  WHEN 'appointment' THEN pr.stage = 'appointment' AND pr.appointment_at = q.event_at AND pr.appointment_at > now()
                END
            AND CASE WHEN COALESCE(f.assigned_to, pr.owner_id) IS NULL THEN me.role = 'admin'
                     ELSE COALESCE(f.assigned_to, pr.owner_id) = q.user_id END
       ))
     );

  RETURN QUERY
    SELECT q.id, q.user_id, q.kind, q.prospect_id, pr.full_name, q.event_at, p.timezone,
           (SELECT jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
              FROM public.crm_push_subscriptions s WHERE s.user_id = q.user_id)
      FROM public.crm_push_queue q
      JOIN public.profiles p ON p.id = q.user_id
      LEFT JOIN public.crm_prospects pr ON pr.id = q.prospect_id
     WHERE q.id = ANY (v_ids) AND q.status = 'sending'
     ORDER BY q.user_id, q.event_at;
END;
$$;

-- p_result: sent | failed | retry (retry becomes failed on the third attempt).
CREATE FUNCTION public.crm_push_finish(p_ids uuid[], p_result text, p_error text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_result IS NULL OR p_result NOT IN ('sent', 'failed', 'retry') THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.crm_push_queue q
     SET status     = CASE WHEN p_result <> 'retry' THEN p_result WHEN q.attempts >= 3 THEN 'failed' ELSE 'pending' END,
         sent_at    = CASE WHEN p_result = 'sent' THEN now() END,
         send_after = CASE WHEN p_result = 'retry' THEN now() + interval '1 minute' ELSE q.send_after END,
         last_error = left(p_error, 200)
   WHERE q.id = ANY (p_ids) AND q.status = 'sending';
END;
$$;

CREATE FUNCTION public.crm_push_forget(p_endpoint text)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.crm_push_subscriptions WHERE endpoint = p_endpoint;
$$;

-- ── what a signed-in CRM user may call ───────────────────────────────────
-- A device belongs to whoever is signed in on it: saving moves it to the caller.
CREATE FUNCTION public.crm_push_save(p_endpoint text, p_p256dh text, p_auth text)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_crm_user() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public.crm_push_subscriptions AS s (user_id, endpoint, p256dh, auth)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth)
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, last_seen_at = clock_timestamp();
  -- At most 10 devices each: the ones not opened for longest go first.
  DELETE FROM public.crm_push_subscriptions
   WHERE id IN (SELECT id FROM public.crm_push_subscriptions
                 WHERE user_id = auth.uid()
                 ORDER BY (endpoint = p_endpoint) DESC, last_seen_at DESC
                OFFSET 10);
END;
$$;

CREATE FUNCTION public.crm_push_remove(p_endpoint text)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.crm_push_subscriptions WHERE endpoint = p_endpoint AND user_id = auth.uid();
$$;

CREATE FUNCTION public.crm_push_test()
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_crm_user() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_push_subscriptions WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'crm_push_no_device' USING ERRCODE = 'no_data_found';
  END IF;
  -- The key holds the minute, so a double tap cannot queue two.
  INSERT INTO public.crm_push_queue (user_id, kind, dedupe_key, event_at)
  VALUES (auth.uid(), 'test', 'test:' || floor(extract(epoch FROM now()) / 60), now())
  ON CONFLICT (user_id, dedupe_key) DO NOTHING;
END;
$$;

-- ── cron entry point (059 schedules it) ──────────────────────────────────
CREATE FUNCTION public.crm_push_tick()
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.crm_push_collect();
  IF EXISTS (SELECT 1 FROM public.crm_push_queue
              WHERE (status = 'pending' AND send_after <= now())
                 OR (status = 'sending' AND claimed_at < now() - interval '5 minutes')) THEN
    PERFORM net.http_post(
      url := 'https://ffsrlmtqzlidnuitkdvw.supabase.co/functions/v1/crm-push-send',
      headers := jsonb_build_object(
        'content-type', 'application/json',
        'x-push-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'crm_push_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  END IF;
END;
$$;

-- ── who may call what ────────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.crm_push_authorized(text)             FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_chat_waiting(text, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_after_quiet(timestamptz, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_collect()                    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_claim(integer)               FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_finish(uuid[], text, text)   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_forget(text)                 FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_tick()                       FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_push_authorized(text)           TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_push_claim(integer)             TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_push_finish(uuid[], text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_push_forget(text)               TO service_role;

REVOKE EXECUTE ON FUNCTION public.crm_push_save(text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.crm_push_remove(text)           FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.crm_push_test()                 FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_push_save(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.crm_push_remove(text)           TO authenticated;
GRANT EXECUTE ON FUNCTION public.crm_push_test()                 TO authenticated;

COMMIT;
```

- [ ] **Step 5: Run both again**

Run: `deno test --allow-read --allow-env --allow-net apps/internal_app/supabase/tests/`
Expected: `15 passed | 0 failed`.
Run: `cd apps/internal_app && pnpm exec jest migration-058`
Expected: 4 passed.

- [ ] **Step 6: Commit**

```bash
git add apps/internal_app/supabase/migrations/058_crm_push_notifications.sql apps/internal_app/supabase/tests/058_crm_push_test.ts apps/internal_app/__tests__/lib/crm/migration-058.test.ts
git commit -m "feat(crm): add the push notification queue and rules (058)"
```

---

### Task 3: Installable app and service worker

**Files:**
- Create: `apps/crm/public/sw.js`, `apps/crm/src/app/manifest.ts`, `apps/crm/public/icon-192.png`, `apps/crm/public/icon-512.png`
- Modify: `apps/crm/src/proxy.ts` (matcher), `apps/crm/next.config.ts` (`headers()`), `apps/crm/src/app/(crm)/prospects/[id]/page.tsx:42`
- Test: `apps/crm/__tests__/lib/push/sw.test.ts`, `apps/crm/__tests__/proxy-matcher.test.ts`, `apps/crm/__tests__/next-config-headers.test.ts`

**Interfaces:**
- Consumes: push payload `{title, body, url, tag}` (Task 1).
- Produces: `/sw.js`, which after a tap posts `{ type: 'crm-open', path }` with a reply port to every open window and expects `true` or `false` back (Task 4 answers); `?do=chat` opens the Tin nhắn tab.

- [ ] **Step 1: Write the failing tests**

`apps/crm/__tests__/lib/push/sw.test.ts`:

```ts
/** @jest-environment node */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'

const code = readFileSync(join(__dirname, '../../../public/sw.js'), 'utf8')
const ORIGIN = 'https://crm.mannaos.com'

function load(windows: { url: string }[] = []) {
  const on: Record<string, (e: unknown) => void> = {}
  const showNotification = jest.fn(async () => undefined)
  const openWindow = jest.fn(async () => undefined)
  const list = windows.map((w) => ({ ...w, focus: jest.fn(async () => undefined), postMessage: jest.fn(), navigate: jest.fn() }))
  const self = {
    addEventListener: (name: string, fn: (e: unknown) => void) => { on[name] = fn },
    skipWaiting: jest.fn(), location: { origin: ORIGIN }, registration: { showNotification },
    clients: { claim: jest.fn(), matchAll: async () => list, openWindow },
  }
  vm.runInNewContext(code, { self, URL })
  const fire = async (name: string, event: object) => {
    let work: Promise<unknown> = Promise.resolve()
    on[name]({ ...event, waitUntil: (p: Promise<unknown>) => { work = p } })
    await work
  }
  const tap = (url: unknown) => fire('notificationclick', { notification: { close: jest.fn(), data: { url } } })
  return { on, fire, tap, showNotification, openWindow, list }
}

it('never touches page requests, so nothing is cached', () => {
  expect(Object.keys(load().on).sort()).toEqual(['activate', 'install', 'notificationclick', 'push'])
})

it('shows what it was sent, replacing the same customer but ringing again', async () => {
  const sw = load()
  await sw.fire('push', { data: { json: () => ({ title: 'Khách nhắn tin', body: 'A', url: '/prospects/1?do=chat', tag: 'prospect-1' }) } })
  expect(sw.showNotification).toHaveBeenCalledWith('Khách nhắn tin', expect.objectContaining({ body: 'A', tag: 'prospect-1', renotify: true, data: { url: '/prospects/1?do=chat' } }))
})

it('always shows something, even for an empty or broken message', async () => {
  const sw = load()
  await sw.fire('push', { data: null })
  await sw.fire('push', { data: { json: () => { throw new Error('bad') } } })
  expect(sw.showNotification).toHaveBeenCalledTimes(2)
})

it('tap: opens the page, never another site', async () => {
  const sw = load()
  await sw.tap('/prospects/1?do=chat')
  await sw.tap('https://evil.com/x')
  await sw.tap('//evil.com/x')
  await sw.tap(undefined)
  expect(sw.openWindow.mock.calls).toEqual([['/prospects/1?do=chat'], ['/today'], ['/today'], ['/today']])
})

it('tap: reuses a window on that customer and refreshes it; leaves other windows alone', async () => {
  const sw = load([{ url: `${ORIGIN}/prospects/2` }, { url: `${ORIGIN}/prospects/1` }])
  await sw.tap('/prospects/1?do=chat')
  expect(sw.list[1].focus).toHaveBeenCalled()
  expect(sw.list[1].postMessage).toHaveBeenCalledWith('crm-refresh')
  expect(sw.openWindow).not.toHaveBeenCalled()
  await sw.tap('/prospects/3')
  expect(sw.openWindow).toHaveBeenCalledWith('/prospects/3')
  expect(sw.list[0].navigate).not.toHaveBeenCalled()
})
```

`apps/crm/__tests__/proxy-matcher.test.ts`:

```ts
/** @jest-environment node */
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import nextConfig from '../next.config'
import { config } from '../src/proxy'

const guarded = (url: string) => unstable_doesMiddlewareMatch({ config, nextConfig, url })

it('lets a phone fetch the service worker and manifest without a session', () => {
  expect(guarded('/sw.js')).toBe(false)
  expect(guarded('/manifest.webmanifest')).toBe(false)
})
it('still guards every page and API', () => {
  for (const url of ['/today', '/prospects/1', '/api/auth/signout', '/sw.js/x', '/manifest.webmanifestx']) expect(guarded(url)).toBe(true)
})
```

Add to `apps/crm/__tests__/next-config-headers.test.ts`:

```diff
--- a/__tests__/next-config-headers.test.ts
+++ b/__tests__/next-config-headers.test.ts
@@ -19,6 +19,9 @@ describe('security headers from next.config', () => {
     expect(h.get('strict-transport-security')).toMatch(/max-age=\d+/)
     expect(h.get('x-robots-tag')).toBe('noindex, nofollow')
   })
+  it('never lets a phone keep an old service worker', async () => {
+    expect((await headersFor('/sw.js')).get('cache-control')).toBe('no-cache')
+  })
   it('enforces a full CSP: own origin and Supabase only, no framing', async () => {
     const csp = (await headersFor('/prospects')).get('content-security-policy') ?? ''
     expect(csp).toContain("default-src 'self'")
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/crm && pnpm exec jest sw.test proxy-matcher next-config-headers`
Expected: FAIL: no `public/sw.js`; `/sw.js` is still guarded; no `cache-control`.

- [ ] **Step 3: Write `public/sw.js`**

```js
// Manna CRM service worker: push notifications only. It stores nothing and never
// answers a page request, so no customer data stays on the phone.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

/** Only a path inside the CRM. */
function safePath(url) {
  try {
    const u = new URL(typeof url === 'string' ? url : '/today', self.location.origin)
    return u.origin === self.location.origin ? u.pathname + u.search : '/today'
  } catch {
    return '/today'
  }
}

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    // Unreadable: still show something, a phone stops push for apps that stay silent.
  }
  const tag = typeof data.tag === 'string' ? data.tag : 'crm'
  event.waitUntil(
    self.registration.showNotification(typeof data.title === 'string' ? data.title : 'Manna CRM', {
      body: typeof data.body === 'string' ? data.body : 'Có việc mới trong CRM',
      icon: '/icon-192.png',
      tag,
      renotify: true, // a newer event for the same customer replaces the old one and still rings
      data: { url: safePath(data.url) },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = safePath(event.notification.data && event.notification.data.url)
  event.waitUntil(open(path))
})

// Focus a window already on that page; otherwise open one. Never redirects a window that
// shows something else: a half-written note in it would be lost.
async function open(path) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const same = windows.find((w) => safePath(w.url).split('?')[0] === path.split('?')[0])
  if (same) {
    try {
      await same.focus()
      return same.postMessage('crm-refresh') // new data, without losing what is being typed
    } catch {
      // fall through and open a window
    }
  }
  return self.clients.openWindow(path)
}
```

- [ ] **Step 4: Write `src/app/manifest.ts`**

```ts
import type { MetadataRoute } from 'next'

// Lets phones install the CRM; iPhone gives push notifications only to an installed app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Manna CRM',
    short_name: 'Manna CRM',
    lang: 'vi',
    start_url: '/today',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#247A71',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}
```

- [ ] **Step 5: Let both files load without a session, and never cache an old worker**

Without this, a signed-out phone gets a redirect to `/login` instead of the file, and the install breaks.

```diff
--- a/next.config.ts
+++ b/next.config.ts
@@ -40,7 +40,11 @@ const nextConfig: NextConfig = {
   turbopack: { root: path.join(process.cwd(), '../../') },
   poweredByHeader: false,
   async headers() {
-    return [{ source: '/:path*', headers: securityHeaders }]
+    return [
+      { source: '/:path*', headers: securityHeaders },
+      // Phones must see a new service worker at once.
+      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
+    ]
   },
 }
 
--- a/src/app/(crm)/prospects/[id]/page.tsx
+++ b/src/app/(crm)/prospects/[id]/page.tsx
@@ -39,7 +39,7 @@ export default async function ProspectPage({ params, searchParams }: { params: P
       <ProspectHeader prospect={prospect} team={team} isAdmin={isAdmin} openLog={open === 'log'}>
         {converted && <p className="text-sm text-neutral-500">{vi.detail.convertedNote}</p>}
         <DetailTabs
-          initial={open === 'followup' ? 'pipeline' : 'info'}
+          initial={open === 'followup' ? 'pipeline' : open === 'chat' ? 'messages' : 'info'}
           info={<>
             <CustomerContactCard prospect={prospect} readOnly={converted} />
             <LeadSourceCard prospect={prospect} team={team} isAdmin={isAdmin} readOnly={converted} />
--- a/src/proxy.ts
+++ b/src/proxy.ts
@@ -41,6 +41,7 @@ export async function proxy(request: NextRequest) {
   return supabaseResponse
 }
 
+// sw.js and the manifest must load without a session: a redirect to /login breaks installing the app.
 export const config = {
-  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
+  matcher: ['/((?!_next/static|_next/image|favicon.ico|sw\\.js$|manifest\\.webmanifest$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
 }
```

- [ ] **Step 6: Make the icons**

The CRM's own mark is only 256 px, so read (do not change) the website's 689 px logo. Save this in the session scratchpad as `make-icons.ts`:

```ts
// deno run --allow-all make-icons.ts <logo.png> <out dir>
import sharp from 'npm:sharp@0.34.5'
const [src, out] = Deno.args
for (const size of [192, 512]) {
  const inner = Math.round(size * 0.76)
  const logo = await sharp(src).resize(inner, inner, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } }).toBuffer()
  await sharp({ create: { width: size, height: size, channels: 3, background: '#ffffff' } })
    .composite([{ input: logo, gravity: 'centre' }]).png().toFile(`${out}/icon-${size}.png`)
}
```

Run from the scratchpad: `deno run --allow-all make-icons.ts "<repo>/apps/website/public/images/logo-transparent.png" "<repo>/apps/crm/public"`
Then `file apps/crm/public/icon-*.png` → 192 x 192 and 512 x 512. Open one: logo centred on white, nothing cut off.

- [ ] **Step 7: Run the tests**

Run: `cd apps/crm && pnpm exec jest sw.test proxy-matcher next-config-headers`
Expected: all pass.

- [ ] **Step 8: Commit**

```bash
git add apps/crm/public apps/crm/src/app/manifest.ts apps/crm/src/proxy.ts apps/crm/next.config.ts "apps/crm/src/app/(crm)/prospects/[id]/page.tsx" apps/crm/__tests__
git commit -m "feat(crm): make the CRM installable and able to receive push"
```

---

### Task 4: Bell, dialog and sign-out

**Files:**
- Create: `apps/crm/src/lib/push/state.ts`, `apps/crm/src/lib/push/tap.ts`, `apps/crm/src/lib/push/client.ts`, `apps/crm/src/actions/push.ts`, `apps/crm/src/components/push/{PushProvider,PushBell,PushDialog}.tsx`, `apps/crm/src/components/layout/SignOutForm.tsx`
- Modify: `apps/crm/src/components/prospects/detail/DetailTabs.tsx`, `apps/crm/src/components/layout/CrmHeader.tsx`, `apps/crm/src/app/(crm)/layout.tsx`, `apps/crm/src/lib/crm/errors.ts`, `apps/crm/src/i18n/vi.ts`
- Test: `apps/crm/__tests__/lib/push/state.test.ts`, `apps/crm/__tests__/lib/push/tap.test.ts`, `apps/crm/__tests__/lib/push/client.test.ts`

**Interfaces:**
- Consumes: `/sw.js` and its `{ type: 'crm-open', path }` question, answered `true`/`false` on `event.ports[0]` within 500 ms (Task 3); RPCs `crm_push_save`, `crm_push_remove`, `crm_push_test` and `crm_push_no_device` (Task 2); existing `Result<T>`, `dbErrorMessage`, `actionErrorMessage`, `toast`, `Dialog`, `Button`.
- Produces: `enablePush(publicKey)`, `disablePush()`, `resyncPush(publicKey)`, `disablePushForSignOut()`, `readPushState()`; env `NEXT_PUBLIC_VAPID_PUBLIC_KEY`. Missing env = no bell at all, so this can ship early.

- [ ] **Step 1: Write the failing tests**

`apps/crm/__tests__/lib/push/state.test.ts`:

```ts
import { isIos, pushState, type PushEnv } from '@/lib/push/state'

const env = (over: Partial<PushEnv> = {}): PushEnv => ({ supported: true, ios: false, standalone: false, permission: 'default', subscribed: false, ...over })

describe('pushState', () => {
  it.each([
    ['iPhone in a Safari tab, even without the APIs', { ios: true, supported: false }, 'install'],
    ['iPhone from the Home Screen icon', { ios: true, standalone: true }, 'off'],
    ['old browser', { supported: false }, 'unsupported'],
    ['refused by the user', { permission: 'denied' }, 'blocked'],
    ['allowed but the phone lost the subscription', { permission: 'granted' }, 'off'],
    ['allowed and subscribed', { permission: 'granted', subscribed: true }, 'on'],
  ] as [string, Partial<PushEnv>, string][])('%s', (_name, over, expected) => {
    expect(pushState(env(over))).toBe(expected)
  })
})

describe('isIos', () => {
  it('knows iPhone and iPad (which claims to be a Mac), not a Mac or Android', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false)
    expect(isIos('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5)).toBe(false)
  })
})
```

`apps/crm/__tests__/lib/push/tap.test.ts`:

```ts
import { tappedHere } from '@/lib/push/tap'

const ask = (path: unknown) => ({ type: 'crm-open', path })

describe('tappedHere', () => {
  it('says yes only on the page that is on screen now', () => {
    expect(tappedHere(ask('/prospects/1'), '/prospects/1')).toEqual({ chat: false })
    expect(tappedHere(ask('/prospects/1'), '/prospects/2')).toBeNull()
    expect(tappedHere(ask('/prospects/1'), '/prospects/1/edit')).toBeNull()
  })
  it('knows when the tap was about a message', () => {
    expect(tappedHere(ask('/prospects/1?do=chat'), '/prospects/1')).toEqual({ chat: true })
  })
  it('ignores anything else sent to the page', () => {
    for (const data of [null, undefined, 'crm-refresh', {}, { type: 'other', path: '/today' }, ask(undefined), ask(7)]) {
      expect(tappedHere(data, '/today')).toBeNull()
    }
  })
})
```

`apps/crm/__tests__/lib/push/client.test.ts`:

```ts
import { disablePushForSignOut, enablePush, resyncPush } from '@/lib/push/client'
import { removePushDevice, savePushDevice } from '@/actions/push'

jest.mock('@/actions/push', () => ({ savePushDevice: jest.fn(), removePushDevice: jest.fn() }))
const save = savePushDevice as jest.Mock
const remove = removePushDevice as jest.Mock

const KEY = 'AQID' // bytes 1 2 3
let sub: { endpoint: string; options: { applicationServerKey: ArrayBuffer }; unsubscribe: jest.Mock; toJSON: () => unknown } | null
let subscribe: jest.Mock
let permission: NotificationPermission

const makeSub = (bytes = [1, 2, 3]) => ({
  endpoint: 'https://web.push.apple.com/x',
  options: { applicationServerKey: Uint8Array.from(bytes).buffer },
  unsubscribe: jest.fn(async () => { sub = null; return true }),
  toJSON: () => ({ keys: { p256dh: 'P', auth: 'A' } }),
})

beforeEach(() => {
  jest.useRealTimers()
  localStorage.clear()
  sub = null
  permission = 'granted'
  save.mockReset().mockResolvedValue({ ok: true, value: null })
  remove.mockReset().mockResolvedValue({ ok: true, value: null })
  subscribe = jest.fn(async () => (sub = makeSub()))
  const reg = { pushManager: { getSubscription: async () => sub, subscribe } }
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: jest.fn(async () => reg), ready: Promise.resolve(reg), getRegistration: async () => reg } })
  Object.assign(window, {
    PushManager: class {},
    Notification: { get permission() { return permission }, requestPermission: jest.fn(async () => permission) },
  })
})

it('enable: subscribes, tells the server, and a lost subscription is made again on the next open', async () => {
  expect(await enablePush(KEY)).toEqual({ ok: true, value: null })
  expect(save).toHaveBeenCalledWith({ endpoint: 'https://web.push.apple.com/x', p256dh: 'P', auth: 'A' })
  sub = null
  await resyncPush(KEY)
  expect(subscribe).toHaveBeenCalledTimes(2)
})

it('enable: refused permission or a refusing server never ends as "on"', async () => {
  permission = 'denied'
  expect((await enablePush(KEY)).ok).toBe(false)
  expect(subscribe).not.toHaveBeenCalled()
  permission = 'granted'
  save.mockResolvedValue({ ok: false, error: 'x' })
  expect(await enablePush(KEY)).toEqual({ ok: false, error: 'x' })
  expect(sub).toBeNull()
})

it('resync: does nothing for someone who never turned it on, and replaces a subscription made with an old key', async () => {
  await resyncPush(KEY)
  expect(save).not.toHaveBeenCalled()
  await enablePush(KEY)
  const old = makeSub([9, 9, 9])
  sub = old
  await resyncPush(KEY)
  expect(old.unsubscribe).toHaveBeenCalled()
  expect(subscribe).toHaveBeenCalledTimes(2)
})

it('sign out: removes the device, and is not stopped by an error or a server that never answers', async () => {
  await enablePush(KEY)
  const mine = sub!
  await disablePushForSignOut()
  expect(remove).toHaveBeenCalledWith('https://web.push.apple.com/x')
  expect(mine.unsubscribe).toHaveBeenCalled()
  await resyncPush(KEY)
  expect(subscribe).toHaveBeenCalledTimes(1) // stays off for the next person on this phone

  sub = makeSub()
  remove.mockRejectedValue(new Error('net'))
  await expect(disablePushForSignOut()).resolves.toBeUndefined()

  sub = makeSub()
  remove.mockReturnValue(new Promise(() => undefined))
  const started = Date.now()
  await disablePushForSignOut()
  expect(Date.now() - started).toBeLessThan(4000)
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/crm && pnpm exec jest lib/push/state lib/push/client`
Expected: FAIL, `Cannot find module '@/lib/push/state'` and `'@/lib/push/client'`.

- [ ] **Step 3: Add the strings and the error text**

```diff
--- a/src/i18n/vi.ts
+++ b/src/i18n/vi.ts
@@ -398,6 +398,18 @@ export const vi = {
     applicant: 'Thông tin người nộp chính',
     info: 'Thông tin này sẽ được tạo trong hồ sơ client và EB-3 case.',
   },
+  push: {
+    bell: 'Thông báo', bellOff: 'Thông báo (chưa bật trên máy này)', title: 'Thông báo trên máy này',
+    offText: 'Báo về máy này khi khách nhắn tin, tới giờ follow-up và 30 phút trước giờ hẹn gặp. Màn hình khóa chỉ hiện tên khách.',
+    onText: 'Đang bật. Tin khách nhắn từ 21:00 đến 08:00 được giữ tới 08:00.',
+    enable: 'Bật thông báo', disable: 'Tắt', test: 'Gửi thử', working: 'Đang bật…',
+    enabled: 'Đã bật thông báo trên máy này.', disabled: 'Đã tắt thông báo trên máy này.', testQueued: 'Đã gửi. Thông báo tới trong khoảng 1 phút.',
+    denied: 'Bạn chưa cho phép thông báo.', failed: 'Chưa làm được, thử lại.', noDevice: 'Máy này chưa bật thông báo.',
+    installIntro: 'iPhone chỉ nhận thông báo khi CRM nằm trên Màn hình chính:',
+    installSteps: ['Mở crm.mannaos.com bằng Safari, bấm nút Chia sẻ', 'Chọn "Thêm vào MH chính"', 'Mở Manna CRM từ biểu tượng mới, đăng nhập rồi bấm chuông lần nữa'],
+    blocked: 'Thông báo đang bị chặn. Mở Cài đặt của máy → Thông báo → Manna CRM (hoặc trình duyệt) → Cho phép, rồi mở lại CRM.',
+    unsupported: 'Trình duyệt này không hỗ trợ thông báo. Trên Android hãy dùng Chrome.',
+  },
   errors: {
     generic: 'Có lỗi, thử lại.',
     forbidden: 'Bạn không có quyền làm việc này.',
--- a/src/lib/crm/errors.ts
+++ b/src/lib/crm/errors.ts
@@ -14,6 +14,7 @@ const BY_MESSAGE: [string, string][] = [
   ['prospect_lost', vi.errors.prospectLost],
   ['crm_not_found', vi.errors.notFound],
   ['not_found', vi.errors.notFound],
+  ['crm_push_no_device', vi.push.noDevice],
   ['not_allowed', vi.errors.forbidden],
   ['bad_input', vi.errors.invalid],
 ]
```

- [ ] **Step 4: Write `src/lib/push/state.ts`**

```ts
// apps/crm/src/lib/push/state.ts
// What this device can do about notifications. Pure, so every phone case is testable.
export type PushState = 'install' | 'unsupported' | 'blocked' | 'off' | 'on'
export type PushEnv = {
  /** serviceWorker, PushManager and Notification all exist. */
  supported: boolean
  ios: boolean
  /** Opened from the Home Screen icon, not a browser tab. */
  standalone: boolean
  permission: NotificationPermission
  subscribed: boolean
}

export function pushState(e: PushEnv): PushState {
  // iPhone gives push only to a Home Screen app; in a Safari tab the APIs may be missing altogether.
  if (e.ios && !e.standalone) return 'install'
  if (!e.supported) return 'unsupported'
  if (e.permission === 'denied') return 'blocked'
  return e.permission === 'granted' && e.subscribed ? 'on' : 'off'
}

/** iPadOS says it is a Mac; a Mac has no touch screen. */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
}
```

And `src/lib/push/tap.ts`:

```ts
// apps/crm/src/lib/push/tap.ts
// sw.js asks every open window whether it shows the page of a tapped notification.

/** Sent on `window` when the tap was about a message: DetailTabs opens its Tin nhắn tab. */
export const SHOW_CHAT_EVENT = 'crm-show-chat'

/** null = not the page on screen now, or not a question from sw.js. */
export function tappedHere(data: unknown, pathname: string): { chat: boolean } | null {
  const { type, path } = (data ?? {}) as { type?: unknown; path?: unknown }
  if (type !== 'crm-open' || typeof path !== 'string') return null
  const [page, query = ''] = path.split('?')
  return page === pathname ? { chat: new URLSearchParams(query).get('do') === 'chat' } : null
}
```

- [ ] **Step 5: Write `src/actions/push.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { dbErrorMessage } from '@/lib/crm/errors'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

export type PushDevice = { endpoint: string; p256dh: string; auth: string }

const text = (x: unknown, max: number): x is string => typeof x === 'string' && x.length > 0 && x.length <= max

async function call(fn: string, args?: Record<string, string>): Promise<Result<null>> {
  const { error } = await (await createClient()).rpc(fn, args)
  if (!error) return { ok: true, value: null }
  console.error('push rpc failed', fn, error.code ?? 'error') // never the endpoint
  return { ok: false, error: dbErrorMessage(error) }
}

/** The database checks the caller and accepts only known push services (058). */
export async function savePushDevice(d: PushDevice): Promise<Result<null>> {
  if (!text(d?.endpoint, 1000) || !text(d.p256dh, 200) || !text(d.auth, 100)) return { ok: false, error: vi.errors.invalid }
  return call('crm_push_save', { p_endpoint: d.endpoint, p_p256dh: d.p256dh, p_auth: d.auth })
}

export async function removePushDevice(endpoint: string): Promise<Result<null>> {
  if (!text(endpoint, 1000)) return { ok: false, error: vi.errors.invalid }
  return call('crm_push_remove', { p_endpoint: endpoint })
}

export async function sendTestPush(): Promise<Result<null>> {
  return call('crm_push_test')
}
```

- [ ] **Step 6: Write `src/lib/push/client.ts`**

```ts
// apps/crm/src/lib/push/client.ts
// Browser side of push notifications: this device's subscription. Client components only.
import { removePushDevice, savePushDevice } from '@/actions/push'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'
import { isIos, pushState, type PushState } from './state'

/** Remembers that this person turned it on here, so a subscription the phone lost can be made again. */
const WANTED = 'crm-push'
const SIGN_OUT_WAIT_MS = 2500

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const wanted = () => { try { return localStorage.getItem(WANTED) === 'on' } catch { return false } }
const setWanted = (on: boolean) => { try { if (on) localStorage.setItem(WANTED, 'on'); else localStorage.removeItem(WANTED) } catch { /* private mode */ } }

async function current(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/')
  return reg ? reg.pushManager.getSubscription() : null
}

export async function readPushState(): Promise<PushState> {
  const ok = supported()
  return pushState({
    supported: ok,
    ios: isIos(navigator.userAgent, navigator.maxTouchPoints),
    standalone: window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
    permission: ok ? Notification.permission : 'default',
    subscribed: ok ? (await current()) !== null : false,
  })
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

function sameKey(sub: PushSubscription, key: Uint8Array): boolean {
  const old = sub.options.applicationServerKey
  if (!old) return true // not reported: assume it is ours
  const bytes = new Uint8Array(old)
  return bytes.length === key.length && bytes.every((b, i) => b === key[i])
}

/** Makes sure this device is subscribed with our key and the server knows it. Permission is already granted. */
async function subscribe(publicKey: string): Promise<Result<null>> {
  await navigator.serviceWorker.register('/sw.js')
  const reg = await navigator.serviceWorker.ready
  const key = keyBytes(publicKey)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe()
    sub = null
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  const json = sub.toJSON()
  return savePushDevice({ endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' })
}

/** Call straight from a tap: browsers only show the permission question then. */
export async function enablePush(publicKey: string): Promise<Result<null>> {
  if ((await Notification.requestPermission()) !== 'granted') return { ok: false, error: vi.push.denied }
  const r = await subscribe(publicKey)
  if (r.ok) setWanted(true)
  else await (await current())?.unsubscribe() // never show "on" for a device the server does not know
  return r
}

export async function disablePush(): Promise<void> {
  setWanted(false)
  if (!supported()) return
  const sub = await current()
  if (!sub) return
  try {
    await removePushDevice(sub.endpoint)
  } finally {
    await sub.unsubscribe() // even if the server missed it: a dead endpoint is forgotten at the next send
  }
}

/** On every open: phones can lose a subscription without saying so. Never asks for permission. */
export async function resyncPush(publicKey: string): Promise<void> {
  if (!supported() || Notification.permission !== 'granted' || !wanted()) return
  await subscribe(publicKey)
}

/** Signing out must work even when this fails or hangs. */
export async function disablePushForSignOut(): Promise<void> {
  try {
    await Promise.race([disablePush(), new Promise((done) => setTimeout(done, SIGN_OUT_WAIT_MS))])
  } catch {
    /* sign out anyway */
  }
}
```

- [ ] **Step 7: Run the tests**

Run: `cd apps/crm && pnpm exec jest lib/push`
Expected: all pass.

- [ ] **Step 8: Write the components**

`src/components/push/PushProvider.tsx`:

```tsx
'use client'

import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { readPushState, resyncPush } from '@/lib/push/client'
import type { PushState } from '@/lib/push/state'
import { SHOW_CHAT_EVENT, tappedHere } from '@/lib/push/tap'
import { PushDialog } from './PushDialog'

type Ctx = { state: PushState | null; open: () => void }
const PushContext = createContext<Ctx | null>(null)
/** null when notifications are not set up on this deployment. */
export const usePush = () => useContext(PushContext)

/** One state for both bells (sidebar and phone header). `publicKey` missing = feature off. */
export function PushProvider({ publicKey, children }: { publicKey: string | undefined; children: React.ReactNode }) {
  const [state, setState] = useState<PushState | null>(null)
  const [shown, setShown] = useState(false)
  const router = useRouter()

  const refresh = useCallback(async () => {
    try {
      setState(await readPushState())
    } catch {
      setState('unsupported')
    }
  }, [])

  useEffect(() => {
    if (!publicKey) return
    let live = true
    resyncPush(publicKey)
      .catch(() => undefined) // offline or refused: the next open tries again
      .then(() => { if (live) void refresh() })
    return () => { live = false }
  }, [publicKey, refresh])

  // A tapped notification: sw.js asks whether this window shows that page. Yes = fresh data, nothing typed is lost.
  useEffect(() => {
    if (!publicKey || !('serviceWorker' in navigator)) return
    const onMessage = (e: MessageEvent) => {
      const hit = tappedHere(e.data, window.location.pathname)
      e.ports[0]?.postMessage(hit !== null)
      if (!hit) return
      if (hit.chat) window.dispatchEvent(new Event(SHOW_CHAT_EVENT))
      router.refresh()
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [publicKey, router])

  const value = useMemo(() => ({ state, open: () => setShown(true) }), [state])
  if (!publicKey) return children
  return (
    <PushContext.Provider value={value}>
      {children}
      <PushDialog open={shown} onOpenChange={setShown} state={state} publicKey={publicKey} refresh={refresh} />
    </PushContext.Provider>
  )
}
```

`src/components/push/PushBell.tsx`:

```tsx
'use client'

import { Bell } from 'lucide-react'
import { vi } from '@/i18n/vi'
import { usePush } from './PushProvider'

const STYLES = {
  sidebar: 'relative flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900',
  header: 'relative flex size-11 items-center justify-center rounded-full text-brand-700 hover:bg-brand-50',
} as const

export function PushBell({ variant }: { variant: keyof typeof STYLES }) {
  const push = usePush()
  if (!push) return null
  const off = push.state !== null && push.state !== 'on'
  return (
    <button type="button" onClick={push.open} aria-label={off ? vi.push.bellOff : vi.push.bell} className={STYLES[variant]}>
      <span className="relative">
        <Bell className="size-5 text-brand-600" aria-hidden />
        {off && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-amber-500 ring-2 ring-white" aria-hidden />}
      </span>
      {variant === 'sidebar' && <span className="flex-1 text-left">{vi.push.bell}</span>}
    </button>
  )
}
```

`src/components/push/PushDialog.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { sendTestPush } from '@/actions/push'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import { actionErrorMessage } from '@/lib/crm/action-error'
import { disablePush, enablePush } from '@/lib/push/client'
import type { PushState } from '@/lib/push/state'
import { vi } from '@/i18n/vi'

type Props = { open: boolean; onOpenChange: (open: boolean) => void; state: PushState | null; publicKey: string; refresh: () => Promise<void> }

export function PushDialog({ open, onOpenChange, state, publicKey, refresh }: Props) {
  const [busy, setBusy] = useState(false)

  async function run(work: () => Promise<string>) {
    setBusy(true)
    try {
      toast('success', await work())
    } catch (err) {
      toast('error', err instanceof Refused ? err.message : actionErrorMessage(err, vi.push.failed))
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  const enable = () => run(async () => {
    const r = await enablePush(publicKey)
    if (!r.ok) throw new Refused(r.error)
    return vi.push.enabled
  })
  const test = () => run(async () => {
    const r = await sendTestPush()
    if (!r.ok) throw new Refused(r.error)
    return vi.push.testQueued
  })
  const disable = () => run(async () => {
    await disablePush()
    return vi.push.disabled
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={vi.push.title}>
        <div className="flex flex-col gap-4 text-neutral-700">
          {state === 'install' && (
            <>
              <p>{vi.push.installIntro}</p>
              <ol className="list-decimal space-y-1 pl-5">
                {vi.push.installSteps.map((s) => <li key={s}>{s}</li>)}
              </ol>
            </>
          )}
          {state === 'unsupported' && <p>{vi.push.unsupported}</p>}
          {state === 'blocked' && <p>{vi.push.blocked}</p>}
          {state === 'off' && (
            <>
              <p>{vi.push.offText}</p>
              <Button type="button" className="min-h-11" disabled={busy} onClick={enable}>{busy ? vi.push.working : vi.push.enable}</Button>
            </>
          )}
          {state === 'on' && (
            <>
              <p>{vi.push.onText}</p>
              <div className="flex gap-2">
                <Button type="button" className="min-h-11 flex-1" disabled={busy} onClick={test}>{vi.push.test}</Button>
                <Button type="button" variant="outline" className="min-h-11 flex-1" disabled={busy} onClick={disable}>{vi.push.disable}</Button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** An answer meant for the user, not a crash. */
class Refused extends Error {}
```

`src/components/layout/SignOutForm.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { disablePushForSignOut } from '@/lib/push/client'
import { vi } from '@/i18n/vi'

/** Stops this phone's notifications first, while the user is still signed in. Without JavaScript it is a plain form. */
export function SignOutForm({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false)
  return (
    <form
      action="/api/auth/signout"
      method="POST"
      onSubmit={async (e) => {
        e.preventDefault()
        const form = e.currentTarget
        setBusy(true)
        await disablePushForSignOut()
        form.submit()
      }}
    >
      <button type="submit" disabled={busy} className={className}>{vi.nav.signOut}</button>
    </form>
  )
}
```

- [ ] **Step 9: Wire them in**

`src/components/prospects/detail/DetailTabs.tsx`: import `useEffect` and `SHOW_CHAT_EVENT`, and add right after the `useState` line:

```tsx
  // A chat notification tapped while this customer is already open (PushProvider).
  useEffect(() => {
    const show = () => setTab('messages')
    window.addEventListener(SHOW_CHAT_EVENT, show)
    return () => window.removeEventListener(SHOW_CHAT_EVENT, show)
  }, [])
```

```diff
--- a/src/app/(crm)/layout.tsx
+++ b/src/app/(crm)/layout.tsx
@@ -5,6 +5,7 @@ import { currentMe } from '@/lib/auth/session'
 import { memberLabel } from '@/lib/crm/team'
 import { TimeZoneProvider } from '@/components/time/TimeZoneContext'
 import { aiEnabled } from '@/actions/ai-assistant'
+import { PushProvider } from '@/components/push/PushProvider'
 import { AssistantProvider } from '@/components/ai/AssistantProvider'
 
 export const dynamic = 'force-dynamic'
@@ -14,11 +15,13 @@ export default async function CrmLayout({ children }: { children: React.ReactNod
   const enabled = await aiEnabled()
   const shell = (
     <TimeZoneProvider tz={me?.timezone ?? DEFAULT_TIMEZONE}>
+    <PushProvider publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY}>
     <div className="min-h-dvh bg-[#fafafc]">
       <CrmHeader userName={me ? memberLabel(me) : ''} role={me?.role ?? null} assistant={enabled} />
       <Toaster />
       <main className="mx-auto max-w-5xl px-4 pb-24 pt-4 md:ml-64 md:max-w-none md:px-8 md:pb-8 md:pt-8">{children}</main>
     </div>
+    </PushProvider>
     </TimeZoneProvider>
   )
   return enabled ? <AssistantProvider>{shell}</AssistantProvider> : shell
--- a/src/components/layout/CrmHeader.tsx
+++ b/src/components/layout/CrmHeader.tsx
@@ -2,6 +2,8 @@ import Image from 'next/image'
 import { vi } from '@/i18n/vi'
 import { CrmNav } from '@/components/layout/CrmNav'
 import { AssistantButton } from '@/components/ai/AssistantButton'
+import { SignOutForm } from '@/components/layout/SignOutForm'
+import { PushBell } from '@/components/push/PushBell'
 import { TimeZoneSelect } from '@/components/time/TimeZoneSelect'
 
 type Props = { userName: string; role: 'admin' | 'sales' | null; assistant?: boolean }
@@ -26,14 +28,6 @@ function Logo() {
   )
 }
 
-function SignOut({ className }: { className?: string }) {
-  return (
-    <form action="/api/auth/signout" method="POST">
-      <button type="submit" className={className}>{vi.nav.signOut}</button>
-    </form>
-  )
-}
-
 export function CrmHeader({ userName, role, assistant = false }: Props) {
   const roleLabel = role === 'admin' ? vi.nav.roleAdmin : role === 'sales' ? vi.nav.roleSales : ''
   const avatar = (
@@ -49,6 +43,7 @@ export function CrmHeader({ userName, role, assistant = false }: Props) {
           <Logo />
           <CrmNav variant="sidebar" />
           {assistant && <AssistantButton variant="sidebar" />}
+          <PushBell variant="sidebar" />
         </div>
         <div className="flex flex-col gap-3 border-t pt-4">
         <TimeZoneSelect />
@@ -58,7 +53,7 @@ export function CrmHeader({ userName, role, assistant = false }: Props) {
             <p className="truncate text-sm font-medium text-neutral-900">{userName}</p>
             <p className="text-xs text-neutral-500">{roleLabel}</p>
           </div>
-          <SignOut className="min-h-10 px-1 text-xs text-neutral-500 hover:text-neutral-900" />
+          <SignOutForm className="min-h-10 px-1 text-xs text-neutral-500 hover:text-neutral-900" />
         </div>
         </div>
       </aside>
@@ -68,9 +63,10 @@ export function CrmHeader({ userName, role, assistant = false }: Props) {
         <Logo />
         <div className="flex items-center gap-2">
           {assistant && <AssistantButton variant="header" />}
+          <PushBell variant="header" />
           <TimeZoneSelect compact />
           {avatar}
-          <SignOut className="min-h-11 px-1 text-xs text-neutral-500" />
+          <SignOutForm className="min-h-11 px-1 text-xs text-neutral-500" />
         </div>
       </header>
       <CrmNav variant="tabs" />
```

- [ ] **Step 10: Run every gate**

Run, in `apps/crm`: `pnpm exec tsc --noEmit`, `pnpm exec eslint`, `pnpm exec jest`, `pnpm exec next build`
Expected: no type or lint errors, all suites pass, the build succeeds and lists `/manifest.webmanifest`.

- [ ] **Step 11: Look at it**

Run the CRM locally with any `NEXT_PUBLIC_VAPID_PUBLIC_KEY`. At 375 px wide: header fits on one line with the bell, every button at least 44 px, dialog readable. On desktop: bell in the sidebar. Then without the variable: no bell, and Đăng xuất still works.

- [ ] **Step 12: Commit**

```bash
git add apps/crm/src apps/crm/__tests__/lib/push
git commit -m "feat(crm): turn phone notifications on and off from a bell"
```

---

### Task 5: Schedule, runbook

**Files:**
- Create: `apps/internal_app/supabase/migrations/059_crm_push_cron.sql`
- Modify: `docs/crm/runbook.md` (append)
- Test: `apps/internal_app/__tests__/lib/crm/migration-059.test.ts`

**Interfaces:**
- Consumes: `crm_push_tick()` (Task 2).
- Produces: cron job `crm-push`.

- [ ] **Step 1: Write the failing test**

```ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/059_crm_push_cron.sql'), 'utf8')

it('schedules only the tick, every minute, and holds no secret', () => {
  expect(sql).toMatch(/cron\.schedule\(\s*'crm-push',\s*'\* \* \* \* \*',\s*'SELECT public\.crm_push_tick\(\)'\s*\)/)
  expect(sql).not.toMatch(/secret'|Bearer|http_post/)
})
```

Run: `cd apps/internal_app && pnpm exec jest migration-059` — Expected: FAIL, `ENOENT`.

- [ ] **Step 2: Write the migration**

```sql
-- 059_crm_push_cron.sql
--
-- Manna CRM: look for notifications to send every minute (crm_push_tick, 058).
-- Run it only after 058 is live, crm-push-send is deployed and a test push reached a phone.
-- cron.schedule with an existing job name replaces that job, so this file can run again safely.
-- Emergency stop: SELECT cron.unschedule('crm-push');
-- The owner runs this in the SQL editor. Next migration: 060.

SELECT cron.schedule('crm-push', '* * * * *', 'SELECT public.crm_push_tick()');
```

Run: `cd apps/internal_app && pnpm exec jest migration-059` — Expected: PASS.

- [ ] **Step 3: Append to `docs/crm/runbook.md`**

```markdown
## Thông báo trên điện thoại

**Sale bật trên iPhone (iOS 16.4 trở lên)**
1. Mở crm.mannaos.com bằng Safari → nút Chia sẻ → **Thêm vào MH chính**.
2. Mở Manna CRM từ biểu tượng mới, đăng nhập.
3. Bấm chuông → **Bật thông báo** → Cho phép → **Gửi thử**. Thông báo tới trong khoảng 1 phút.

**Sale bật trên Android:** mở crm.mannaos.com bằng Chrome, đăng nhập, rồi làm bước 3.

Mỗi điện thoại bật riêng. Đăng xuất là máy đó ngừng nhận.

**Báo gì:** khách nhắn mà chưa ai trả lời (trễ tối đa ~6 phút; từ 21:00 đến 08:00 thì giữ tới 08:00), follow-up tới giờ, hẹn gặp còn 30 phút. Khách chưa ai nhận chỉ báo admin.

**Không nhận được?** Chạy trong SQL editor:

    SELECT p.full_name, q.kind, q.status, q.attempts, q.last_error, q.created_at, q.sent_at
      FROM public.crm_push_queue q JOIN public.profiles p ON p.id = q.user_id
     ORDER BY q.created_at DESC LIMIT 20;

- Không có dòng nào: máy chưa bật, hoặc khách do người khác phụ trách.
- `skipped`: tới lúc gửi thì việc đó đã xong. `failed`: xem `last_error`; `http 410` là máy đã gỡ app, bật lại là được.
- `sent` mà không thấy: kiểm tra chế độ Tập trung / Không làm phiền của điện thoại.

**Tắt khẩn cấp cho mọi người:** `SELECT cron.unschedule('crm-push');` — chạy lại file 059 để bật lại.

**Đừng đổi khóa VAPID** nếu không bị lộ: đổi thì thông báo ngừng tới khi từng sale mở lại CRM.
```

- [ ] **Step 4: Commit**

```bash
git add apps/internal_app/supabase/migrations/059_crm_push_cron.sql apps/internal_app/__tests__/lib/crm/migration-059.test.ts docs/crm/runbook.md
git commit -m "feat(crm): schedule push notifications (059) and explain them"
```

---

### Task 6: Go live (controller + owner; each step waits for the one before)

- [x] **Step 1: Whole-branch review**, then fix what it finds.

- [x] **Step 2: Owner makes the VAPID keys** in their own terminal, never through an agent:

```bash
npx web-push generate-vapid-keys
```

Supabase → Edge Functions → Secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`. Vercel → project `crm` → Environment Variables: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = the public key. Nobody pastes the private key into a chat or a file.

- [x] **Step 3: Owner runs 058** in the SQL editor:

```bash
LC_ALL=en_US.UTF-8 pbcopy < apps/internal_app/supabase/migrations/058_crm_push_notifications.sql
```

- [x] **Step 4: Check the structure on prod** (read-only `execute_sql`; matched on 2026-12-30):

```sql
select grantee, table_name, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name like 'crm_push%' and grantee in ('anon', 'authenticated');
select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as signed_in
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname like 'crm_push%' order by 1;
```

Expected: the first returns no rows. In the second `anon` is false everywhere, and `signed_in` is true only for `crm_push_remove`, `crm_push_save`, `crm_push_test`.

- [x] **Step 5: Deploy `crm-push-send`** (`--no-verify-jwt`, owner's OK). A `POST` without the header must return 401. Done 2026-12-30: 401 with no, a wrong and an empty secret, 405 on GET.

- [x] **Step 5b: Prove the library on the hosted runtime, before the merge.** Done 2026-12-29 with the real `webpush.ts` and made-up devices, three calls: Google `410` in 41–65 ms, Apple `400 BadWebPushToken` in 18–107 ms (both accept the format and refuse only the fake device), whole call under 0.6 s. Left: the owner deletes `crm-push-probe` in Supabase → Edge Functions.

- [x] **Step 6: Merge and push** (owner's OK). Vercel builds with the public key, and the bell appears **for every sale**: tell them to wait, and do steps 6–8 in one sitting.

- [x] **Step 7: First real push, before the schedule exists.** (2026-12-30: reached the owner's iPhone on the first attempt.) Owner installs the CRM on their phone, taps **Bật thông báo**, then **Gửi thử**. Owner runs `SELECT public.crm_push_tick();` once in the SQL editor. The phone shows "Thông báo đã hoạt động". This tick can also queue real events for that phone; that is expected.

- [x] **Step 8: Owner runs 059.** (2026-12-30: `succeeded` every minute, 20–40 ms.) Two minutes later, read-only:

```sql
select status, return_message, start_time from cron.job_run_details
 where jobid = (select jobid from cron.job where jobname = 'crm-push') order by start_time desc limit 3;
```

Expected: `succeeded`.

- [ ] **Step 9: Phone pass, iPhone and Android, screen locked.** Between 08:00 and 20:50 in the tester's time zone: chat is held at night.

| Do | Expect |
|---|---|
| Gửi thử | Arrives within about 1 minute |
| A test Messenger account writes to the Page; its customer belongs to you | "Khách nhắn tin" within about 6 minutes, name only |
| Tap it | That customer, Tin nhắn tab |
| Reply, then have them write again after 15 minutes | One new notification |
| A customer nobody owns writes | Admin phone rings, the sale's does not |
| Follow-up 3 minutes from now | Rings at that time |
| Appointment 31 minutes from now | Rings about 1 minute later |
| Đăng xuất, then trigger again | Nothing arrives |
| Sign in again, then Đăng xuất **on a laptop** and trigger again | Nothing arrives on the phone; signing in on the phone brings it back |
| Admin sets that person a new password, then trigger again | Nothing arrives until they sign in again |
| iPhone: type half a note on customer A, tap a notification for customer B | See which page opens and whether the note survives |

- [ ] **Step 10: Owner uses it alone for 1–2 days.** Look at counts, not content:

```sql
select kind, status, count(*) from public.crm_push_queue group by 1, 2 order by 1, 2;
```

Too noisy because of customers who only talk to the bot? Decide then whether the chat rule should change.

- [ ] **Step 11: Sales turn it on** with the runbook. Each one gets a test push.

- [ ] **Step 12: Update `docs/ROADMAP.md`** with a ticked line (what shipped, 058–059 live, phone pass result) and commit `docs(roadmap): CRM phone notifications are live`.
