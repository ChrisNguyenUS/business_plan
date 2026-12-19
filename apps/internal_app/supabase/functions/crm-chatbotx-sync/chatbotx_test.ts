import { assertEquals, assertRejects } from '@std/assert'
import { createClient, PermanentError, TransientError } from './chatbotx.ts'

const res = (status: number, body: unknown = { data: [], nextCursor: null }) =>
  new Response(JSON.stringify(body), { status })

function client(responses: Response[]) {
  const urls: string[] = []
  const headers: Headers[] = []
  const c = createClient({
    token: 'T', workspaceId: 'W', sleep: () => Promise.resolve(),
    fetchImpl: ((u: URL, init: RequestInit) => {
      urls.push(String(u)); headers.push(new Headers(init.headers))
      return Promise.resolve(responses.shift()!)
    }) as unknown as typeof fetch,
  })
  return { c, urls, headers }
}

Deno.test('listConversations sends the required filters and auth', async () => {
  const { c, urls, headers } = client([res(200)])
  await c.listConversations({ from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z', cursor: 'abc' })
  const u = new URL(urls[0])
  assertEquals(u.pathname, '/api/v1/conversations')
  assertEquals([u.searchParams.get('dateField'), u.searchParams.get('kind'), u.searchParams.get('resolution')], ['updated', 'direct', 'all'])
  assertEquals(u.searchParams.get('cursor'), 'abc')
  assertEquals(headers[0].get('authorization'), 'Bearer T')
  assertEquals(headers[0].get('x-workspace-id'), 'W')
})

Deno.test('retries 429/5xx up to 3 times then throws TransientError', async () => {
  const ok = client([res(500), res(429), res(200)])
  await ok.c.listMessages('5')
  assertEquals(ok.urls.length, 3)
  const bad = client([res(500), res(500), res(500), res(500)])
  await assertRejects(() => bad.c.listMessages('5'), TransientError)
  assertEquals(bad.urls.length, 4)
})

Deno.test('4xx other than 429 is permanent, no retry', async () => {
  const { c, urls } = client([res(404)])
  await assertRejects(() => c.getContact('9'), PermanentError)
  assertEquals(urls.length, 1)
})
