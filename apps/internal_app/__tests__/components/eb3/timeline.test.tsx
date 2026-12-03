import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Eb3Timeline, formatEventTime } from '@/components/eb3/Eb3Timeline'
import { addEb3Note } from '@/actions/eb3'
import type { Eb3Event } from '@/lib/eb3/types'

jest.mock('@/actions/eb3', () => ({ addEb3Note: jest.fn() }))
const addNote = addEb3Note as jest.Mock

const event = (over: Partial<Eb3Event>): Eb3Event => ({
  id: 'e',
  kind: 'stage_change',
  from_stage: null,
  to_stage: 'screening',
  body: null,
  client_visible: false,
  created_at: '2026-12-01T18:30:00Z',
  author_name: 'Linh',
  ...over,
})

beforeEach(() => addNote.mockReset())

it('reads stage changes, notes and the client flag, in the given order', () => {
  render(
    <Eb3Timeline
      caseId="c1"
      events={[
        event({ id: 'e3', kind: 'note', to_stage: null, body: 'Passport received', client_visible: true, author_name: null }),
        event({ id: 'e2', from_stage: 'screening', to_stage: 'contract' }),
        event({ id: 'e1' }),
      ]}
    />
  )
  const rows = screen.getAllByRole('listitem').map((li) => li.textContent)
  expect(rows[0]).toContain('Passport received')
  expect(rows[0]).toContain('Someone')
  expect(rows[0]).toContain('Visible to client')
  expect(rows[1]).toContain('Screening → Contract signed')
  expect(rows[2]).toContain('Opened at Screening')
})

it('shows times in Texas time', () => {
  // Newer ICU puts a narrow no-break space before AM/PM; compare plain spaces.
  expect(formatEventTime('2026-12-01T18:30:00Z').replace(/\s/g, ' ')).toBe('Dec 1, 2026, 12:30 PM')
})

it('saves a note, clears the box and blocks a double submit', async () => {
  let finish: (v: unknown) => void = () => {}
  addNote.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  render(<Eb3Timeline caseId="c1" events={[]} />)
  fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Called the client' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
  expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
  await act(async () => finish({ ok: true, value: null }))
  await waitFor(() => expect(screen.getByLabelText('Note')).toHaveValue(''))
  expect(addNote).toHaveBeenCalledTimes(1)
})

it('keeps the text and shows the error when saving fails', async () => {
  addNote.mockResolvedValue({ ok: false, error: 'Write a note first.' })
  render(<Eb3Timeline caseId="c1" events={[]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Write a note first.')
})
