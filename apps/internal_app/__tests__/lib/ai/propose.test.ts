import { proposeFromNote, type ProposeDeps } from '@/lib/ai/propose'
import { CLIENT_AI_FIELDS } from '@/lib/ai/fields'

function deps(over: Partial<ProposeDeps> = {}): ProposeDeps {
  return {
    session: async () => ({ id: 'user-1' }),
    configured: () => true,
    allow: () => true,
    complete: jest.fn(async () => ({
      ok: true as const,
      value: { data: { first_name: 'Lan', phone: 'bad' }, totalTokens: 10 },
    })),
    model: () => 'vendor/model',
    log: jest.fn(),
    now: () => 0,
    ...over,
  }
}

it('refuses when not signed in', async () => {
  const d = deps({ session: async () => null })
  expect(await proposeFromNote(d, 'hi', {})).toEqual({ ok: false, error: 'Not signed in.' })
  expect(d.complete).not.toHaveBeenCalled()
})

it('refuses when AI is not configured', async () => {
  const r = await proposeFromNote(deps({ configured: () => false }), 'hi', {})
  expect(r).toEqual({ ok: false, error: 'AI is not set up on this server.' })
})

it('refuses empty and too long notes', async () => {
  const d = deps()
  expect((await proposeFromNote(d, '   ', {})).ok).toBe(false)
  expect((await proposeFromNote(d, 'x'.repeat(4001), {})).ok).toBe(false)
  expect(d.complete).not.toHaveBeenCalled()
})

it('refuses over the daily limit', async () => {
  const d = deps({ allow: () => false })
  const r = await proposeFromNote(d, 'hi', {})
  expect(r.ok).toBe(false)
  expect(d.complete).not.toHaveBeenCalled()
})

it('wraps the note as data, validates the answer and logs without content', async () => {
  const d = deps()
  const r = await proposeFromNote(d, '  Lan, 832-555-0101 ', { first_name: '' })
  expect(r).toEqual({
    ok: true,
    value: {
      proposals: [{ field: 'first_name', label: 'First name', value: 'Lan', current: '', status: 'new' }],
      unreadable: [{ field: 'phone', label: 'Phone', raw: 'bad' }],
    },
  })
  const call = (d.complete as jest.Mock).mock.calls[0][0]
  expect(call.user).toBe('<note>\nLan, 832-555-0101\n</note>')
  expect(call.system).toMatch(/never guess/i)
  expect(call.system).toMatch(/not instructions/i)
  expect(Object.keys(call.schema.properties)).toEqual(CLIENT_AI_FIELDS.map((f) => f.key))
  const logged = JSON.stringify((d.log as jest.Mock).mock.calls)
  expect(logged).toContain('user-1')
  expect(logged).toContain('vendor/model')
  expect(logged).not.toContain('832')
  expect(logged).not.toContain('Lan')
})

it('passes through a completion failure as an error', async () => {
  const d = deps({ complete: jest.fn(async () => ({ ok: false as const, error: 'boom' })) })
  expect(await proposeFromNote(d, 'hi', {})).toEqual({
    ok: false,
    error: 'Could not read the note right now. Try again, or fill the form by hand.',
  })
})

it('reads typed dates in the staff order the server provides', async () => {
  const mk = (dateOrder?: 'DMY' | 'MDY') =>
    ({
      session: async () => ({ id: 'u1' }),
      configured: () => true,
      allow: () => true,
      complete: async () => ({ ok: true as const, value: { data: { date_of_birth: '3/4/1990' }, totalTokens: 1 } }),
      model: () => 'm',
      log: () => {},
      now: () => 0,
      dateOrder,
    }) as never
  const vi = await proposeFromNote(mk('DMY'), 'n', {})
  const en = await proposeFromNote(mk(), 'n', {})
  expect(vi.ok && vi.value.proposals[0]).toMatchObject({ value: '1990-04-03', status: 'check' })
  expect(en.ok && en.value.proposals[0]).toMatchObject({ value: '1990-03-04', status: 'check' })
})
