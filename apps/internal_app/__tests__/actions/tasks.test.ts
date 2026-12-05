import { addTask, deleteTask, setTaskDone, updateTask } from '@/actions/tasks'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { fakeSupabase, has, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'

function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}

beforeEach(() => jest.clearAllMocks())

it('refuses bad input before touching the database', async () => {
  expect(await addTask({ title: ' ', due_on: '', link: null })).toEqual({ ok: false, error: 'Title is required.' })
  expect(await addTask({ title: 'x', due_on: '2026-13-01', link: null })).toEqual({
    ok: false,
    error: 'Due date must be a real date (YYYY-MM-DD).',
  })
  expect(await addTask({ title: 'x', due_on: '', link: { kind: 'lead', id: A } })).toEqual({ ok: false, error: 'Unknown record.' })
  expect(await addTask(null)).toEqual({ ok: false, error: 'Title is required.' })
  expect(await updateTask('x', 'title', 'y')).toEqual({ ok: false, error: 'Unknown task.' })
  expect(await updateTask(A, 'owner_id', 'y')).toEqual({ ok: false, error: 'Unknown field.' })
  expect(await setTaskDone(A, 'yes')).toEqual({ ok: false, error: 'Unknown choice.' })
  expect(await deleteTask('x')).toEqual({ ok: false, error: 'Unknown task.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('adds a task linked to its record and refreshes the layout', async () => {
  const fake = useDb(() => ({ data: { id: A } }))
  expect(await addTask({ title: ' Call ', due_on: '2026-12-05', link: { kind: 'case', id: C } })).toEqual({
    ok: true,
    value: { id: A },
  })
  expect(fake.ops[0].payload).toEqual({ title: 'Call', due_on: '2026-12-05', case_id: C })
  expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
})

it('saves an edited title or due date and returns the saved value', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await updateTask(A, 'title', '  New ')).toEqual({ ok: true, value: { value: 'New' } })
  expect(fake.ops[0].payload).toEqual({ title: 'New' })
  expect(await updateTask(A, 'due_on', '')).toEqual({ ok: true, value: { value: null } })
  expect(fake.ops[1].payload).toEqual({ due_on: null })
})

it('ticks done with a timestamp and untick clears it', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await setTaskDone(A, true)).toEqual({ ok: true, value: null })
  expect(typeof (fake.ops[0].payload as { done_at: string }).done_at).toBe('string')
  expect(await setTaskDone(A, false)).toEqual({ ok: true, value: null })
  expect(fake.ops[1].payload).toEqual({ done_at: null })
  expect(has(fake.ops[1], 'eq', 'id', A)).toBe(true)
})

it('reports someone else\'s task (zero rows) and refreshes nothing', async () => {
  useDb(() => ({ data: [] }))
  expect(await deleteTask(A)).toEqual({ ok: false, error: 'Task not found or not editable.' })
  expect(revalidatePath).not.toHaveBeenCalled()
})
