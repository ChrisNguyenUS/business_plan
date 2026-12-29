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
