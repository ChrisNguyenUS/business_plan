import { resolveFavorites, type FavoriteRow } from '@/lib/views/db'
import { SERVICE_LABELS } from '@/lib/jobs/filters'
import { fakeSupabase, type Op, type Reply } from '../deletion/fake-supabase'
import type { FavoriteKind } from '@/lib/views/query'

let n = 0
const fav = (kind: FavoriteKind, target: string): FavoriteRow => ({
  id: `f${++n}`,
  kind,
  record_id: kind === 'view' ? null : target,
  view_id: kind === 'view' ? target : null,
  created_at: `2026-12-0${n}T00:00:00Z`,
})

const ROWS: Record<string, unknown[]> = {
  clients: [{ id: 'c1', first_name: 'An', last_name: 'Nguyen' }],
  eb3_cases: [{ id: 'e1', client: { first_name: 'Binh', last_name: 'Tran' } }],
  cases: [{ id: 'k1', case_type: 'family', primary_client: { first_name: 'Chi', last_name: 'Le' } }],
  jobs: [{ id: 'j1', service_type: 'tax', client: { first_name: 'Dung', last_name: 'Pham' } }],
  n400_leads_view: [
    { id: 'l1', full_name: null, email: 'lead@example.com' },
    { id: 'l2', full_name: null, email: null },
  ],
  saved_views: [{ id: 'v1', page: 'leads', name: 'Hot leads', query: 'status=hot' }],
}
const allRows = (op: Op): Reply => ({ data: ROWS[op.table] ?? [] })

it('labels every kind and keeps the pinned order', async () => {
  const { client } = fakeSupabase(allRows)
  const links = await resolveFavorites(client, [
    fav('view', 'v1'),
    fav('client', 'c1'),
    fav('eb3', 'e1'),
    fav('case', 'k1'),
    fav('job', 'j1'),
    fav('lead', 'l1'),
    fav('lead', 'l2'),
  ])
  expect(links.map((l) => [l.kind, l.label, l.href])).toEqual([
    ['view', 'Hot leads', '/leads?status=hot'],
    ['client', 'Nguyen, An', '/clients/c1'],
    ['eb3', 'Tran, Binh', '/eb3/e1'],
    ['case', 'Chi Le · family', '/cases/k1'],
    ['job', `Dung Pham · ${SERVICE_LABELS.tax}`, '/jobs/j1'],
    ['lead', 'lead@example.com', '/leads/l1'],
    ['lead', 'Unnamed lead', '/leads/l2'],
  ])
})

it('asks the database once per kind', async () => {
  const { client, ops } = fakeSupabase(allRows)
  await resolveFavorites(client, [fav('client', 'c1'), fav('client', 'c2'), fav('lead', 'l1')])
  expect(ops.map((op) => op.table).sort()).toEqual(['clients', 'n400_leads_view'])
  expect(ops.find((op) => op.table === 'clients')?.calls).toContainEqual(['in', 'id', ['c1', 'c2']])
})

it('drops records that are gone or hidden, and a whole kind whose query fails', async () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
  const { client } = fakeSupabase((op) => (op.table === 'jobs' ? { error: { message: 'denied' } } : allRows(op)))
  const links = await resolveFavorites(client, [fav('client', 'gone'), fav('job', 'j1'), fav('client', 'c1')])
  expect(links.map((l) => l.href)).toEqual(['/clients/c1'])
  spy.mockRestore()
})

it('makes no call when there is nothing pinned', async () => {
  const { client, ops } = fakeSupabase()
  expect(await resolveFavorites(client, [])).toEqual([])
  expect(ops).toHaveLength(0)
})
