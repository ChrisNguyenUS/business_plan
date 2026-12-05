import { act, fireEvent, render, screen } from '@testing-library/react'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { addNote, deleteNote } from '@/actions/notes'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/notes', () => ({ addNote: jest.fn(), deleteNote: jest.fn() }))

const CLIENT = '33333333-3333-4333-8333-333333333333'
const NOTE = '44444444-4444-4444-8444-444444444444'
const notes = [{ id: NOTE, body: 'Line one\nLine two', created_at: '2026-12-05T02:05:00Z', author_name: 'Chris' }]

beforeEach(() => jest.clearAllMocks())

it('adds a note and clears the box', async () => {
  ;(addNote as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<NotesPanel record={{ kind: 'client', id: CLIENT }} notes={[]} legacy={null} isAdmin={false} />)
  fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'Called' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add note' })))
  expect(addNote).toHaveBeenCalledWith({ kind: 'client', id: CLIENT }, 'Called')
  expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('')
})

it('refuses an empty note without calling the server', async () => {
  render(<NotesPanel record={{ kind: 'client', id: CLIENT }} notes={[]} legacy={null} isAdmin={false} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add note' })))
  expect(addNote).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('Write something first.')
})

it('shows author, Texas time and the earlier notes; only admins may delete', () => {
  const { rerender } = render(
    <NotesPanel record={{ kind: 'client', id: CLIENT }} notes={notes} legacy="Old text" isAdmin={false} />
  )
  // The time sits in its own <time> element inside the byline paragraph.
  expect(screen.getByText((_, el) => el?.tagName === 'P' && /^Chris · Dec 4, 2026/.test(el.textContent ?? ''))).toBeInTheDocument()
  expect(screen.getByText('Earlier notes')).toBeInTheDocument()
  expect(screen.getByText('Old text')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Delete note' })).toBeNull()
  rerender(<NotesPanel record={{ kind: 'client', id: CLIENT }} notes={notes} legacy={null} isAdmin />)
  expect(screen.getByRole('button', { name: 'Delete note' })).toBeInTheDocument()
})

it('deletes after confirming and reports a refusal', async () => {
  ;(deleteNote as jest.Mock).mockResolvedValue({ ok: false, error: 'Note not found or not deletable.' })
  render(<NotesPanel record={{ kind: 'client', id: CLIENT }} notes={notes} legacy={null} isAdmin />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete note' }))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Delete' })))
  expect(deleteNote).toHaveBeenCalledWith(NOTE)
  expect(screen.getByRole('alert')).toHaveTextContent('Note not found or not deletable.')
})
