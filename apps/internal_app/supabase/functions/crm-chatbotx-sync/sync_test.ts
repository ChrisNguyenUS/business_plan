import { assertEquals } from '@std/assert'
import { NotFoundError, PermanentError, TransientError, type CbxConversation, type CbxMessage, type ChatbotxClient } from './chatbotx.ts'
import { InvalidInputError, nextState, runSync, type ContactFields, type Ingest } from './sync.ts'

const now = new Date('2026-12-18T12:00:00Z')
const floor = new Date('2025-01-01')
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
    getMessage: () => Promise.resolve(null),
    ...over,
  }
}
const okIngest: Ingest = () => Promise.resolve({ inserted: 1, created_prospect: true })

Deno.test('first run: backfill only, sets last_synced_at, backfill_before moves back', async () => {
  const state = { last_synced_at: null, backfill_before: null, backfill_done: false }
  const client = fakeClient({}, { '0': [conv('1'), conv('2')] })
  const r = await runSync({ client, ingest: okIngest, state, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals([r.conversations, r.inserted, r.created_prospects, r.partial, r.backfillDone], [2, 2, 2, false, false])
  assertEquals(client.windows.length, 1)
  const s = nextState(state, r, now, now)
  assertEquals(s.last_synced_at, now.toISOString())
  assertEquals(s.backfill_done, false)
  assertEquals(s.backfill_before, new Date(now.getTime() - 92 * 86400_000).toISOString())
})

Deno.test('empty windows above the floor keep going; reaching the floor marks backfill done', async () => {
  const mid = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: '2026-06-01T00:00:00Z', backfill_done: false }
  const r1 = await runSync({ client: fakeClient(), ingest: okIngest, state: mid, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals([r1.backfillDone, r1.backfillBefore], [false, '2026-03-01T00:00:00.000Z'])
  const low = { ...mid, backfill_before: '2025-03-01T00:00:00Z' }
  const r2 = await runSync({ client: fakeClient(), ingest: okIngest, state: low, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals(r2.backfillDone, true)
})

Deno.test('partial backfill resumes below the last finished conversation, never up', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: '2026-11-01T00:00:00Z', backfill_done: false }
  const c1 = { ...conv('1'), lastActivityAt: '2026-10-30T10:00:00Z' }
  const c2 = { ...conv('2'), lastActivityAt: '2026-10-20T10:00:00Z' }
  const c3 = { ...conv('3'), lastActivityAt: '2026-10-10T10:00:00Z' }
  let t = 0
  const client = fakeClient({}, { '1': [c1, c2, c3] })
  // each clock() call advances 1; budget lets exactly two conversations start
  const r = await runSync({ client, ingest: okIngest, state, now, budgetMs: 2, historyFloor: floor, clock: () => t++ })
  assertEquals(r.partial, true)
  assertEquals(r.conversations, 2)
  assertEquals(r.backfillBefore, '2026-10-20T10:00:00.001Z')
  // transient in the 2nd conversation: only the 1st counts
  const client2 = fakeClient({ listMessages: (id) => (id === '2' ? Promise.reject(new TransientError('chatbotx 503')) : Promise.resolve({ data: [m('m')], nextCursor: null })) }, { '1': [c1, c2, c3] })
  const r2 = await runSync({ client: client2, ingest: okIngest, state, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals(r2.backfillBefore, '2026-10-30T10:00:00.001Z')
  // nothing finished: unchanged
  const client3 = fakeClient({ listMessages: () => Promise.reject(new TransientError('x')) }, { '1': [c1] })
  const r3 = await runSync({ client: client3, ingest: okIngest, state, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals(r3.backfillBefore, state.backfill_before)
})

Deno.test('incremental older than 92 days catches up one slice, last_synced_at = slice end', async () => {
  const state = { last_synced_at: '2026-06-01T00:00:00Z', backfill_before: null, backfill_done: true }
  const r = await runSync({ client: fakeClient(), ingest: okIngest, state, now, budgetMs: 1e6, historyFloor: floor })
  const s = nextState(state, r, now, new Date('2026-12-18T12:05:00Z'))
  assertEquals(s.last_synced_at, '2026-08-31T23:50:00.000Z')
  assertEquals(s.last_run_at, '2026-12-18T12:05:00.000Z')
})

Deno.test('budget hit while paging messages marks the run partial', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  let t = 0
  const client = fakeClient({ listMessages: () => Promise.resolve({ data: [m('m')], nextCursor: 'more' }) }, { '0': [conv('1')] })
  const r = await runSync({ client, ingest: okIngest, state, now, budgetMs: 2, historyFloor: floor, clock: () => t++ })
  assertEquals(r.partial, true)
  assertEquals(r.inserted, 1) // what we had is still ingested
  assertEquals(nextState(state, r, now, now).last_synced_at, undefined)
})

Deno.test('backfill done: incremental only', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  const client = fakeClient({}, { '0': [conv('1')] })
  const r = await runSync({ client, ingest: okIngest, state, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals(client.windows.length, 1)
  assertEquals(nextState(state, r, now, now).last_synced_at, now.toISOString())
})

Deno.test('transient error stops run and does not advance state', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: '2026-09-01T00:00:00Z', backfill_done: false }
  const client = fakeClient({ listMessages: () => Promise.reject(new TransientError('chatbotx 503')) }, { '0': [conv('1')] })
  const r = await runSync({ client, ingest: okIngest, state, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals(r.partial, true)
  assertEquals(client.windows.length, 1) // backfill not started
  const s = nextState(state, r, now, now)
  assertEquals(s.last_synced_at, undefined) // not advanced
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
  const r = await runSync({ client, ingest, state, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals([r.conversations, r.skipped, r.partial], [1, 2, false])
  assertEquals(r.errors, ['conversation 1: invalid', 'conversation 2: chatbotx 404'])
})

Deno.test('time budget stops before the next conversation, partial, state not advanced', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  let t = 0
  const client = fakeClient({}, { '0': [conv('1'), conv('2')] })
  const r = await runSync({ client, ingest: okIngest, state, now, budgetMs: 5, historyFloor: floor, clock: () => (t += 3) })
  assertEquals(r.partial, true)
  assertEquals(nextState(state, r, now, now).last_synced_at, undefined)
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
  await runSync({ client: fakeClient({ listMessages: f1 }, { '0': [conv('1')] }), ingest: okIngest, state: done, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals((f1 as unknown as { calls: () => number }).calls(), 1)
  const f2 = mk()
  await runSync({ client: fakeClient({ listMessages: f2 }, { '0': [conv('1')] }), ingest: okIngest, state: { ...done, backfill_done: false, backfill_before: '2026-12-18T00:00:00Z' }, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals((f2 as unknown as { calls: () => number }).calls(), 3)
})

Deno.test('embedded contact missing: fetched once per contact', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  let calls = 0
  const same = { ...conv('2'), contactId: 'c1' }
  const client = fakeClient({ getContact: () => (calls++, Promise.resolve(contact)) }, { '0': [conv('1'), same] })
  const payloads: string[] = []
  await runSync({ client, ingest: (p) => (payloads.push(p.contact.name), okIngest(p)), state, now, budgetMs: 1e6, historyFloor: floor })
  assertEquals(calls, 1)
  assertEquals(payloads, ['A', 'A'])
})

// ── failed-send check ──
const sendRow = (id: string) => ({ external_message_id: id, external_conversation_id: '77', sent_at: '2026-12-18T11:30:00Z' })
const idle = { last_synced_at: '2026-12-18T11:59:00Z', backfill_before: null, backfill_done: true }

function checker(rows: ReturnType<typeof sendRow>[], marked: string[]) {
  return { due: () => Promise.resolve(rows), mark: (id: string) => { marked.push(id); return Promise.resolve(true) } }
}
const base = { ingest: okIngest, state: idle, now, budgetMs: 1e6, historyFloor: floor }

const listOf = (ids: string[], createdAt = '2026-12-18T11:00:00Z', nextCursor: string | null = null) =>
  () => Promise.resolve({ data: ids.map((id) => m(id, createdAt)), nextCursor })

Deno.test('send check: 404 confirmed by the list (id absent, pages reach past sent_at) marks; deletedAt alone does not', async () => {
  const marked: string[] = []
  const seen: string[][] = []
  const client = fakeClient({
    getMessage: (c, id, createdAt) => {
      seen.push([c, id, createdAt])
      if (id === 'deleted') return Promise.resolve({ ...m(id), deletedAt: '2026-12-18T11:40:00Z' })
      if (id === 'live') return Promise.resolve(m(id))
      return Promise.resolve(null)
    },
    listMessages: listOf(['other']), // oldest 11:00 < sent_at 11:30
  })
  const r = await runSync({ ...base, client, sends: checker([sendRow('gone'), sendRow('live'), sendRow('deleted')], marked) })
  assertEquals(marked, ['gone'])
  assertEquals(r.sendFailed, 1)
  assertEquals(seen[0], ['77', 'gone', '2026-12-18T11:30:00.000Z'])
})

Deno.test('send check: 404 but the list still contains the id -> nothing marked', async () => {
  const marked: string[] = []
  const client = fakeClient({ getMessage: () => Promise.resolve(null), listMessages: listOf(['x', 'gone']) })
  const r = await runSync({ ...base, client, sends: checker([sendRow('gone')], marked) })
  assertEquals([marked, r.sendFailed], [[], 0])
})

Deno.test('send check: list that does not reach back past sent_at (more pages) is not proof; list errors skip', async () => {
  const marked: string[] = []
  // 3 pages, every entry newer than sent_at, cursor never ends: cap reached, unproven
  const newer = fakeClient({ getMessage: () => Promise.resolve(null), listMessages: listOf(['a'], '2026-12-18T11:45:00Z', 'next') })
  await runSync({ ...base, client: newer, sends: checker([sendRow('gone')], marked) })
  assertEquals(marked, [])
  // no more pages (nextCursor null) is proof even when all entries are newer
  const end = fakeClient({ getMessage: () => Promise.resolve(null), listMessages: listOf(['a'], '2026-12-18T11:45:00Z', null) })
  await runSync({ ...base, client: end, sends: checker([sendRow('gone')], marked) })
  assertEquals(marked, ['gone'])
  const m2: string[] = []
  const bad = fakeClient({ getMessage: () => Promise.resolve(null), listMessages: () => Promise.reject(new PermanentError('chatbotx 404')) })
  const r = await runSync({ ...base, client: bad, sends: checker([sendRow('gone')], m2) })
  assertEquals([m2, r.errors], [[], []])
})

Deno.test('send check: other errors mark nothing and do not fail the run', async () => {
  const marked: string[] = []
  const client = fakeClient({
    getMessage: (_c, id) => id === 'a' ? Promise.reject(new TransientError('chatbotx 500')) : Promise.reject(new PermanentError('chatbotx 403')),
  })
  const r = await runSync({ ...base, client, sends: checker([sendRow('a'), sendRow('b')], marked) })
  assertEquals(marked, [])
  assertEquals([r.sendFailed, r.errors], [0, []])
})

Deno.test('send check: a failing list or mark is recorded, not thrown', async () => {
  const client = fakeClient({ getMessage: () => Promise.resolve(null) })
  const r1 = await runSync({ ...base, client, sends: { due: () => Promise.reject(new Error('x')), mark: () => Promise.resolve(true) } })
  assertEquals(r1.errors, ['send check: list failed'])
  const r2 = await runSync({ ...base, client, sends: { due: () => Promise.resolve([sendRow('a')]), mark: () => Promise.reject(new Error('x')) } })
  assertEquals([r2.sendFailed, r2.errors], [0, ['send check: mark failed']])
})

Deno.test('send check: an already-marked row (mark returns false) is not counted; time budget stops the loop', async () => {
  const client = fakeClient({ getMessage: () => Promise.resolve(null) })
  const r = await runSync({ ...base, client, sends: { due: () => Promise.resolve([sendRow('a')]), mark: () => Promise.resolve(false) } })
  assertEquals(r.sendFailed, 0)
  let t = 0
  const marked: string[] = []
  const r2 = await runSync({ ...base, budgetMs: 20_002, clock: () => t++, client, sends: checker([sendRow('a'), sendRow('b'), sendRow('c')], marked) })
  assertEquals(marked.length < 3, true)
  assertEquals(r2.sendFailed, marked.length)
})

Deno.test('contact refresh: re-reads due contacts and passes the ChatbotX name, phone, email', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  const applied: ContactFields[] = []
  const client = fakeClient({
    getContact: (id) => {
      if (id === 'gone') return Promise.reject(new NotFoundError('chatbotx 404'))
      if (id === 'flaky') return Promise.reject(new TransientError('chatbotx 503'))
      return Promise.resolve({ id, fullName: null, firstName: 'Thien Minh', lastName: 'Nguyen', phoneNumber: '+84986647312', email: null })
    },
  })
  const r = await runSync({
    client, ingest: okIngest, state, now, budgetMs: 1e6, historyFloor: floor,
    contacts: {
      due: () => Promise.resolve(['11831731546926365', 'gone', 'flaky']),
      apply: (c) => (applied.push(c), Promise.resolve(c.name !== '')),
    },
  })
  assertEquals(applied, [
    { external_id: '11831731546926365', name: 'Thien Minh Nguyen', phone: '+84986647312', email: '' },
    { external_id: 'gone', name: '', phone: '', email: '' }, // 404: stamped, nothing to take
  ]) // 'flaky' skipped, tried again next run
  assertEquals(r.namesUpdated, 1)
  assertEquals(r.errors, [])
})

Deno.test('contact refresh: list or apply failure is recorded, never throws', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  const r1 = await runSync({
    client: fakeClient(), ingest: okIngest, state, now, budgetMs: 1e6, historyFloor: floor,
    contacts: { due: () => Promise.reject(new Error('x')), apply: () => Promise.resolve(true) },
  })
  assertEquals(r1.errors, ['contact refresh: list failed'])
  const r2 = await runSync({
    client: fakeClient(), ingest: okIngest, state, now, budgetMs: 1e6, historyFloor: floor,
    contacts: { due: () => Promise.resolve(['a']), apply: () => Promise.reject(new Error('x')) },
  })
  assertEquals(r2.errors, ['contact refresh: apply failed'])
  assertEquals(r2.namesUpdated, 0)
})

Deno.test('contact refresh stops when the time budget is nearly used', async () => {
  const state = { last_synced_at: '2026-12-18T11:00:00Z', backfill_before: null, backfill_done: true }
  let calls = 0
  const r = await runSync({
    client: fakeClient(), ingest: okIngest, state, now, budgetMs: 10_000, historyFloor: floor,
    contacts: { due: () => Promise.resolve(['a', 'b']), apply: () => (calls++, Promise.resolve(true)) },
  })
  assertEquals(calls, 0)
  assertEquals(r.namesUpdated, 0)
})
