import { deleteSavedView, saveView, toggleFavorite } from '@/actions/views'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { fakeSupabase } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))

const ID = '11111111-1111-4111-8111-111111111111'

beforeEach(() => jest.clearAllMocks())

it('refuses an unknown page or kind before touching the database', async () => {
  expect(await saveView('admin', '', 'x')).toEqual({ ok: false, error: 'Unknown page.' })
  expect(await toggleFavorite('profile', ID, true)).toEqual({ ok: false, error: 'Unknown favorite.' })
  expect(await toggleFavorite('client', 'not-a-uuid', true)).toEqual({ ok: false, error: 'Unknown favorite.' })
  expect(await deleteSavedView('nope')).toEqual({ ok: false, error: 'Unknown view.' })
  expect(createClient).not.toHaveBeenCalled()
})

it('stores the normalized filters and returns the view link', async () => {
  const fake = fakeSupabase(() => ({ data: { id: ID } }))
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  const result = await saveView('leads', 'page=3&status=hot&utm=x', 'Hot')
  expect(result).toEqual({ ok: true, value: { href: '/leads?status=hot' } })
  expect(fake.ops[0].payload).toEqual({ page: 'leads', name: 'Hot', query: 'status=hot' })
  expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
})

it('does not refresh the app when the database refuses', async () => {
  const fake = fakeSupabase(() => ({ error: { message: 'denied', code: '42501' } }))
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  expect((await toggleFavorite('client', ID, true)).ok).toBe(false)
  expect(revalidatePath).not.toHaveBeenCalled()
})
