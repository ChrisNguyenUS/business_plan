import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DocumentReminder } from '@/components/documents/DocumentReminder'
import { getReminderDraft, sendReminder } from '@/actions/document-reminders'
import type { ReminderLog, ReminderPanel } from '@/lib/documents/reminder-db'

jest.mock('@/actions/document-reminders', () => ({
  getReminderDraft: jest.fn(async (_k: string, _i: string, language: string) => ({
    ok: true,
    value: { to: 'an@example.com', subject: language === 'vi' ? 'Giấy tờ' : 'Documents', body: language === 'vi' ? 'Xin chào' : 'Hello' },
  })),
  sendReminder: jest.fn(async () => ({ ok: true, value: { to: 'an@example.com' } })),
}))

const CASE = '11111111-1111-4111-8111-111111111111'
const log = (over: Partial<ReminderLog>): ReminderLog => ({
  id: 'm1', created_at: '2026-12-05T15:00:00Z', author_name: 'Chris', to_email: 'an@example.com', language: 'vi',
  subject: 'Giấy tờ cần nộp', body: 'Xin chào An', status: 'sent', error: null, ...over,
})
const panel = (over: Partial<ReminderPanel> = {}): ReminderPanel => ({ outstanding: 2, problem: null, reminders: [], ...over })
const button = () => screen.getByRole('button', { name: 'Email client about documents' })

beforeEach(() => jest.clearAllMocks())

describe('DocumentReminder', () => {
  it('is disabled with the reason when it cannot be sent', () => {
    render(<DocumentReminder kind="eb3" id={CASE} panel={panel({ outstanding: 0, problem: 'Nothing is outstanding.' })} />)
    expect((button() as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Nothing is outstanding.')).toBeTruthy()
  })

  it('shows the last reminder and the history with each body', () => {
    render(
      <DocumentReminder
        kind="eb3"
        id={CASE}
        panel={panel({ reminders: [log({ status: 'failed', error: 'Mailbox full' }), log({ id: 'm0', created_at: '2026-12-01T09:00:00Z', subject: 'Older' })] })}
      />
    )
    expect(screen.getByText('Last reminder: 12/05/2026 by Chris (failed)')).toBeTruthy()
    expect(screen.getByText('History (2)')).toBeTruthy()
    expect(screen.getByText(/12\/01\/2026 · Chris · sent · Older/)).toBeTruthy()
    expect(screen.getByText('Mailbox full')).toBeTruthy()
    expect(screen.getAllByText('Xin chào An')).toHaveLength(2)
  })

  it('shows the last reminder date in Texas time', () => {
    render(<DocumentReminder kind="eb3" id={CASE} panel={panel({ reminders: [log({ created_at: '2026-12-05T02:00:00Z' })] })} />)
    expect(screen.getByText('Last reminder: 12/04/2026 by Chris')).toBeTruthy()
  })

  it('opens a Vietnamese draft, sends the edited text and confirms', async () => {
    render(<DocumentReminder kind="job" id={CASE} panel={panel()} />)
    fireEvent.click(button())
    const dialog = await screen.findByRole('dialog')
    expect(getReminderDraft).toHaveBeenCalledWith('job', CASE, 'vi')
    await waitFor(() => expect((within(dialog).getByLabelText('Subject') as HTMLInputElement).value).toBe('Giấy tờ'))
    expect(within(dialog).getByText('an@example.com')).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText('Message'), { target: { value: 'Xin chào An, vui lòng nộp hộ chiếu.' } })
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Send' }))
    await waitFor(() =>
      expect(sendReminder).toHaveBeenCalledWith('job', CASE, { language: 'vi', subject: 'Giấy tờ', body: 'Xin chào An, vui lòng nộp hộ chiếu.' })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('status').textContent).toBe('Reminder sent to an@example.com.')
  })

  it('switches language, asking first when the draft was edited', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    render(<DocumentReminder kind="eb3" id={CASE} panel={panel()} />)
    fireEvent.click(button())
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect((within(dialog).getByLabelText('Subject') as HTMLInputElement).value).toBe('Giấy tờ'))
    fireEvent.change(within(dialog).getByLabelText('Subject'), { target: { value: 'Mine' } })
    await within(dialog).findByRole('button', { name: 'Send' })
    await waitFor(() => expect((within(dialog).getByRole('button', { name: 'English' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(within(dialog).getByRole('button', { name: 'English' }))
    expect(confirm).toHaveBeenCalledWith('Replace your edits with the English template?')
    expect((within(dialog).getByLabelText('Subject') as HTMLInputElement).value).toBe('Mine')
    fireEvent.click(within(dialog).getByRole('button', { name: 'English' }))
    await waitFor(() => expect((within(dialog).getByLabelText('Subject') as HTMLInputElement).value).toBe('Documents'))
    expect(within(dialog).getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('true')
    confirm.mockRestore()
  })

  it('shows a send error and keeps the dialog open; empty fields block sending', async () => {
    ;(sendReminder as jest.Mock).mockResolvedValueOnce({ ok: false, error: 'The email could not be sent: down' })
    render(<DocumentReminder kind="eb3" id={CASE} panel={panel()} />)
    fireEvent.click(button())
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect((within(dialog).getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Xin chào'))
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Send' }))
    expect(await within(dialog).findByRole('alert')).toBeTruthy()
    expect(within(dialog).getByRole('alert').textContent).toBe('The email could not be sent: down')
    await within(dialog).findByRole('button', { name: 'Send' })
    fireEvent.change(within(dialog).getByLabelText('Message'), { target: { value: '   ' } })
    expect((within(dialog).getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows why a draft could not be prepared', async () => {
    ;(getReminderDraft as jest.Mock).mockResolvedValueOnce({ ok: false, error: 'This client has no email address on file.' })
    render(<DocumentReminder kind="eb3" id={CASE} panel={panel()} />)
    fireEvent.click(button())
    const dialog = await screen.findByRole('dialog')
    expect((await within(dialog).findByRole('alert')).textContent).toBe('This client has no email address on file.')
  })
})
