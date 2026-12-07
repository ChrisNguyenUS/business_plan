import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Eb3FamilyRequests } from '@/components/eb3/Eb3FamilyRequests'
import { removeFamilyRequest, reopenFamilyRequest, resolveFamilyRequest } from '@/actions/eb3-family'

jest.mock('@/actions/eb3-family', () => ({
  resolveFamilyRequest: jest.fn(),
  reopenFamilyRequest: jest.fn(),
  removeFamilyRequest: jest.fn(),
}))

const open = { id: 'r1', dependent_id: 'd1', person_label: 'Bao Tran', message: 'DOB is wrong', status: 'open' as const, staff_reply: null, created_at: '2026-12-05T10:00:00Z', resolved_at: null }
const done = { id: 'r2', dependent_id: null, person_label: 'Lan Nguyen', message: 'Middle name', status: 'resolved' as const, staff_reply: 'Fixed', created_at: '2026-12-01T10:00:00Z', resolved_at: '2026-12-02T10:00:00Z' }

describe('Eb3FamilyRequests', () => {
  beforeEach(() => {
    jest.mocked(resolveFamilyRequest).mockResolvedValue({ ok: true, value: null })
    jest.mocked(reopenFamilyRequest).mockResolvedValue({ ok: true, value: null })
    jest.mocked(removeFamilyRequest).mockResolvedValue({ ok: true, value: null })
  })

  it('shows the open count and each request with person and message', () => {
    render(<Eb3FamilyRequests caseId="c1" requests={[open, done]} isAdmin={false} />)
    expect(screen.getByRole('heading', { name: 'Family correction requests (1 open)' })).toBeInTheDocument()
    const first = screen.getByRole('listitem', { name: 'Bao Tran' })
    expect(within(first).getByText('DOB is wrong')).toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Lan Nguyen' })).getByText('Reply: Fixed')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull()
  })

  it('shows the Texas day for a request made on a Texas evening', () => {
    render(<Eb3FamilyRequests caseId="c1" requests={[{ ...open, created_at: '2026-12-07T03:00:00Z' }]} isAdmin={false} />)
    expect(within(screen.getByRole('listitem', { name: 'Bao Tran' })).getByText(/12\/06\/2026 · Open/)).toBeInTheDocument()
  })

  it('sends the reply when marking handled', async () => {
    render(<Eb3FamilyRequests caseId="c1" requests={[open]} isAdmin={false} />)
    fireEvent.change(screen.getByLabelText('Reply to client for Bao Tran'), { target: { value: 'Updated the date' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mark handled' }))
    await waitFor(() => expect(resolveFamilyRequest).toHaveBeenCalledWith('c1', 'r1', expect.any(FormData)))
    expect((jest.mocked(resolveFamilyRequest).mock.calls[0][2] as FormData).get('staff_reply')).toBe('Updated the date')
  })

  it('reopens a handled request and lets an admin delete', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    render(<Eb3FamilyRequests caseId="c1" requests={[done]} isAdmin />)
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }))
    await waitFor(() => expect(reopenFamilyRequest).toHaveBeenCalledWith('c1', 'r2'))
    const del = screen.getByRole('button', { name: 'Delete request from Lan Nguyen' })
    await waitFor(() => expect(del).toBeEnabled())
    fireEvent.click(del)
    await waitFor(() => expect(removeFamilyRequest).toHaveBeenCalledWith('c1', 'r2'))
  })

  it('shows an error from the server and survives a thrown action', async () => {
    jest.mocked(resolveFamilyRequest).mockRejectedValueOnce(new Error('network'))
    render(<Eb3FamilyRequests caseId="c1" requests={[open]} isAdmin={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Mark handled' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Try again.')
  })

  it('says so when there are no requests', () => {
    render(<Eb3FamilyRequests caseId="c1" requests={[]} isAdmin={false} />)
    expect(screen.getByText('No correction requests from the client.')).toBeInTheDocument()
  })
})
