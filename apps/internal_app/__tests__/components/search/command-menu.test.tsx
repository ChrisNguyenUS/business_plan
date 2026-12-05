import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { CommandMenu, openCommandMenu } from '@/components/search/CommandMenu'
import { searchRecords } from '@/actions/search'
import { EMPTY_HITS, type Hit } from '@/lib/search/types'
import { RECENT_KEY } from '@/lib/search/recent'
import { FOCUS_NEW_TASK_EVENT } from '@/lib/tasks/focus'

const push = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('@/actions/search', () => ({ searchRecords: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'
const hit = (label: string, id = A): Hit => ({ kind: 'client', id, label, sub: null })

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn()
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

beforeEach(() => {
  jest.clearAllMocks()
  window.localStorage.clear()
})

function menu(isAdmin = false) {
  return render(<CommandMenu isAdmin={isAdmin} favorites={[{ id: 'f1', kind: 'case', label: 'Roe, Jane', href: `/cases/${C}` }]} />)
}

it('toggles with Cmd+K and Ctrl+K', () => {
  menu()
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.keyDown(window, { key: 'k', metaKey: true })
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('opens on / but not while typing in a field', () => {
  render(
    <>
      <input aria-label="Add a task…" />
      <CommandMenu isAdmin={false} favorites={[]} />
    </>
  )
  fireEvent.keyDown(screen.getByLabelText('Add a task…'), { key: '/' })
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.keyDown(document.body, { key: '/' })
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('opens from the search button event', () => {
  menu()
  act(() => openCommandMenu())
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('shows recent records, favorites, pages and create commands when empty', () => {
  window.localStorage.setItem(RECENT_KEY, JSON.stringify([{ kind: 'client', id: A, label: 'Doe, John' }]))
  menu()
  act(() => openCommandMenu())
  expect(within(screen.getByRole('group', { name: 'Recent' })).getByRole('option', { name: /Doe, John/ })).toBeInTheDocument()
  expect(within(screen.getByRole('group', { name: 'Favorites' })).getByRole('option', { name: /Roe, Jane/ })).toBeInTheDocument()
  expect(within(screen.getByRole('group', { name: 'Go to' })).getByRole('option', { name: 'Dashboard' })).toBeInTheDocument()
  expect(screen.queryByRole('option', { name: 'Jobs' })).toBeNull()
  expect(within(screen.getByRole('group', { name: 'Create' })).getByRole('option', { name: 'New task' })).toBeInTheDocument()
})

it('opens a record on its full page and remembers it', () => {
  window.localStorage.setItem(RECENT_KEY, JSON.stringify([{ kind: 'client', id: A, label: 'Doe, John' }]))
  menu()
  act(() => openCommandMenu())
  fireEvent.click(screen.getByRole('option', { name: /Doe, John/ }))
  expect(push).toHaveBeenCalledWith(`/clients/${A}`)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')[0]).toEqual({ kind: 'client', id: A, label: 'Doe, John' })
})

it('opens the highlighted record in the side panel with Cmd+Enter', () => {
  window.localStorage.setItem(RECENT_KEY, JSON.stringify([{ kind: 'client', id: A, label: 'Doe, John' }]))
  menu()
  act(() => openCommandMenu())
  fireEvent.pointerMove(screen.getByRole('option', { name: /Doe, John/ }))
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter', metaKey: true })
  expect(push).toHaveBeenCalledWith(`/clients?peek=client%3A${A}`)
})

it('searches after a short pause and never shows an older answer over a newer one', async () => {
  jest.useFakeTimers()
  let answerOld: (value: unknown) => void = () => {}
  ;(searchRecords as jest.Mock)
    .mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)))
    .mockResolvedValueOnce({ ok: true, value: { ...EMPTY_HITS, clients: [hit('Doe, John')] } })
  menu()
  act(() => openCommandMenu())
  const input = screen.getByRole('combobox')
  fireEvent.change(input, { target: { value: 'do' } })
  await act(async () => void jest.advanceTimersByTime(250))
  fireEvent.change(input, { target: { value: 'doe' } })
  await act(async () => void jest.advanceTimersByTime(250))
  await act(async () => answerOld({ ok: true, value: { ...EMPTY_HITS, clients: [hit('Old answer', C)] } }))
  expect(within(screen.getByRole('group', { name: 'Clients' })).getByRole('option', { name: /Doe, John/ })).toBeInTheDocument()
  expect(screen.queryByText('Old answer')).toBeNull()
  expect(searchRecords).toHaveBeenNthCalledWith(1, 'do')
  expect(searchRecords).toHaveBeenNthCalledWith(2, 'doe')
  jest.useRealTimers()
})

it('says when nothing matches and when the search failed', async () => {
  jest.useFakeTimers()
  ;(searchRecords as jest.Mock)
    .mockResolvedValueOnce({ ok: true, value: EMPTY_HITS })
    .mockResolvedValueOnce({ ok: false, error: 'Search failed. Try again.' })
  menu()
  act(() => openCommandMenu())
  const input = screen.getByRole('combobox')
  fireEvent.change(input, { target: { value: 'zzzz' } })
  await act(async () => void jest.advanceTimersByTime(250))
  expect(screen.getByText('No matches')).toBeInTheDocument()
  fireEvent.change(input, { target: { value: 'zzzzy' } })
  await act(async () => void jest.advanceTimersByTime(250))
  expect(screen.getByRole('alert')).toHaveTextContent('Search failed. Try again.')
  jest.useRealTimers()
})

it('hides the previous results while a new search is loading', async () => {
  jest.useFakeTimers()
  ;(searchRecords as jest.Mock)
    .mockResolvedValueOnce({ ok: true, value: { ...EMPTY_HITS, clients: [hit('Doe, John')] } })
    .mockReturnValueOnce(new Promise(() => {}))
  menu()
  act(() => openCommandMenu())
  const input = screen.getByRole('combobox')
  fireEvent.change(input, { target: { value: 'doe' } })
  await act(async () => void jest.advanceTimersByTime(250))
  expect(screen.getByRole('option', { name: /Doe, John/ })).toBeInTheDocument()
  fireEvent.change(input, { target: { value: 'smith' } })
  expect(screen.queryByRole('option', { name: /Doe, John/ })).toBeNull()
  await act(async () => void jest.advanceTimersByTime(250))
  expect(screen.queryByRole('option', { name: /Doe, John/ })).toBeNull()
  jest.useRealTimers()
})

it('says what kind each recent record is', () => {
  window.localStorage.setItem(
    RECENT_KEY,
    JSON.stringify([
      { kind: 'client', id: A, label: 'Doe, John' },
      { kind: 'eb3', id: C, label: 'Doe, John' },
    ])
  )
  menu()
  act(() => openCommandMenu())
  const recent = within(screen.getByRole('group', { name: 'Recent' }))
  expect(recent.getByRole('option', { name: /Doe, John.*Client/ })).toBeInTheDocument()
  expect(recent.getByRole('option', { name: /Doe, John.*EB-3/ })).toBeInTheDocument()
})

it('ignores Cmd+Enter when the highlighted record is no longer shown', () => {
  window.localStorage.setItem(RECENT_KEY, JSON.stringify([{ kind: 'client', id: A, label: 'Doe, John' }]))
  menu()
  act(() => openCommandMenu())
  fireEvent.pointerMove(screen.getByRole('option', { name: /Doe, John/ }))
  const input = screen.getByRole('combobox')
  fireEvent.change(input, { target: { value: 'x' } })
  expect(screen.queryByRole('option', { name: /Doe, John/ })).toBeNull()
  fireEvent.keyDown(input, { key: 'Enter', metaKey: true })
  expect(push).not.toHaveBeenCalled()
})

it('asks the Dashboard to focus Add a task after New task', async () => {
  const listener = jest.fn()
  window.addEventListener(FOCUS_NEW_TASK_EVENT, listener)
  menu()
  act(() => openCommandMenu())
  fireEvent.click(screen.getByRole('option', { name: 'New task' }))
  expect(push).toHaveBeenCalledWith('/dashboard?add=task')
  await waitFor(() => expect(listener).toHaveBeenCalledTimes(1))
  window.removeEventListener(FOCUS_NEW_TASK_EVENT, listener)
})
