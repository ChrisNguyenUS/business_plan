import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Eb3Documents } from '@/components/eb3/Eb3Documents'
import {
  addEb3Document,
  editEb3Document,
  generateEb3Checklist,
  openEb3DocumentFile,
  recordEb3DocumentFile,
  removeEb3Document,
  reviewEb3Document,
} from '@/actions/eb3-documents'
import type { DocumentCategory, DocumentRequest } from '@/lib/eb3/documents'

jest.mock('@/actions/eb3-documents', () => ({
  addEb3Document: jest.fn(),
  editEb3Document: jest.fn(),
  generateEb3Checklist: jest.fn(),
  openEb3DocumentFile: jest.fn(),
  recordEb3DocumentFile: jest.fn(),
  removeEb3Document: jest.fn(),
  reviewEb3Document: jest.fn(),
}))
jest.mock('@/actions/document-reminders', () => ({ getReminderDraft: jest.fn(), sendReminder: jest.fn() }))
const upload = jest.fn(async () => ({ error: null }))
jest.mock('@/lib/supabase/client', () => ({ createClient: () => ({ storage: { from: () => ({ upload }) } }) }))

const CASE = '11111111-1111-4111-8111-111111111111'
const DEP = '33333333-3333-4333-8333-333333333333'
const CAT = '22222222-2222-4222-8222-222222222222'
const categories: DocumentCategory[] = [
  { id: CAT, system_key: 'personal_identity', name_en: 'Personal Identity', name_vi: 'Nhân thân', position: 10, archived: false },
  { id: 'old', system_key: null, name_en: 'Old stuff', name_vi: 'Cũ', position: 90, archived: true },
]
const request = (over: Partial<DocumentRequest>): DocumentRequest => ({
  id: '44444444-4444-4444-8444-444444444444', eb3_case_id: CASE, dependent_id: null, category_id: CAT, direction: 'to_client', source: 'staff',
  template_key: null, title_en: 'Passport', title_vi: 'Hộ chiếu', required: true, requested_on: '2026-12-06', due_on: '2027-01-10',
  instructions: null, status: 'required', review_note: null, internal_note: null, created_at: '2026-12-06T00:00:00Z', files: [], ...over,
})
const dependents = [{ id: DEP, full_name: 'Mary Smith', first_name: 'Mary', middle_name: null, last_name: 'Smith', country_of_birth: null, citizenship_country: null, passport_number: null, passport_expires_on: null, applicant_status: 'included' as const, client_note: null, internal_note: null, client_updated_at: '2026-12-01T00:00:00Z', relation: 'spouse' as const, date_of_birth: null, client_id: null }]
const view = (requests: DocumentRequest[], isAdmin = false) =>
  render(<Eb3Documents caseId={CASE} principalName="John Smith" dependents={dependents} requests={requests} categories={categories} isAdmin={isAdmin} />)

// jsdom has no crypto.randomUUID; the upload helper needs one.
beforeAll(() => {
  if (!globalThis.crypto?.randomUUID) {
    Object.defineProperty(globalThis, 'crypto', { value: { randomUUID: () => '55555555-5555-4555-8555-555555555555' }, configurable: true })
  }
})
beforeEach(() => jest.clearAllMocks())

it('groups documents by person and says the client sees them', () => {
  view([
    request({}),
    request({ id: '66666666-6666-4666-8666-666666666666', dependent_id: DEP, title_en: 'Birth certificate', status: 'action_required', review_note: 'Blurry', internal_note: 'call her' }),
  ])
  const card = screen.getByRole('region', { name: 'Documents' })
  expect(card.textContent).toContain('The client will be able to see this.')
  const mary = screen.getByRole('heading', { name: 'Mary Smith' }).closest('div')!
  expect(within(mary).getByText('Birth certificate')).toBeTruthy()
  expect(mary.textContent).toContain('Action required')
  expect(mary.textContent).toContain('Note for the client: Blurry')
  expect(mary.textContent).toContain('Internal: call her')
  expect(within(screen.getByRole('heading', { name: 'John Smith' }).closest('div')!).getByText('Passport')).toBeTruthy()
})

it('shows a document whose person was removed under the principal instead of dropping it', () => {
  view([request({ dependent_id: '99999999-9999-4999-8999-999999999999', title_en: 'Orphan doc' })])
  expect(within(screen.getByRole('heading', { name: 'John Smith' }).closest('div')!).getByText('Orphan doc')).toBeTruthy()
})

it('generates the standard checklist and reports how many were added', async () => {
  ;(generateEb3Checklist as jest.Mock).mockResolvedValue({ ok: true, value: { added: 8 } })
  view([])
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Generate standard checklist' })))
  expect(generateEb3Checklist).toHaveBeenCalledWith(CASE)
  expect(await screen.findByText('Added 8 documents.')).toBeTruthy()
})

it('adds a document with only active categories offered', async () => {
  ;(addEb3Document as jest.Mock).mockResolvedValue({ ok: true, value: { id: 'x' } })
  view([])
  fireEvent.click(screen.getByRole('button', { name: 'Add document' }))
  const select = screen.getByLabelText('Category') as HTMLSelectElement
  expect(Array.from(select.options).map((o) => o.text)).toEqual(['Personal Identity'])
  fireEvent.change(screen.getByLabelText('Name (English)'), { target: { value: 'I-94' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
  expect(addEb3Document).toHaveBeenCalledWith(CASE, 'to_client', expect.any(FormData))
  const sent = (addEb3Document as jest.Mock).mock.calls[0][2] as FormData
  expect(sent.get('title_en')).toBe('I-94')
  expect(sent.get('category_id')).toBe(CAT)
})

it('sends the chosen status when adding a document', async () => {
  ;(addEb3Document as jest.Mock).mockResolvedValue({ ok: true, value: { id: 'x' } })
  view([])
  fireEvent.click(screen.getByRole('button', { name: 'Add document' }))
  const status = screen.getByLabelText('Status') as HTMLSelectElement
  expect(status.value).toBe('pending')
  fireEvent.change(screen.getByLabelText('Name (English)'), { target: { value: 'Passport' } })
  fireEvent.change(status, { target: { value: 'done' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
  const sent = (addEb3Document as jest.Mock).mock.calls.at(-1)[2] as FormData
  expect(sent.get('status')).toBe('done')
})

it('marks an existing document done and keeps its notes', async () => {
  ;(editEb3Document as jest.Mock).mockResolvedValue({ ok: true, value: null })
  ;(reviewEb3Document as jest.Mock).mockResolvedValue({ ok: true, value: null })
  view([request({ status: 'uploaded', review_note: 'ok', internal_note: 'seen' })])
  fireEvent.click(screen.getByRole('button', { name: 'Edit Passport' }))
  const status = screen.getByLabelText('Status') as HTMLSelectElement
  expect(status.value).toBe('keep')
  fireEvent.change(status, { target: { value: 'done' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
  const sent = (reviewEb3Document as jest.Mock).mock.calls.at(-1)[2] as FormData
  expect(sent.get('status')).toBe('approved')
  expect(sent.get('review_note')).toBe('ok')
  expect(sent.get('internal_note')).toBe('seen')
})

it('does not review when the status is left as it was', async () => {
  ;(editEb3Document as jest.Mock).mockResolvedValue({ ok: true, value: null })
  ;(reviewEb3Document as jest.Mock).mockClear()
  view([request({ status: 'required' })])
  fireEvent.click(screen.getByRole('button', { name: 'Edit Passport' }))
  expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('pending')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
  expect(editEb3Document).toHaveBeenCalled()
  expect(reviewEb3Document).not.toHaveBeenCalled()
})

it('reviews a document and shows a refusal from the server', async () => {
  ;(reviewEb3Document as jest.Mock).mockResolvedValue({ ok: false, error: 'Tell the client what to fix.' })
  view([request({ status: 'uploaded' })])
  fireEvent.click(screen.getByRole('button', { name: 'Review Passport' }))
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'action_required' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save review' })))
  expect(reviewEb3Document).toHaveBeenCalledWith(CASE, '44444444-4444-4444-8444-444444444444', expect.any(FormData))
  expect((await screen.findByRole('alert')).textContent).toBe('Tell the client what to fix.')
})

it('uploads a file for the client, then records it', async () => {
  ;(recordEb3DocumentFile as jest.Mock).mockResolvedValue({ ok: true, value: null })
  view([request({})])
  const input = screen.getByLabelText('Upload a file for Passport') as HTMLInputElement
  const file = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' })
  await act(async () => fireEvent.change(input, { target: { files: [file] } }))
  await waitFor(() => expect(recordEb3DocumentFile).toHaveBeenCalled())
  expect(upload).toHaveBeenCalled()
})

it('opens a stored version through a signed link', async () => {
  ;(openEb3DocumentFile as jest.Mock).mockResolvedValue({ ok: true, value: 'https://s/signed' })
  const open = jest.spyOn(window, 'open').mockImplementation(() => null)
  view([request({ status: 'uploaded', files: [{ id: 'f', storage_path: `eb3/${CASE}/r/f.pdf`, file_name: 'scan.pdf', mime_type: 'application/pdf', size_bytes: 2_500_000, uploaded_by_staff: false, comment: 'front page', created_at: '2026-12-06T00:00:00Z', uploader_name: 'John' }] })])
  expect(screen.getByText(/scan\.pdf · 2\.4 MB/)).toBeTruthy()
  expect(screen.getByText('“front page”')).toBeTruthy()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open scan.pdf' })))
  expect(openEb3DocumentFile).toHaveBeenCalledWith(CASE, `eb3/${CASE}/r/f.pdf`, false)
  expect(open).toHaveBeenCalledWith('https://s/signed', '_blank', 'noopener')
  open.mockRestore()
})

it('offers Delete on a document with files only to admins', () => {
  const withFile = request({ files: [{ id: 'f', storage_path: 'p', file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 1, uploaded_by_staff: true, comment: null, created_at: '2026-12-06T00:00:00Z', uploader_name: null }] })
  const { unmount } = view([withFile])
  expect(screen.queryByRole('button', { name: 'Delete Passport' })).toBeNull()
  unmount()
  view([withFile], true)
  expect(screen.getByRole('button', { name: 'Delete Passport' })).toBeTruthy()
  expect(removeEb3Document).not.toHaveBeenCalled()
})

it('shows the reminder button when a reminder panel is given', () => {
  render(
    <Eb3Documents
      caseId={CASE}
      principalName="An Tran"
      dependents={[]}
      requests={[]}
      categories={[]}
      isAdmin={false}
      reminder={{ outstanding: 0, problem: 'Nothing is outstanding.', reminders: [] }}
    />
  )
  const button = screen.getByRole('button', { name: 'Email client about documents' }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  expect(screen.getByText('Nothing is outstanding.')).toBeTruthy()
})
