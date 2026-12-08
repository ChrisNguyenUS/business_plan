import { act, fireEvent, render, screen } from '@testing-library/react'
import { ClientForm } from '@/components/clients/ClientForm'
import { proposeClientFieldsFromNote } from '@/actions/ai'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/actions/clients', () => ({ createClient_: jest.fn(), updateClient: jest.fn() }))
jest.mock('@/actions/ai', () => ({ proposeClientFieldsFromNote: jest.fn() }))

const propose = proposeClientFieldsFromNote as jest.Mock

beforeEach(() => jest.clearAllMocks())

const answer = {
  ok: true,
  value: {
    proposals: [
      { field: 'first_name', label: 'First name', value: 'Lan', current: '', status: 'new' },
      { field: 'last_name', label: 'Last name', value: 'Nguyen', current: 'Tran', status: 'changed' },
      { field: 'date_of_birth', label: 'Date of birth', value: '1985-03-04', current: '', status: 'check' },
      { field: 'preferred_language', label: 'Preferred language', value: 'vi', current: '', status: 'new' },
      { field: 'address_country', label: 'Address country', value: 'Japan', current: '', status: 'new' },
    ],
    unreadable: [{ field: 'phone', label: 'Phone', raw: 'abc' }],
  },
}

async function readNote(note = 'some note') {
  fireEvent.click(screen.getByRole('button', { name: /fill from note/i }))
  fireEvent.change(screen.getByLabelText('Note'), { target: { value: note } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Read note' }))
  })
}

it('is absent when AI is not enabled', () => {
  render(<ClientForm defaultValues={{}} clientId="c1" />)
  expect(screen.queryByRole('button', { name: /fill from note/i })).toBeNull()
})

it('sends the note with the live form values and lists the review table', async () => {
  propose.mockResolvedValue(answer)
  const { container } = render(<ClientForm defaultValues={{ last_name: 'Tran' }} clientId="c1" aiEnabled />)
  await readNote('hello')
  expect(propose).toHaveBeenCalledTimes(1)
  const [note, current] = propose.mock.calls[0]
  expect(note).toBe('hello')
  expect(current.last_name).toBe('Tran')
  expect(Object.keys(current)).not.toContain('ssn')
  expect(screen.getByText('Last name')).toBeInTheDocument()
  expect(screen.getByText('check')).toBeInTheDocument()
  expect(screen.getByText(/abc/)).toBeInTheDocument()
  // new rows checked, changed and check rows unchecked
  expect(screen.getByRole('checkbox', { name: 'First name' })).toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'Last name' })).not.toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'Date of birth' })).not.toBeChecked()
  expect(container.querySelector('input[name="first_name"]')).toHaveValue('')
})

it('Apply writes only the checked values into the form, including abroad country', async () => {
  propose.mockResolvedValue(answer)
  const { container } = render(<ClientForm defaultValues={{ last_name: 'Tran' }} clientId="c1" aiEnabled />)
  await readNote()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Date of birth' }))
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
  expect(container.querySelector('input[name="first_name"]')).toHaveValue('Lan')
  expect(container.querySelector('input[name="last_name"]')).toHaveValue('Tran')
  expect(container.querySelector('input[name="date_of_birth"]')).toHaveValue('1985-03-04')
  expect(container.querySelector('select[name="preferred_language"]')).toHaveValue('vi')
  expect(container.querySelector('input[name="address_abroad"]')).toBeChecked()
  expect(container.querySelector('input[name="address_country"]')).toHaveValue('Japan')
  expect(screen.getByText(/Filled 4 fields/)).toBeInTheDocument()
})

it('shows the error from the action', async () => {
  propose.mockResolvedValue({ ok: false, error: 'Daily AI limit reached.' })
  render(<ClientForm defaultValues={{}} clientId="c1" aiEnabled />)
  await readNote()
  expect(screen.getByText('Daily AI limit reached.')).toBeInTheDocument()
})
