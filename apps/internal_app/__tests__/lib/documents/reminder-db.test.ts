// apps/internal_app/__tests__/lib/documents/reminder-db.test.ts
import { fakeSupabase, has, type Op, type Reply } from '../deletion/fake-supabase'
import {
  buildReminderDraft,
  listReminders,
  loadReminderPanel,
  loadReminderTarget,
  sendDocumentReminder,
} from '@/lib/documents/reminder-db'

const CASE = '11111111-1111-4111-8111-111111111111'
const JOB = '22222222-2222-4222-8222-222222222222'
const client = { email: ' an@example.com ', first_name: 'An', last_name: 'Tran' }
const docRow = (over: Record<string, unknown>) => ({
  id: 'r', direction: 'to_client', source: 'staff', title_en: 'Passport', title_vi: null, instructions: null, due_on: null,
  status: 'required', review_note: null, internal_note: 'SECRET', created_at: '2026-12-01T00:00:00Z', files: [],
  eb3_case_id: CASE, dependent_id: null, category_id: 'c', template_key: null, required: true, requested_on: '2026-12-01', job_id: JOB,
  ...over,
})

function db(tables: Record<string, Reply>) {
  return fakeSupabase((op: Op) => tables[`${op.table}:${op.action}`] ?? {})
}

describe('loadReminderTarget', () => {
  it('reads an EB-3 case: client, dependents and what is still owed', async () => {
    const { client: d, ops } = db({
      'eb3_cases:select': { data: { id: CASE, client, dependents: [{ id: 'd1', full_name: 'Lan Nguyen' }] } },
      'eb3_document_requests:select': {
        data: [docRow({ title_en: 'Birth certificate', dependent_id: 'd1' }), docRow({ title_en: 'Done', status: 'approved' })],
      },
    })
    const t = await loadReminderTarget(d, 'eb3', CASE)
    expect(t).toEqual({
      email: ' an@example.com ',
      clientName: 'An Tran',
      serviceEn: null,
      serviceVi: null,
      items: [{ titleEn: 'Birth certificate', titleVi: null, person: 'Lan Nguyen', dueOn: null, fix: null }],
    })
    expect(has(ops[0], 'eq', 'id', CASE)).toBe(true)
  })

  it('reads a job: description, Vietnamese template title and its owed documents', async () => {
    const { client: d } = db({
      'jobs:select': { data: { id: JOB, description: 'Texas LLC', client, template: { title_vi: 'LLC Texas' } } },
      'job_document_requests:select': { data: [docRow({ title_en: 'EIN letter', direction: 'from_manna' }), docRow({ title_en: 'ID' })] },
    })
    const t = await loadReminderTarget(d, 'job', JOB)
    expect(t?.serviceEn).toBe('Texas LLC')
    expect(t?.serviceVi).toBe('LLC Texas')
    expect(t?.items.map((i) => i.titleEn)).toEqual(['ID'])
  })

  it('returns null for a case or job the caller cannot see', async () => {
    expect(await loadReminderTarget(db({}).client, 'eb3', CASE)).toBeNull()
    expect(await loadReminderTarget(db({}).client, 'job', JOB)).toBeNull()
  })
})

describe('listReminders', () => {
  it('lists the newest 20 of one thread with the author name', async () => {
    const { client: d, ops } = db({
      'document_reminders:select': {
        data: [{ id: 'm1', created_at: '2026-12-07T10:00:00Z', to_email: 'an@example.com', language: 'vi', subject: 's', body: 'b', status: 'sent', error: null, author: { full_name: 'Chris' } }],
      },
    })
    expect(await listReminders(d, 'job', JOB)).toEqual([
      { id: 'm1', created_at: '2026-12-07T10:00:00Z', author_name: 'Chris', to_email: 'an@example.com', language: 'vi', subject: 's', body: 'b', status: 'sent', error: null },
    ])
    expect(has(ops[0], 'eq', 'job_id', JOB)).toBe(true)
    expect(has(ops[0], 'order', 'created_at', { ascending: false })).toBe(true)
    expect(has(ops[0], 'limit', 20)).toBe(true)
  })
})

describe('buildReminderDraft', () => {
  it('drafts from the database, addressed to the trimmed client email', async () => {
    const { client: d } = db({
      'eb3_cases:select': { data: { id: CASE, client, dependents: [] } },
      'eb3_document_requests:select': { data: [docRow({ title_en: 'Passport', title_vi: 'Hộ chiếu' })] },
    })
    const r = await buildReminderDraft(d, 'eb3', CASE, 'vi')
    expect(r.ok && r.value.to).toBe('an@example.com')
    expect(r.ok && r.value.subject).toBe('[Manna] Giấy tờ cần nộp — hồ sơ EB-3')
    expect(r.ok && r.value.body).toContain('- Hộ chiếu')
    expect(r.ok && r.value.body).not.toContain('SECRET')
  })

  it('refuses when nothing is owed, when the email is missing or invalid, and for an unknown case', async () => {
    const nothing = db({ 'eb3_cases:select': { data: { id: CASE, client, dependents: [] } }, 'eb3_document_requests:select': { data: [] } })
    expect(await buildReminderDraft(nothing.client, 'eb3', CASE, 'en')).toEqual({ ok: false, error: 'Nothing is outstanding.' })
    const owed = { 'eb3_document_requests:select': { data: [docRow({})] } }
    const noEmail = db({ 'eb3_cases:select': { data: { id: CASE, client: { ...client, email: null }, dependents: [] } }, ...owed })
    expect(await buildReminderDraft(noEmail.client, 'eb3', CASE, 'en')).toEqual({ ok: false, error: 'This client has no email address on file.' })
    const bad = db({ 'eb3_cases:select': { data: { id: CASE, client: { ...client, email: 'an@' }, dependents: [] } }, ...owed })
    expect(await buildReminderDraft(bad.client, 'eb3', CASE, 'en')).toEqual({ ok: false, error: 'The client email address looks invalid.' })
    expect(await buildReminderDraft(db({}).client, 'eb3', CASE, 'en')).toEqual({ ok: false, error: 'Unknown case or service.' })
  })
})

describe('sendDocumentReminder', () => {
  const jobDb = (insertReply: Reply = {}) =>
    db({
      'jobs:select': { data: { id: JOB, description: 'Texas LLC', client, template: null } },
      'job_document_requests:select': { data: [docRow({})] },
      'document_reminders:insert': insertReply,
    })
  const input = { language: 'en', subject: ' Docs ', body: ' Hello <b>An</b> ' }

  it('sends to the address in the database, not the browser, and logs it', async () => {
    const { client: d, ops } = jobDb()
    const send = jest.fn(async () => ({ ok: true as const, value: { id: 'e1' } }))
    const r = await sendDocumentReminder(d, send, 'job', JOB, { ...input, to: 'attacker@evil.test' }, 'https://mannaos.com')
    expect(r).toEqual({ ok: true, value: { to: 'an@example.com' } })
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'an@example.com', subject: 'Docs', text: `Hello <b>An</b>\n\nOpen the portal: https://mannaos.com/en/portal/services/${JOB}` })
    )
    const log = ops.find((o) => o.table === 'document_reminders')
    expect(log?.action).toBe('insert')
    expect(log?.payload).toEqual({
      job_id: JOB, to_email: 'an@example.com', language: 'en', subject: 'Docs', body: 'Hello <b>An</b>', status: 'sent', error: null,
    })
  })

  it('refuses a client email longer than 320 characters without sending', async () => {
    const long = `${'a'.repeat(315)}@x.com`
    expect(long).toHaveLength(321)
    const mk = () =>
      db({
        'jobs:select': { data: { id: JOB, description: 'Texas LLC', client: { ...client, email: long }, template: null } },
        'job_document_requests:select': { data: [docRow({})] },
      }).client
    expect(await buildReminderDraft(mk(), 'job', JOB, 'en')).toEqual({ ok: false, error: 'The client email address looks invalid.' })
    const send = jest.fn(async () => ({ ok: true as const, value: { id: 'e1' } }))
    const r = await sendDocumentReminder(mk(), send, 'job', JOB, input, 'https://mannaos.com')
    expect(r).toEqual({ ok: false, error: 'The client email address looks invalid.' })
    expect(send).not.toHaveBeenCalled()
  })

  it('logs a failed send with a trimmed error', async () => {
    const { client: d, ops } = jobDb()
    const send = jest.fn(async () => ({ ok: false as const, error: 'x'.repeat(900) }))
    const r = await sendDocumentReminder(d, send, 'job', JOB, input, 'https://mannaos.com')
    expect(r).toEqual({ ok: false, error: `The email could not be sent: ${'x'.repeat(900)}` })
    const payload = ops.find((o) => o.table === 'document_reminders')?.payload as { status: string; error: string }
    expect(payload.status).toBe('failed')
    expect(payload.error).toHaveLength(500)
  })

  it('reports success even when only the log write fails', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    const { client: d } = jobDb({ error: { message: 'denied' } })
    const send = jest.fn(async () => ({ ok: true as const, value: { id: 'e1' } }))
    expect(await sendDocumentReminder(d, send, 'job', JOB, input, 'https://mannaos.com')).toEqual({ ok: true, value: { to: 'an@example.com' } })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('refuses an unknown or hidden case without sending', async () => {
    const send = jest.fn()
    const { client: d, ops } = db({})
    expect(await sendDocumentReminder(d, send, 'job', JOB, input, 'https://mannaos.com')).toEqual({ ok: false, error: 'Unknown case or service.' })
    expect(send).not.toHaveBeenCalled()
    expect(ops.some((o) => o.table === 'document_reminders')).toBe(false)
  })

  it('refuses bad input and a client without a valid email before sending', async () => {
    const send = jest.fn()
    expect(await sendDocumentReminder(jobDb().client, send, 'job', JOB, { ...input, body: '  ' }, 'https://x')).toEqual({
      ok: false, error: 'Write the email (up to 10,000 characters).',
    })
    const noEmail = db({ 'jobs:select': { data: { id: JOB, description: 'd', client: { ...client, email: '' }, template: null } }, 'job_document_requests:select': { data: [] } })
    expect(await sendDocumentReminder(noEmail.client, send, 'job', JOB, input, 'https://x')).toEqual({ ok: false, error: 'This client has no email address on file.' })
    expect(send).not.toHaveBeenCalled()
  })
})

describe('loadReminderPanel', () => {
  it('counts what is owed, says why sending is blocked, and lists the history', async () => {
    const { client: d } = db({
      'eb3_cases:select': { data: { id: CASE, client: { ...client, email: null }, dependents: [] } },
      'eb3_document_requests:select': { data: [docRow({}), docRow({ status: 'action_required' })] },
      'document_reminders:select': { data: [] },
    })
    expect(await loadReminderPanel(d, 'eb3', CASE)).toEqual({ outstanding: 2, problem: 'This client has no email address on file.', reminders: [] })
  })

  it('puts "nothing outstanding" first and returns null for an unknown case', async () => {
    const { client: d } = db({
      'eb3_cases:select': { data: { id: CASE, client: { ...client, email: null }, dependents: [] } },
      'eb3_document_requests:select': { data: [] },
      'document_reminders:select': { data: [] },
    })
    expect((await loadReminderPanel(d, 'eb3', CASE))?.problem).toBe('Nothing is outstanding.')
    expect(await loadReminderPanel(db({ 'document_reminders:select': { data: [] } }).client, 'eb3', CASE)).toBeNull()
  })
})
