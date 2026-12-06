import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Eb3FieldCard } from '@/components/eb3/Eb3FieldCard'
import { Eb3Dependents } from '@/components/eb3/Eb3Dependents'
import { Eb3Payments } from '@/components/eb3/Eb3Payments'
import { DATES_FIELDS } from '@/lib/eb3/fields'
import {
  logEb3Payment,
  removeEb3Dependent,
  removeEb3Payment,
  saveEb3Dependent,
  updateEb3Fields,
} from '@/actions/eb3'

jest.mock('@/actions/eb3', () => ({
  updateEb3Fields: jest.fn(),
  saveEb3Dependent: jest.fn(),
  removeEb3Dependent: jest.fn(),
  logEb3Payment: jest.fn(),
  removeEb3Payment: jest.fn(),
}))

const values = {
  priority_date: '2024-03-15', perm_filed_on: null, perm_approved_on: null, i140_receipt: null,
  i140_filed_on: null, i140_approved_on: null, i485_receipt: null, nvc_case_number: null,
  employer_name: null, employer_state: null, job_title: null, wage_amount: null, wage_unit: null,
}

beforeEach(() => jest.clearAllMocks())

describe('Eb3FieldCard', () => {
  it('shows dates as MM/DD/YYYY and blanks as a dash', () => {
    render(<Eb3FieldCard caseId="c1" group="dates" title="Dates and numbers" fields={DATES_FIELDS} values={values} />)
    expect(screen.getByText('03/15/2024')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
  })

  it('saves its group and closes; stays open on an error', async () => {
    ;(updateEb3Fields as jest.Mock).mockResolvedValueOnce({ ok: false, error: 'PERM filed must be a real date.' })
    render(<Eb3FieldCard caseId="c1" group="dates" title="Dates and numbers" fields={DATES_FIELDS} values={values} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('PERM filed must be a real date.')
    ;(updateEb3Fields as jest.Mock).mockResolvedValueOnce({ ok: true, value: null })
    // The error shows before the save transition ends; wait for the button to come back.
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument())
    expect((updateEb3Fields as jest.Mock).mock.calls[1].slice(0, 2)).toEqual(['c1', 'dates'])
  })
})

describe('Eb3Dependents', () => {
  const TODAY = '2026-12-06'
  const principal = {
    id: 'cl1', first_name: 'Lan', middle_name: null, last_name: 'Nguyen', date_of_birth: '1988-03-10',
    country_of_birth: 'Vietnam', citizenship_country: 'Vietnam', passport_number: 'C1234567', passport_expires_on: '2027-02-01',
  }
  const child = {
    id: 'd1', full_name: 'Bao Tran', first_name: 'Bao', middle_name: null, last_name: 'Tran', relation: 'child' as const,
    date_of_birth: '2015-06-01', client_id: null, country_of_birth: null, citizenship_country: null, passport_number: null,
    passport_expires_on: null, applicant_status: 'included' as const, client_note: null, internal_note: null,
    client_updated_at: '2026-12-01T00:00:00Z',
  }

  beforeEach(() => jest.mocked(saveEb3Dependent).mockResolvedValue({ ok: true, value: null }))

  it('shows the principal first, read-only, with age and a passport warning', () => {
    render(<Eb3Dependents caseId="c1" dependents={[]} principal={principal} today={TODAY} />)
    const row = screen.getByRole('listitem', { name: 'Lan Nguyen' })
    expect(within(row).getByText(/Principal applicant · 38 years old/)).toBeInTheDocument()
    expect(within(row).getByText('Passport expiring')).toBeInTheDocument()
    expect(within(row).getByText('Complete')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: 'Edit in client profile' })).toHaveAttribute('href', '/clients/cl1')
  })

  it('lists what is missing for an incomplete dependent', () => {
    render(<Eb3Dependents caseId="c1" dependents={[child]} principal={null} today={TODAY} />)
    const row = screen.getByRole('listitem', { name: 'Bao Tran' })
    expect(within(row).getByText('Incomplete')).toBeInTheDocument()
    expect(within(row).getByText('Missing: citizenship, passport number, valid passport expiry date')).toBeInTheDocument()
    expect(within(row).getByText(/Child · 11 years old · Included/)).toBeInTheDocument()
  })

  it('says "1 year old" in the singular', () => {
    render(<Eb3Dependents caseId="c1" dependents={[{ ...child, date_of_birth: '2025-06-01' }]} principal={null} today={TODAY} />)
    expect(within(screen.getByRole('listitem', { name: 'Bao Tran' })).getByText(/Child · 1 year old · Included/)).toBeInTheDocument()
  })

  it('posts every field when adding a person', async () => {
    render(<Eb3Dependents caseId="c1" dependents={[]} principal={null} today={TODAY} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add person' }))
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Bao' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Tran' } })
    fireEvent.change(screen.getByLabelText('Relation'), { target: { value: 'child' } })
    fireEvent.change(screen.getByLabelText('Passport number'), { target: { value: 'c1234567' } })
    fireEvent.change(screen.getByLabelText('Applicant status'), { target: { value: 'follow_to_join' } })
    fireEvent.change(screen.getByLabelText('Note to client'), { target: { value: 'Please bring the original' } })
    expect(screen.getByText('The client will see this.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saveEb3Dependent).toHaveBeenCalled())
    const sent = jest.mocked(saveEb3Dependent).mock.calls[0][1] as FormData
    expect(['first_name', 'last_name', 'relation', 'passport_number', 'applicant_status', 'client_note'].map((k) => sent.get(k)))
      .toEqual(['Bao', 'Tran', 'child', 'c1234567', 'follow_to_join', 'Please bring the original'])
    expect(sent.get('dependent_id')).toBeNull()
  })

  it('shows "—" for an age it cannot compute', () => {
    render(<Eb3Dependents caseId="c1" dependents={[{ ...child, date_of_birth: '2030-01-01' }]} principal={null} today={TODAY} />)
    expect(screen.getByText(/Child · — · Included/)).toBeInTheDocument()
  })

  it('removes a person after confirming', async () => {
    ;(removeEb3Dependent as jest.Mock).mockResolvedValue({ ok: true, value: null })
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    render(<Eb3Dependents caseId="c1" dependents={[child]} principal={null} today={TODAY} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bao Tran' }))
    expect(removeEb3Dependent).toHaveBeenCalledWith('c1', 'd1')
    await act(async () => {})
  })
})

describe('Eb3Payments', () => {
  const payments = [{ id: 'p1', amount: 1500, payment_date: '2026-12-01', method: 'zelle' as const, milestone_label: 'Deposit' }]

  it('shows the balance, or asks for the fee first', () => {
    const { rerender } = render(<Eb3Payments caseId="c1" feeTotal={5000} payments={payments} isAdmin={false} />)
    expect(within(screen.getByTestId('eb3-balance')).getByText('$3,500.00')).toBeInTheDocument()
    rerender(<Eb3Payments caseId="c1" feeTotal={null} payments={payments} isAdmin={false} />)
    expect(screen.getByText('Add the total fee to see the balance.')).toBeInTheDocument()
    rerender(<Eb3Payments caseId="c1" feeTotal={1000} payments={payments} isAdmin={false} />)
    expect(screen.getByText('Overpaid $500.00')).toBeInTheDocument()
  })

  it('lets only admins delete a payment', async () => {
    const { rerender } = render(<Eb3Payments caseId="c1" feeTotal={5000} payments={payments} isAdmin={false} />)
    expect(screen.queryByRole('button', { name: /Delete payment/ })).toBeNull()
    rerender(<Eb3Payments caseId="c1" feeTotal={5000} payments={payments} isAdmin />)
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    ;(removeEb3Payment as jest.Mock).mockResolvedValue({ ok: true, value: null })
    fireEvent.click(screen.getByRole('button', { name: 'Delete payment of $1,500.00' }))
    expect(removeEb3Payment).toHaveBeenCalledWith('c1', 'p1')
    await act(async () => {})
  })

  it('logs a payment once, even on a double click', async () => {
    let finish: (v: unknown) => void = () => {}
    ;(logEb3Payment as jest.Mock).mockReturnValue(new Promise((resolve) => (finish = resolve)))
    render(<Eb3Payments caseId="c1" feeTotal={5000} payments={[]} isAdmin={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Log payment' }))
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '500' } })
    fireEvent.change(screen.getByLabelText('Date paid'), { target: { value: '2026-12-02' } })
    const save = screen.getByRole('button', { name: 'Save payment' })
    fireEvent.click(save)
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Saving…' }))
    await act(async () => finish({ ok: true, value: null }))
    await waitFor(() => expect(screen.queryByLabelText('Amount')).toBeNull())
    expect(logEb3Payment).toHaveBeenCalledTimes(1)
  })
})
