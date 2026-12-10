import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import ConsultationCard from '@/components/consultations/ConsultationCard'
import ConsultationsError from '@/app/(app)/consultations/error'
import type { ConsultationRow } from '@/lib/n400/consultation'

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }))
jest.mock('@/actions/consultations', () => ({ updateConsultation: jest.fn() }))

const row: ConsultationRow = {
  id: 'c1', user_id: 'u1', name: null, phone: null, preferred_time: 'sau 5h chiều', topic: 'interview_prep', source_cta: null,
  status: 'done', outcome: null, outcome_note: null, note: null, created_at: '2026-12-02T03:00:00Z', updated_at: '2026-12-01T00:00:00Z',
}
const vi = (node: React.ReactNode) => render(<I18nProvider lang="vi">{node}</I18nProvider>)

describe('consultations in Vietnamese', () => {
  it('card shows Vietnamese labels and the Texas date', () => {
    vi(<ConsultationCard row={row} clientId={null} showAge />)
    expect(screen.getByText('Chưa có tên')).toBeInTheDocument()
    expect(screen.getByText(/Chuẩn bị phỏng vấn/)).toBeInTheDocument()
    expect(screen.getByText(/muốn gọi lúc sau 5h chiều/)).toBeInTheDocument()
    expect(screen.getByText(/Yêu cầu ngày 1 thg 12, 2026/)).toBeInTheDocument()
    expect(screen.getByText('· cần ghi kết quả')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Vắng mặt' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Cần theo dõi lại' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeInTheDocument()
  })
  it('error screen', () => {
    vi(<ConsultationsError error={new Error('x')} unstable_retry={() => {}} />)
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument()
  })
})
