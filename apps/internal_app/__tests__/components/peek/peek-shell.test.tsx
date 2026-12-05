import { fireEvent, render, screen } from '@testing-library/react'
import { PeekLink } from '@/components/peek/PeekLink'
import { PeekSheet } from '@/components/peek/PeekSheet'
import { PeekUnavailable } from '@/components/peek/PeekUnavailable'
import { PeekHeader } from '@/components/peek/PeekHeader'

const push = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('@/actions/views', () => ({ toggleFavorite: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'

beforeEach(() => jest.clearAllMocks())

it('opens the panel on a plain click and keeps the filters', () => {
  window.history.pushState({}, '', '/clients?q=doe')
  render(<PeekLink href={`/clients/${A}`} peek={{ kind: 'client', id: A }}>Doe, John</PeekLink>)
  fireEvent.click(screen.getByRole('link', { name: 'Doe, John' }))
  expect(push).toHaveBeenCalledWith(`/clients?q=doe&peek=client%3A${A}`, { scroll: false })
})

it('leaves Cmd, Ctrl, Shift and middle clicks to the browser (full page)', () => {
  window.history.pushState({}, '', '/clients')
  render(<PeekLink href={`/clients/${A}`} peek={{ kind: 'client', id: A }}>Doe, John</PeekLink>)
  const link = screen.getByRole('link', { name: 'Doe, John' })
  expect(link).toHaveAttribute('href', `/clients/${A}`)
  for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }]) fireEvent.click(link, init)
  expect(push).not.toHaveBeenCalled()
})

it('closes with Esc and keeps the other filters', () => {
  window.history.pushState({}, '', `/eb3?view=table&peek=eb3%3A${A}`)
  render(
    <PeekSheet>
      <PeekUnavailable />
    </PeekSheet>
  )
  expect(screen.getByText("This record isn't available.")).toBeInTheDocument()
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
  expect(push).toHaveBeenCalledWith('/eb3?view=table', { scroll: false })
})

it('closes from the Close button too', () => {
  window.history.pushState({}, '', `/clients?peek=client%3A${A}`)
  render(
    <PeekSheet>
      <PeekUnavailable />
    </PeekSheet>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(push).toHaveBeenCalledWith('/clients', { scroll: false })
})

it('has the full-page link, favorite star and close button in the header', () => {
  window.history.pushState({}, '', `/clients?peek=client%3A${A}`)
  render(
    <PeekSheet>
      <PeekHeader title="Doe, John" sub="A# A123456038" href={`/clients/${A}`} favorite={{ kind: 'client', target: A, initial: false }} />
    </PeekSheet>
  )
  expect(screen.getByRole('heading', { name: 'Doe, John' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open full page' })).toHaveAttribute('href', `/clients/${A}`)
  expect(screen.getByRole('button', { name: 'Close panel' })).toBeInTheDocument()
})

it('lets Esc cancel a field being edited instead of closing the panel', () => {
  window.history.pushState({}, '', `/clients?peek=client%3A${A}`)
  render(
    <PeekSheet>
      <PeekUnavailable />
      <input aria-label="Phone" />
    </PeekSheet>
  )
  const input = screen.getByLabelText('Phone')
  input.focus()
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(push).not.toHaveBeenCalled()
  expect(screen.getByText("This record isn't available.")).toBeInTheDocument()
})
