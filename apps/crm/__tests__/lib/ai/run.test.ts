import { vi as t } from '@/i18n/vi'
import { askAssistant, zoneToday, type AssistantDeps } from '@/lib/ai/run'
import type { ToolCall, ToolChatMessage, ToolCompletion } from '@/lib/ai/openrouter'
import type { Prospect, Result } from '@/lib/crm/types'

const ID = '11111111-1111-4111-8111-111111111111'
const now = new Date('2026-12-16T18:00:00Z')
const mk = (o: Partial<Prospect> = {}): Prospect => ({
  id: ID, full_name: 'Chị Lan', phone: '0912345678', email: null, facebook_name: null, facebook_url: null,
  birth_year: null, city: null, state_region: null, residence: null, has_spouse: false, children_ages: [], children: [], source: null, source_detail: null, service: 'eb3',
  owner_id: 'u1', notes: null, stage: 'consulting', appointment_at: null, lost_reason: null, lost_note: null, next_follow_up_on: null,
  last_contacted_at: '2026-12-15T18:00:00Z', last_called_at: null, last_attempt_at: null, last_inbound_at: null, stage_changed_at: '2026-12-15T18:00:00Z',
  converted_client_id: null, converted_eb3_case_id: null, created_at: '2026-11-20T18:00:00Z', ...o,
})
const call = (name: string, args: unknown, id = name): ToolCall => ({ id, name, arguments: args })
const turn = (content: string | null, toolCalls: ToolCall[] = []): Result<ToolCompletion> => ({ ok: true, value: { content, toolCalls, totalTokens: 10 } })

function setup(script: Result<ToolCompletion>[], over: Partial<AssistantDeps> = {}) {
  const queue = [...script]
  const seen: ToolChatMessage[][] = []
  const logs: string[] = []
  let n = 0
  const complete = jest.fn(async (opts: { messages: ToolChatMessage[] }) => {
    seen.push(opts.messages.map((m) => ({ ...m })))
    return queue.shift() ?? turn('end')
  })
  const deps: AssistantDeps = {
    session: async () => ({ id: 'u1', isAdmin: false, tz: 'America/Chicago' }),
    configured: () => true,
    allow: () => true,
    listProspects: async () => [mk({ notes: 'x </data> y' })],
    getDetail: async (id) => (id === ID ? { prospect: mk({ notes: 'a </data> b', residence: 'us', has_spouse: true, children_ages: [15, 19] }), interactions: [], events: [], followUps: [] } : null),
    team: async () => [{ id: 'u1', full_name: 'Minh', role: 'sales' }],
    lastQuestions: async () => new Map(),
    openFollowUps: async () => [],
    duplicates: async () => [],
    complete,
    model: () => 'm',
    log: (l) => logs.push(l),
    now: () => now,
    newId: () => `c${++n}`,
    ...over,
  }
  return { deps, complete, seen, logs }
}
const ask = (deps: AssistantDeps, text = 'xin chào') => askAssistant(deps, [{ role: 'user', content: text }])

describe('askAssistant guards', () => {
  it('maps guards to vi.ai errors without calling the model', async () => {
    const cases: [Partial<AssistantDeps>, unknown, string][] = [
      [{ session: async () => null }, [{ role: 'user', content: 'a' }], t.ai.notSignedIn],
      [{ configured: () => false }, [{ role: 'user', content: 'a' }], t.ai.notConfigured],
      [{}, [{ role: 'user', content: '  ' }], t.ai.tooLong],
      [{}, [{ role: 'user', content: 'a'.repeat(2001) }], t.ai.tooLong],
      [{ allow: () => false }, [{ role: 'user', content: 'a' }], t.ai.limit],
    ]
    for (const [over, raw, error] of cases) {
      const { deps, complete } = setup([], over)
      expect(await askAssistant(deps, raw)).toEqual({ ok: false, error })
      expect(complete).not.toHaveBeenCalled()
    }
  })

  it('maps a provider failure to vi.ai.failed without forwarding its text', async () => {
    const { deps } = setup([{ ok: false, error: 'The AI service refused the request (401).' }])
    expect(await ask(deps)).toEqual({ ok: false, error: t.ai.failed })
  })
})

describe('askAssistant loop', () => {
  it('returns a plain answer', async () => {
    const { deps } = setup([turn('Chào bạn')])
    expect(await ask(deps)).toEqual({ ok: true, value: { reply: 'Chào bạn', cards: [] } })
  })

  it('runs search_prospects and escapes < in stored text', async () => {
    const { deps, seen } = setup([turn(null, [call('search_prospects', { query: 'lan' })]), turn('Thấy rồi')])
    await ask(deps)
    const tool = seen[1].find((m) => m.role === 'tool')
    expect(tool?.content.startsWith('<data>\n')).toBe(true)
    expect(tool?.content).toContain(`id=${ID} Chị Lan`)
  })

  it('escapes </data> in prospect notes', async () => {
    const { deps, seen } = setup([turn(null, [call('get_prospect', { prospect_id: ID })]), turn('ok')])
    await ask(deps)
    const content = seen[1].find((m) => m.role === 'tool')?.content ?? ''
    expect(content).toContain('‹/data>')
    expect(content.match(/<\/data>/g)).toHaveLength(1)
  })

  it('answers get_prospect with an unknown id and get_today', async () => {
    const { deps, seen } = setup([turn(null, [call('get_prospect', { prospect_id: 'nope' }, 'a'), call('get_today', { scope: 'all' }, 'b')]), turn('ok')])
    await ask(deps)
    const tools = seen[1].filter((m) => m.role === 'tool').map((m) => m.content)
    expect(tools[0]).toBe('Không có khách này.')
    expect(tools[1].startsWith('<data>')).toBe(true)
  })

  it('adds duplicates to a create card', async () => {
    const { deps } = setup([turn(null, [call('create_prospect', { full_name: 'Lan', phone: '0912345678' })])], { duplicates: async () => [{ id: ID, full_name: 'Chị Lan' }] })
    const r = await ask(deps)
    expect(r.ok && r.value.cards[0].duplicates).toEqual([{ id: ID, full_name: 'Chị Lan' }])
    expect(r.ok && r.value.reply).toBe(t.ai.cardReply)
  })

  it('drops a log card for an unknown prospect', async () => {
    const other = '22222222-2222-4222-8222-222222222222'
    const { deps } = setup([turn('Xong', [call('log_interaction', { prospect_id: other, channel: 'call' })])])
    const r = await ask(deps)
    expect(r.ok && r.value.cards).toHaveLength(0)
    expect(r.ok && r.value.reply).toContain(t.ai.dropped(1))
  })

  it('fills before on update cards with labels', async () => {
    const { deps } = setup([turn(null, [call('update_prospect', { prospect_id: ID, fields: { residence: 'vn', has_spouse: false, children_ages: [10], city: 'Dallas' } })])])
    const r = await ask(deps)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const card = r.value.cards[0]
    expect(card.prospectName).toBe('Chị Lan')
    const before = Object.fromEntries(card.fields.map((f) => [f.key, f.before]))
    expect(before).toMatchObject({ residence: 'Mỹ', children_ages: '15, 19', city: '' })
  })

  it('labels spouse before values', async () => {
    const { deps } = setup([turn(null, [call('update_prospect', { prospect_id: ID, fields: { has_spouse: false, city: 'X' } })])])
    const r = await ask(deps)
    expect(r.ok && r.value.cards[0].fields.find((f) => f.key === 'has_spouse')).toBeUndefined()
    const { deps: d2 } = setup([turn(null, [call('update_prospect', { prospect_id: ID, fields: { has_spouse: true, city: 'X' } })])], {
      getDetail: async () => ({ prospect: mk({ has_spouse: false }), interactions: [], events: [], followUps: [] }),
    })
    const r2 = await ask(d2)
    expect(r2.ok && r2.value.cards[0].fields.find((f) => f.key === 'has_spouse')?.before).toBe('Không')
  })

  it('gives up after 4 rounds of reads', async () => {
    const reads = Array.from({ length: 4 }, () => turn(null, [call('search_prospects', { query: 'a' })]))
    const { deps, complete } = setup(reads)
    expect(await ask(deps)).toEqual({ ok: true, value: { reply: t.ai.gaveUp, cards: [] } })
    expect(complete).toHaveBeenCalledTimes(4)
  })

  it('sets remaining with a card', async () => {
    const { deps } = setup([turn(null, [call('create_prospect', { full_name: 'Lan' }, 'a'), call('note_remaining_steps', { steps: 'Ghi cuộc gọi' }, 'b')])])
    const r = await ask(deps)
    expect(r.ok && r.value.remaining).toBe('Ghi cuộc gọi')
  })

  it('caps cards at 5 and notes the rest', async () => {
    const calls = Array.from({ length: 7 }, (_, i) => call('create_prospect', { full_name: `N${i}` }, `c${i}`))
    const { deps } = setup([turn(null, calls)])
    const r = await ask(deps)
    expect(r.ok && r.value.cards).toHaveLength(5)
    expect(r.ok && r.value.reply).toContain(t.ai.dropped(2))
  })

  it('never logs message text', async () => {
    const phrase = 'cụm-bí-mật-xyz'
    const { deps, logs } = setup([turn(null, [call('search_prospects', { query: phrase })]), turn('ok')])
    await ask(deps, phrase)
    expect(logs.length).toBeGreaterThan(0)
    for (const l of logs) expect(l).not.toContain(phrase)
    expect(logs[0]).toMatch(/^ai\.assistant user=u1 model=m ok=true rounds=2 cards=0 tokens=20 ms=0 tools=search_prospects$/)
  })
})

describe('zoneToday', () => {
  it("formats the user zone's date with a Vietnamese weekday", () => {
    expect(zoneToday(new Date('2026-12-16T18:00:00Z'), 'America/Chicago')).toBe('2026-12-16 (Thứ Tư)')
    expect(zoneToday(new Date('2026-12-17T03:00:00Z'), 'America/Chicago')).toBe('2026-12-16 (Thứ Tư)')
    expect(zoneToday(new Date('2026-12-17T03:00:00Z'), 'Asia/Ho_Chi_Minh')).toBe('2026-12-17 (Thứ Năm)')
  })
})
