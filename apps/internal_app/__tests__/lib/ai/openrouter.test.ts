import { completeJson, completeWithTools, isAiConfigured } from '@/lib/ai/openrouter'

jest.mock('server-only', () => ({}), { virtual: true })

const env = { OPENROUTER_API_KEY: 'k', OPENROUTER_MODEL: 'vendor/model' }
const schema = { type: 'object' }
const reply = (content: string, status = 200) =>
  ({
    ok: status < 400,
    status,
    json: async () => ({ choices: [{ message: { content } }], usage: { total_tokens: 42 } }),
  }) as unknown as Response
const args = (fetchImpl: jest.Mock, e: Record<string, string | undefined> = env) => ({
  system: 's',
  user: 'u',
  schema,
  env: e,
  fetchImpl: fetchImpl as unknown as typeof fetch,
})

it('isAiConfigured needs both key and model', () => {
  expect(isAiConfigured(env)).toBe(true)
  expect(isAiConfigured({ OPENROUTER_API_KEY: 'k' })).toBe(false)
  expect(isAiConfigured({ OPENROUTER_MODEL: 'm' })).toBe(false)
  expect(isAiConfigured({})).toBe(false)
})

it('posts the strict json_schema request and returns parsed content and usage', async () => {
  const f = jest.fn().mockResolvedValue(reply('{"a":"b"}'))
  const r = await completeJson(args(f))
  expect(r).toEqual({ ok: true, value: { data: { a: 'b' }, totalTokens: 42 } })
  const [url, init] = f.mock.calls[0]
  expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
  expect(init.headers.Authorization).toBe('Bearer k')
  expect(init.headers['X-Title']).toBe('Internal CRM')
  const body = JSON.parse(init.body)
  expect(body.model).toBe('vendor/model')
  expect(body.temperature).toBe(0)
  expect(body.provider).toEqual({ data_collection: 'deny' })
  expect(body.response_format).toEqual({
    type: 'json_schema',
    json_schema: { name: 'fields', strict: true, schema },
  })
  expect(body.messages).toEqual([
    { role: 'system', content: 's' },
    { role: 'user', content: 'u' },
  ])
})

it('strips code fences', async () => {
  const f = jest.fn().mockResolvedValue(reply('```json\n{"a":1}\n```'))
  const r = await completeJson(args(f))
  expect(r).toMatchObject({ ok: true, value: { data: { a: 1 } } })
})

it('retries once on 5xx', async () => {
  const f = jest.fn().mockResolvedValueOnce(reply('', 500)).mockResolvedValueOnce(reply('{"a":1}'))
  const r = await completeJson(args(f))
  expect(f).toHaveBeenCalledTimes(2)
  expect(r.ok).toBe(true)
})

it('retries once on a thrown error (timeout) then gives up', async () => {
  const f = jest.fn().mockRejectedValue(new Error('aborted'))
  const r = await completeJson(args(f))
  expect(f).toHaveBeenCalledTimes(2)
  expect(r.ok).toBe(false)
})

it('does not retry a 4xx', async () => {
  const f = jest.fn().mockResolvedValue(reply('', 401))
  const r = await completeJson(args(f))
  expect(f).toHaveBeenCalledTimes(1)
  expect(r.ok).toBe(false)
})

it('errors on bad JSON', async () => {
  const f = jest.fn().mockResolvedValue(reply('not json'))
  const r = await completeJson(args(f))
  expect(r).toEqual({ ok: false, error: 'The AI answer was not valid JSON.' })
})

it('errors without a key and never calls fetch', async () => {
  const f = jest.fn()
  const r = await completeJson(args(f, { OPENROUTER_MODEL: 'm' }))
  expect(r.ok).toBe(false)
  expect(f).not.toHaveBeenCalled()
})

describe('completeWithTools', () => {
  const tools = [{ type: 'function' as const, function: { name: 'search_records', description: 'd', parameters: { type: 'object' } } }]
  const toolReply = (message: object, status = 200) =>
    ({ ok: status < 400, status, json: async () => ({ choices: [{ message }], usage: { total_tokens: 9 } }) }) as unknown as Response
  const targs = (f: jest.Mock, e: Record<string, string | undefined> = env) => ({
    system: 'sys',
    messages: [{ role: 'user' as const, content: 'hi' }],
    tools,
    env: e,
    fetchImpl: f as unknown as typeof fetch,
  })

  it('posts tools with tool_choice auto, the system message first and privacy settings', async () => {
    const f = jest.fn().mockResolvedValue(toolReply({ content: 'ok' }))
    const r = await completeWithTools(targs(f))
    expect(r).toEqual({ ok: true, value: { content: 'ok', toolCalls: [], totalTokens: 9 } })
    const body = JSON.parse(f.mock.calls[0][1].body)
    expect(body.model).toBe('vendor/model')
    expect(body.tools).toEqual(tools)
    expect(body.tool_choice).toBe('auto')
    expect(body.provider).toEqual({ data_collection: 'deny' })
    expect(body.response_format).toBeUndefined()
    expect(body.messages).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'hi' },
    ])
    expect(f.mock.calls[0][1].headers.Authorization).toBe('Bearer k')
  })

  it('parses tool calls and turns the arguments string into an object', async () => {
    const f = jest.fn().mockResolvedValue(
      toolReply({
        content: null,
        tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search_records', arguments: '{"query":"lan"}' } }],
      })
    )
    const r = await completeWithTools(targs(f))
    expect(r).toEqual({
      ok: true,
      value: { content: null, toolCalls: [{ id: 'c1', name: 'search_records', arguments: { query: 'lan' } }], totalTokens: 9 },
    })
  })

  it('drops a call with bad JSON or a missing name or id but keeps the others', async () => {
    const f = jest.fn().mockResolvedValue(
      toolReply({
        content: '',
        tool_calls: [
          { id: 'c1', function: { name: 'a', arguments: '{oops' } },
          { id: 'c2', function: { name: 'b', arguments: '{"x":1}' } },
          { function: { name: 'c', arguments: '{}' } },
          { id: 'c4', function: { arguments: '{}' } },
        ],
      })
    )
    const r = await completeWithTools(targs(f))
    expect(r.ok && r.value.toolCalls).toEqual([{ id: 'c2', name: 'b', arguments: { x: 1 } }])
    expect(r.ok && r.value.content).toBeNull()
  })

  it('retries once on 5xx, not on 4xx, and fails without a key', async () => {
    const f = jest.fn().mockResolvedValueOnce(toolReply({}, 500)).mockResolvedValueOnce(toolReply({ content: 'ok' }))
    expect((await completeWithTools(targs(f))).ok).toBe(true)
    expect(f).toHaveBeenCalledTimes(2)
    const g = jest.fn().mockResolvedValue(toolReply({}, 401))
    expect((await completeWithTools(targs(g))).ok).toBe(false)
    expect(g).toHaveBeenCalledTimes(1)
    const h = jest.fn()
    expect((await completeWithTools(targs(h, { OPENROUTER_MODEL: 'm' }))).ok).toBe(false)
    expect(h).not.toHaveBeenCalled()
  })

  it('fails when the answer has neither text nor calls', async () => {
    const f = jest.fn().mockResolvedValue(toolReply({ content: null }))
    expect((await completeWithTools(targs(f))).ok).toBe(false)
  })
})
