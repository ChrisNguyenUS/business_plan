import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NewEb3CaseForm } from '@/components/eb3/NewEb3CaseForm'
import { createEb3Case, getEb3CasesForClient } from '@/actions/eb3'

const push = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('@/actions/eb3', () => ({ createEb3Case: jest.fn(), getEb3CasesForClient: jest.fn() }))
jest.mock('@/components/clients/ClientLookup', () => ({
  __esModule: true,
  default: ({ onChange }: { onChange: (id: string, name: string) => void }) => (
    <button type="button" onClick={() => onChange('9c3d87fc-eeac-4f05-bafa-cda522c33549', 'Nguyen, An')}>
      pick client
    </button>
  ),
}))

const create = createEb3Case as jest.Mock
const forClient = getEb3CasesForClient as jest.Mock

beforeEach(() => {
  push.mockReset()
  create.mockReset()
  forClient.mockReset()
})

it('warns when the client already has an open EB-3 case', async () => {
  forClient.mockResolvedValue([{ id: 'x', stage: 'nvc' }])
  render(<NewEb3CaseForm initialClient={null} hasOpenCase={false} />)
  fireEvent.click(screen.getByText('pick client'))
  expect(await screen.findByText(/already has an EB-3 case/)).toBeInTheDocument()
})

it('does not warn about a cancelled case', async () => {
  forClient.mockResolvedValue([{ id: 'x', stage: 'cancelled' }])
  render(<NewEb3CaseForm initialClient={null} hasOpenCase={false} />)
  fireEvent.click(screen.getByText('pick client'))
  await waitFor(() => expect(forClient).toHaveBeenCalled())
  expect(screen.queryByText(/already has an EB-3 case/)).toBeNull()
})

it('creates the case and opens it', async () => {
  forClient.mockResolvedValue([])
  create.mockResolvedValue({ ok: true, value: { id: 'new-id' } })
  render(<NewEb3CaseForm initialClient={null} hasOpenCase={false} />)
  fireEvent.click(screen.getByText('pick client'))
  fireEvent.change(screen.getByLabelText('Path'), { target: { value: 'us_aos' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create EB-3 case' }))
  await waitFor(() => expect(push).toHaveBeenCalledWith('/eb3/new-id'))
  const sent = create.mock.calls[0][0] as FormData
  expect(sent.get('client_id')).toBe('9c3d87fc-eeac-4f05-bafa-cda522c33549')
  expect(sent.get('path')).toBe('us_aos')
  expect(sent.get('visa_category')).toBe('EB3_OW')
})

it('shows the server error', async () => {
  create.mockResolvedValue({ ok: false, error: 'Choose a client.' })
  render(<NewEb3CaseForm initialClient={null} hasOpenCase={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Create EB-3 case' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose a client.')
})
