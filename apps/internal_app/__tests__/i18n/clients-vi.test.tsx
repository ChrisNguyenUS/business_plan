import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import { PortalAccess } from '@/components/clients/PortalAccess'
import { ClientForm } from '@/components/clients/ClientForm'
import { clientPhoneNote } from '@/lib/clients/profile-fields'

jest.mock('@/actions/portal', () => ({ inviteToPortal: jest.fn(), disconnectPortal: jest.fn() }))
jest.mock('@/actions/clients', () => ({ createClient_: jest.fn(), updateClient: jest.fn() }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }), unstable_rethrow: () => {} }))

describe('clients in Vietnamese', () => {
  it('portal access', () => {
    render(
      <I18nProvider lang="vi">
        <PortalAccess clientId="c" status={{ ok: true, value: { state: 'invited', since: '2026-12-04T00:00:00Z' } }} isAdmin={false} />
      </I18nProvider>
    )
    expect(screen.getByText('Đã mời 04/12/2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi lại' })).toBeInTheDocument()
  })
  it('client form labels and buttons', () => {
    render(
      <I18nProvider lang="vi">
        <ClientForm />
      </I18nProvider>
    )
    expect(screen.getByLabelText(/Ngày sinh/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Tạo khách hàng/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Độc thân' })).toBeInTheDocument()
  })
  it('phone note follows the language', () => {
    expect(clientPhoneNote('2026-12-07T03:00:00Z', 'vi')).toBe('Khách hàng tự cập nhật ngày 6 thg 12, 2026')
  })
})
