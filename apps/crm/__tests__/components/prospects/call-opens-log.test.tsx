// Tapping a call button dials and opens the form for logging the result.
import { act, createRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { CallButton } from '@/components/prospects/CallButton'
import { LogOpenContext, type LogSheetHandle } from '@/components/prospects/log-open'
import { LogInteractionSheet } from '@/components/prospects/LogInteractionSheet'
import { RowActions } from '@/components/prospects/RowActions'
import { vi } from '@/i18n/vi'

const push = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('@/actions/interactions', () => ({ logInteraction: jest.fn() }))

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  push.mockClear()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

/** Clicks the tel: link; returns whether the browser would still follow it (dial). */
function clickCall(): boolean {
  let dials = false
  const stop = (e: Event) => { dials = !e.defaultPrevented; e.preventDefault() } // jsdom cannot navigate
  window.addEventListener('click', stop, { once: true })
  act(() => host.querySelector<HTMLAnchorElement>('a[href^="tel:"]')!.click())
  return dials
}

it('a row: dials and goes to the customer with the log form open', () => {
  act(() => root.render(<RowActions id="p1" name="An" phone="713-555-0100" />))
  expect(clickCall()).toBe(true)
  expect(push).toHaveBeenCalledWith('/prospects/p1?do=log')
})

it('the customer page: dials and opens the log form in place', () => {
  const sheet = createRef<LogSheetHandle>()
  act(() => root.render(
    <LogOpenContext.Provider value={() => sheet.current?.open()}>
      <CallButton phone="713-555-0100" name="An" />
      <LogInteractionSheet ref={sheet} prospectId="p1" stage="new" onPickSigned={() => {}} />
    </LogOpenContext.Provider>,
  ))
  expect(document.querySelector('[role="dialog"]')).toBeNull()
  expect(clickCall()).toBe(true)
  const dialog = document.querySelector('[role="dialog"]')
  expect(dialog?.textContent).toContain(vi.log.title)
  expect(dialog?.querySelector<HTMLInputElement>('input[name="channel"]:checked')?.value).toBe('call')
  expect(push).not.toHaveBeenCalled()
})
