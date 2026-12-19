import { assertEquals } from '@std/assert'
import { PermanentError, TransientError, type CbxConversation, type CbxMessage, type ChatbotxClient } from './chatbotx.ts'
import { InvalidInputError, nextState, runSync, type Ingest } from './sync.ts'

const now = new Date('2026-12-18T12:00:00Z')
const conv = (id: string): CbxConversation => ({
  id, contactId: 'c' + id, updatedAt: '2026-12-18T11:00:00Z', kind: 'direct', contact: null,
  contactInboxes: [{ channel: 'messenger', inbox: { name: 'Page' } }],
})
const m = (id: string, createdAt = '2026-12-18T11:00:00Z'): CbxMessage => ({
  id, createdAt, text: 'hi', contentType: 'text', messageType: 'incoming', senderType: 'contact',
  senderId: null, deletedAt: null, type: 'message',
})
const contact = { id: 'x', fullName: 'A', firstName: null, lastName: null, phoneNumber: null, email: null }

function fakeClient(over: Partial<ChatbotxClient> = {}, convs: Record<string, CbxConversation[]> = {}): ChatbotxClient & { windows: string[] } {
  const windows: string[] = []
  return {
    windows,
    listConversations: ({ from }) => {
      windows.push(from)
      return Promise.resolve({ data: convs[windows.length - 1 + ''] ?? [], nextCursor: null })
    },
    listMessages: () => Promise.resolve({ data: [m('m1')], nextCursor: null }),
    getContact: () => Promise.resolve(contact),
    ...over,
  }
}
const okIngest: Ingest = () => Promise.resolve({ inserted: 1, created_prospect: true })

Deno.test('first run: backfill only, sets last_synced_at, backfill_before moves back', async () => {
  const state = { last_synced_at: null, backfill_before: null, backfill_done: false }
  const client = fakeClient({}, { '0': [conv('1'), conv('2')] })
  const r = await runSync({ client, ingest: okIngest, state, now, budgetMs: 1e6 })
  assertEquals([r.conversations, r.inserted, r.created_prospects, r.partial, r.backfillDone], [2, 2, 2, false, false])
  assertEquals(client.windows.length, 1)
  const s = nextState(state, r, now)
  assertEquals(s.last_synced_at, now.toISOString())
  assertEquals(s.backfill_done, false)
  assertEquals(s.backfill_before, new Date(now.getTime() - 92 * 86400_000).toISOString())
})

Deno.test('empty backfill window marks backfill done', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: '2026-06-01T00:00:00Z', backfill_done: false }
  const r = await runSync({ client: fakeClient(), ingest: okIngest, state, now, budgetMs: 1e6 })
  assertEquals(r.backfillDone, true)
})

Deno.test('backfill done: incremental only', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  const client = fakeClient({}, { '0': [conv('1')] })
  const r = await runSync({ client, ingest: okIngest, state, now, budgetMs: 1e6 })
  assertEquals(client.windows.length, 1)
  assertEquals(nextState(state, r, now).last_synced_at, now.toISOString())
})

Deno.test('transient error stops run and does not advance state', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: '2026-09-01T00:00:00Z', backfill_done: false }
  const client = fakeClient({ listMessages: () => Promise.reject(new TransientError('chatbotx 503')) }, { '0': [conv('1')] })
  const r = await runSync({ client, ingest: okIngest, state, now, budgetMs: 1e6 })
  assertEquals(r.partial, true)
  assertEquals(client.windows.length, 1) // backfill not started
  const s = nextState(state, r, now)
  assertEquals(s.last_synced_at, state.last_synced_at)
  assertEquals(s.backfill_before, state.backfill_before)
  assertEquals(s.last_error, 'chatbotx 503')
})

Deno.test('invalid input and permanent errors skip one conversation only', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  let n = 0
  const ingest: Ingest = () => (++n === 1 ? Promise.reject(new InvalidInputError('x')) : okIngest({} as never))
  const client = fakeClient({
    listMessages: (id) => (id === '2' ? Promise.reject(new PermanentError('chatbotx 404')) : Promise.resolve({ data: [m('m')], nextCursor: null })),
  }, { '0': [conv('1'), conv('2'), conv('3')] })
  const r = await runSync({ client, ingest, state, now, budgetMs: 1e6 })
  assertEquals([r.conversations, r.skipped, r.partial], [1, 2, false])
  assertEquals(r.errors, ['conversation 1: invalid', 'conversation 2: chatbotx 404'])
})

Deno.test('time budget stops before the next conversation, partial, state not advanced', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  let t = 0
  const client = fakeClient({}, { '0': [conv('1'), conv('2')] })
  const r = await runSync({ client, ingest: okIngest, state, now, budgetMs: 5, clock: () => (t += 3) })
  assertEquals(r.partial, true)
  assertEquals(nextState(state, r, now).last_synced_at, state.last_synced_at)
})

Deno.test('message paging stops at cutoff after backfill, but not during backfill', async () => {
  const old = '2026-01-01T00:00:00Z'
  const mk = (): ChatbotxClient['listMessages'] => {
    let calls = 0
    const f = (_id: string, cursor?: string | null) => {
      calls++
      return Promise.resolve({ data: [m('m' + calls, old)], nextCursor: calls < 3 ? 'n' + calls : null })
    }
    ;(f as unknown as { calls: () => number }).calls = () => calls
    return f
  }
  const done = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  const f1 = mk()
  await runSync({ client: fakeClient({ listMessages: f1 }, { '0': [conv('1')] }), ingest: okIngest, state: done, now, budgetMs: 1e6 })
  assertEquals((f1 as unknown as { calls: () => number }).calls(), 1)
  const f2 = mk()
  await runSync({ client: fakeClient({ listMessages: f2 }, { '0': [conv('1')] }), ingest: okIngest, state: { ...done, backfill_done: false, backfill_before: '2026-12-18T00:00:00Z' }, now, budgetMs: 1e6 })
  assertEquals((f2 as unknown as { calls: () => number }).calls(), 3)
})

Deno.test('embedded contact missing: fetched once per contact', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  let calls = 0
  const same = { ...conv('2'), contactId: 'c1' }
  const client = fakeClient({ getContact: () => (calls++, Promise.resolve(contact)) }, { '0': [conv('1'), same] })
  const payloads: string[] = []
  await runSync({ client, ingest: (p) => (payloads.push(p.contact.name), okIngest(p)), state, now, budgetMs: 1e6 })
  assertEquals(calls, 1)
  assertEquals(payloads, ['A', 'A'])
})
