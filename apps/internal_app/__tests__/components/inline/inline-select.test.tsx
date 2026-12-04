import { act, fireEvent, render, screen } from '@testing-library/react'
import { InlineSelect } from '@/components/inline/InlineSelect'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

const options = [
  { value: 'submitted', label: 'Submitted' },
  { value: 'approved', label: 'Approved' },
]
function setup(onSave: jest.Mock) {
  render(
    <InlineSelect label="status" value="submitted" options={options} render={(v) => <span>chip:{v}</span>} onSave={onSave} />
  )
}
const open = () => fireEvent.keyDown(screen.getByRole('button', { name: 'Change status' }), { key: 'Enter' })

it('saves the picked option and shows it at once', async () => {
  const onSave = jest.fn(async () => ({ ok: true }))
  setup(onSave)
  open()
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Approved' })))
  expect(onSave).toHaveBeenCalledWith('approved')
  expect(screen.getByRole('button', { name: 'Change status' })).toHaveTextContent('chip:approved')
})

it('sends nothing when the same option is picked', async () => {
  const onSave = jest.fn(async () => ({ ok: true }))
  setup(onSave)
  open()
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Submitted' })))
  expect(onSave).not.toHaveBeenCalled()
})

it('goes back and says why when the server refuses', async () => {
  setup(jest.fn(async () => ({ ok: false, error: 'Case not found or not editable.' })))
  open()
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Approved' })))
  expect(screen.getByRole('button', { name: 'Change status' })).toHaveTextContent('chip:submitted')
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved: Case not found or not editable.')
})
