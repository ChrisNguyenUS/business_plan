import {
  DUPLICATE_VIEW,
  FAVORITE_ERROR,
  NAME_ERROR,
  NOT_YOURS,
  addFavorite,
  createView,
  deleteView,
  isFavorite,
  listFavorites,
  listViews,
  removeFavorite,
  renameView,
} from '@/lib/views/db'
import { fakeSupabase, has } from '../deletion/fake-supabase'

describe('views', () => {
  it('lists the views of one page by name', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [] }))
    await listViews(client, 'leads')
    expect(ops[0].table).toBe('saved_views')
    expect(has(ops[0], 'eq', 'page', 'leads')).toBe(true)
    expect(has(ops[0], 'order', 'name')).toBe(true)
  })

  it('refuses an empty or 61-character name before calling the database', async () => {
    const { client, ops } = fakeSupabase()
    expect(await createView(client, { page: 'leads', name: '   ', query: '' })).toEqual({ ok: false, error: NAME_ERROR })
    expect(await createView(client, { page: 'leads', name: 'x'.repeat(61), query: '' })).toEqual({ ok: false, error: NAME_ERROR })
    expect(await renameView(client, 'v1', '')).toEqual({ ok: false, error: NAME_ERROR })
    expect(ops).toHaveLength(0)
  })

  it('counts characters, not UTF-16 units: 60 emoji fit', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: { id: 'v1' } }))
    expect(await createView(client, { page: 'leads', name: ' ' + '😀'.repeat(60), query: 'status=hot' })).toEqual({
      ok: true,
      value: { id: 'v1' },
    })
    expect(ops[0].payload).toEqual({ page: 'leads', name: '😀'.repeat(60), query: 'status=hot' })
  })

  it('says so when a view with the same filters already exists', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'dup', code: '23505' } }))
    expect(await createView(client, { page: 'leads', name: 'Hot', query: 'status=hot' })).toEqual({
      ok: false,
      error: DUPLICATE_VIEW,
    })
  })

  it('says so when a rename or delete touches no row', async () => {
    const { client } = fakeSupabase(() => ({ data: [] }))
    expect(await renameView(client, 'v1', 'New')).toEqual({ ok: false, error: NOT_YOURS })
    expect(await deleteView(client, 'v1')).toEqual({ ok: false, error: NOT_YOURS })
  })

  it('renames and deletes when one row is touched', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [{ id: 'v1' }] }))
    expect(await renameView(client, 'v1', ' New ')).toEqual({ ok: true, value: null })
    expect(ops[0].payload).toEqual({ name: 'New' })
    expect(await deleteView(client, 'v1')).toEqual({ ok: true, value: null })
    expect(ops[1].action).toBe('delete')
  })
})

describe('favorites', () => {
  it('lists my favorites oldest first', async () => {
    const { client, ops } = fakeSupabase(() => ({ data: [] }))
    await listFavorites(client)
    expect(has(ops[0], 'order', 'created_at')).toBe(true)
  })

  it('pins a record by record_id and a view by view_id', async () => {
    const { client, ops } = fakeSupabase()
    await addFavorite(client, 'client', 'c1')
    await addFavorite(client, 'view', 'v1')
    expect(ops[0].payload).toEqual({ kind: 'client', record_id: 'c1' })
    expect(ops[1].payload).toEqual({ kind: 'view', view_id: 'v1' })
  })

  it('treats pinning twice as success', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'dup', code: '23505' } }))
    expect(await addFavorite(client, 'case', 'k1')).toEqual({ ok: true, value: null })
  })

  it('reports any other failure in plain words', async () => {
    const { client } = fakeSupabase(() => ({ error: { message: 'denied', code: '42501' } }))
    expect(await addFavorite(client, 'case', 'k1')).toEqual({ ok: false, error: FAVORITE_ERROR })
    expect(await removeFavorite(client, 'case', 'k1')).toEqual({ ok: false, error: FAVORITE_ERROR })
  })

  it('unpins by kind and target', async () => {
    const { client, ops } = fakeSupabase()
    await removeFavorite(client, 'view', 'v1')
    expect(ops[0].action).toBe('delete')
    expect(has(ops[0], 'eq', 'kind', 'view')).toBe(true)
    expect(has(ops[0], 'eq', 'view_id', 'v1')).toBe(true)
  })

  it('knows whether a record is pinned, and says no on error', async () => {
    expect(await isFavorite(fakeSupabase(() => ({ data: [{ id: 'f1' }] })).client, 'lead', 'l1')).toBe(true)
    expect(await isFavorite(fakeSupabase(() => ({ data: [] })).client, 'lead', 'l1')).toBe(false)
    expect(await isFavorite(fakeSupabase(() => ({ error: { message: 'x' } })).client, 'lead', 'l1')).toBe(false)
  })
})
