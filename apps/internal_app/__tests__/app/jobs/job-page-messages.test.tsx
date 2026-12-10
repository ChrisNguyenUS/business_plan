import { render, screen } from '@testing-library/react'
import JobDetailPage from '@/app/(app)/jobs/[id]/page'
import { getJob } from '@/actions/jobs'
import { getJobMessages } from '@/actions/eb3-messages'
import { getJobDocuments } from '@/actions/job-documents'

jest.mock('next/link', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }))
jest.mock('@/components/layout/PageHeader', () => ({ PageHeader: () => null }))
jest.mock('@/i18n/server', () => {
  const { dictionaryFor } = jest.requireActual('@/i18n/dictionaries')
  return { getT: async () => dictionaryFor('en'), getLang: async () => 'en' }
})
jest.mock('@/actions/jobs', () => ({ getJob: jest.fn(), getJobNotifications: jest.fn(async () => []) }))
jest.mock('@/actions/views', () => ({ getIsFavorite: jest.fn(async () => false) }))
jest.mock('@/actions/eb3-messages', () => ({ getJobMessages: jest.fn(async () => []) }))
jest.mock('@/actions/document-reminders', () => ({ getReminderPanel: jest.fn(async () => null) }))
jest.mock('@/actions/job-documents', () => ({ getJobDocuments: jest.fn(async () => []) }))
jest.mock('@/components/jobs/JobDocuments', () => ({
  JobDocuments: (p: { jobId: string; requests: unknown[] }) => <p>documents {p.jobId} {p.requests.length}</p>,
}))
jest.mock('@/components/eb3/Eb3Messages', () => ({
  Eb3Messages: (p: { threadId: string; kind: string; clientName: string }) => <p>messages {p.kind} {p.threadId} {p.clientName}</p>,
}))
jest.mock('@/components/views/FavoriteButton', () => ({ FavoriteButton: () => null }))
jest.mock('@/components/jobs/JobEmailHistory', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/jobs/JobStepList', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/jobs/JobProgressBar', () => ({ __esModule: true, default: () => null }))
jest.mock('next/navigation', () => ({ notFound: jest.fn(() => { throw new Error('NEXT_NOT_FOUND') }) }))

const JOB = '55555555-5555-4555-8555-555555555555'
const job = { id: JOB, description: 'LLC for Minh', status: 'in_progress', fee: 0, deadline: null, notes: null, client: { id: 'c1', first_name: 'Minh', last_name: 'Pham', email: 'm@x.com' }, steps: [] }

describe('job page messages', () => {
  it('shows the job conversation for staff', async () => {
    ;(getJob as jest.Mock).mockResolvedValue(job)
    render(await JobDetailPage({ params: Promise.resolve({ id: JOB }) }))
    expect(screen.getByText(`messages job ${JOB} Pham, Minh`)).toBeTruthy()
    expect(getJobMessages).toHaveBeenCalledWith(JOB)
  })

  it('says so when the messages cannot be loaded', async () => {
    ;(getJob as jest.Mock).mockResolvedValue(job)
    ;(getJobMessages as jest.Mock).mockRejectedValueOnce(new Error('db down'))
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    render(await JobDetailPage({ params: Promise.resolve({ id: JOB }) }))
    expect(screen.getByRole('alert').textContent).toContain('Could not load messages')
    spy.mockRestore()
  })

  it('shows the documents card, and says so when documents cannot be loaded', async () => {
    ;(getJob as jest.Mock).mockResolvedValue(job)
    render(await JobDetailPage({ params: Promise.resolve({ id: JOB }) }))
    expect(screen.getByText(`documents ${JOB} 0`)).toBeTruthy()
    expect(getJobDocuments).toHaveBeenCalledWith(JOB)
    ;(getJobDocuments as jest.Mock).mockRejectedValueOnce(new Error('db down'))
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    render(await JobDetailPage({ params: Promise.resolve({ id: JOB }) }))
    expect(screen.getByText('Could not load documents. Reload the page.')).toBeTruthy()
    spy.mockRestore()
  })
})
