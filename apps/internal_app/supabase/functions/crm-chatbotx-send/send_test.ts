import { assertEquals } from '@std/assert'
import { buildIngest, mapStatus, parseInput, postMessage } from './send.ts'

const P = '11111111-1111-4111-8111-111111111111'

const K = '22222222-2222-4222-8222-222222222222'
const base = { prospect_id: P, conversation_id: '55', text: 'hi', idempotency_key: K }

Deno.test('parseInput trims, bounds and validates', () => {
  assertEquals(parseInput({ ...base, conversation_id: ' 55 ', text: '  hi  ' }), { prospectId: P, conversationId: '55', text: 'hi', key: K })
  assertEquals(parseInput({ ...base, prospect_id: 'x' }), null)
  assertEquals(parseInput({ ...base, conversation_id: '' }), null)
  assertEquals(parseInput({ ...base, conversation_id: 'abc' }), null)
  assertEquals(parseInput({ ...base, conversation_id: '1'.repeat(31) }), null)
  assertEquals(parseInput({ ...base, text: '   ' }), null)
  assertEquals(parseInput({ ...base, text: 'a'.repeat(1001) }), null)
  assertEquals(parseInput({ ...base, text: 'a'.repeat(1000) })?.text.length, 1000)
  assertEquals(parseInput({ ...base, conversation_id: 5 }), null)
  assertEquals(parseInput({ ...base, idempotency_key: 'nope' }), null)
  assertEquals(parseInput({ prospect_id: P, conversation_id: '5', text: 'hi' }), null)
  assertEquals(parseInput(null), null)
})

Deno.test('mapStatus', () => {
  assertEquals(mapStatus(201), null)
  assertEquals(mapStatus(409, 'messagingWindowClosed'), { status: 409, error: 'window_closed' })
  assertEquals(mapStatus(409, 'idempotencyKeyConflict'), { status: 409, error: 'in_progress' })
  assertEquals(mapStatus(409, null), { status: 502, error: 'unavailable' })
  assertEquals(mapStatus(409, 'other'), { status: 502, error: 'unavailable' })
  for (const s of [401, 403, 429]) assertEquals(mapStatus(s), { status: 502, error: 'unavailable' })
  assertEquals(mapStatus(400), { status: 422, error: 'rejected' })
  assertEquals(mapStatus(404), { status: 422, error: 'rejected' })
  assertEquals(mapStatus(500), { status: 502, error: 'unavailable' })
  assertEquals(mapStatus(0), { status: 502, error: 'unavailable' })
})

const cfg = (responses: (Response | 'throw')[], calls: { url: string; init: RequestInit }[] = []) => ({
  token: 'T', workspaceId: 'W',
  fetchImpl: ((u: string, init: RequestInit) => {
    calls.push({ url: String(u), init })
    const r = responses.shift()!
    return r === 'throw' ? Promise.reject(new Error('net')) : Promise.resolve(r)
  }) as unknown as typeof fetch,
})
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

Deno.test('postMessage: 201 returns id + createdAt, sends auth, key and body', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const r = await postMessage(cfg([json(201, { id: 99, createdAt: '2026-12-19T10:00:00Z' })], calls), '1', 'hello', K)
  assertEquals(r, { ok: true, message: { id: '99', createdAt: '2026-12-19T10:00:00.000Z' } })
  assertEquals(calls[0].url, 'https://chat.mannaos.com/api/v1/conversations/1/messages')
  const h = new Headers(calls[0].init.headers)
  assertEquals(h.get('authorization'), 'Bearer T')
  assertEquals(h.get('idempotency-key'), K)
  assertEquals(JSON.parse(String(calls[0].init.body)), { text: 'hello' })
})

Deno.test('postMessage: 409 by code, 4xx never retried; 5xx and network retry once with the same key', async () => {
  const c1: { url: string; init: RequestInit }[] = []
  const w = await postMessage(cfg([json(409, { code: 'messagingWindowClosed' })], c1), '1', 'x', K)
  assertEquals(w.ok === false && w.failure, { status: 409, error: 'window_closed' })
  assertEquals(c1.length, 1)
  const cc: { url: string; init: RequestInit }[] = []
  const k = await postMessage(cfg([json(409, { code: 'idempotencyKeyConflict' })], cc), '1', 'x', K)
  assertEquals(k.ok === false && k.failure.error, 'in_progress')
  assertEquals(cc.length, 1)
  const c2: { url: string; init: RequestInit }[] = []
  const rj = await postMessage(cfg([json(422, { code: 'bad' })], c2), '1', 'x', K)
  assertEquals(rj.ok === false && rj.failure.error, 'rejected')
  assertEquals(rj.ok === false && rj.upstream, { status: 422, code: 'bad' })
  assertEquals(c2.length, 1)
  const c3: { url: string; init: RequestInit }[] = []
  assertEquals((await postMessage(cfg([json(500, {}), json(201, { id: 'a', createdAt: '2026-12-19T10:00:00Z' })], c3), '1', 'x', K)).ok, true)
  assertEquals(c3.length, 2)
  assertEquals(c3.map((c) => new Headers(c.init.headers).get('idempotency-key')), [K, K])
  const c4: { url: string; init: RequestInit }[] = []
  const n = await postMessage(cfg(['throw', 'throw'], c4), '1', 'x', K)
  assertEquals(n.ok === false && n.failure, { status: 502, error: 'unavailable' })
  assertEquals(c4.length, 2)
  assertEquals(c4.map((c) => new Headers(c.init.headers).get('idempotency-key')), [K, K])
})

Deno.test('postMessage: timeout (abort) behaves like a network error', async () => {
  const abort = new DOMException('timeout', 'TimeoutError')
  const c: { url: string; init: RequestInit }[] = []
  const r = await postMessage({ token: 'T', workspaceId: 'W', fetchImpl: ((u: string, init: RequestInit) => { c.push({ url: u, init }); return Promise.reject(abort) }) as unknown as typeof fetch }, '1', 'x', K)
  assertEquals(r.ok, false)
  assertEquals(c.length, 2)
})

Deno.test('postMessage: 2xx without a readable id is sent-not-recorded, never retried', async () => {
  const c1: { url: string; init: RequestInit }[] = []
  assertEquals(await postMessage(cfg([json(201, {})], c1), '1', 'x', K), { ok: true, message: null })
  assertEquals(c1.length, 1)
  const c2: { url: string; init: RequestInit }[] = []
  assertEquals(await postMessage(cfg([new Response('not json', { status: 200 })], c2), '1', 'x', K), { ok: true, message: null })
  assertEquals(c2.length, 1)
})

Deno.test('buildIngest: out/user message with sent_by from the caller', () => {
  const p = buildIngest({ contactExternalId: 'k1', conversationId: 'c1', channel: 'messenger', userId: 'U', text: 'hi', message: { id: '9', createdAt: '2026-12-19T10:00:00.000Z' } })
  assertEquals(p, {
    contact: { external_id: 'k1' },
    conversation: { external_id: 'c1', channel: 'messenger' },
    messages: [{ external_id: '9', direction: 'out', sender_type: 'user', sent_by: 'U', body: 'hi', attachments: [], sent_at: '2026-12-19T10:00:00.000Z' }],
  })
})
