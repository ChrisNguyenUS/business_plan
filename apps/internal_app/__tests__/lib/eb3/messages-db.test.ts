// apps/internal_app/__tests__/lib/eb3/messages-db.test.ts
import {
  checkBody, countUnreadClientMessages, insertStaffMessage, listInbox, listMessages, markClientMessagesRead, setEmailStatus, threadColumn,
} from '@/lib/eb3/messages-db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

const CASE = '11111111-1111-4111-8111-111111111111'
const CASE2 = '33333333-3333-4333-8333-333333333333'
const MSG = '44444444-4444-4444-8444-444444444444'

describe('checkBody', () => {
  it('trims and accepts 1 to 4000 characters', () => {
    expect(checkBody('  Hello  ')).toEqual({ ok: true, value: 'Hello' })
    expect(checkBody('x'.repeat(4000))).toEqual({ ok: true, value: 'x'.repeat(4000) })
  })

  it('counts characters the way Postgres does (emoji are one)', () => {
    expect(checkBody('😀'.repeat(4000)).ok).toBe(true)
    expect(checkBody('😀'.repeat(4001))).toEqual({ ok: false, error: 'The message is too long (at most 4000 characters).' })
  })

  it('refuses empty, whitespace-only, too long and non-text input with a readable message', () => {
    for (const bad of ['', '   \n\t ', null, 42]) expect(checkBody(bad)).toEqual({ ok: false, error: 'Write a message first.' })
    expect(checkBody('x'.repeat(4001))).toEqual({ ok: false, error: 'The message is too long (at most 4000 characters).' })
  })
})

describe('job threads', () => {
  it('maps the thread kind to its column', () => {
    expect(threadColumn('eb3')).toBe('eb3_case_id')
    expect(threadColumn('job')).toBe('job_id')
  })

  it('inserts a staff message into a job thread', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: { id: MSG, created_at: '2026-12-07T10:00:00Z' } }))
    expect(await insertStaffMessage(client, CASE2, 'Hello', 'job')).toEqual({ ok: true, value: { id: MSG, created_at: '2026-12-07T10:00:00Z' } })
    expect(ops[0].table).toBe('eb3_messages')
    expect(ops[0].payload).toEqual({ job_id: CASE2, sender: 'staff', body: 'Hello' })
  })

  it('marks a job thread read by job_id', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: 'x' }] }))
    expect(await markClientMessagesRead(client, CASE2, 'job')).toEqual({ ok: true, value: 1 })
    expect(has(ops[0], 'eq', 'job_id', CASE2)).toBe(true)
  })
})

describe('listMessages', () => {
  it('reads the newest 200, returns them oldest first with the staff first name', async () => {
    const rows = [
      { id: 'b', sender: 'staff', body: 'Reply', created_at: '2026-12-06T11:00:00Z', client_read_at: null, staff_read_at: null, email_status: 'sent', email_error: null, author: { first_name: 'Chris', full_name: 'Chris Nguyen' } },
      { id: 'a', sender: 'client', body: 'Hi', created_at: '2026-12-06T10:00:00Z', client_read_at: null, staff_read_at: null, email_status: null, email_error: null, author: { first_name: 'Lan', full_name: 'Lan Tran' } },
    ]
    const { client, ops } = fakeSupabase(() => ({ data: rows }))
    const list = await listMessages(client, CASE)
    expect(list.map((m) => m.id)).toEqual(['a', 'b'])
    expect(list[1].author_name).toBe('Chris')
    expect(list[0].author_name).toBeNull()
    expect(list[1]).not.toHaveProperty('author')
    expect(ops[0].table).toBe('eb3_messages')
    expect(has(ops[0], 'eq', 'eb3_case_id', CASE)).toBe(true)
    expect(has(ops[0], 'order', 'created_at', { ascending: false })).toBe(true)
    expect(has(ops[0], 'limit', 200)).toBe(true)
  })

  it('reads a job thread by job_id', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [] }))
    await listMessages(client, CASE2, 'job')
    expect(has(ops[0], 'eq', 'job_id', CASE2)).toBe(true)
  })

  it('falls back to the first word of the full name, then to Manna', async () => {
    const base = { sender: 'staff', body: 'x', created_at: '2026-12-06T10:00:00Z', client_read_at: null, staff_read_at: null, email_status: null, email_error: null }
    const { client } = fakeSupabase(() => ({ data: [
      { ...base, id: '1', author: { first_name: ' ', full_name: 'Minh Le' } },
      { ...base, id: '2', author: null },
    ] }))
    expect((await listMessages(client, CASE)).map((m) => m.author_name)).toEqual(['Manna', 'Minh'])
  })

  it('throws when the read fails', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'boom' } }))
    await expect(listMessages(client, CASE)).rejects.toEqual({ message: 'boom' })
  })
})

describe('insertStaffMessage', () => {
  it('inserts as staff and returns id and time', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: { id: MSG, created_at: '2026-12-06T12:00:00Z' } }))
    expect(await insertStaffMessage(client, CASE, 'Hello')).toEqual({ ok: true, value: { id: MSG, created_at: '2026-12-06T12:00:00Z' } })
    expect(ops[0].action).toBe('insert')
    expect(ops[0].payload).toEqual({ eb3_case_id: CASE, sender: 'staff', body: 'Hello' })
  })

  it('returns the database error', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'denied' } }))
    expect(await insertStaffMessage(client, CASE, 'Hello')).toEqual({ ok: false, error: 'denied' })
  })
})

describe('markClientMessagesRead', () => {
  it('stamps only unread client messages of the case and returns the count', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: '1' }, { id: '2' }] }))
    expect(await markClientMessagesRead(client, CASE)).toEqual({ ok: true, value: 2 })
    expect(ops[0].action).toBe('update')
    expect(Object.keys(ops[0].payload as object)).toEqual(['staff_read_at'])
    expect(has(ops[0], 'eq', 'eb3_case_id', CASE)).toBe(true)
    expect(has(ops[0], 'eq', 'sender', 'client')).toBe(true)
    expect(has(ops[0], 'is', 'staff_read_at', null)).toBe(true)
  })
})

describe('setEmailStatus', () => {
  it('saves the status and cuts the error to 500 characters', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: MSG }] }))
    expect(await setEmailStatus(client, MSG, 'failed', 'e'.repeat(600))).toEqual({ ok: true, value: null })
    expect(ops[0].payload).toEqual({ email_status: 'failed', email_error: 'e'.repeat(500) })
    expect(has(ops[0], 'eq', 'id', MSG)).toBe(true)
  })

  it('does not cut an emoji in half at 500 characters', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: MSG }] }))
    await setEmailStatus(client, MSG, 'failed', '😀'.repeat(600))
    expect(ops[0].payload).toEqual({ email_status: 'failed', email_error: '😀'.repeat(500) })
  })

  it('reports a missing row', async () => {
    const { client } = fakeSupabase(() => ({ data: [] }))
    expect(await setEmailStatus(client, MSG, 'sent', null)).toEqual({ ok: false, error: 'Message not found.' })
  })
})

describe('listInbox', () => {
  const JOB = '55555555-5555-4555-8555-555555555555'
  const lan = { case: { client: { first_name: 'Lan', last_name: 'Tran' } }, job: null }

  it('groups unread client messages by thread, newest first, with a label, a link and a one-line preview', async () => {
    const rows = [
      { eb3_case_id: null, job_id: JOB, body: 'About my LLC', created_at: '2026-12-06T13:00:00Z', case: null,
        job: { service_type: 'business', description: '', template: { title_en: 'Texas LLC formation' }, client: { first_name: 'Minh', last_name: 'Pham' } } },
      { eb3_case_id: CASE2, job_id: null, body: 'Newest\nsecond line', created_at: '2026-12-06T12:00:00Z', case: { client: { first_name: 'Bao', last_name: 'Le' } }, job: null },
      { eb3_case_id: CASE, job_id: null, body: 'Later', created_at: '2026-12-06T11:00:00Z', ...lan },
      { eb3_case_id: CASE, job_id: null, body: 'Earlier', created_at: '2026-12-06T10:00:00Z', ...lan },
    ]
    const { client, ops } = fakeSupabase(() => ({ data: rows }))
    expect(await listInbox(client)).toEqual([
      { key: `job:${JOB}`, kind: 'job', href: `/jobs/${JOB}`, label: 'Texas LLC formation', clientName: 'Pham, Minh', unread: 1, lastAt: '2026-12-06T13:00:00Z', preview: 'About my LLC' },
      { key: `eb3:${CASE2}`, kind: 'eb3', href: `/eb3/${CASE2}`, label: 'EB-3', clientName: 'Le, Bao', unread: 1, lastAt: '2026-12-06T12:00:00Z', preview: 'Newest' },
      { key: `eb3:${CASE}`, kind: 'eb3', href: `/eb3/${CASE}`, label: 'EB-3', clientName: 'Tran, Lan', unread: 2, lastAt: '2026-12-06T11:00:00Z', preview: 'Later' },
    ])
    expect(has(ops[0], 'eq', 'sender', 'client')).toBe(true)
    expect(has(ops[0], 'is', 'staff_read_at', null)).toBe(true)
  })

  it('labels a job without a template by its description, then its service type', async () => {
    const base = { eb3_case_id: null, job_id: JOB, body: 'Hi', created_at: '2026-12-06T10:00:00Z', case: null }
    const withDesc = fakeSupabase(() => ({ data: [{ ...base, job: { service_type: 'tax', description: '2025 return', template: null, client: null } }] }))
    expect((await listInbox(withDesc.client))[0].label).toBe('2025 return')
    const bare = fakeSupabase(() => ({ data: [{ ...base, job: { service_type: 'tax', description: '', template: null, client: null } }] }))
    const [row] = await listInbox(bare.client)
    expect(row.label).toBe('Tax')
    expect(row.clientName).toBe('Unknown client')
  })

  it('skips a job message whose job RLS hides from the caller', async () => {
    const { client } = fakeSupabase(() => ({ data: [
      { eb3_case_id: null, job_id: JOB, body: 'Hidden', created_at: '2026-12-06T10:00:00Z', case: null, job: null },
    ] }))
    expect(await listInbox(client)).toEqual([])
  })

  it('cuts a long preview, survives a missing client and skips a row with no thread', async () => {
    const { client } = fakeSupabase(() => ({ data: [
      { eb3_case_id: CASE, job_id: null, body: 'x'.repeat(300), created_at: '2026-12-06T10:00:00Z', case: null, job: null },
      { eb3_case_id: null, job_id: null, body: 'orphan', created_at: '2026-12-06T09:00:00Z', case: null, job: null },
    ] }))
    const rows = await listInbox(client)
    expect(rows).toHaveLength(1)
    expect(rows[0].clientName).toBe('Unknown client')
    expect(rows[0].preview).toHaveLength(121)
    expect(rows[0].preview.endsWith('…')).toBe(true)
  })
})

describe('countUnreadClientMessages', () => {
  it('sums EB-3 rows and only the job rows the caller can read, with head counts', async () => {
    const { client, ops } = fakeSupabase((op) => ({ count: op.calls.some((c) => c[0] === 'not' && c[1] === 'job_id') ? 3 : 7 }))
    expect(await countUnreadClientMessages(client)).toBe(10)
    expect(ops).toHaveLength(2)
    expect(has(ops[0], 'select', 'id', { count: 'exact', head: true })).toBe(true)
    expect(has(ops[0], 'not', 'eb3_case_id', 'is', null)).toBe(true)
    expect(has(ops[1], 'select', 'id, job:jobs!eb3_messages_job_id_fkey!inner(id)', { count: 'exact', head: true })).toBe(true)
    expect(has(ops[1], 'not', 'job_id', 'is', null)).toBe(true)
    for (const op of ops) {
      expect(has(op, 'eq', 'sender', 'client')).toBe(true)
      expect(has(op, 'is', 'staff_read_at', null)).toBe(true)
    }
  })

  it('throws on either error so the layout can fall back to 0', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'boom' } }))
    await expect(countUnreadClientMessages(client)).rejects.toEqual({ message: 'boom' })
    const second = fakeSupabase((op) => (op.calls.some((c) => c[0] === 'not' && c[1] === 'job_id') ? { error: { message: 'jobs boom' } } : { count: 1 }))
    await expect(countUnreadClientMessages(second.client)).rejects.toEqual({ message: 'jobs boom' })
  })
})
