import { act, fireEvent, render, screen } from '@testing-library/react'
import { ViewMenu } from '@/components/views/ViewMenu'
import { deleteSavedView, saveView, toggleFavorite } from '@/actions/views'
import type { SavedViewState } from '@/lib/views/query'

const push = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }), unstable_rethrow: () => {} }))
jest.mock('@/actions/views', () => ({
  saveView: jest.fn(),
  renameSavedView: jest.fn(),
  deleteSavedView: jest.fn(),
  toggleFavorite: jest.fn(),
}))

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => jest.clearAllMocks())

const views = [
  { label: 'All leads', href: '/leads', active: false },
  { label: 'Hot', href: '/leads?status=hot', active: true },
]
const state = (over: Partial<SavedViewState> = {}): SavedViewState => ({
  page: 'leads',
  search: 'status=hot',
  views: [{ id: 'v1', name: 'My hot leads', href: '/leads?status=hot' }],
  current: { id: 'v1', name: 'My hot leads' },
  canEdit: true,
  isFavorite: false,
  ...over,
})
const open = () => fireEvent.keyDown(screen.getAllByRole('button')[0], { key: 'Enter' })
const items = () => screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())

it('works as before without saved views', () => {
  render(<ViewMenu views={views} count={3} />)
  expect(screen.getByRole('button', { name: /Hot/ })).toBeInTheDocument()
  open()
  expect(items()).toEqual(['All leads', 'Hot'])
})

it('names the matching saved view and lists the saved group', () => {
  render(<ViewMenu views={views} count={3} saved={state()} />)
  expect(screen.getByRole('button', { name: /My hot leads/ })).toBeInTheDocument()
  open()
  expect(screen.getByText('Saved')).toBeInTheDocument()
  expect(items()).toEqual(
    expect.arrayContaining(['My hot leads', 'Add to favorites', 'Rename…', 'Delete view'])
  )
})

it('hides Rename and Delete from people who cannot edit the view', () => {
  render(<ViewMenu views={views} count={3} saved={state({ canEdit: false })} />)
  open()
  expect(items()).not.toContain('Rename…')
  expect(items()).not.toContain('Delete view')
  expect(items()).toContain('Add to favorites')
})

it('does not offer to save a view that is already saved', () => {
  render(<ViewMenu views={views} count={3} saved={state()} />)
  open()
  expect(items()).not.toContain('Save current view…')
})

it('keeps the menu modal, so a click outside closes it instead of reaching the table', () => {
  render(
    <>
      <ViewMenu views={views} count={3} saved={state()} />
      <button type="button">row</button>
    </>
  )
  open()
  expect(screen.getByText('row').closest('[aria-hidden="true"]')).not.toBeNull()
})

it('offers only Save when no saved view matches', () => {
  render(<ViewMenu views={views} count={3} saved={state({ current: null, canEdit: false, views: [] })} />)
  open()
  expect(items()).toEqual(['All leads', 'Hot', 'Save current view…'])
})

it('saves the current filters under a name and opens the new view', async () => {
  ;(saveView as jest.Mock).mockResolvedValue({ ok: true, value: { href: '/leads?status=hot' } })
  render(<ViewMenu views={views} count={3} saved={state({ current: null })} />)
  open()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Save current view…' }))
  fireEvent.change(await screen.findByLabelText('View name'), { target: { value: 'Hot' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
  expect(saveView).toHaveBeenCalledWith('leads', 'status=hot', 'Hot')
  expect(push).toHaveBeenCalledWith('/leads?status=hot')
})

it('pins the current view', async () => {
  ;(toggleFavorite as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<ViewMenu views={views} count={3} saved={state()} />)
  open()
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Add to favorites' })))
  expect(toggleFavorite).toHaveBeenCalledWith('view', 'v1', true)
})

it('deletes after confirming and goes back to the plain list', async () => {
  window.confirm = jest.fn(() => true)
  ;(deleteSavedView as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<ViewMenu views={views} count={3} saved={state()} />)
  open()
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Delete view' })))
  expect(deleteSavedView).toHaveBeenCalledWith('v1')
  expect(push).toHaveBeenCalledWith('/leads')
})
