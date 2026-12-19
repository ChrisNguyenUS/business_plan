import { sendErrorMessage } from '@/lib/crm/send'
import { vi } from '@/i18n/vi'

describe('sendErrorMessage', () => {
  it('maps Edge Function answers to Vietnamese', () => {
    expect(sendErrorMessage(409, 'window_closed')).toBe(vi.chat.send.windowClosed)
    expect(sendErrorMessage(409, 'in_progress')).toBe(vi.chat.send.inProgress)
    expect(sendErrorMessage(409, 'converted')).toBe(vi.chat.send.converted)
    expect(sendErrorMessage(422, 'rejected')).toBe(vi.chat.send.rejected)
    expect(sendErrorMessage(403, null)).toBe(vi.errors.forbidden)
    expect(sendErrorMessage(400, 'invalid')).toBe(vi.errors.invalid)
    expect(sendErrorMessage(404, 'not_found')).toBe(vi.chat.send.notFound)
    expect(sendErrorMessage(502, 'unavailable')).toBe(vi.chat.send.unavailable)
    expect(sendErrorMessage(500, null)).toBe(vi.chat.send.unavailable)
  })
})
