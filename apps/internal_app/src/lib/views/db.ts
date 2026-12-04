import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import type { FavoriteKind, SavedViewRow, ViewPage } from '@/lib/views/query'

// Supabase access for saved views and favorites. Who may do what is decided by
// RLS (migration 023); these functions only shape calls and errors.

export type Db = Pick<SupabaseClient, 'from'>

export const NAME_ERROR = 'Name must be 1–60 characters.'
export const NOT_YOURS = 'View not found or not yours to change.'
export const FAVORITE_ERROR = 'Could not update favorites.'

const OK: Result<null> = { ok: true, value: null }

/** Trimmed name, or null when it is empty or longer than 60 characters (code points, like Postgres). */
export function cleanName(name: string): string | null {
  const trimmed = name.trim()
  const length = [...trimmed].length
  return length >= 1 && length <= 60 ? trimmed : null
}

export async function listViews(db: Db, page: ViewPage): Promise<SavedViewRow[]> {
  const { data, error } = await db
    .from('saved_views')
    .select('id, page, name, query, created_by')
    .eq('page', page)
    .order('name')
  if (error) throw error
  return (data ?? []) as SavedViewRow[]
}

export async function createView(
  db: Db,
  input: { page: ViewPage; name: string; query: string }
): Promise<Result<{ id: string }>> {
  const name = cleanName(input.name)
  if (!name) return { ok: false, error: NAME_ERROR }
  const { data, error } = await db
    .from('saved_views')
    .insert({ page: input.page, name, query: input.query })
    .select('id')
    .single()
  if (error || !data) return { ok: false, error: 'Could not save the view.' }
  return { ok: true, value: { id: (data as { id: string }).id } }
}

export async function renameView(db: Db, id: string, name: string): Promise<Result<null>> {
  const clean = cleanName(name)
  if (!clean) return { ok: false, error: NAME_ERROR }
  const { data, error } = await db.from('saved_views').update({ name: clean }).eq('id', id).select('id')
  if (error) return { ok: false, error: 'Could not rename the view.' }
  return (data ?? []).length > 0 ? OK : { ok: false, error: NOT_YOURS }
}

export async function deleteView(db: Db, id: string): Promise<Result<null>> {
  const { data, error } = await db.from('saved_views').delete().eq('id', id).select('id')
  if (error) return { ok: false, error: 'Could not delete the view.' }
  return (data ?? []).length > 0 ? OK : { ok: false, error: NOT_YOURS }
}

export interface FavoriteRow {
  id: string
  kind: FavoriteKind
  record_id: string | null
  view_id: string | null
  created_at: string
}

const targetColumn = (kind: FavoriteKind) => (kind === 'view' ? 'view_id' : 'record_id')

/** The signed-in user's favorites (RLS keeps everyone else's out), oldest first. */
export async function listFavorites(db: Db): Promise<FavoriteRow[]> {
  const { data, error } = await db
    .from('favorites')
    .select('id, kind, record_id, view_id, created_at')
    .order('created_at')
  if (error) throw error
  return (data ?? []) as FavoriteRow[]
}

export async function addFavorite(db: Db, kind: FavoriteKind, target: string): Promise<Result<null>> {
  const { error } = await db.from('favorites').insert({ kind, [targetColumn(kind)]: target })
  if (!error || error.code === '23505') return OK // already pinned = pinned
  return { ok: false, error: FAVORITE_ERROR }
}

export async function removeFavorite(db: Db, kind: FavoriteKind, target: string): Promise<Result<null>> {
  const { error } = await db.from('favorites').delete().eq('kind', kind).eq(targetColumn(kind), target)
  return error ? { ok: false, error: FAVORITE_ERROR } : OK
}

/** A star that cannot be read shows as off; it never breaks the page. */
export async function isFavorite(db: Db, kind: FavoriteKind, target: string): Promise<boolean> {
  const { data, error } = await db
    .from('favorites')
    .select('id')
    .eq('kind', kind)
    .eq(targetColumn(kind), target)
    .limit(1)
  return !error && (data ?? []).length > 0
}
