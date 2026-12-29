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
