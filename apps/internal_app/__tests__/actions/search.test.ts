import { searchRecords } from '@/actions/search'
import { getClients } from '@/actions/clients'
import { getLeads } from '@/actions/leads'
import { createClient } from '@/lib/supabase/server'
import { EMPTY_HITS } from '@/lib/search/types'
import { fakeSupabase, has, type Op, type Reply } from '../lib/deletion/fake-supabase'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('next/navigation', () => ({ redirect: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'
const E = '33333333-3333-4333-8333-333333333333'
const L = '44444444-4444-4444-8444-444444444444'

function useDb(reply: (op: Op) => Reply) {
  const fake = fakeSupabase(reply)
  ;(createClient as jest.Mock).mockResolvedValue(fake.client)
  return fake
}

const john = { first_name: 'John', last_name: 'Doe' }
const rows = (op: Op): Reply => {
  if (op.table === 'clients') return { data: [{ id: A, ...john, a_number: 'A123456038' }] }
  if (op.table === 'case_forms') return { data: [{ case_id: C }] }
  if (op.table === 'cases') return { data: [{ id: C, case_type: 'n400', primary_client: john }] }
  if (op.table === 'eb3_cases') return { data: [{ id: E, employer_name: 'Acme', client: john }] }
  if (op.table === 'n400_leads_view') return { data: [{ user_id: L, full_name: 'Jane Roe', email: 'jane@x.com' }] }
  return {}
}

beforeEach(() => jest.clearAllMocks())

it('makes no database call for under two characters', async () => {
  const fake = useDb(rows)
  expect(await searchRecords(' a ')).toEqual({ ok: true, value: EMPTY_HITS })
  expect(await searchRecords(',()')).toEqual({ ok: true, value: EMPTY_HITS })
  expect(fake.ops).toHaveLength(0)
})

it('sends only the cleaned term to the filters', async () => {
  const fake = useDb(rows)
  await searchRecords('doe,(x)')
  const like = '%doe x%'
  const people = fake.ops.find((op) => op.table === 'clients' && has(op, 'select', 'id, first_name, last_name, a_number'))
  expect(people?.calls.find(([name]) => name === 'or')?.[1]).toMatch(
    new RegExp(`^last_name\\.ilike\\.${like.replace(/%/g, '%')},first_name\\.ilike\\.${like},a_number\\.ilike\\.${like},phone\\.ilike\\.${like},email\\.ilike\\.${like}(,and\\(|$)`)
  )
  expect(has(fake.ops.find((op) => op.table === 'case_forms'), 'ilike', 'receipt_number', like)).toBe(true)
  expect(fake.ops.find((op) => op.table === 'n400_leads_view')?.calls.find(([name]) => name === 'or')?.[1]).toMatch(
    new RegExp(`^full_name\\.ilike\\.${like},email\\.ilike\\.${like}(,and\\(|$)`)
  )
})

it('returns up to five hits per group with readable labels', async () => {
  const fake = useDb(rows)
  expect(await searchRecords('doe')).toEqual({
    ok: true,
    value: {
      clients: [{ kind: 'client', id: A, label: 'Doe, John', sub: 'A# A123456038' }],
      cases: [{ kind: 'case', id: C, label: 'Doe, John', sub: 'N400' }],
      eb3: [{ kind: 'eb3', id: E, label: 'Doe, John', sub: 'Acme' }],
      leads: [{ kind: 'lead', id: L, label: 'Jane Roe', sub: 'jane@x.com' }],
    },
  })
  expect(has(fake.ops.find((op) => op.table === 'cases'), 'or', `id.in.(${C}),primary_client_id.in.(${A})`)).toBe(true)
  expect(has(fake.ops.find((op) => op.table === 'eb3_cases'), 'or', `employer_name.ilike.%doe%,client_id.in.(${A})`)).toBe(true)
  for (const op of fake.ops) expect(op.calls.some(([name, n]) => name === 'limit' && typeof n === 'number' && n <= 50)).toBe(true)
})

it('reports one failing query as a failed search', async () => {
  useDb((op) => (op.table === 'n400_leads_view' ? { error: { message: 'boom' } } : rows(op)))
  expect(await searchRecords('doe')).toEqual({ ok: false, error: 'Search failed. Try again.' })
})

it('cleans the Clients list search too', async () => {
  const fake = useDb(() => ({ data: [] }))
  await getClients('doe,(x)')
  expect(fake.ops[0].calls.find(([name]) => name === 'or')?.[1]).toContain('last_name.ilike.%doe x%')
})

it('finds an A-Number stored without the A when the A is typed', async () => {
  const fake = useDb(rows)
  await searchRecords('A123456038')
  const people = fake.ops.find((op) => op.table === 'clients' && has(op, 'select', 'id, first_name, last_name, a_number'))
  expect(people?.calls.find(([name]) => name === 'or')?.[1]).toContain('a_number.ilike.%123456038%')
  const list = useDb(() => ({ data: [] }))
  await getClients('a123456038')
  expect(list.ops[0].calls.find(([name]) => name === 'or')?.[1]).toContain('a_number.ilike.%123456038%')
})

it('leaves hidden leads out, like the Leads page', async () => {
  const fake = useDb((op) => (op.table === 'hidden_leads' ? { data: [{ user_id: L }] } : rows(op)))
  const result = await searchRecords('doe')
  expect(result.ok && result.value.leads).toEqual([])
  expect(has(fake.ops.find((op) => op.table === 'hidden_leads'), 'in', 'user_id', [L])).toBe(true)
})

it('cleans the Leads list search too', async () => {
  const fake = useDb(() => ({ data: [], count: 0 }))
  await getLeads({ q: 'doe,(x)' })
  const list = fake.ops.find((op) => op.table === 'n400_leads_view')
  expect(list?.calls.find(([name]) => name === 'or')?.[1]).toMatch(/^full_name\.ilike\.%doe x%,email\.ilike\.%doe x%(,and\(|$)/)
})

it('finds a full name in any order, for clients, their cases and EB-3, and leads', async () => {
  const fake = useDb(rows)
  await searchRecords('john doe')
  const orOf = (op: Op | undefined) => op?.calls.find(([name]) => name === 'or')?.[1] as string
  const clientOps = fake.ops.filter((op) => op.table === 'clients')
  expect(clientOps).toHaveLength(2)
  for (const op of clientOps) expect(orOf(op)).toContain('and(or(last_name.ilike.%john%')
  expect(orOf(fake.ops.find((op) => op.table === 'n400_leads_view'))).toContain(
    'and(full_name.ilike.%john%,full_name.ilike.%doe%)'
  )
  const list = useDb(() => ({ data: [], count: 0 }))
  await getLeads({ q: 'john doe' })
  expect(orOf(list.ops.find((op) => op.table === 'n400_leads_view'))).toContain('and(full_name.ilike.%john%')
})
