import type * as Client from '@/lib/push/client'

const mockSave = jest.fn()
const mockRemove = jest.fn()
jest.mock('@/actions/push', () => ({
  savePushDevice: (...args: unknown[]) => mockSave(...args),
  removePushDevice: (...args: unknown[]) => mockRemove(...args),
}))
const save = mockSave
const remove = mockRemove

// The module remembers a "turn off" until the page reloads, so every test gets a fresh page.
let disablePush: typeof Client.disablePush
let disablePushForSignOut: typeof Client.disablePushForSignOut
let enablePush: typeof Client.enablePush
let resyncPush: typeof Client.resyncPush

const KEY = 'AQID' // bytes 1 2 3
let sub: { endpoint: string; options: { applicationServerKey: ArrayBuffer }; unsubscribe: jest.Mock; toJSON: () => unknown } | null
let subscribe: jest.Mock
let register: jest.Mock
let permission: NotificationPermission

const makeSub = (bytes = [1, 2, 3]) => ({
  endpoint: 'https://web.push.apple.com/x',
  options: { applicationServerKey: Uint8Array.from(bytes).buffer },
  unsubscribe: jest.fn(async () => { sub = null; return true }),
  toJSON: () => ({ keys: { p256dh: 'P', auth: 'A' } }),
})

beforeEach(() => {
  jest.isolateModules(() => {
    ;({ disablePush, disablePushForSignOut, enablePush, resyncPush } = jest.requireActual<typeof Client>('@/lib/push/client'))
  })
  jest.useRealTimers()
  localStorage.clear()
  sub = null
  permission = 'granted'
  save.mockReset().mockResolvedValue({ ok: true, value: null })
  remove.mockReset().mockResolvedValue({ ok: true, value: null })
  subscribe = jest.fn(async () => (sub = makeSub()))
  const reg = { pushManager: { getSubscription: async () => sub, subscribe } }
  register = jest.fn(async () => reg)
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register, ready: Promise.resolve(reg), getRegistration: async () => reg } })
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

/** Holds the next call of a browser step until released. */
function hold(step: 'register' | 'subscribe') {
  let release!: () => void
  const gate = new Promise<void>((done) => { release = done })
  const mock = step === 'register' ? register : subscribe
  const real = mock.getMockImplementation()!
  mock.mockImplementationOnce(async () => { await gate; return real() })
  return release
}
const settle = () => new Promise((done) => setTimeout(done, 0))

describe.each(['register', 'subscribe'] as const)('a running resync with a slow %s', (step) => {
  it.each(['turning off', 'signing out'])('cannot undo %s', async (how) => {
    localStorage.setItem('crm-push', 'on') // turned on before, and the phone lost the subscription
    const release = hold(step)
    const running = resyncPush(KEY)
    await settle()
    await (how === 'turning off' ? disablePush() : disablePushForSignOut())
    release()
    expect(await running).toBe(true) // stopped is not a failure
    expect(sub).toBeNull()
    expect(save).not.toHaveBeenCalled()
    expect(localStorage.getItem('crm-push')).toBeNull()
  })

  it('leaves the phone on after "Tắt" then "Bật"', async () => {
    localStorage.setItem('crm-push', 'on')
    const release = hold(step)
    const running = resyncPush(KEY)
    await settle()
    await disablePush()
    expect((await enablePush(KEY)).ok).toBe(true)
    release()
    expect(await running).toBe(true)
    expect(sub).not.toBeNull()
    expect(save).toHaveBeenCalled()
    expect(localStorage.getItem('crm-push')).toBe('on')
  })
})

it('enable: signing out while it is still running wins', async () => {
  const release = hold('subscribe')
  const running = enablePush(KEY)
  await settle()
  await disablePushForSignOut()
  release()
  await running
  expect(sub).toBeNull()
  expect(save).not.toHaveBeenCalled()
  expect(localStorage.getItem('crm-push')).toBeNull()
})

it('enable: signing out while the permission question is open wins', async () => {
  let answer!: (p: NotificationPermission) => void
  jest.mocked(window.Notification.requestPermission).mockReturnValueOnce(new Promise((done) => { answer = done }))
  const running = enablePush(KEY)
  await disablePushForSignOut()
  answer('granted')
  expect(await running).toEqual({ ok: true, value: null })
  expect(sub).toBeNull()
  expect(save).not.toHaveBeenCalled()
  expect(localStorage.getItem('crm-push')).toBeNull()
})
