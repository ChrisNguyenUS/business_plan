import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import JobStatusBadge from '@/components/jobs/JobStatusBadge'
import JobProgressBar from '@/components/jobs/JobProgressBar'
import { NewDocumentsChip } from '@/components/jobs/NewDocumentsChip'
import JobEmailHistory from '@/components/jobs/JobEmailHistory'
import JobStepList from '@/components/jobs/JobStepList'
import NewJobForm from '@/components/jobs/NewJobForm'
import { JobDocuments } from '@/components/jobs/JobDocuments'
import type { JobDocumentRequest } from '@/lib/jobs/documents'
import type { JobStepRow } from '@/lib/jobs/types'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }))
jest.mock('@/actions/jobs', () => ({ updateJobStep: jest.fn(), emailStepUpdate: jest.fn(), createJobFromTemplate: jest.fn() }))
jest.mock('@/actions/job-documents', () => ({
  addJobDocument: jest.fn(), editJobDocument: jest.fn(), openJobDocumentFile: jest.fn(), recordJobDocumentFile: jest.fn(), removeJobDocument: jest.fn(), reviewJobDocument: jest.fn(),
}))
jest.mock('@/actions/eb3-documents', () => ({}))
jest.mock('@/actions/document-reminders', () => ({ getReminderDraft: jest.fn(), sendReminder: jest.fn() }))
jest.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))
jest.mock('@/components/clients/ClientLookup', () => ({ __esModule: true, default: () => null }))

const vi = (node: React.ReactNode) => render(<I18nProvider lang="vi">{node}</I18nProvider>)

describe('jobs in Vietnamese', () => {
  it('status badge, progress word and new-documents chip', () => {
    vi(
      <>
        <JobStatusBadge status="in_progress" />
        <JobProgressBar progress={{ done: 0, total: 0, percent: 0 } as never} stepCount={3} />
        <NewDocumentsChip documents={[{ status: 'uploaded' }, { status: 'uploaded' }]} />
      </>
    )
    expect(screen.getByText('Đang làm')).toBeInTheDocument()
    expect(screen.getByText('Đã bỏ qua hết')).toBeInTheDocument()
    expect(screen.getByText('2 giấy tờ mới')).toBeInTheDocument()
  })
  it('email history', () => {
    vi(
      <JobEmailHistory
        notifications={[{ id: 'n1', kind: 'step_done', to_email: 'a@b.c', status: 'sent', error: null, created_at: new Date().toISOString(), step: { position: 2, title_en: 'File LLC' } }]}
      />
    )
    expect(screen.getByText('Đã gửi')).toBeInTheDocument()
    expect(screen.getByText(/Bước đã xong · bước 2: File LLC · vừa xong/)).toBeInTheDocument()
  })
  it('step list', () => {
    const step = { id: 's1', position: 1, title_en: 'File LLC', title_vi: 'Nộp LLC', description_en: null, description_vi: null, owner: 'client', status: 'todo', client_visible: true, client_note: null, internal_note: null } as unknown as JobStepRow
    vi(<JobStepList steps={[step]} clientEmail={null} />)
    expect(screen.getByRole('option', { name: 'Chờ khách' })).toBeInTheDocument()
    expect(screen.getByLabelText('Trạng thái bước 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled()
  })
  it('new job form', () => {
    vi(<NewJobForm templates={[{ key: 'llc', title_en: 'LLC', title_vi: 'Lập LLC', description_en: 'd', step_count: 5 } as never]} initialClient={null} />)
    expect(screen.getByText('5 bước')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tạo dịch vụ' })).toBeInTheDocument()
  })
  it('documents reuse the EB-3 wording and Texas dates', () => {
    const req = { id: 'r1', job_id: 'j', direction: 'to_client', source: 'client', title_en: 'Passport', title_vi: null, instructions: 'Scan both pages', due_on: '2026-12-20', status: 'required', review_note: null, internal_note: null, created_at: '2026-12-07T00:00:00Z', files: [{ id: 'f1', storage_path: 'p', file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 2048, uploaded_by_staff: false, comment: null, created_at: '2026-12-07T01:00:00Z', uploader_name: null }] } as unknown as JobDocumentRequest
    vi(<JobDocuments jobId="j" requests={[req]} />)
    expect(screen.getByRole('region', { name: 'Từ khách' })).toBeInTheDocument()
    expect(screen.getByText(/Cần nộp · Khách tự thêm · Hạn 20\/12\/2026/)).toBeInTheDocument()
    expect(screen.getByText(/06\/12\/2026 · khách tải lên/)).toBeInTheDocument()
    expect(screen.getByText('Hướng dẫn: Scan both pages')).toBeInTheDocument()
  })
})
