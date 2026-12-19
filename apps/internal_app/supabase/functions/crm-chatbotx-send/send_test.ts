import { assertEquals } from '@std/assert'
import { buildIngest, mapStatus, parseInput, postMessage } from './send.ts'

const P = '11111111-1111-4111-8111-111111111111'

Deno.test('parseInput trims, bounds and validates', () => {
  assertEquals(parseInput({ prospect_id: P, conversation_id: ' 55 ', text: '  hi  ' }), { prospectId: P, conversationId: '55', text: 'hi' })
  assertEquals(parseInput({ prospect_id: 'x', conversation_id: '5', text: 'hi' }), null)
  assertEquals(parseInput({ prospect_id: P, conversation_id: '', text: 'hi' }), null)
  assertEquals(parseInput({ prospect_id: P, conversation_id: '5', text: '   ' }), null)
  assertEquals(parseInput({ prospect_id: P, conversation_id: '5', text: 'a'.repeat(2001) }), null)
  assertEquals(parseInput({ prospect_id: P, conversation_id: '5', text: 'a'.repeat(2000) })?.text.length, 2000)
  assertEquals(parseInput({ prospect_id: P, conversation_id: 5, text: 'hi' }), null)
  assertEquals(parseInput(null), null)
})

Deno.test('mapStatus', () => {
  assertEquals(mapStatus(201), null)
  assertEquals(mapStatus(409), { status: 409, error: 'window_closed' })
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

Deno.test('postMessage: 201 returns id + createdAt, sends auth and body', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const r = await postMessage(cfg([json(201, { id: 99, createdAt: '2026-12-19T10:00:00Z' })], calls), 'c/1', 'hello')
  assertEquals(r, { ok: true, message: { id: '99', createdAt: '2026-12-19T10:00:00.000Z' } })
  assertEquals(calls[0].url, 'https://chat.mannaos.com/api/v1/conversations/c%2F1/messages')
  assertEquals(new Headers(calls[0].init.headers).get('authorization'), 'Bearer T')
  assertEquals(JSON.parse(String(calls[0].init.body)), { text: 'hello' })
})

Deno.test('postMessage: 409 and 4xx do not retry; 5xx and network retry once', async () => {
  const c1: { url: string; init: RequestInit }[] = []
  assertEquals(await postMessage(cfg([json(409, {})], c1), '1', 'x'), { ok: false, failure: { status: 409, error: 'window_closed' } })
  assertEquals(c1.length, 1)
  const c2: { url: string; init: RequestInit }[] = []
  assertEquals(await postMessage(cfg([json(422, {})], c2), '1', 'x'), { ok: false, failure: { status: 422, error: 'rejected' } })
  assertEquals(c2.length, 1)
  const c3: { url: string; init: RequestInit }[] = []
  assertEquals((await postMessage(cfg([json(500, {}), json(201, { id: 'a', createdAt: '2026-12-19T10:00:00Z' })], c3), '1', 'x')).ok, true)
  assertEquals(c3.length, 2)
  const c4: { url: string; init: RequestInit }[] = []
  assertEquals(await postMessage(cfg(['throw', 'throw'], c4), '1', 'x'), { ok: false, failure: { status: 502, error: 'unavailable' } })
  assertEquals(c4.length, 2)
})

Deno.test('buildIngest: out/user message with sent_by from the caller', () => {
  const p = buildIngest({ contactExternalId: 'k1', conversationId: 'c1', channel: 'messenger', userId: 'U', text: 'hi', message: { id: '9', createdAt: '2026-12-19T10:00:00.000Z' } })
  assertEquals(p, {
    contact: { external_id: 'k1' },
    conversation: { external_id: 'c1', channel: 'messenger' },
    messages: [{ external_id: '9', direction: 'out', sender_type: 'user', sent_by: 'U', body: 'hi', attachments: [], sent_at: '2026-12-19T10:00:00.000Z' }],
  })
})
