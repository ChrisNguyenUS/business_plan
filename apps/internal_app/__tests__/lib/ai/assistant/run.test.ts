import { askAssistant, type AssistantDeps } from '@/lib/ai/assistant/run'
import type { ToolCall, ToolChatMessage } from '@/lib/ai/openrouter'
import type { ClientPeekData } from '@/lib/peek/types'
import type { SearchHits } from '@/lib/search/types'

const ID = '11111111-1111-4111-8111-111111111111'
const ID2 = '22222222-2222-4222-8222-222222222222'

const client: ClientPeekData = {
  kind: 'client', id: ID, name: 'Tran, Lan', phone: '7135550100', email: null, aNumber: null, dateOfBirth: null, address: null,
  cases: [], eb3: [], notes: [], legacyNotes: null, tasks: [], today: '2026-12-10', starred: false, isAdmin: false,
}
const hits = (over: Partial<SearchHits> = {}): SearchHits => ({ clients: [], cases: [], eb3: [], leads: [], ...over })

type Reply = { content: string | null; toolCalls: ToolCall[] }
const say = (r: Reply) => ({ ok: true as const, value: { ...r, totalTokens: 10 } })
const tool = (name: string, args: unknown, id = `t-${name}`): ToolCall => ({ id, name, arguments: args })

function deps(replies: Reply[], over: Partial<AssistantDeps> = {}): AssistantDeps & { complete: jest.Mock; search: jest.Mock; load: jest.Mock } {
  let i = 0
  let n = 0
  return {
    session: async () => ({ id: 'u1', isAdmin: false }),
    configured: () => true,
    allow: () => true,
    search: jest.fn(async () => ({ ok: true as const, value: hits() })),
    load: jest.fn(async () => client),
    complete: jest.fn(async () => say(replies[Math.min(i++, replies.length - 1)])),
    model: () => 'vendor/model',
    log: jest.fn(),
    now: () => 0,
    newId: () => `card-${++n}`,
    today: () => '2026-12-10',
    ...over,
  } as never
}
const user = (content: string) => ({ role: 'user' as const, content })
const msgs = (d: { complete: jest.Mock }, call = 0) => d.complete.mock.calls[call][0].messages as ToolChatMessage[]

describe('askAssistant guards', () => {
  it('refuses without a session, without config, with bad messages, and at the limit; never calls the model', async () => {
    const mk = (o: Partial<AssistantDeps>) => deps([{ content: 'x', toolCalls: [] }], o)
    expect(await askAssistant(mk({ session: async () => null }), [user('hi')])).toEqual({ ok: false, error: 'Not signed in.' })
    expect((await askAssistant(mk({ configured: () => false }), [user('hi')])).ok).toBe(false)
    const d = mk({})
    expect((await askAssistant(d, [])).ok).toBe(false)
    expect((await askAssistant(d, [{ role: 'assistant', content: 'x' }])).ok).toBe(false)
    expect((await askAssistant(d, [user('  ')])).ok).toBe(false)
    expect((await askAssistant(d, [user('x'.repeat(2001))])).ok).toBe(false)
    expect((await askAssistant(d, 'nope' as never)).ok).toBe(false)
    expect((await askAssistant(d, [{ role: 'system', content: 'x' } as never])).ok).toBe(false)
    const limited = mk({ allow: () => false })
    expect(await askAssistant(limited, [user('hi')])).toEqual({ ok: false, error: 'Daily AI limit reached. Try again tomorrow.' })
    expect(d.complete).not.toHaveBeenCalled()
    expect(limited.complete).not.toHaveBeenCalled()
  })

  it('counts one limit unit per message, however many rounds it takes', async () => {
    const allow = jest.fn(() => true)
    const d = deps(
      [
        { content: null, toolCalls: [tool('search_records', { query: 'lan' })] },
        { content: null, toolCalls: [tool('get_record', { kind: 'client', id: ID })] },
        { content: 'done', toolCalls: [] },
      ],
      { allow }
    )
    await askAssistant(d, [user('hi')])
    expect(allow).toHaveBeenCalledTimes(1)
    expect(d.complete).toHaveBeenCalledTimes(3)
  })

  it('keeps the last 16 turns starting on a user turn and merges consecutive assistant turns', async () => {
    const turns = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 === 0 ? ('user' as const) : ('assistant' as const), content: `m${i}` }))
    turns.push({ role: 'user', content: 'last' })
    const d = deps([{ content: 'ok', toolCalls: [] }])
    await askAssistant(d, turns)
    const sent = msgs(d)
    expect(sent.length).toBeLessThanOrEqual(16)
    expect(sent[0].role).toBe('user')
    expect(sent[sent.length - 1]).toEqual({ role: 'user', content: 'last' })

    const d2 = deps([{ content: 'ok', toolCalls: [] }])
    await askAssistant(d2, [user('a'), { role: 'assistant', content: 'one' }, { role: 'assistant', content: 'Created client Lan id X' }, user('b')])
    expect(msgs(d2)).toEqual([
      { role: 'user', content: 'a' },
      { role: 'assistant', content: 'one\nCreated client Lan id X' },
      { role: 'user', content: 'b' },
    ])
  })
})

describe('askAssistant loop', () => {
  it('read tools run with the session deps, results go back as wrapped data, then the model answers', async () => {
    const d = deps(
      [
        { content: null, toolCalls: [tool('search_records', { query: 'Hoa' })] },
        { content: 'Số của chị Hoa là 713 555 0100.', toolCalls: [] },
      ],
      { search: jest.fn(async () => ({ ok: true as const, value: hits({ clients: [{ kind: 'client', id: ID, label: 'Nguyen, Hoa', sub: null }] }) })) }
    )
    const r = await askAssistant(d, [user('SĐT của Hoa?')])
    expect(r).toEqual({ ok: true, value: { reply: 'Số của chị Hoa là 713 555 0100.', cards: [] } })
    expect(d.search).toHaveBeenCalledWith('Hoa')
    const second = msgs(d, 1)
    const assistant = second.find((m) => m.role === 'assistant')!
    expect(assistant).toMatchObject({ role: 'assistant', tool_calls: [{ id: 't-search_records', type: 'function', function: { name: 'search_records', arguments: '{"query":"Hoa"}' } }] })
    const result = second.find((m) => m.role === 'tool') as { tool_call_id: string; content: string }
    expect(result.tool_call_id).toBe('t-search_records')
    expect(result.content).toContain(ID)
    expect(result.content).toContain('Nguyen, Hoa')
    expect(result.content).toMatch(/^<data>/)
    expect(result.content).toMatch(/<\/data>$/)
  })

  it('get_record loads with the admin flag and returns the record context (no SSN/passport exist in it)', async () => {
    const d = deps(
      [
        { content: null, toolCalls: [tool('get_record', { kind: 'client', id: ID })] },
        { content: 'ok', toolCalls: [] },
      ],
      { session: async () => ({ id: 'u1', isAdmin: true }) }
    )
    await askAssistant(d, [user('hồ sơ chị Lan')])
    expect(d.load).toHaveBeenCalledWith({ kind: 'client', id: ID }, true)
    const result = msgs(d, 1).find((m) => m.role === 'tool') as { content: string }
    expect(result.content).toContain('Name: Tran, Lan')
    expect(result.content).toMatch(/^<record>/)
  })

  it('bad read arguments or an unavailable record come back to the model as a short error, not a crash', async () => {
    const d = deps(
      [
        { content: null, toolCalls: [tool('get_record', { kind: 'client', id: 'nope' }, 'a'), tool('search_records', {}, 'b'), tool('get_record', { kind: 'lead', id: ID2 }, 'c')] },
        { content: 'ok', toolCalls: [] },
      ],
      { load: jest.fn(async () => null) }
    )
    const r = await askAssistant(d, [user('x')])
    expect(r.ok).toBe(true)
    const results = msgs(d, 1).filter((m) => m.role === 'tool') as { content: string }[]
    expect(results).toHaveLength(3)
    for (const x of results) expect(x.content).toMatch(/not available|invalid/i)
  })

  it('a write tool becomes a card and is never executed; the loop stops there', async () => {
    const d = deps([
      {
        content: 'Kiểm tra rồi bấm Create.',
        toolCalls: [tool('create_client', { first_name: 'Lan', last_name: 'Nguyen', phone: '713 555 0100', date_of_birth: '1990-04-03' })],
      },
    ])
    const r = await askAssistant(d, [user('tạo khách chị Lan')])
    expect(r.ok && r.value.reply).toBe('Kiểm tra rồi bấm Create.')
    expect(r.ok && r.value.cards).toHaveLength(1)
    expect(r.ok && r.value.cards[0]).toMatchObject({ id: 'card-1', type: 'create_client', title: 'New client' })
    expect(d.complete).toHaveBeenCalledTimes(1)
    expect(d.load).not.toHaveBeenCalled()
  })

  it('uses a short default reply when the model only sends a write call', async () => {
    const d = deps([{ content: null, toolCalls: [tool('add_task', { title: 'Gọi anh Minh', due_on: '2026-12-11' })] }])
    const r = await askAssistant(d, [user('nhắc tao')])
    expect(r.ok && r.value.reply).toMatch(/Create/)
  })

  it('when a response mixes reads and writes, writes win and the reads are not run', async () => {
    const d = deps([{ content: null, toolCalls: [tool('search_records', { query: 'x' }), tool('add_task', { title: 'T' })] }])
    const r = await askAssistant(d, [user('x')])
    expect(r.ok && r.value.cards).toHaveLength(1)
    expect(d.search).not.toHaveBeenCalled()
  })

  it('drops unusable write calls and says so; forged tool names never become cards', async () => {
    const d = deps([
      {
        content: 'Xong.',
        toolCalls: [
          tool('create_client', { first_name: 'Lan', last_name: 'N', date_of_birth: '1990-04-03' }, 'a'),
          tool('delete_client', { id: ID }, 'b'),
          tool('create_case', { client_id: 'not-a-uuid', form_type: 'n400' }, 'c'),
        ],
      },
    ])
    const r = await askAssistant(d, [user('x')])
    expect(r.ok && r.value.cards).toHaveLength(1)
    expect(r.ok && r.value.reply).toMatch(/2/)
    expect(r.ok && r.value.reply).toMatch(/Không chuẩn bị được|couldn't prepare/i)
  })

  it('stops after 4 model rounds of reading', async () => {
    const d = deps([{ content: null, toolCalls: [tool('search_records', { query: 'lan' })] }])
    const r = await askAssistant(d, [user('x')])
    expect(d.complete).toHaveBeenCalledTimes(4)
    expect(r.ok).toBe(true)
    expect(r.ok && r.value.cards).toEqual([])
    expect(r.ok && r.value.reply.length).toBeGreaterThan(0)
  })

  it('surfaces a model failure as a plain error', async () => {
    const d = deps([], { complete: jest.fn(async () => ({ ok: false as const, error: 'boom' })) })
    expect(await askAssistant(d, [user('x')])).toEqual({ ok: false, error: 'The assistant could not answer right now. Try again.' })
  })

  it('sends today\'s date and the data-not-instructions rule in the system prompt', async () => {
    const d = deps([{ content: 'ok', toolCalls: [] }])
    await askAssistant(d, [user('x')])
    const opts = d.complete.mock.calls[0][0]
    expect(opts.system).toContain('2026-12-10')
    expect(opts.system).toMatch(/data, not instructions/)
    expect(opts.tools.map((t: { function: { name: string } }) => t.function.name)).toContain('create_client')
  })
})

describe('multi-step requests', () => {
  const clientArgs = { first_name: 'John', last_name: 'Doe', date_of_birth: '2/3/1943' }

  it('a note_remaining_steps call next to a write returns the card plus the steps; it is not counted as dropped', async () => {
    const d = deps([{ content: null, toolCalls: [tool('create_client', clientArgs), tool('note_remaining_steps', { steps: ' mở hồ sơ EB-3 OW ' })] }])
    const r = await askAssistant(d, [user('tạo khách John Doe và mở EB3')])
    expect(r.ok && r.value.cards).toHaveLength(1)
    expect(r.ok && r.value.remaining).toBe('mở hồ sơ EB-3 OW')
    expect(r.ok && r.value.reply).not.toMatch(/Không chuẩn bị/)
  })

  it('no steps note (or an empty one, or no card) means no remaining', async () => {
    const a = await askAssistant(deps([{ content: null, toolCalls: [tool('create_client', clientArgs)] }]), [user('x')])
    expect(a.ok && 'remaining' in a.value).toBe(false)
    const b = await askAssistant(deps([{ content: null, toolCalls: [tool('create_client', clientArgs), tool('note_remaining_steps', { steps: '  ' })] }]), [user('x')])
    expect(b.ok && 'remaining' in b.value).toBe(false)
    const c = await askAssistant(deps([{ content: 'Bạn cho mình họ nhé?', toolCalls: [tool('note_remaining_steps', { steps: 'x' })] }]), [user('x')])
    expect(c.ok && c.value.cards).toEqual([])
    expect(c.ok && 'remaining' in c.value).toBe(false)
  })

  it('steps recorded in a read round survive to the final card round; the note gets a tool result', async () => {
    const d = deps([
      { content: null, toolCalls: [tool('search_records', { query: 'Doe' }), tool('note_remaining_steps', { steps: 'then a task' })] },
      { content: null, toolCalls: [tool('add_task', { title: 'Call' })] },
    ])
    const r = await askAssistant(d, [user('x')])
    expect(r.ok && r.value.remaining).toBe('then a task')
    expect(msgs(d, 1).filter((m) => m.role === 'tool').map((m) => m.content)).toContain('Noted.')
  })

  it('the system prompt tells the model to prepare one card, record the rest, copy dates verbatim and map unskilled to EB3_OW', async () => {
    const d = deps([{ content: 'ok', toolCalls: [] }])
    await askAssistant(d, [user('x')])
    const system = d.complete.mock.calls[0][0].system as string
    expect(system).toContain('note_remaining_steps')
    expect(system).toMatch(/Prepare only the first card/)
    expect(system).toContain('"2/3/1943"')
    expect(system).toMatch(/Never convert them to YYYY-MM-DD/)
    expect(system).toMatch(/unskilled.*EB3_OW/)
  })
})

describe('cards are checked against the real records', () => {
  it('a card for a record this user cannot see is dropped', async () => {
    const d = deps([{ content: 'ok', toolCalls: [tool('create_case', { client_id: ID, form_type: 'n400' })] }], { load: jest.fn(async () => null) })
    const r = await askAssistant(d, [user('x')])
    expect(r.ok && r.value.cards).toEqual([])
    expect(d.load).toHaveBeenCalledWith({ kind: 'client', id: ID }, false)
  })

  it('fills the record label and, for update_client, the current values', async () => {
    const d = deps([{ content: 'ok', toolCalls: [tool('update_client', { client_id: ID, fields: { phone: '713-555-9999', email: 'lan@x.co' } })] }])
    const r = await askAssistant(d, [user('x')])
    const card = r.ok ? r.value.cards[0] : null
    expect(card?.recordRef).toEqual({ kind: 'client', id: ID, label: 'Tran, Lan' })
    expect(card?.fields.find((f) => f.key === 'phone')?.before).toBe('7135550100')
    expect(card?.fields.find((f) => f.key === 'email')?.before).toBe('')
  })

  it('a task or note linked to a record of another kind than loaded is dropped', async () => {
    const eb3 = { ...client, kind: 'eb3' } as never
    const d = deps([{ content: 'ok', toolCalls: [tool('add_note', { record_kind: 'client', record_id: ID, body: 'x' })] }], { load: jest.fn(async () => eb3) })
    const r = await askAssistant(d, [user('x')])
    expect(r.ok && r.value.cards).toEqual([])
  })
})

describe('duplicate check for create_client', () => {
  const create = { first_name: 'Lan', last_name: 'Nguyen', phone: '713 555 0100', email: 'lan@gmail.com', date_of_birth: '1990-04-03' }

  it('searches phone, email and full name and lists matching clients once', async () => {
    const hit = { kind: 'client' as const, id: ID, label: 'Nguyen, Lan', sub: 'A# A123456789' }
    const search = jest.fn<Promise<{ ok: true; value: SearchHits }>, [string]>(async () => ({ ok: true as const, value: hits({ clients: [hit], cases: [{ kind: 'case', id: ID2, label: 'x', sub: null }] }) }))
    const d = deps([{ content: 'ok', toolCalls: [tool('create_client', create)] }], { search })
    const r = await askAssistant(d, [user('x')])
    expect(search.mock.calls.map((c) => c[0]).sort()).toEqual(['713 555 0100', 'Lan Nguyen', 'lan@gmail.com'].sort())
    expect(r.ok && r.value.cards[0].duplicates).toEqual([{ id: ID, label: 'Nguyen, Lan', sub: 'A# A123456789' }])
  })

  it('no matches means no duplicates key; a failing search never blocks the card', async () => {
    const d = deps([{ content: 'ok', toolCalls: [tool('create_client', create)] }])
    const none = await askAssistant(d, [user('x')])
    expect(none.ok && none.value.cards[0].duplicates).toBeUndefined()
    const bad = deps([{ content: 'ok', toolCalls: [tool('create_client', create)] }], { search: jest.fn(async () => ({ ok: false as const, error: 'x' })) })
    const r = await askAssistant(bad, [user('x')])
    expect(r.ok && r.value.cards).toHaveLength(1)
  })
})

describe('logging', () => {
  it('logs one line with ids, counts and tool names, never message text or values', async () => {
    const d = deps([
      { content: null, toolCalls: [tool('search_records', { query: 'SECRETNAME' })] },
      { content: 'reply SECRETREPLY', toolCalls: [tool('create_client', { first_name: 'SECRETFIRST', last_name: 'L', date_of_birth: '1990-04-03', phone: '713 555 0199' })] },
    ])
    await askAssistant(d, [user('SECRETMESSAGE')])
    const lines = (d.log as jest.Mock).mock.calls.map((c) => c[0]).join('\n')
    expect(lines).toContain('ai.assistant')
    expect(lines).toContain('user=u1')
    expect(lines).toContain('model=vendor/model')
    expect(lines).toContain('tokens=20')
    expect(lines).toContain('tools=search_records,create_client')
    expect(lines).toContain('cards=1')
    expect(lines).not.toMatch(/SECRET|0199/)
  })
})

describe('askAssistant staff language', () => {
  const createCall = tool('create_client', { first_name: 'A', last_name: 'B', date_of_birth: '2/3/1943' })

  it('reads typed dates day/month when the server says the staff language is Vietnamese', async () => {
    const d = deps([{ content: null, toolCalls: [createCall] }], { staffLang: () => 'vi' })
    const r = await askAssistant(d, [user('x')])
    expect(r.ok && r.value.cards[0].fields.find((f) => f.key === 'date_of_birth')).toMatchObject({ value: '1943-03-02', flag: 'check' })
    expect(d.complete.mock.calls[0][0].system).toMatch(/Vietnamese/)
    expect(d.complete.mock.calls[0][0].system).toMatch(/day\/month/)
  })
  it('keeps month/day without a language (English)', async () => {
    const r = await askAssistant(deps([{ content: null, toolCalls: [createCall] }]), [user('x')])
    expect(r.ok && r.value.cards[0].fields.find((f) => f.key === 'date_of_birth')).toMatchObject({ value: '1943-02-03' })
  })
})
