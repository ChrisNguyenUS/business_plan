import { getReminderDraft, getReminderPanel, sendReminder } from '@/actions/document-reminders'
import * as rdb from '@/lib/documents/reminder-db'
import { sendWithResend } from '@/lib/jobs/mailer'
import { revalidatePath } from 'next/cache'

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn(async () => ({ db: true })) }))
jest.mock('@/lib/jobs/mailer', () => ({ sendWithResend: jest.fn() }))
jest.mock('@/lib/portal/links', () => ({ websiteOrigin: () => 'https://mannaos.com' }))
jest.mock('@/lib/documents/reminder-db', () => ({
  UNKNOWN_TARGET: 'Unknown case or service.',
  buildReminderDraft: jest.fn(async () => ({ ok: true, value: { to: 'a@b.co', subject: 's', body: 'b' } })),
  sendDocumentReminder: jest.fn(async () => ({ ok: true, value: { to: 'a@b.co' } })),
  loadReminderPanel: jest.fn(async () => ({ outstanding: 1, problem: null, reminders: [] })),
}))

const CASE = '11111111-1111-4111-8111-111111111111'
const JOB = '22222222-2222-4222-8222-222222222222'
const UNKNOWN = { ok: false, error: 'Unknown case or service.' }
beforeEach(() => jest.clearAllMocks())

it('rejects an unknown kind, a bad id or a bad language before touching the database', async () => {
  expect(await getReminderDraft('client', CASE, 'vi')).toEqual(UNKNOWN)
  expect(await getReminderDraft('eb3', 'nope', 'vi')).toEqual(UNKNOWN)
  expect(await getReminderDraft('eb3', CASE, 'fr')).toEqual({ ok: false, error: 'Choose Vietnamese or English.' })
  expect(await sendReminder('jobs', JOB, { language: 'vi', subject: 's', body: 'b' })).toEqual(UNKNOWN)
  expect(await getReminderPanel('eb3', 'nope')).toBeNull()
  expect(rdb.buildReminderDraft).not.toHaveBeenCalled()
  expect(rdb.sendDocumentReminder).not.toHaveBeenCalled()
})

it('drafts and loads the panel with the signed-in client', async () => {
  expect(await getReminderDraft('eb3', CASE, 'en')).toEqual({ ok: true, value: { to: 'a@b.co', subject: 's', body: 'b' } })
  expect(rdb.buildReminderDraft).toHaveBeenCalledWith({ db: true }, 'eb3', CASE, 'en')
  expect(await getReminderPanel('job', JOB)).toEqual({ outstanding: 1, problem: null, reminders: [] })
  expect(rdb.loadReminderPanel).toHaveBeenCalledWith({ db: true }, 'job', JOB)
})

it('sends through Resend with the website origin and refreshes the page, even after a failed send', async () => {
  const input = { language: 'vi', subject: 's', body: 'b' }
  expect(await sendReminder('job', JOB, input)).toEqual({ ok: true, value: { to: 'a@b.co' } })
  expect(rdb.sendDocumentReminder).toHaveBeenCalledWith({ db: true }, sendWithResend, 'job', JOB, input, 'https://mannaos.com')
  expect(revalidatePath).toHaveBeenCalledWith(`/jobs/${JOB}`)
  ;(rdb.sendDocumentReminder as jest.Mock).mockResolvedValueOnce({ ok: false, error: 'down' })
  expect(await sendReminder('eb3', CASE, input)).toEqual({ ok: false, error: 'down' })
  expect(revalidatePath).toHaveBeenCalledWith(`/eb3/${CASE}`)
})

it('turns a database error into a message (draft, send) or no panel', async () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
  ;(rdb.buildReminderDraft as jest.Mock).mockRejectedValueOnce(new Error('boom'))
  expect(await getReminderDraft('eb3', CASE, 'vi')).toEqual({ ok: false, error: 'Could not prepare the email. Try again.' })
  ;(rdb.sendDocumentReminder as jest.Mock).mockRejectedValueOnce(new Error('boom'))
  expect(await sendReminder('eb3', CASE, { language: 'vi', subject: 's', body: 'b' })).toEqual({ ok: false, error: 'Could not send the email. Try again.' })
  ;(rdb.loadReminderPanel as jest.Mock).mockRejectedValueOnce(new Error('boom'))
  expect(await getReminderPanel('eb3', CASE)).toBeNull()
  spy.mockRestore()
})
