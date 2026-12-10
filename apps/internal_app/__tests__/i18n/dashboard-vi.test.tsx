import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import CaseStatusChip from '@/components/cases/CaseStatusChip'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import CrossSellCard from '@/components/dashboard/CrossSellCard'
import UscisStatusAlertsPanel from '@/components/dashboard/UscisStatusAlertsPanel'

jest.mock('@/actions/crossSell', () => ({ createCrossSellJob: jest.fn() }))

describe('dashboard pieces in Vietnamese', () => {
  it('status chips follow the glossary', () => {
    render(
      <I18nProvider lang="vi">
        <CaseStatusChip status="rfe_issued" />
        <Eb3StageChip stage="waiting_pd" />
      </I18nProvider>
    )
    expect(screen.getByText('Có RFE')).toBeInTheDocument()
    expect(screen.getByText('Chờ đến Priority date')).toBeInTheDocument()
  })
  it('cross-sell and alert panels', () => {
    render(
      <I18nProvider lang="vi">
        <CrossSellCard
          opportunities={[
            { caseId: 'a', clientId: 'b', clientName: 'An Nguyen', trigger: 'approved', triggerLabel: 'Case Approved', formTypes: ['N400'], suggestedServices: [{ type: 'tax', label: 'Tax Services' }] },
          ]}
        />
        <UscisStatusAlertsPanel rfeCases={[]} dailyAlerts={[]} />
      </I18nProvider>
    )
    expect(screen.getAllByText('Hồ sơ được duyệt').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Gửi đề nghị Dịch vụ thuế' })).toBeInTheDocument()
    expect(screen.getByText('Hiện chưa có cảnh báo khẩn.')).toBeInTheDocument()
  })
})
