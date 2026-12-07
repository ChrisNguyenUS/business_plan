// apps/internal_app/__tests__/lib/eb3/message-notify.test.ts
import { decideEmail, notifyClientOfMessage, type NotifyDeps } from '@/lib/eb3/message-notify'
import { fakeSupabase, has, type Op, type Reply } from '../deletion/fake-supabase'

const CASE = '11111111-1111-4111-8111-111111111111'
const MSG = { id: 'm2', kind: 'eb3' as const, threadId: CASE, createdAt: '2026-12-06T10:00:05.5+00:00' }
const CLIENT = { client: { email: 'lan@example.com', first_name: 'Lan', last_name: 'Tran' } }

function deps(reply: (op: Op) => Reply, send = jest.fn().mockResolvedValue({ ok: true, value: { id: 'r1' } })) {
  const fake = fakeSupabase(reply)
  const d: NotifyDeps = { db: fake.client, send, origin: 'https://mannaos.com' }
  return { d, ops: fake.ops, send }
}

const route = (unread: unknown[], caseRow: unknown = CLIENT) => (op: Op): Reply => {
  if (op.table === 'eb3_messages' && op.action === 'select') return { data: unread }
  if (op.table === 'eb3_cases') return { data: caseRow }
  return { data: [{ id: MSG.id }] }
}

describe('decideEmail', () => {
  it('emails about a job message with a link to that service', async () => {
    const JOB = '55555555-5555-4555-8555-555555555555'
    const reply = (op: Op): Reply => {
      if (op.table === 'eb3_messages' && op.action === 'select') return { data: [{ id: 'm2', created_at: MSG.createdAt }] }
      if (op.table === 'jobs') return { data: CLIENT }
      return { data: [{ id: 'm2' }] }
    }
    const { d, ops, send } = deps(reply)
    expect(await decideEmail(d, { id: 'm2', kind: 'job', threadId: JOB, createdAt: MSG.createdAt })).toEqual({ status: 'sent', error: null })
    expect(has(ops[0], 'eq', 'job_id', JOB)).toBe(true)
    expect(ops.some((o) => o.table === 'eb3_cases')).toBe(false)
    expect(has(ops.find((o) => o.table === 'jobs'), 'eq', 'id', JOB)).toBe(true)
    expect(send.mock.calls[0][0].text).toContain(`https://mannaos.com/vi/portal/services/${JOB}`)
    expect(send.mock.calls[0][0].text).toContain(`https://mannaos.com/en/portal/services/${JOB}`)
  })

  it('keeps the EB-3 email link on the messages page', async () => {
    const { d, send } = deps(route([{ id: 'm2', created_at: MSG.createdAt }]))
    await decideEmail(d, MSG)
    expect(send.mock.calls[0][0].text).toContain('https://mannaos.com/vi/portal/messages')
  })

  it('sends when this is the only unread Manna message', async () => {
    const { d, send } = deps(route([{ id: 'm2', created_at: MSG.createdAt }]))
    expect(await decideEmail(d, MSG)).toEqual({ status: 'sent', error: null })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0].to).toBe('lan@example.com')
  })

  it('skips when an EARLIER Manna message is still unread', async () => {
    const { d, send } = deps(route([{ id: 'm1', created_at: '2026-12-06T10:00:00+00:00' }, { id: 'm2', created_at: MSG.createdAt }]))
    expect(await decideEmail(d, MSG)).toEqual({ status: 'skipped', error: 'Client had unread messages' })
    expect(send).not.toHaveBeenCalled()
  })

  it('still sends for the first of two quick messages when the later one is already saved', async () => {
    const first = { id: 'm1', kind: 'eb3' as const, threadId: CASE, createdAt: '2026-12-06T10:00:00+00:00' }
    const { d, send } = deps(route([{ id: 'm1', created_at: first.createdAt }, { id: 'm2', created_at: MSG.createdAt }]))
    expect(await decideEmail(d, first)).toEqual({ status: 'sent', error: null })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('breaks a same-time tie by id so exactly one of the two sends', async () => {
    const at = '2026-12-06T10:00:00+00:00'
    const rows = [{ id: 'a', created_at: at }, { id: 'b', created_at: at }]
    expect((await decideEmail(deps(route(rows)).d, { id: 'a', kind: 'eb3' as const, threadId: CASE, createdAt: at })).status).toBe('sent')
    expect((await decideEmail(deps(route(rows)).d, { id: 'b', kind: 'eb3' as const, threadId: CASE, createdAt: at })).status).toBe('skipped')
  })

  it('skips with "No email on file" when the client has no usable email', async () => {
    for (const email of [null, '', '   ', 'not-an-email']) {
      const { d, send } = deps(route([], { client: { ...CLIENT.client, email } }))
      expect(await decideEmail(d, MSG)).toEqual({ status: 'skipped', error: 'No email on file' })
      expect(send).not.toHaveBeenCalled()
    }
  })

  it('reports a provider failure as failed', async () => {
    const { d } = deps(route([]), jest.fn().mockResolvedValue({ ok: false, error: 'Resend down' }))
    expect(await decideEmail(d, MSG)).toEqual({ status: 'failed', error: 'Resend down' })
  })

  it('reports a read failure as failed', async () => {
    const { d } = deps(() => ({ error: { message: 'db down' } }))
    expect(await decideEmail(d, MSG)).toEqual({ status: 'failed', error: 'db down' })
  })
})

describe('notifyClientOfMessage', () => {
  it('saves the outcome on the message', async () => {
    const { d, ops } = deps(route([]))
    await notifyClientOfMessage(d, MSG)
    const update = ops.find((o) => o.action === 'update')
    expect(update?.payload).toEqual({ email_status: 'sent', email_error: null })
  })

  it('never throws, even when the mailer throws', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    const { d, ops } = deps(route([]), jest.fn().mockRejectedValue(new Error('boom')))
    await expect(notifyClientOfMessage(d, MSG)).resolves.toBeUndefined()
    expect(ops.find((o) => o.action === 'update')?.payload).toEqual({ email_status: 'failed', email_error: 'boom' })
  })
})
