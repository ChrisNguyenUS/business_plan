import { act, fireEvent, render, screen } from '@testing-library/react'
import { ClientFieldCell, Eb3StageCell, ReceiptCell } from '@/components/inline/cells'
import { saveClientField, saveReceiptNumber } from '@/actions/inline'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/inline', () => ({
  saveClientField: jest.fn(async (_id: string, _f: string, value: string | null) => ({ ok: true, value: { value } })),
  saveEb3Field: jest.fn(),
  saveReceiptNumber: jest.fn(async (_c: string, _f: string, value: string | null) => ({ ok: true, value: { value } })),
  saveCaseStatus: jest.fn(),
  saveEb3Stage: jest.fn(),
}))

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => jest.clearAllMocks())

const CASE = '11111111-1111-4111-8111-111111111111'
const FORM = '22222222-2222-4222-8222-222222222222'
const CLIENT = '33333333-3333-4333-8333-333333333333'

it('saves a client field through its action', async () => {
  render(<ClientFieldCell id={CLIENT} field="a_number" value="A123456038" />)
  expect(screen.getByRole('button', { name: 'Edit A-Number' })).toHaveTextContent('A# A123456038')
  fireEvent.click(screen.getByRole('button', { name: 'Edit A-Number' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'A-Number' }), { target: { value: '987654321' } })
  await act(async () => fireEvent.keyDown(screen.getByRole('textbox', { name: 'A-Number' }), { key: 'Enter' }))
  expect(saveClientField).toHaveBeenCalledWith(CLIENT, 'a_number', 'A987654321')
})

it('lists only the stages on the case path', () => {
  render(<Eb3StageCell id={CASE} stage="i140_approved" path="us_aos" />)
  fireEvent.keyDown(screen.getByRole('button', { name: 'Change stage' }), { key: 'Enter' })
  const items = screen.getAllByRole('menuitem').map((item) => item.textContent)
  expect(items).toContain('I-485 filed')
  expect(items).not.toContain('NVC')
})

it('shows "No forms" and nothing to edit when the case has no forms', () => {
  render(<ReceiptCell caseId={CASE} forms={[]} />)
  expect(screen.getByText('No forms')).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
})

it('edits each form receipt in a popover', async () => {
  render(<ReceiptCell caseId={CASE} forms={[{ id: FORM, formType: 'i130', receipt: null }]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit receipt numbers' }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit I130 receipt' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'I130 receipt' }), { target: { value: 'ioe0912345678' } })
  await act(async () => fireEvent.keyDown(screen.getByRole('textbox', { name: 'I130 receipt' }), { key: 'Enter' }))
  expect(saveReceiptNumber).toHaveBeenCalledWith(CASE, FORM, 'IOE0912345678')
})

it('saves a typed receipt when staff click outside the popover', async () => {
  render(<ReceiptCell caseId={CASE} forms={[{ id: FORM, formType: 'i130', receipt: null }]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit receipt numbers' }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit I130 receipt' }))
  const field = screen.getByRole('textbox', { name: 'I130 receipt' })
  field.focus()
  fireEvent.change(field, { target: { value: 'IOE0912345678' } })
  // Radix starts listening for outside presses one tick after opening.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  await act(async () => {
    fireEvent.pointerDown(document.body)
    fireEvent.mouseDown(document.body)
  })
  expect(saveReceiptNumber).toHaveBeenCalledWith(CASE, FORM, 'IOE0912345678')
})
