import { NOT_DELETABLE, insertNote, listNotes, removeNote } from '@/lib/notes/notes-db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

const A = '11111111-1111-4111-8111-111111111111'

it('lists notes of a record, newest first, with the author name', async () => {
  const fake = fakeSupabase(() => ({
    data: [{ id: A, body: 'Hi', created_at: '2026-12-04T10:00:00Z', author: { full_name: 'Chris' } }],
  }))
  expect(await listNotes(fake.client, { kind: 'case', id: A })).toEqual([
    { id: A, body: 'Hi', created_at: '2026-12-04T10:00:00Z', author_name: 'Chris' },
  ])
  expect(fake.ops[0].table).toBe('record_notes')
  expect(has(fake.ops[0], 'eq', 'case_id', A)).toBe(true)
  expect(has(fake.ops[0], 'order', 'created_at', { ascending: false })).toBe(true)
})

it('inserts on the record column and counts the row', async () => {
  const ok = fakeSupabase(() => ({ data: [{ id: A }] }))
  expect(await insertNote(ok.client, { kind: 'client', id: A }, 'Hi')).toEqual({ ok: true, value: null })
  expect(ok.ops[0].payload).toEqual({ client_id: A, body: 'Hi' })
  const refused = fakeSupabase(() => ({ data: [] }))
  expect(await insertNote(refused.client, { kind: 'client', id: A }, 'Hi')).toEqual({
    ok: false,
    error: 'Could not save the note.',
  })
})

it('reports a refused delete', async () => {
  expect(await removeNote(fakeSupabase(() => ({ data: [] })).client, A)).toEqual({ ok: false, error: NOT_DELETABLE })
})
