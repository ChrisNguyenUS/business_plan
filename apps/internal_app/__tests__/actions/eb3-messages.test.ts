// apps/internal_app/__tests__/actions/eb3-messages.test.ts
import { getEb3Messages, getMessageInbox, sendStaffMessage } from '@/actions/eb3-messages'
import { createClient } from '@/lib/supabase/server'
import { notifyClientOfMessage } from '@/lib/eb3/message-notify'
import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { fakeSupabase, has, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/eb3/message-notify', () => ({ notifyClientOfMessage: jest.fn().mockResolvedValue(undefined) }))
jest.mock('next/server', () => ({ after: jest.fn((task: () => unknown) => { void task() }) }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))

const CASE = '11111111-1111-4111-8111-111111111111'
const MSG = '44444444-4444-4444-8444-444444444444'

function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}
const form = (body: string) => {
  const f = new FormData()
  f.set('body', body)
  return f
}

beforeEach(() => jest.clearAllMocks())

describe('sendStaffMessage', () => {
  it('refuses a bad case id or an empty body before touching the database', async () => {
    expect(await sendStaffMessage('nope', form('Hi'))).toEqual({ ok: false, error: 'Unknown case.' })
    expect(await sendStaffMessage(CASE, form('   '))).toEqual({ ok: false, error: 'Write a message first.' })
    expect(createClient).not.toHaveBeenCalled()
  })

  it('saves the trimmed message, then schedules the email with the saved time', async () => {
    const fake = useDb(() => ({ data: { id: MSG, created_at: '2026-12-06T12:00:00Z' } }))
    expect(await sendStaffMessage(CASE, form('  Hello  '))).toEqual({ ok: true, value: null })
    expect(fake.ops[0].payload).toEqual({ eb3_case_id: CASE, sender: 'staff', body: 'Hello' })
    expect(after).toHaveBeenCalledTimes(1)
    expect(notifyClientOfMessage).toHaveBeenCalledWith(
      expect.objectContaining({ db: fake.client, origin: expect.stringMatching(/^https?:\/\//) }),
      { id: MSG, caseId: CASE, createdAt: '2026-12-06T12:00:00Z' },
    )
    expect(revalidatePath).toHaveBeenCalledWith(`/eb3/${CASE}`)
    expect(revalidatePath).toHaveBeenCalledWith('/eb3/messages')
  })

  it('returns the save error and sends nothing', async () => {
    useDb(() => ({ error: { message: 'denied' } }))
    expect(await sendStaffMessage(CASE, form('Hello'))).toEqual({ ok: false, error: 'denied' })
    expect(after).not.toHaveBeenCalled()
  })
})

describe('getEb3Messages', () => {
  const row = (over: object) => ({ id: 'a', sender: 'client', body: 'Hi', created_at: '2026-12-06T10:00:00Z', client_read_at: null, staff_read_at: null, email_status: null, email_error: null, author: null, ...over })

  it('marks only unread client messages of the case read but returns them as they were', async () => {
    const fake = useDb((op) => (op.action === 'update' ? { data: [{ id: 'a' }] } : { data: [row({})] }))
    const list = await getEb3Messages(CASE)
    expect(list[0].staff_read_at).toBeNull()
    const update = fake.ops.find((o) => o.action === 'update')
    expect(update).toBeDefined()
    expect(has(update, 'eq', 'eb3_case_id', CASE)).toBe(true)
    expect(has(update, 'eq', 'sender', 'client')).toBe(true)
    expect(has(update, 'is', 'staff_read_at', null)).toBe(true)
  })

  it('does not write when nothing is unread, and returns [] for a bad id', async () => {
    const fake = useDb(() => ({ data: [row({ staff_read_at: '2026-12-06T11:00:00Z' })] }))
    await getEb3Messages(CASE)
    expect(fake.ops.some((o) => o.action === 'update')).toBe(false)
    expect(await getEb3Messages('nope')).toEqual([])
  })
})

describe('getMessageInbox', () => {
  it('reads the inbox', async () => {
    useDb(() => ({ data: [] }))
    expect(await getMessageInbox()).toEqual([])
  })
})
