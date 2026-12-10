import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import DecisionButtons from '@/components/deletion/DecisionButtons'
import Loading from '@/app/(app)/loading'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import DeletionRequestsPage from '@/app/(app)/deletion-requests/page'
import { getDeletionRequests } from '@/actions/deletion-requests'

jest.mock('next/link', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }))
jest.mock('@/actions/deletion-requests', () => ({ approveDeletionRequest: jest.fn(), rejectDeletionRequest: jest.fn(), getDeletionRequests: jest.fn() }))
jest.mock('@/lib/auth/is-admin', () => ({ isCurrentUserAdmin: jest.fn(async () => true) }))
jest.mock('@/components/layout/PageHeader', () => ({ PageHeader: ({ title, actions }: { title: string; actions?: React.ReactNode }) => <header><h1>{title}</h1>{actions}</header> }))
jest.mock('@/i18n/server', () => {
  const { dictionaryFor } = jest.requireActual('@/i18n/dictionaries')
  return { getT: async () => dictionaryFor('vi'), getLang: async () => 'vi' }
})

const vi = (node: React.ReactNode) => render(<I18nProvider lang="vi">{node}</I18nProvider>)

describe('admin and tool pages in Vietnamese', () => {
  it('decision buttons', () => {
    vi(<DecisionButtons requestId="r1" action="Ẩn khách tiềm năng" />)
    expect(screen.getByRole('button', { name: 'Từ chối' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Duyệt' })).toBeInTheDocument()
  })
  it('loading skeleton', () => {
    vi(<Loading />)
    expect(screen.getByRole('status', { name: 'Đang tải' })).toBeInTheDocument()
  })
  it('sheet close label', () => {
    vi(
      <Sheet open>
        <SheetContent>
          <SheetTitle>t</SheetTitle>
        </SheetContent>
      </Sheet>
    )
    expect(screen.getByText('Đóng')).toBeInTheDocument()
  })
  it('deletion requests page uses Vietnamese chrome and Texas dates', async () => {
    ;(getDeletionRequests as jest.Mock).mockResolvedValue({
      pending: [{ id: 'p1', entity_type: 'lead', entity_id: 'l1', entity_label: 'Anna', status: 'pending', reason: 'trùng', requested_by: 'u1', created_at: '2026-12-02T03:00:00Z' }],
      decided: [{ id: 'd1', entity_type: 'case', entity_id: 'c1', entity_label: 'Case X', status: 'approved', reason: 'sai', requested_by: 'u1', created_at: '2026-12-02T03:00:00Z', decided_by: 'u2', decided_at: '2026-12-03T18:00:00Z', decision_note: 'ok' }],
      names: { u1: 'Linh', u2: 'Hoa' },
    })
    vi(await DeletionRequestsPage())
    expect(screen.getByText('1 yêu cầu đang chờ bạn duyệt')).toBeInTheDocument()
    expect(screen.getByText('Linh · 1 thg 12, 2026')).toBeInTheDocument()
    expect(screen.getByText(/Người yêu cầu: Linh · 1 thg 12, 2026 · người quyết định: Hoa · 3 thg 12, 2026/)).toBeInTheDocument()
    expect(screen.getByText('Ghi chú: ok')).toBeInTheDocument()
    expect(screen.getByText('Đã duyệt')).toBeInTheDocument()
  })
})
