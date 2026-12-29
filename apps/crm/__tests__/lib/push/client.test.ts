import { disablePush, disablePushForSignOut, enablePush, resyncPush } from '@/lib/push/client'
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

  const second = (sub = makeSub())
  remove.mockRejectedValue(new Error('net'))
  await expect(disablePushForSignOut()).resolves.toBeUndefined()
  expect(second.unsubscribe).toHaveBeenCalled()

  const third = (sub = makeSub())
  remove.mockReturnValue(new Promise(() => undefined))
  jest.useFakeTimers()
  let out = false
  void disablePushForSignOut().then(() => { out = true })
  await jest.advanceTimersByTimeAsync(2500)
  expect(third.unsubscribe).toHaveBeenCalled() // the phone never waits for the server
  expect(out).toBe(true)
})

it('turn off: a server that never answers cannot hang it', async () => {
  const mine = (sub = makeSub())
  remove.mockReturnValue(new Promise(() => undefined))
  jest.useFakeTimers()
  let done = false
  void disablePush().then(() => { done = true })
  await jest.advanceTimersByTimeAsync(0)
  expect(mine.unsubscribe).toHaveBeenCalled()
  await jest.advanceTimersByTimeAsync(2500)
  expect(done).toBe(true)
})

it('turn off: says so when the phone itself is still on', async () => {
  sub = makeSub()
  sub.unsubscribe.mockRejectedValue(new Error('still on'))
  await expect(disablePush()).rejects.toThrow('still on')
  await expect(disablePushForSignOut()).resolves.toBeUndefined()
})

it('enable: a server call that throws leaves no subscription behind', async () => {
  save.mockRejectedValue(new Error('net'))
  await expect(enablePush(KEY)).rejects.toThrow('net')
  expect(subscribe).toHaveBeenCalled()
  expect(sub).toBeNull()
})

it('resync: a subscription without the flag follows whoever is signed in, without asking', async () => {
  sub = makeSub()
  expect(await resyncPush(KEY)).toBe(true)
  expect(save).toHaveBeenCalledTimes(1)
  expect(window.Notification.requestPermission).not.toHaveBeenCalled()
  permission = 'default'
  await resyncPush(KEY)
  expect(save).toHaveBeenCalledTimes(1)
})

it('resync: reports a refused or failed save, and keeps the device to try again', async () => {
  await enablePush(KEY)
  const mine = sub!
  save.mockResolvedValue({ ok: false, error: 'x' })
  expect(await resyncPush(KEY)).toBe(false)
  save.mockRejectedValue(new Error('net'))
  expect(await resyncPush(KEY)).toBe(false)
  expect(mine.unsubscribe).not.toHaveBeenCalled()
  sub = null
  save.mockResolvedValue({ ok: true, value: null })
  expect(await resyncPush(KEY)).toBe(true)
  expect(subscribe).toHaveBeenCalledTimes(2)
})
