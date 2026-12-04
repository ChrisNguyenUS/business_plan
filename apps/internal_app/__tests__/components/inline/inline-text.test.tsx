import { act, fireEvent, render, screen } from '@testing-library/react'
import { InlineText } from '@/components/inline/InlineText'
import { parseField } from '@/lib/inline/fields'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))

const saved = (value: string | null) => ({ ok: true as const, value: { value } })

function setup(onSave: jest.Mock = jest.fn(async (value: string | null) => saved(value)), value: string | null = '555-1234') {
  render(<InlineText label="Phone" value={value} validate={(raw) => parseField('phone', raw)} onSave={onSave} />)
  return onSave
}
const edit = () => fireEvent.click(screen.getByRole('button', { name: 'Edit Phone' }))
const input = () => screen.getByRole('textbox', { name: 'Phone' })
const type = (text: string) => fireEvent.change(input(), { target: { value: text } })
const key = (k: string) => fireEvent.keyDown(input(), { key: k })

it('saves once on Enter, with the normalized value', async () => {
  const onSave = setup()
  edit()
  type('  832 555 0101 ')
  await act(async () => key('Enter'))
  expect(onSave).toHaveBeenCalledTimes(1)
  expect(onSave).toHaveBeenCalledWith('832 555 0101')
  expect(screen.getByRole('button', { name: 'Edit Phone' })).toHaveTextContent('832 555 0101')
})

it('Esc cancels without saving', () => {
  const onSave = setup()
  edit()
  type('832 555 0101')
  key('Escape')
  expect(onSave).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Edit Phone' })).toHaveTextContent('555-1234')
})

it('saves when the input loses focus', async () => {
  const onSave = setup()
  edit()
  type('832 555 0101')
  await act(async () => fireEvent.blur(input()))
  expect(onSave).toHaveBeenCalledWith('832 555 0101')
})

it('sends nothing when the value did not change', async () => {
  const onSave = setup()
  edit()
  await act(async () => key('Enter'))
  expect(onSave).not.toHaveBeenCalled()
})

it('sends nothing when the value normalizes to what is stored', async () => {
  const onSave = jest.fn(async (value: string | null) => saved(value))
  render(<InlineText label="A-Number" value="A123456789" validate={(raw) => parseField('a_number', raw)} onSave={onSave} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit A-Number' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'A-Number' }), { target: { value: '123456789' } })
  await act(async () => fireEvent.keyDown(screen.getByRole('textbox', { name: 'A-Number' }), { key: 'Enter' }))
  expect(onSave).not.toHaveBeenCalled()
})

it('keeps the input open with the message when the format is wrong', async () => {
  const onSave = setup()
  edit()
  type('call me')
  await act(async () => key('Enter'))
  expect(onSave).not.toHaveBeenCalled()
  expect(input()).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('alert')).toHaveTextContent('Phone can only have digits, spaces and + ( ) - .')
})

it('clears the value when the cell is left blank', async () => {
  const onSave = setup()
  edit()
  type('')
  await act(async () => key('Enter'))
  expect(onSave).toHaveBeenCalledWith(null)
  expect(screen.getByRole('button', { name: 'Edit Phone' })).toHaveTextContent('—')
})

it('goes back to the old value and says why when the server refuses', async () => {
  setup(jest.fn(async () => ({ ok: false as const, error: 'Client not found or not editable.' })))
  edit()
  type('832 555 0101')
  await act(async () => key('Enter'))
  expect(screen.getByRole('button', { name: 'Edit Phone' })).toHaveTextContent('555-1234')
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved: Client not found or not editable.')
})

it('goes back to the old value when the call fails', async () => {
  setup(jest.fn(async () => Promise.reject(new Error('offline'))))
  edit()
  type('832 555 0101')
  await act(async () => key('Enter'))
  expect(screen.getByRole('button', { name: 'Edit Phone' })).toHaveTextContent('555-1234')
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved: offline')
})

it('refuses to save a half-typed date instead of clearing it', async () => {
  const onSave = jest.fn(async (value: string | null) => saved(value))
  render(
    <InlineText label="Priority date" type="date" value="2026-01-31" validate={(raw) => parseField('priority_date', raw)} onSave={onSave} />
  )
  fireEvent.click(screen.getByRole('button', { name: 'Edit Priority date' }))
  const field = screen.getByLabelText('Priority date') as HTMLInputElement
  // A browser reports '' plus validity.badInput for an unfinished date; jsdom has no date UI, so set both.
  Object.defineProperty(field, 'validity', { value: { badInput: true } })
  fireEvent.change(field, { target: { value: '' } })
  await act(async () => fireEvent.keyDown(field, { key: 'Enter' }))
  expect(onSave).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('Finish the date or clear it.')
})
