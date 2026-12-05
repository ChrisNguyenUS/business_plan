import { fireEvent, render, screen } from '@testing-library/react'
import { SearchButton } from '@/components/search/SearchButton'
import { RecordVisit } from '@/components/search/RecordVisit'
import { OPEN_COMMAND_EVENT } from '@/components/search/CommandMenu'
import { RECENT_KEY } from '@/lib/search/recent'

jest.mock('@/actions/search', () => ({ searchRecords: jest.fn() }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))

const A = '11111111-1111-4111-8111-111111111111'

it('asks the command menu to open', () => {
  const listener = jest.fn()
  window.addEventListener(OPEN_COMMAND_EVENT, listener)
  render(<SearchButton />)
  fireEvent.click(screen.getByRole('button', { name: /Search/ }))
  expect(listener).toHaveBeenCalledTimes(1)
  window.removeEventListener(OPEN_COMMAND_EVENT, listener)
})

it('remembers the record a page shows', () => {
  window.localStorage.clear()
  render(<RecordVisit kind="eb3" id={A} label="Doe, John" />)
  expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual([{ kind: 'eb3', id: A, label: 'Doe, John' }])
})

it('shows Ctrl K off a Mac and hides the hint on small screens', () => {
  const platform = jest.spyOn(window.navigator, 'platform', 'get').mockReturnValue('Win32')
  render(<SearchButton />)
  const hint = screen.getByText('Ctrl K')
  expect(hint).toHaveClass('hidden', 'md:inline')
  platform.mockRestore()
})

it('shows ⌘K on a Mac', () => {
  const platform = jest.spyOn(window.navigator, 'platform', 'get').mockReturnValue('MacIntel')
  render(<SearchButton />)
  expect(screen.getByText('⌘K')).toBeInTheDocument()
  platform.mockRestore()
})
