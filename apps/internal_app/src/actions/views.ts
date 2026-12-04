'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as db from '@/lib/views/db'
import {
  isFavoriteKind,
  isViewPage,
  normalizeQuery,
  savedViewState,
  viewHref,
  type FavoriteKind,
  type RawSearch,
  type SavedViewState,
  type ViewPage,
} from '@/lib/views/query'

// Thin Next.js boundary over src/lib/views/db.ts: validate, call, revalidate.
// Access is decided by RLS (migration 023). Every write refreshes the whole
// layout, so the sidebar Favorites and the view menu show the change.

const UNKNOWN_PAGE = { ok: false, error: 'Unknown page.' } as const
const UNKNOWN_VIEW = { ok: false, error: 'Unknown view.' } as const
const UNKNOWN_FAVORITE = { ok: false, error: 'Unknown favorite.' } as const

function after<T>(result: Result<T>): Result<T> {
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

/** The view menu data of one list page; null (menu without Saved) if it cannot be read. */
export async function getSavedViewState(page: ViewPage, search: RawSearch): Promise<SavedViewState | null> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return null
    const [rows, profile, favorites] = await Promise.all([
      db.listViews(supabase, page),
      supabase.from('profiles').select('role').eq('id', user.id).single(),
      db.listFavorites(supabase),
    ])
    const favoriteViewIds = favorites.flatMap((fav) => (fav.kind === 'view' && fav.view_id ? [fav.view_id] : []))
    return savedViewState(page, search, rows, { id: user.id, isAdmin: profile.data?.role === 'admin' }, favoriteViewIds)
  } catch (error) {
    console.error('[views] saved view state failed', error)
    return null
  }
}

export async function getFavoriteLinks(): Promise<db.FavoriteLink[]> {
  const supabase = await createClient()
  return db.resolveFavorites(supabase, await db.listFavorites(supabase))
}

export async function getIsFavorite(kind: FavoriteKind, target: string): Promise<boolean> {
  if (!isFavoriteKind(kind) || !isUuid(target)) return false
  return db.isFavorite(await createClient(), kind, target)
}

export async function saveView(page: string, search: string, name: string): Promise<Result<{ href: string }>> {
  if (!isViewPage(page)) return UNKNOWN_PAGE
  const query = normalizeQuery(page, search)
  const result = await db.createView(await createClient(), { page, name, query })
  return after(result.ok ? { ok: true, value: { href: viewHref(page, query) } } : result)
}

export async function renameSavedView(id: string, name: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN_VIEW
  return after(await db.renameView(await createClient(), id, name))
}

export async function deleteSavedView(id: string): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN_VIEW
  return after(await db.deleteView(await createClient(), id))
}

export async function toggleFavorite(kind: string, target: string, on: boolean): Promise<Result<null>> {
  if (!isFavoriteKind(kind) || !isUuid(target)) return UNKNOWN_FAVORITE
  const supabase = await createClient()
  return after(on ? await db.addFavorite(supabase, kind, target) : await db.removeFavorite(supabase, kind, target))
}
