import { act, fireEvent, render, screen } from '@testing-library/react'
import { PortalAccess } from '@/components/clients/PortalAccess'
import { disconnectPortal, inviteToPortal } from '@/actions/portal'

jest.mock('@/actions/portal', () => ({ inviteToPortal: jest.fn(), disconnectPortal: jest.fn() }))

const C = '11111111-1111-4111-8111-111111111111'
beforeEach(() => jest.clearAllMocks())

it('invites once, with the button disabled while it runs', async () => {
  let finish: (v: unknown) => void = () => {}
  ;(inviteToPortal as jest.Mock).mockReturnValue(new Promise((r) => { finish = r }))
  render(<PortalAccess clientId={C} status={{ ok: true, value: { state: 'none' } }} isAdmin={false} />)
  expect(screen.getByText('Not invited')).toBeInTheDocument()
  const button = screen.getByRole('button', { name: 'Invite to portal' })
  await act(async () => fireEvent.click(button))
  expect(button).toBeDisabled()
  await act(async () => fireEvent.click(button))
  expect(inviteToPortal).toHaveBeenCalledTimes(1)
  await act(async () => finish({ ok: true, value: 'set_password_sent' }))
  expect(screen.getByRole('status')).toHaveTextContent('Invite sent. The client sets a password from the email.')
})

it('shows the invite date with Resend, and errors from the server', async () => {
  ;(inviteToPortal as jest.Mock).mockResolvedValue({ ok: false, error: 'This email belongs to a staff account.' })
  render(<PortalAccess clientId={C} status={{ ok: true, value: { state: 'invited', since: '2026-12-04T00:00:00Z' } }} isAdmin={false} />)
  expect(screen.getByText(/^Invited/)).toBeInTheDocument()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Resend' })))
  expect(screen.getByRole('alert')).toHaveTextContent('This email belongs to a staff account.')
})

it('lets only admins disconnect a connected client', async () => {
  ;(disconnectPortal as jest.Mock).mockResolvedValue({ ok: true, value: null })
  const { rerender } = render(<PortalAccess clientId={C} status={{ ok: true, value: { state: 'connected' } }} isAdmin={false} />)
  expect(screen.getByText('Connected')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull()
  rerender(<PortalAccess clientId={C} status={{ ok: true, value: { state: 'connected' } }} isAdmin />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Disconnect' })))
  expect(disconnectPortal).toHaveBeenCalledWith(C)
})

it('shows the setup message instead of buttons when invites are not set up', () => {
  render(<PortalAccess clientId={C} status={{ ok: false, error: "Portal invites aren't set up yet." }} isAdmin />)
  expect(screen.getByText("Portal invites aren't set up yet.")).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
})
