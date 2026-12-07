// apps/internal_app/__tests__/components/jobs/job-documents.test.tsx
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { JobDocuments } from '@/components/jobs/JobDocuments'
import { addJobDocument, openJobDocumentFile, recordJobDocumentFile, removeJobDocument, reviewJobDocument } from '@/actions/job-documents'
import type { JobDocumentRequest } from '@/lib/jobs/documents'

jest.mock('@/actions/job-documents', () => ({
  addJobDocument: jest.fn(async () => ({ ok: true, value: { id: '66666666-6666-4666-8666-666666666666' } })),
  editJobDocument: jest.fn(async () => ({ ok: true, value: null })),
  openJobDocumentFile: jest.fn(async () => ({ ok: true, value: 'https://s' })),
  recordJobDocumentFile: jest.fn(async () => ({ ok: true, value: null })),
  removeJobDocument: jest.fn(async () => ({ ok: true, value: null })),
  reviewJobDocument: jest.fn(async () => ({ ok: true, value: null })),
}))
// JobDocuments imports ACCEPT/FIELD from the EB-3 form modules, which pull in the EB-3 server actions (next/cache).
jest.mock('@/actions/eb3-documents', () => ({}))
jest.mock('@/actions/document-reminders', () => ({ getReminderDraft: jest.fn(), sendReminder: jest.fn() }))
const upload = jest.fn(async () => ({ error: null }))
jest.mock('@/lib/supabase/client', () => ({ createClient: () => ({ storage: { from: () => ({ upload }) } }) }))

const JOB = '11111111-1111-4111-8111-111111111111'
const req = (over: Partial<JobDocumentRequest>): JobDocumentRequest => ({
  id: '44444444-4444-4444-8444-444444444444', job_id: JOB, direction: 'to_client', source: 'staff', title_en: 'Passport', title_vi: null,
  instructions: null, due_on: null, status: 'required', review_note: null, internal_note: null, created_at: '2026-12-07T00:00:00Z', files: [], ...over,
})
const file = { id: 'f1', storage_path: `jobs/${JOB}/r/f.pdf`, file_name: 'lease.pdf', mime_type: 'application/pdf' as const, size_bytes: 2048, uploaded_by_staff: false, comment: 'page 2', created_at: '2026-12-07T01:00:00Z', uploader_name: 'Minh' }

beforeAll(() => {
  // jsdom has no crypto.randomUUID; the upload helper needs one (same stub as __tests__/components/eb3/documents.test.tsx).
  if (!globalThis.crypto?.randomUUID) {
    Object.defineProperty(globalThis, 'crypto', { value: { randomUUID: () => '55555555-5555-4555-8555-555555555555' }, configurable: true })
  }
})
beforeEach(() => jest.clearAllMocks())

describe('JobDocuments', () => {
  it('shows the client and Manna groups with status, files and staff-only notes', () => {
    render(
      <JobDocuments
        jobId={JOB}
        requests={[
          req({ id: 'a', title_en: 'Lease', status: 'uploaded', source: 'client', internal_note: 'check date', files: [file] }),
          req({ id: 'b', title_en: 'Certificate of Filing', direction: 'from_manna', status: 'approved' }),
        ]}
      />
    )
    const fromClient = screen.getByRole('region', { name: 'From client' })
    expect(within(fromClient).getByText('Lease')).toBeTruthy()
    expect(within(fromClient).getByText(/Uploaded · Added by the client/)).toBeTruthy()
    expect(within(fromClient).getByText('Internal: check date')).toBeTruthy()
    expect(within(fromClient).getByText(/lease\.pdf · 2 KB/)).toBeTruthy()
    const fromManna = screen.getByRole('region', { name: 'From Manna' })
    expect(within(fromManna).getByText('Certificate of Filing')).toBeTruthy()
    expect(within(fromManna).queryByRole('button', { name: /Review/ })).toBeNull()
  })

  it('offers delete only when a document has no files', () => {
    render(<JobDocuments jobId={JOB} requests={[req({ id: 'a', title_en: 'Lease', files: [file] }), req({ id: 'b', title_en: 'ID' })]} />)
    expect(screen.queryByRole('button', { name: 'Delete Lease' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Delete ID' })).toBeTruthy()
  })

  it('reviews a client document through the job action', async () => {
    render(<JobDocuments jobId={JOB} requests={[req({ title_en: 'Lease', status: 'uploaded' })]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Review Lease' }))
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'approved' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save review' })))
    expect(reviewJobDocument).toHaveBeenCalledWith(JOB, '44444444-4444-4444-8444-444444444444', expect.any(FormData))
  })

  it('asks the client for a new document', async () => {
    render(<JobDocuments jobId={JOB} requests={[]} />)
    expect(screen.getByText('No documents yet.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Add document' }))
    fireEvent.change(screen.getByLabelText('Name (English)'), { target: { value: 'Lease' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
    expect(addJobDocument).toHaveBeenCalledWith(JOB, 'to_client', expect.any(FormData))
    expect((addJobDocument as jest.Mock).mock.calls[0][2].get('title_en')).toBe('Lease')
  })

  it('uploads a staff file under the job path and records it', async () => {
    render(<JobDocuments jobId={JOB} requests={[req({ direction: 'from_manna', status: 'approved', title_en: 'EIN letter' })]} />)
    const pdf = new File(['%PDF'], 'ein.pdf', { type: 'application/pdf' })
    await act(async () => fireEvent.change(screen.getByLabelText('Upload a file for EIN letter'), { target: { files: [pdf] } }))
    await waitFor(() => expect(recordJobDocumentFile).toHaveBeenCalled())
    expect(upload).toHaveBeenCalledWith(`jobs/${JOB}/44444444-4444-4444-8444-444444444444/55555555-5555-4555-8555-555555555555.pdf`, pdf, { contentType: 'application/pdf', upsert: false })
    expect(recordJobDocumentFile).toHaveBeenCalledWith(JOB, '44444444-4444-4444-8444-444444444444', { fileId: '55555555-5555-4555-8555-555555555555', mimeType: 'application/pdf', fileName: 'ein.pdf', sizeBytes: 4 })
  })

  it('deletes after confirming and opens a file', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    const open = jest.spyOn(window, 'open').mockImplementation(() => null)
    render(<JobDocuments jobId={JOB} requests={[req({ title_en: 'ID' }), req({ id: 'c', title_en: 'Lease', files: [file] })]} />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Delete ID' })))
    expect(removeJobDocument).toHaveBeenCalledWith(JOB, '44444444-4444-4444-8444-444444444444')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open lease.pdf' })))
    expect(openJobDocumentFile).toHaveBeenCalledWith(JOB, file.storage_path, false)
    expect(open).toHaveBeenCalledWith('https://s', '_blank', 'noopener')
  })

  it('shows the reminder button when a reminder panel is given, and nothing extra without one', () => {
    const { rerender } = render(<JobDocuments jobId={JOB} requests={[req({})]} />)
    expect(screen.queryByRole('button', { name: 'Email client about documents' })).toBeNull()
    rerender(<JobDocuments jobId={JOB} requests={[req({})]} reminder={{ outstanding: 1, problem: null, reminders: [] }} />)
    expect(screen.getByRole('button', { name: 'Email client about documents' })).toBeTruthy()
  })
})
