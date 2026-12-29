/** @jest-environment node */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'

const code = readFileSync(join(__dirname, '../../../public/sw.js'), 'utf8')
const ORIGIN = 'https://crm.mannaos.com'

function load(windows: { url: string }[] = []) {
  const on: Record<string, (e: unknown) => void> = {}
  const showNotification = jest.fn(async () => undefined)
  const openWindow = jest.fn(async () => undefined)
  const list = windows.map((w) => ({ ...w, focus: jest.fn(async () => undefined), postMessage: jest.fn(), navigate: jest.fn() }))
  const self = {
    addEventListener: (name: string, fn: (e: unknown) => void) => { on[name] = fn },
    skipWaiting: jest.fn(), location: { origin: ORIGIN }, registration: { showNotification },
    clients: { claim: jest.fn(), matchAll: async () => list, openWindow },
  }
  vm.runInNewContext(code, { self, URL })
  const fire = async (name: string, event: object) => {
    let work: Promise<unknown> = Promise.resolve()
    on[name]({ ...event, waitUntil: (p: Promise<unknown>) => { work = p } })
    await work
  }
  const tap = (url: unknown) => fire('notificationclick', { notification: { close: jest.fn(), data: { url } } })
  return { on, fire, tap, showNotification, openWindow, list }
}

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

it('tap: reuses a window on that customer and refreshes it; leaves other windows alone', async () => {
  const sw = load([{ url: `${ORIGIN}/prospects/2` }, { url: `${ORIGIN}/prospects/1` }])
  await sw.tap('/prospects/1?do=chat')
  expect(sw.list[1].focus).toHaveBeenCalled()
  expect(sw.list[1].postMessage).toHaveBeenCalledWith('crm-refresh')
  expect(sw.openWindow).not.toHaveBeenCalled()
  await sw.tap('/prospects/3')
  expect(sw.openWindow).toHaveBeenCalledWith('/prospects/3')
  expect(sw.list[0].navigate).not.toHaveBeenCalled()
})
