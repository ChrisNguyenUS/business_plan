// apps/crm/__tests__/lib/crm/action-error.test.ts
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error'
import { actionErrorMessage } from '@/lib/crm/action-error'
import { vi } from '@/i18n/vi'

describe('actionErrorMessage', () => {
  it('asks for a reload when the page is older than the deploy (action not found)', () => {
    expect(actionErrorMessage(new UnrecognizedActionError('Server Action "abc" was not found on the server.'))).toBe(vi.errors.appUpdated)
  })

  it('keeps the network message for any other failure', () => {
    expect(actionErrorMessage(new TypeError('Failed to fetch'))).toBe(vi.errors.network)
    expect(actionErrorMessage(undefined)).toBe(vi.errors.network)
  })
})

describe('actionErrorMessage with a fallback', () => {
  it('uses the caller message for other failures, the reload message for a stale page', () => {
    expect(actionErrorMessage(new Error('boom'), 'AI lỗi')).toBe('AI lỗi')
    expect(actionErrorMessage(new UnrecognizedActionError('x'), 'AI lỗi')).toBe(vi.errors.appUpdated)
  })
})
