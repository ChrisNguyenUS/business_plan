import { CHAT_SCHEMA, validateChat } from '@/lib/ai/chat'
import type { CasePeekData, ClientPeekData, Eb3PeekData, LeadPeekData } from '@/lib/peek/types'

const base = { tasks: [], today: '2026-12-08', starred: false }
const client: ClientPeekData = {
  ...base, kind: 'client', id: 'c1', name: 'Tran, Lan', phone: '555-111-2222', email: null, aNumber: null,
  dateOfBirth: null, address: null, cases: [], eb3: [], notes: [], legacyNotes: null, isAdmin: false,
}
const kase: CasePeekData = {
  ...base, kind: 'case', id: 'k1', name: 'Tran, Lan', clientId: 'c1', status: 'filed', caseType: 'N-400',
  forms: [{ id: 'f1', formType: 'N-400', receipt: null }, { id: 'f2', formType: 'I-90', receipt: 'IOE0912345678' }],
  notes: [], legacyNotes: null, isAdmin: false,
}
const eb3: Eb3PeekData = {
  ...base, kind: 'eb3', id: 'e1', name: 'An', clientId: 'c1', stage: 'intake' as never, path: 'consular' as never,
  category: 'EB-3' as never, employer: 'Acme', priorityDate: null, events: [],
}
const lead = { kind: 'lead', id: 'l1', name: 'L', email: null, signedUp: null, journeyStage: null, score: 1, status: 'cold', lastActive: null, hiddenAt: null, starred: false } as unknown as LeadPeekData

const p = (o: Record<string, unknown>) => ({ type: 'note', field: null, form_id: null, value: null, title: null, due_on: null, ...o })
const run = (data: Parameters<typeof validateChat>[0], proposals: unknown[], reply: unknown = 'ok') =>
  validateChat(data, { reply, proposals })

it('has a strict schema with every property required', () => {
  const item = (CHAT_SCHEMA as any).properties.proposals.items
  expect(item.additionalProperties).toBe(false)
  expect(item.required.sort()).toEqual(Object.keys(item.properties).sort())
  expect((CHAT_SCHEMA as any).required).toEqual(['reply', 'proposals'])
})

it('accepts a client field with before and after, normalising the value', () => {
  const r = run(client, [p({ type: 'field', field: 'email', value: ' Lan@Example.com ' }), p({ type: 'field', field: 'phone', value: '(555) 999-0000' })])
  expect(r.proposals).toHaveLength(2)
  expect(r.proposals[0]).toMatchObject({ type: 'field', label: 'Email', before: '(empty)', after: 'lan@example.com' })
  expect(r.proposals[0].payload).toEqual({ type: 'field', field: 'email', form_id: null, value: 'lan@example.com', title: null, due_on: null })
  expect(r.proposals[1].before).toBe('555-111-2222')
})

it('drops fields that are unknown, unreadable, blank, unchanged or not for this kind', () => {
  const r = run(client, [
    p({ type: 'field', field: 'status', value: 'approved' }),
    p({ type: 'field', field: 'ssn', value: '123-45-6789' }),
    p({ type: 'field', field: 'phone', value: 'abc' }),
    p({ type: 'field', field: 'email', value: '   ' }),
    p({ type: 'field', field: 'phone', value: '555 111 2222' }),
    p({ type: 'field', field: 'employer_name', value: 'Acme' }),
  ])
  expect(r.proposals).toEqual([])
})

it('accepts a receipt only for a form of this case', () => {
  const ok = run(kase, [p({ type: 'receipt', form_id: 'f1', value: 'ioe0912345678' })])
  expect(ok.proposals[0]).toMatchObject({ type: 'receipt', label: 'Receipt # (N-400)', before: '(empty)', after: 'IOE0912345678' })
  const bad = run(kase, [
    p({ type: 'receipt', form_id: 'other-case-form', value: 'IOE0912345678' }),
    p({ type: 'receipt', form_id: 'f1', value: 'nope' }),
    p({ type: 'receipt', form_id: 'f2', value: 'IOE0912345678' }),
  ])
  expect(bad.proposals).toEqual([])
  expect(run(client, [p({ type: 'receipt', form_id: 'f1', value: 'IOE0912345678' })]).proposals).toEqual([])
})

it('accepts notes (client, case) but not on EB-3 or leads; body limits apply', () => {
  expect(run(client, [p({ value: '  Called, no answer  ' })]).proposals[0]).toMatchObject({ type: 'note', after: 'Called, no answer' })
  expect(run(kase, [p({ value: 'x' })]).proposals).toHaveLength(1)
  expect(run(eb3, [p({ value: 'x' })]).proposals).toEqual([])
  expect(run(lead, [p({ value: 'x' })]).proposals).toEqual([])
  expect(run(client, [p({ value: '' }), p({ value: null }), p({ value: 'x'.repeat(2001) })]).proposals).toEqual([])
})

it('accepts tasks with a real or empty due date; link is never taken from the model', () => {
  const r = run(client, [p({ type: 'task', title: 'Call Lan', due_on: '2026-12-10', value: 'ignored', form_id: 'zzz' }), p({ type: 'task', title: 'No date' })])
  expect(r.proposals).toHaveLength(2)
  expect(r.proposals[0].after).toContain('2026-12-10')
  expect(r.proposals[1].payload.due_on).toBeNull()
  expect(JSON.stringify(r.proposals)).not.toContain('link')
  expect(run(eb3, [p({ type: 'task', title: 'x' })]).proposals).toHaveLength(1)
  expect(run(lead, [p({ type: 'task', title: 'x' })]).proposals).toEqual([])
  expect(run(client, [p({ type: 'task', title: '' }), p({ type: 'task', title: 'x', due_on: '2026-02-31' }), p({ type: 'task', title: 'y'.repeat(201) })]).proposals).toEqual([])
})

it('drops injected kinds like status, stage, delete, email and unknown types', () => {
  const r = run(kase, [
    p({ type: 'status', field: 'status', value: 'approved' }),
    p({ type: 'stage', value: 'done' }),
    p({ type: 'delete', value: 'x' }),
    p({ type: 'email', value: 'hi' }),
    p({ type: 'field', field: 'status', value: 'approved' }),
    null,
    'text',
  ])
  expect(r.proposals).toEqual([])
})

it('caps at 5 proposals, gives ids, trims and caps the reply, survives garbage', () => {
  const many = Array.from({ length: 8 }, (_, i) => p({ value: `note ${i}` }))
  const r = run(client, many, `  ${'a'.repeat(5000)}  `)
  expect(r.proposals).toHaveLength(5)
  expect(new Set(r.proposals.map((x) => x.id)).size).toBe(5)
  expect(r.reply.length).toBe(4000)
  expect(validateChat(client, null)).toEqual({ reply: '', proposals: [] })
  expect(validateChat(client, { reply: 5, proposals: 'x' })).toEqual({ reply: '', proposals: [] })
})

it('drops exact duplicates', () => {
  expect(run(client, [p({ value: 'same' }), p({ value: 'same' })]).proposals).toHaveLength(1)
})
