import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Eb3Milestones } from '@/components/eb3/Eb3Milestones'
import { saveEb3Milestone } from '@/actions/eb3'

jest.mock('@/actions/eb3', () => ({ saveEb3Milestone: jest.fn() }))
const save = saveEb3Milestone as jest.Mock

beforeEach(() => save.mockReset())

const milestones = [
  { stage: 'dq' as const, flag: 'waiting_government' as const, completed_on: null, client_note: 'Waiting on NVC', internal_note: 'call Tuesday', updated_at: '2026-12-06T00:00:00Z' },
]

it('lists the 15 consular milestones with state, status and note markers', () => {
  render(<Eb3Milestones caseId="c1" path="vn_consular" stage="ds260_submitted" milestones={milestones} />)
  expect(screen.getAllByRole('listitem')).toHaveLength(15)
  const row = screen.getByText('Documentarily qualified').closest('li')!
  expect(row.textContent).toContain('Current')
  expect(row.textContent).toContain('Waiting for government')
  expect(row.textContent).toContain('Client note')
  expect(row.textContent).toContain('Internal note')
  expect(screen.getByText('Screening').closest('li')!.textContent).toContain('Done')
})

it('opens an editor, saves the stage with the form values and closes', async () => {
  save.mockResolvedValueOnce({ ok: true, value: null })
  render(<Eb3Milestones caseId="c1" path="vn_consular" stage="dq" milestones={milestones} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit Interview scheduled' }))
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'action_required' } })
  fireEvent.change(screen.getByLabelText('Note for the client'), { target: { value: 'Pick a date' } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  })
  await waitFor(() => expect(save).toHaveBeenCalled())
  const [id, data] = save.mock.calls[0] as [string, FormData]
  expect(id).toBe('c1')
  expect(data.get('stage')).toBe('interview_scheduled')
  expect(data.get('flag')).toBe('action_required')
  expect(data.get('client_note')).toBe('Pick a date')
  await waitFor(() => expect(screen.queryByLabelText('Status')).toBeNull())
})

it('keeps the editor open and shows the error when saving fails', async () => {
  save.mockResolvedValueOnce({ ok: false, error: 'Completed date must be a real date.' })
  render(<Eb3Milestones caseId="c1" path="vn_consular" stage="dq" milestones={[]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit Screening' }))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('Completed date must be a real date.')
  expect(screen.getByLabelText('Status')).toBeInTheDocument()
})
