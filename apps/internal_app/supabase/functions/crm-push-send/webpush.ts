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
