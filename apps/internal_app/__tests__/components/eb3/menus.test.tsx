import { act, fireEvent, render, screen } from '@testing-library/react'
import { Eb3StageMenu } from '@/components/eb3/Eb3StageMenu'
import { Eb3CaseMenu } from '@/components/eb3/Eb3CaseMenu'
import { changeEb3Path, changeEb3Stage } from '@/actions/eb3'

jest.mock('@/actions/eb3', () => ({
  changeEb3Stage: jest.fn(),
  changeEb3Path: jest.fn(),
  removeEb3Case: jest.fn(),
}))

// Radix menus measure their trigger; jsdom has no ResizeObserver.
beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

const open = (name: RegExp) => fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'Enter' })
const items = () => screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())

it('offers only the stages of the case path', () => {
  render(<Eb3StageMenu caseId="c1" path="vn_consular" stage="waiting_pd" />)
  open(/change stage/i)
  expect(items()).toContain('NVC case created')
  expect(items()).not.toContain('I-485 filed')
  expect(items()).toHaveLength(18)
})

it('saves the picked stage', async () => {
  ;(changeEb3Stage as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<Eb3StageMenu caseId="c1" path="vn_consular" stage="waiting_pd" />)
  open(/change stage/i)
  fireEvent.click(screen.getByRole('menuitem', { name: 'NVC case created' }))
  expect(changeEb3Stage).toHaveBeenCalledWith('c1', 'nvc')
  await act(async () => {})
})

it('shows Delete case to admins only', () => {
  const { unmount } = render(<Eb3CaseMenu caseId="c1" path="vn_consular" stage="screening" isAdmin={false} />)
  open(/more actions/i)
  expect(screen.queryByRole('menuitem', { name: 'Delete case' })).toBeNull()
  unmount()
  render(<Eb3CaseMenu caseId="c1" path="vn_consular" stage="screening" isAdmin />)
  open(/more actions/i)
  expect(screen.getByRole('menuitem', { name: 'Delete case' })).toBeInTheDocument()
})

it('locks the path change once the case is inside a branch', () => {
  render(<Eb3CaseMenu caseId="c1" path="vn_consular" stage="nvc" isAdmin={false} />)
  open(/more actions/i)
  const move = screen.getByRole('menuitem', { name: /Move to Adjustment/ })
  expect(move).toHaveAttribute('aria-disabled', 'true')
  fireEvent.click(move)
  expect(changeEb3Path).not.toHaveBeenCalled()
  expect(screen.getByText('Only before NVC or I-485')).toBeInTheDocument()
})

it('says so instead of crashing when deleting fails on the network', async () => {
  const { removeEb3Case } = jest.requireMock('@/actions/eb3') as { removeEb3Case: jest.Mock }
  removeEb3Case.mockRejectedValue(new Error('fetch failed'))
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true)
  render(<Eb3CaseMenu caseId="c1" path="vn_consular" stage="screening" isAdmin />)
  open(/more actions/i)
  await act(async () => {
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete case' }))
  })
  expect(await screen.findByText('Could not delete the case. Try again.')).toBeInTheDocument()
  confirm.mockRestore()
})
