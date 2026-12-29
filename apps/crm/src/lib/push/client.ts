// apps/crm/src/lib/push/client.ts
// Browser side of push notifications: this device's subscription. Client components only.
import { removePushDevice, savePushDevice } from '@/actions/push'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'
import { isIos, pushState, type PushState } from './state'

/** Remembers that this person turned it on here, so a subscription the phone lost can be made again. */
const WANTED = 'crm-push'
const SERVER_WAIT_MS = 2500
const SIGN_OUT_WAIT_MS = 2500

/** "Turn off" was asked on this page: a subscribe still running must not undo it. */
let off = false
const STOPPED: Result<null> = { ok: true, value: null }

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const wanted = () => { try { return localStorage.getItem(WANTED) === 'on' } catch { return false } }
const setWanted = (on: boolean) => { try { if (on) localStorage.setItem(WANTED, 'on'); else localStorage.removeItem(WANTED) } catch { /* private mode */ } }

const within = (work: Promise<unknown>, ms: number) => Promise.race([work, new Promise((done) => setTimeout(done, ms))])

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
  if (!sub && off) return STOPPED
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  if (off) {
    await sub.unsubscribe()
    return STOPPED
  }
  const json = sub.toJSON()
  return savePushDevice({ endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' })
}

/** Call straight from a tap: browsers only show the permission question then. */
export async function enablePush(publicKey: string): Promise<Result<null>> {
  off = false // before the question: a sign-out while it is open must win
  if ((await Notification.requestPermission()) !== 'granted') return { ok: false, error: vi.push.denied }
  // Never show "on" for a device the server does not know.
  const forget = async () => { await (await current())?.unsubscribe() }
  const r = await subscribe(publicKey).catch(async (err) => {
    await forget().catch(() => undefined) // the first error is the one to report
    throw err
  })
  if (!r.ok) await forget()
  else if (!off) setWanted(true)
  return r
}

/** Rejects only when the phone itself is still subscribed. */
export async function disablePush(): Promise<void> {
  off = true // before the first await
  setWanted(false)
  if (!supported()) return
  const sub = await current()
  if (!sub) return
  // Both at once: the phone must not wait for the server. A missed removal is fine, a dead
  // endpoint is forgotten at the next send.
  const server = within(removePushDevice(sub.endpoint), SERVER_WAIT_MS).catch(() => undefined)
  await Promise.all([server, sub.unsubscribe()])
}

/**
 * On every open: phones can lose a subscription without saying so. A subscription still on this
 * device follows whoever is signed in now. Never asks for permission, never throws.
 * false = the server could not be told about this device; the next open tries again.
 */
export async function resyncPush(publicKey: string): Promise<boolean> {
  try {
    if (!supported() || Notification.permission !== 'granted') return true
    if (!wanted() && !(await current())) return true
    return (await subscribe(publicKey)).ok
  } catch {
    return false
  }
}

/** Signing out must work even when this fails or hangs. */
export async function disablePushForSignOut(): Promise<void> {
  try {
    await within(disablePush(), SIGN_OUT_WAIT_MS)
  } catch {
    /* sign out anyway */
  }
}
