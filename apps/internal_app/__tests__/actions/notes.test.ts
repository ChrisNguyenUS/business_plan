import { addNote, deleteNote } from '@/actions/notes'
import { createClient } from '@/lib/supabase/server'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import { revalidatePath } from 'next/cache'
import { fakeSupabase, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/auth/is-admin', () => ({ getCurrentAdminId: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'

function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}

beforeEach(() => jest.clearAllMocks())

it('refuses an empty note or unknown record before touching the database', async () => {
  expect(await addNote({ kind: 'client', id: A }, '  ')).toEqual({ ok: false, error: 'Write something first.' })
  expect(await addNote({ kind: 'eb3', id: A }, 'Hi')).toEqual({ ok: false, error: 'Unknown record.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('adds a note and refreshes', async () => {
  const fake = useDb(() => ({ data: [{ id: A }] }))
  expect(await addNote({ kind: 'case', id: A }, ' Called ')).toEqual({ ok: true, value: null })
  expect(fake.ops[0].payload).toEqual({ case_id: A, body: 'Called' })
  expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
})

it('lets only an admin delete a note', async () => {
  ;(getCurrentAdminId as jest.Mock).mockResolvedValue(null)
  expect(await deleteNote(A)).toEqual({ ok: false, error: 'Only an admin can delete notes.' })
  expect(createClient).not.toHaveBeenCalled()

  ;(getCurrentAdminId as jest.Mock).mockResolvedValue(A)
  useDb(() => ({ data: [] }))
  expect(await deleteNote(A)).toEqual({ ok: false, error: 'Note not found or not deletable.' })
  useDb(() => ({ data: [{ id: A }] }))
  expect(await deleteNote(A)).toEqual({ ok: true, value: null })
  expect(await deleteNote('x')).toEqual({ ok: false, error: 'Unknown note.' })
})
