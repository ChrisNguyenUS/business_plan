// Pure helpers for sending a chat message from the CRM (the server action does the I/O).
import { vi } from '@/i18n/vi'

export const MAX_SEND = 2000

/** Edge Function answer -> Vietnamese message for the composer. */
export function sendErrorMessage(status: number, code: string | null): string {
  if (status === 409 || code === 'window_closed') return vi.chat.send.windowClosedError
  if (status === 422 || code === 'rejected') return vi.chat.send.rejected
  if (status === 401 || status === 403) return vi.errors.forbidden
  if (status === 400) return vi.errors.invalid
  if (status === 404) return vi.chat.send.notFound
  return vi.chat.send.unavailable
}
