import {
  NOT_EDITABLE,
  countDueTasks,
  insertTask,
  listMyOpenTasks,
  listTasksFor,
  removeTask,
  taskIdsLinks,
  updateTaskFields,
} from '@/lib/tasks/tasks-db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

const A = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'

it('lists my open tasks with a label for the linked record', async () => {
  const fake = fakeSupabase(() => ({
    data: [
      {
        id: A, title: 'Call', due_on: '2026-12-04', done_at: null, case_id: C, client_id: null, eb3_case_id: null,
        case: { id: C, primary_client: { first_name: 'John', last_name: 'Doe' } }, client: null, eb3: null,
      },
      { id: C, title: 'Mail', due_on: null, done_at: null, case_id: null, client_id: null, eb3_case_id: null, case: null, client: null, eb3: null },
    ],
  }))
  const rows = await listMyOpenTasks(fake.client)
  expect(fake.ops[0].table).toBe('tasks')
  expect(has(fake.ops[0], 'is', 'done_at', null)).toBe(true)
  expect(rows).toEqual([
    { id: A, title: 'Call', due_on: '2026-12-04', done_at: null, record: { kind: 'case', id: C, label: 'Doe, John' } },
    { id: C, title: 'Mail', due_on: null, done_at: null, record: null },
  ])
})

it('labels client and EB-3 links', async () => {
  const fake = fakeSupabase(() => ({
    data: [
      { id: A, title: 'x', due_on: null, done_at: null, case_id: null, client_id: C, eb3_case_id: null,
        case: null, client: { id: C, first_name: 'An', last_name: 'Le' }, eb3: null },
      { id: C, title: 'y', due_on: null, done_at: null, case_id: null, client_id: null, eb3_case_id: A,
        case: null, client: null, eb3: { id: A, client: { first_name: 'Bo', last_name: 'Vu' } } },
    ],
  }))
  const rows = await listMyOpenTasks(fake.client)
  expect(rows[0].record).toEqual({ kind: 'client', id: C, label: 'Le, An' })
  expect(rows[1].record).toEqual({ kind: 'eb3', id: A, label: 'Vu, Bo (EB-3)' })
})

it('lists every task of mine on one record, done included', async () => {
  const fake = fakeSupabase(() => ({ data: [] }))
  await listTasksFor(fake.client, { kind: 'eb3', id: A })
  expect(has(fake.ops[0], 'eq', 'eb3_case_id', A)).toBe(true)
  expect(has(fake.ops[0], 'is', 'done_at', null)).toBe(false)
})

it('throws when the list cannot be read', async () => {
  const fake = fakeSupabase(() => ({ error: { message: 'boom' } }))
  await expect(listMyOpenTasks(fake.client)).rejects.toThrow('boom')
})

it('counts my open tasks due by today', async () => {
  const fake = fakeSupabase(() => ({ count: 3 }))
  expect(await countDueTasks(fake.client, '2026-12-04')).toBe(3)
  expect(has(fake.ops[0], 'lte', 'due_on', '2026-12-04')).toBe(true)
  expect(has(fake.ops[0], 'is', 'done_at', null)).toBe(true)
})

it('inserts a task on its record column', async () => {
  const fake = fakeSupabase(() => ({ data: { id: A } }))
  expect(await insertTask(fake.client, { title: 'Call', due_on: null, link: { kind: 'client', id: C } })).toEqual({
    ok: true,
    value: { id: A },
  })
  expect(fake.ops[0].payload).toEqual({ title: 'Call', due_on: null, client_id: C })
})

it('reports zero updated or deleted rows as a refusal', async () => {
  const none = fakeSupabase(() => ({ data: [] }))
  expect(await updateTaskFields(none.client, A, { title: 'x' })).toEqual({ ok: false, error: NOT_EDITABLE })
  expect(await removeTask(none.client, A)).toEqual({ ok: false, error: NOT_EDITABLE })
  const one = fakeSupabase(() => ({ data: [{ id: A }] }))
  expect(await updateTaskFields(one.client, A, { done_at: null })).toEqual({ ok: true, value: null })
  expect(one.ops[0].payload).toEqual({ done_at: null })
  expect(has(one.ops[0], 'eq', 'id', A)).toBe(true)
})

it('maps task ids to their record links for the bell', async () => {
  const fake = fakeSupabase(() => ({
    data: [
      { id: A, case_id: null, client_id: C, eb3_case_id: null },
      { id: C, case_id: null, client_id: null, eb3_case_id: null },
    ],
  }))
  const links = await taskIdsLinks(fake.client, [A, C])
  expect(links.get(A)).toEqual({ kind: 'client', id: C })
  expect(links.get(C)).toBeNull()
  expect(await taskIdsLinks(fakeSupabase().client, [])).toEqual(new Map())
})
