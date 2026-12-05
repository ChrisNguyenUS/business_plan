import { loadPeek } from '@/lib/peek/load'
import { getClient } from '@/actions/clients'
import { getLead } from '@/actions/leads'
import { getEb3Case } from '@/actions/eb3'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn(async () => ({})) }))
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
  expect(await loadPeek({ kind: 'client', id: A })).toBeNull()
  expect(await loadPeek({ kind: 'lead', id: A })).toBeNull()
  expect(await loadPeek({ kind: 'eb3', id: A })).toBeNull()
})
