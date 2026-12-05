import { loadPeek } from '@/lib/peek/load'
import { getClient } from '@/actions/clients'
import { getLead } from '@/actions/leads'
import { getEb3Case, getEb3CasesForClient } from '@/actions/eb3'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(async () => {
    const { fakeSupabase } = jest.requireActual<typeof import('../deletion/fake-supabase')>('../deletion/fake-supabase')
    return fakeSupabase(() => ({ data: [] })).client
  }),
}))
jest.mock('@/lib/tasks/tasks-db', () => ({ listTasksFor: jest.fn(async () => []) }))
jest.mock('@/lib/notes/notes-db', () => ({ listNotes: jest.fn(async () => []) }))
jest.mock('@/actions/clients', () => ({ getClient: jest.fn() }))
jest.mock('@/actions/cases', () => ({ getCase: jest.fn() }))
jest.mock('@/actions/eb3', () => ({ getEb3Case: jest.fn(), getEb3CasesForClient: jest.fn() }))
jest.mock('@/actions/leads', () => ({ getLead: jest.fn(), getLeadHiddenAt: jest.fn() }))
jest.mock('@/actions/views', () => ({ getIsFavorite: jest.fn(async () => false) }))
jest.mock('@/lib/auth/is-admin', () => ({ isCurrentUserAdmin: jest.fn(async () => false) }))

const A = '11111111-1111-4111-8111-111111111111'

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => jest.restoreAllMocks())

it('returns null when the record is gone, hidden or the read fails', async () => {
  ;(getClient as jest.Mock).mockRejectedValue(new Error('PGRST116'))
  ;(getLead as jest.Mock).mockResolvedValue(null)
  ;(getEb3Case as jest.Mock).mockResolvedValue(null)
  expect(await loadPeek({ kind: 'client', id: A }, false)).toBeNull()
  expect(await loadPeek({ kind: 'lead', id: A }, false)).toBeNull()
  expect(await loadPeek({ kind: 'eb3', id: A }, false)).toBeNull()
})

it('uses the admin flag the list page already has instead of reading it again', async () => {
  ;(getClient as jest.Mock).mockResolvedValue({ id: A, first_name: 'John', last_name: 'Doe' })
  ;(getEb3CasesForClient as jest.Mock).mockResolvedValue([])
  const data = await loadPeek({ kind: 'client', id: A }, true)
  expect(data).toMatchObject({ kind: 'client', name: 'Doe, John', isAdmin: true })
  expect(isCurrentUserAdmin).not.toHaveBeenCalled()
})
