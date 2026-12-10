import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import { PdBadge } from '@/components/eb3/PdBadge'
import { NewEb3CaseForm } from '@/components/eb3/NewEb3CaseForm'
import { Eb3Timeline } from '@/components/eb3/Eb3Timeline'
import { Eb3Payments } from '@/components/eb3/Eb3Payments'
import { emailLabel } from '@/components/eb3/Eb3Messages'
import { describePd } from '@/lib/eb3/priority-date'
import { dictionaryFor } from '@/i18n/dictionaries'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/actions/eb3', () => ({
  createEb3Case: jest.fn(),
  getEb3CasesForClient: jest.fn(),
  addEb3Note: jest.fn(),
  logEb3Payment: jest.fn(),
  removeEb3Payment: jest.fn(),
  updateEb3Fields: jest.fn(),
}))
jest.mock('@/actions/eb3-messages', () => ({ sendStaffMessage: jest.fn(), sendJobStaffMessage: jest.fn() }))
jest.mock('@/components/clients/ClientLookup', () => ({ __esModule: true, default: () => null }))

const vi = (node: React.ReactNode) => render(<I18nProvider lang="vi">{node}</I18nProvider>)

describe('cases and EB-3 in Vietnamese', () => {
  it('priority date chip and the one-line summary', () => {
    vi(<PdBadge result={{ status: 'waiting', chart: 'final_action', bulletinMonth: '2026-12', cutoffDate: '2023-01-01' }} />)
    expect(screen.getByText('Đang chờ')).toBeInTheDocument()
    expect(describePd({ status: 'waiting', chart: 'final_action', bulletinMonth: '2026-12', cutoffDate: '2023-01-01' }, '2024-03-15', 'vi')).toBe(
      'Priority date 15/03/2024 · Final Action, tháng 12 2026: 01/01/2023 · Đang chờ'
    )
  })
  it('new EB-3 form labels the path and category in Vietnamese', () => {
    vi(<NewEb3CaseForm initialClient={null} hasOpenCase={false} />)
    expect(screen.getByRole('option', { name: 'Xử lý qua lãnh sự (Việt Nam)' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'EB-3 Lao động phổ thông' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tạo hồ sơ EB-3' })).toBeInTheDocument()
  })
  it('timeline shows the Texas date and Vietnamese stage names', () => {
    vi(
      <Eb3Timeline
        caseId="c1"
        events={[{ id: 'e1', kind: 'stage_change', from_stage: 'screening', to_stage: 'contract', body: null, author_name: null, client_visible: false, created_at: '2026-12-01T18:30:00Z' } as never]}
      />
    )
    expect(screen.getByText('Sàng lọc → Đã ký hợp đồng')).toBeInTheDocument()
    expect(screen.getByText('Một nhân viên', { exact: false })).toBeInTheDocument()
  })
  it('payments use Vietnamese method names and dates', () => {
    vi(
      <Eb3Payments
        caseId="c1"
        feeTotal={1000}
        isAdmin={false}
        payments={[{ id: 'p1', amount: 400, payment_date: '2026-12-04', method: 'bank_transfer', milestone_label: null } as never]}
      />
    )
    expect(screen.getByText('04/12/2026 · Chuyển khoản')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ghi khoản thanh toán' })).toBeInTheDocument()
  })
  it('message email status follows the dictionary', () => {
    const t = dictionaryFor('vi').eb3.messages
    expect(emailLabel({ sender: 'staff', email_status: 'sent', email_error: null }, t)).toBe('Đã gửi email')
  })
})
