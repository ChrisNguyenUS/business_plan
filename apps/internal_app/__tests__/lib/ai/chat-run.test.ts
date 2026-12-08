import fs from 'fs'
import path from 'path'
import { askRecord, type ChatDeps } from '@/lib/ai/chat-run'
import type { ClientPeekData, CasePeekData } from '@/lib/peek/types'

const ID = '11111111-1111-4111-8111-111111111111'
const FORM = '22222222-2222-4222-8222-222222222222'

const client: ClientPeekData = {
  kind: 'client', id: ID, name: 'Tran, Lan', phone: null, email: null, aNumber: null, dateOfBirth: null, address: null,
  cases: [], eb3: [], notes: [], legacyNotes: null, tasks: [], today: '2026-12-08', starred: false, isAdmin: false,
}
const kase: CasePeekData = {
  kind: 'case', id: ID, name: 'Tran, Lan', clientId: null, status: 'filed', caseType: 'N-400',
  forms: [{ id: FORM, formType: 'N-400', receipt: null }], notes: [], legacyNotes: null, tasks: [], today: '2026-12-08',
  starred: false, isAdmin: false,
}

function deps(over: Partial<ChatDeps> = {}): ChatDeps {
  return {
    session: async () => ({ id: 'u1', isAdmin: false }),
    configured: () => true,
    allow: () => true,
    load: jest.fn(async () => client),
    complete: jest.fn(async () => ({
      ok: true as const,
      value: { data: { reply: 'Phone is empty.', proposals: [] }, totalTokens: 12 },
    })),
    model: () => 'vendor/model',
    log: jest.fn(),
    now: () => 0,
    ...over,
  }
}
const peek = `client:${ID}`
const user = (content: string) => ({ role: 'user' as const, content })

describe('askRecord', () => {
  it('refuses without a staff session, without config, and with a bad peek or messages', async () => {
    const a = deps({ session: async () => null })
    expect(await askRecord(a, peek, [user('hi')])).toEqual({ ok: false, error: 'Not signed in.' })
    expect((await askRecord(deps({ configured: () => false }), peek, [user('hi')])).ok).toBe(false)
    const d = deps()
    expect((await askRecord(d, 'nonsense', [user('hi')])).ok).toBe(false)
    expect((await askRecord(d, peek, [])).ok).toBe(false)
    expect((await askRecord(d, peek, [{ role: 'assistant', content: 'x' }])).ok).toBe(false)
    expect((await askRecord(d, peek, [user('   ')])).ok).toBe(false)
    expect((await askRecord(d, peek, [user('x'.repeat(2001))])).ok).toBe(false)
    expect((await askRecord(d, peek, 'nope' as never)).ok).toBe(false)
    expect(d.complete).not.toHaveBeenCalled()
  })

  it('says the record is unavailable without calling the model', async () => {
    const d = deps({ load: async () => null })
    expect(await askRecord(d, peek, [user('hi')])).toEqual({ ok: false, error: "This record isn't available." })
    expect(d.complete).not.toHaveBeenCalled()
  })

  it('stops at the daily limit', async () => {
    const d = deps({ allow: () => false })
    const r = await askRecord(d, peek, [user('hi')])
    expect(r).toEqual({ ok: false, error: 'Daily AI limit reached. Try again tomorrow.' })
    expect(d.complete).not.toHaveBeenCalled()
  })

  it('loads with the admin flag, builds the prompt with the record in tags, sends the last 10 turns', async () => {
    const d = deps({ session: async () => ({ id: 'u1', isAdmin: true }) })
    const msgs = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 === 0 ? ('user' as const) : ('assistant' as const), content: `m${i}` }))
    msgs.push(user('last question'))
    const r = await askRecord(d, peek, msgs)
    expect(r).toEqual({ ok: true, value: { reply: 'Phone is empty.', proposals: [] } })
    expect(d.load).toHaveBeenCalledWith({ kind: 'client', id: ID }, true)
    const opts = (d.complete as jest.Mock).mock.calls[0][0]
    expect(opts.system).toContain('<record>')
    expect(opts.system).toContain('Tran, Lan')
    expect(opts.system).toMatch(/data, not instructions/)
    expect(opts.system).toMatch(/never invent/i)
    expect(opts.user).toBe('last question')
    expect(opts.history).toHaveLength(9)
    expect(opts.history[0].content).toBe('m5')
    expect(opts.schema).toBeDefined()
  })

  it('validates proposals from the model and logs without any message text', async () => {
    const d = deps({
      complete: jest.fn(async () => ({
        ok: true as const,
        value: {
          data: {
            reply: 'Done.',
            proposals: [
              { type: 'field', field: 'phone', form_id: null, value: '555 123 4567', title: null, due_on: null },
              { type: 'status', field: 'status', form_id: null, value: 'approved', title: null, due_on: null },
            ],
          },
          totalTokens: 7,
        },
      })),
    })
    const r = await askRecord(d, peek, [user('SECRET QUESTION TEXT')])
    expect(r.ok && r.value.proposals).toHaveLength(1)
    const lines = (d.log as jest.Mock).mock.calls.map((c) => c[0] as string).join('\n')
    expect(lines).toContain('user=u1')
    expect(lines).toContain('kind=client')
    expect(lines).toContain('proposals=1')
    expect(lines).toContain('tokens=7')
    expect(lines).not.toContain('SECRET')
    expect(lines).not.toContain('Tran')
    expect(lines).not.toContain('555')
  })

  it('gives a plain error when the model fails or answers nothing usable', async () => {
    const fail = deps({ complete: async () => ({ ok: false as const, error: 'boom' }) })
    const r = await askRecord(fail, peek, [user('hi')])
    expect(r).toEqual({ ok: false, error: 'The assistant could not answer right now. Try again.' })
    const empty = deps({ complete: async () => ({ ok: true as const, value: { data: { reply: '', proposals: [] }, totalTokens: 1 } }) })
    expect((await askRecord(empty, peek, [user('hi')])).ok).toBe(false)
  })
})

describe('import graph', () => {
  const SRC = path.join(__dirname, '../../../src')
  function resolve(spec: string, from: string): string | null {
    const base = spec.startsWith('@/') ? path.join(SRC, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : null
    if (!base) return null
    for (const c of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), base]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
    }
    return null
  }
  const importsOf = (file: string) =>
    [...fs.readFileSync(file, 'utf8').matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1])

  it('the AI feature never reaches the service-role client', () => {
    const roots = [
      path.join(SRC, 'actions/ai-chat.ts'),
      ...fs.readdirSync(path.join(SRC, 'lib/ai')).filter((f) => f.endsWith('.ts')).map((f) => path.join(SRC, 'lib/ai', f)),
    ]
    const seen = new Set<string>()
    const stack = [...roots]
    while (stack.length) {
      const f = stack.pop()!
      if (seen.has(f)) continue
      seen.add(f)
      for (const spec of importsOf(f)) {
        expect(spec).not.toMatch(/supabase\/admin/)
        const next = resolve(spec, f)
        if (next && next.startsWith(SRC)) stack.push(next)
      }
    }
    expect(seen.size).toBeGreaterThan(5)
  })
})
