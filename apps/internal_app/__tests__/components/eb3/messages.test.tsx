// apps/internal_app/__tests__/components/eb3/messages.test.tsx
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Eb3Messages, emailLabel } from '@/components/eb3/Eb3Messages'
import { sendJobStaffMessage, sendStaffMessage } from '@/actions/eb3-messages'
import type { Eb3Message } from '@/lib/eb3/messages-db'

jest.mock('@/actions/eb3-messages', () => ({ sendStaffMessage: jest.fn(), sendJobStaffMessage: jest.fn() }))

const msg = (over: Partial<Eb3Message>): Eb3Message => ({
  id: 'm', sender: 'client', body: 'Hi', created_at: '2026-12-06T16:00:00Z', client_read_at: null, staff_read_at: null,
  email_status: null, email_error: null, author_name: null, ...over,
})

describe('emailLabel', () => {
  it('names every email outcome on staff messages only', () => {
    expect(emailLabel(msg({ sender: 'client' }))).toBeNull()
    expect(emailLabel(msg({ sender: 'staff', email_status: 'sent' }))).toBe('Email sent')
    expect(emailLabel(msg({ sender: 'staff', email_status: 'skipped', email_error: 'Client had unread messages' }))).toBe('No email (client had unread messages)')
    expect(emailLabel(msg({ sender: 'staff', email_status: 'skipped', email_error: 'No email on file' }))).toBe('No email on file')
    expect(emailLabel(msg({ sender: 'staff', email_status: 'skipped', email_error: 'Some new reason' }))).toBe('No email: Some new reason')
    expect(emailLabel(msg({ sender: 'staff', email_status: 'failed', email_error: 'Resend down' }))).toBe('Email failed: Resend down')
    expect(emailLabel(msg({ sender: 'staff', email_status: null }))).toBe('Email pending')
  })
})

describe('Eb3Messages', () => {
  beforeEach(() => {
    jest.mocked(sendStaffMessage).mockResolvedValue({ ok: true, value: null })
    jest.mocked(sendJobStaffMessage).mockResolvedValue({ ok: true, value: null })
  })

  it('sends through the job action for a job thread', async () => {
    jest.mocked(sendStaffMessage).mockClear()
    render(<Eb3Messages threadId="j1" kind="job" clientName="Pham, Minh" messages={[]} />)
    fireEvent.change(screen.getByLabelText('Reply to the client'), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(sendJobStaffMessage).toHaveBeenCalledWith('j1', expect.any(FormData)))
    expect(sendStaffMessage).not.toHaveBeenCalled()
  })

  it('shows the empty state', () => {
    render(<Eb3Messages threadId="c1" clientName="Tran, Lan" messages={[]} />)
    expect(screen.getByText(/No messages yet/)).toBeInTheDocument()
  })

  it('shows both sides with names, new marker, email status and seen', () => {
    render(
      <Eb3Messages
        threadId="c1"
        clientName="Tran, Lan"
        messages={[
          msg({ id: 'a', body: 'When is my interview?' }),
          msg({ id: 'b', sender: 'staff', body: 'Next month', author_name: 'Chris', email_status: 'sent', client_read_at: '2026-12-06T18:00:00Z' }),
        ]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Messages (1 new)' })).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Conversation' })
    expect(within(list).getByText('Tran, Lan · New')).toBeInTheDocument()
    expect(within(list).getByText('Chris · Manna')).toBeInTheDocument()
    expect(within(list).getByText(/Email sent · Seen by client/)).toBeInTheDocument()
  })

  it('renders markup in a message as plain text', () => {
    const { container } = render(<Eb3Messages threadId="c1" clientName="Tran, Lan" messages={[msg({ body: '<script>alert(1)</script>' })]} />)
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument()
    expect(container.querySelector('script')).toBeNull()
  })

  it('sends the reply and clears the box', async () => {
    render(<Eb3Messages threadId="c1" clientName="Tran, Lan" messages={[]} />)
    const box = screen.getByLabelText('Reply to the client') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: 'Hello Lan' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(sendStaffMessage).toHaveBeenCalledWith('c1', expect.any(FormData)))
    expect((jest.mocked(sendStaffMessage).mock.calls[0][1] as FormData).get('body')).toBe('Hello Lan')
    await waitFor(() => expect(box.value).toBe(''))
  })

  it('keeps the text and shows the error when sending fails', async () => {
    jest.mocked(sendStaffMessage).mockResolvedValue({ ok: false, error: 'Write a message first.' })
    render(<Eb3Messages threadId="c1" clientName="Tran, Lan" messages={[]} />)
    const box = screen.getByLabelText('Reply to the client') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: 'Draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Write a message first.')
    expect(box.value).toBe('Draft')
  })
})
