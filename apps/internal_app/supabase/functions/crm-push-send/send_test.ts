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
