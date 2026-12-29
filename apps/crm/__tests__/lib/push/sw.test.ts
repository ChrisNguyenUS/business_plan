/** @jest-environment node */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'

const code = readFileSync(join(__dirname, '../../../public/sw.js'), 'utf8')
const ORIGIN = 'https://crm.mannaos.com'

// `url` is what the browser reports: the address first loaded. `shows` is where the page is now.
type Win = { url: string; shows: string; silent?: boolean }

function load(windows: Win[] = []) {
  const on: Record<string, (e: unknown) => void> = {}
  const showNotification = jest.fn(async () => undefined)
  const openWindow = jest.fn(async () => undefined)
  const list = windows.map((w) => ({
    url: w.url,
    focus: jest.fn(async () => undefined),
    navigate: jest.fn(),
    postMessage: jest.fn((message: { path?: string }, ports?: MessagePort[]) => {
      if (w.silent) return
      ports?.[0].postMessage(message.path?.split('?')[0] === w.shows)
      ports?.[0].close()
    }),
  }))
  const self = {
    addEventListener: (name: string, fn: (e: unknown) => void) => { on[name] = fn },
    skipWaiting: jest.fn(), location: { origin: ORIGIN }, registration: { showNotification },
    clients: { claim: jest.fn(), matchAll: async () => list, openWindow },
  }
  vm.runInNewContext(code, { self, URL, MessageChannel, setTimeout, clearTimeout })
  const fire = async (name: string, event: object) => {
    let work: Promise<unknown> = Promise.resolve()
    on[name]({ ...event, waitUntil: (p: Promise<unknown>) => { work = p } })
    await work
  }
  const tap = (url: unknown) => fire('notificationclick', { notification: { close: jest.fn(), data: { url } } })
  const push = (body: unknown) => fire('push', { data: { json: () => body } })
  return { on, fire, tap, push, showNotification, openWindow, list }
}

// The 500 ms wait never passes unless a test moves the clock, so a tap that waits for it
// without need times the test out.
beforeEach(() => jest.useFakeTimers())
afterEach(() => {
  jest.runOnlyPendingTimers() // closes the port of a window that was still silent
  jest.useRealTimers()
})

it('never touches page requests, so nothing is cached', () => {
  expect(Object.keys(load().on).sort()).toEqual(['activate', 'install', 'notificationclick', 'push'])
})

it('shows what it was sent, replacing the same customer but ringing again', async () => {
  const sw = load()
  await sw.fire('push', { data: { json: () => ({ title: 'Khách nhắn tin', body: 'A', url: '/prospects/1?do=chat', tag: 'prospect-1' }) } })
  expect(sw.showNotification).toHaveBeenCalledWith('Khách nhắn tin', expect.objectContaining({ body: 'A', tag: 'prospect-1', renotify: true, data: { url: '/prospects/1?do=chat' } }))
})

it('always shows something, even for an empty or broken message', async () => {
  const sw = load()
  await sw.fire('push', { data: null })
  await sw.fire('push', { data: { json: () => { throw new Error('bad') } } })
  expect(sw.showNotification).toHaveBeenCalledTimes(2)
})

it('tap: opens the page, never another site', async () => {
  const sw = load()
  await sw.tap('/prospects/1?do=chat')
  await sw.tap('https://evil.com/x')
  await sw.tap('//evil.com/x')
  await sw.tap(undefined)
  expect(sw.openWindow.mock.calls).toEqual([['/prospects/1?do=chat'], ['/today'], ['/today'], ['/today']])
})

it('always shows something for a null body or an empty tag', async () => {
  const sw = load()
  await sw.push(null)
  await sw.push({ tag: '' })
  expect(sw.showNotification.mock.calls).toEqual([
    ['Manna CRM', expect.objectContaining({ tag: 'crm' })],
    ['Manna CRM', expect.objectContaining({ tag: 'crm' })],
  ])
})

it('never leaves the CRM through a path starting with //', async () => {
  const sw = load()
  const evil = `${ORIGIN}//evil.com/x`
  await sw.push({ url: evil })
  await sw.tap(evil)
  expect(sw.showNotification).toHaveBeenCalledWith('Manna CRM', expect.objectContaining({ data: { url: '/today' } }))
  expect(sw.openWindow.mock.calls).toEqual([['/today']])
})

it('tap: does not trust the address a window was first loaded with', async () => {
  const sw = load([{ url: `${ORIGIN}/prospects/1`, shows: '/prospects/2' }])
  await sw.tap('/prospects/1?do=chat')
  expect(sw.list[0].focus).not.toHaveBeenCalled()
  expect(sw.openWindow).toHaveBeenCalledWith('/prospects/1?do=chat')
})

it('tap: focuses the window that says it shows the page, without waiting for silent ones', async () => {
  const sw = load([
    { url: `${ORIGIN}/today`, shows: '/today', silent: true },
    { url: `${ORIGIN}/today`, shows: '/prospects/1' },
  ])
  await sw.tap('/prospects/1?do=chat')
  expect(sw.list[1].postMessage).toHaveBeenCalledWith({ type: 'crm-open', path: '/prospects/1?do=chat' }, expect.anything())
  expect(sw.list[1].focus).toHaveBeenCalled()
  expect(sw.list[0].focus).not.toHaveBeenCalled()
  expect(sw.openWindow).not.toHaveBeenCalled()
  expect(sw.list.some((w) => w.navigate.mock.calls.length)).toBe(false)
})

it('tap: opens after 500 ms when a window never answers', async () => {
  const sw = load([{ url: `${ORIGIN}/prospects/1`, shows: '/prospects/1', silent: true }])
  const done = sw.tap('/prospects/1')
  await jest.advanceTimersByTimeAsync(499)
  expect(sw.openWindow).not.toHaveBeenCalled()
  await jest.advanceTimersByTimeAsync(1)
  await done
  expect(sw.openWindow).toHaveBeenCalledWith('/prospects/1')
})

it('tap: a window that cannot be messaged counts as no', async () => {
  const sw = load([{ url: `${ORIGIN}/prospects/1`, shows: '/prospects/1' }])
  sw.list[0].postMessage.mockImplementation(() => { throw new Error('gone') })
  await sw.tap('/prospects/1')
  expect(sw.openWindow).toHaveBeenCalledWith('/prospects/1')
})

it('tap: opens a window when focus fails', async () => {
  const sw = load([{ url: `${ORIGIN}/prospects/1`, shows: '/prospects/1' }])
  sw.list[0].focus.mockRejectedValue(new Error('no'))
  await sw.tap('/prospects/1')
  expect(sw.list[0].focus).toHaveBeenCalled()
  expect(sw.openWindow).toHaveBeenCalledWith('/prospects/1')
})
