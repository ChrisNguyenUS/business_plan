// Pure helpers for sending a chat message from the CRM (the server action does the I/O).
import { vi } from '@/i18n/vi'

// ChatbotX caps text at 1000 UTF-16 units: count with text.length, not code points.
export const MAX_SEND = 1000

/** Edge Function answer -> Vietnamese message for the composer. */
export function sendErrorMessage(status: number, code: string | null): string {
  if (code === 'window_closed') return vi.chat.send.windowClosed
  if (code === 'in_progress') return vi.chat.send.inProgress
  if (code === 'converted') return vi.chat.send.converted
  if (status === 422 || code === 'rejected') return vi.chat.send.rejected
  if (status === 401 || status === 403) return vi.errors.forbidden
  if (status === 400) return vi.errors.invalid
  if (status === 404) return vi.chat.send.notFound
  return vi.chat.send.unavailable
}
