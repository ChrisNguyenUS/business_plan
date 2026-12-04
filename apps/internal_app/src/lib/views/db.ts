import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import type { FavoriteKind, SavedViewRow, ViewPage } from '@/lib/views/query'
import { SERVICE_LABELS } from '@/lib/jobs/filters'
import type { JobServiceType } from '@/lib/jobs/types'
import { viewHref } from '@/lib/views/query'

// Supabase access for saved views and favorites. Who may do what is decided by
// RLS (migration 023); these functions only shape calls and errors.

export type Db = Pick<SupabaseClient, 'from'>

export const NAME_ERROR = 'Name must be 1–60 characters.'
export const NOT_YOURS = 'View not found or not yours to change.'
export const FAVORITE_ERROR = 'Could not update favorites.'
export const DUPLICATE_VIEW = 'A view with these filters already exists.'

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
  if (error?.code === '23505') return { ok: false, error: DUPLICATE_VIEW }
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

export interface FavoriteLink {
  id: string
  kind: FavoriteKind
  label: string
  href: string
}

type Person = { first_name: string | null; last_name: string | null }
type Link = Pick<FavoriteLink, 'label' | 'href'>

/** PostgREST returns a to-one embed as an object, but its types allow an array. */
const one = <T>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? value[0] ?? null : value ?? null)

const firstLast = (person: Person | null) =>
  (person ? [person.first_name, person.last_name].filter(Boolean).join(' ') : '') || 'Unknown client'

/** "Last, First" — the same form as clientName() in lib/eb3/list.ts, which needs the client id. */
const lastFirst = (person: Person | null) =>
  person ? `${person.last_name ?? ''}, ${person.first_name ?? ''}` : 'Unknown client'

async function load<R extends { id: string }>(
  query: PromiseLike<{ data: unknown; error: unknown }>,
  toLink: (row: R) => Link
): Promise<Map<string, Link>> {
  const { data, error } = await query
  if (error) throw error
  return new Map(((data ?? []) as R[]).map((row) => [row.id, toLink(row)]))
}

// One query per kind, `in('id', ids)`. RLS decides what comes back.
const LOADERS: Record<FavoriteKind, (db: Db, ids: string[]) => Promise<Map<string, Link>>> = {
  client: (db, ids) =>
    load<{ id: string } & Person>(db.from('clients').select('id, first_name, last_name').in('id', ids), (r) => ({
      label: lastFirst(r),
      href: `/clients/${r.id}`,
    })),
  eb3: (db, ids) =>
    load<{ id: string; client: Person | Person[] | null }>(
      db.from('eb3_cases').select('id, client:clients!eb3_cases_client_id_fkey(first_name, last_name)').in('id', ids),
      (r) => ({ label: lastFirst(one(r.client)), href: `/eb3/${r.id}` })
    ),
  case: (db, ids) =>
    load<{ id: string; case_type: string | null; primary_client: Person | Person[] | null }>(
      db
        .from('cases')
        .select('id, case_type, primary_client:clients!cases_primary_client_id_fkey(first_name, last_name)')
        .in('id', ids),
      (r) => ({
        label: [firstLast(one(r.primary_client)), r.case_type].filter(Boolean).join(' · '),
        href: `/cases/${r.id}`,
      })
    ),
  job: (db, ids) =>
    load<{ id: string; service_type: JobServiceType; client: Person | Person[] | null }>(
      db.from('jobs').select('id, service_type, client:clients(first_name, last_name)').in('id', ids),
      (r) => ({
        label: `${firstLast(one(r.client))} · ${SERVICE_LABELS[r.service_type] ?? r.service_type}`,
        href: `/jobs/${r.id}`,
      })
    ),
  lead: (db, ids) =>
    load<{ id: string; full_name: string | null; email: string | null }>(
      db.from('n400_leads_view').select('id:user_id, full_name, email').in('user_id', ids),
      (r) => ({ label: r.full_name || r.email || 'Unnamed lead', href: `/leads/${r.id}` })
    ),
  view: (db, ids) =>
    load<{ id: string; page: SavedViewRow['page']; name: string; query: string }>(
      db.from('saved_views').select('id, page, name, query').in('id', ids),
      (r) => ({ label: r.name, href: viewHref(r.page, r.query) })
    ),
}

const targetOf = (fav: FavoriteRow) => (fav.kind === 'view' ? fav.view_id : fav.record_id) ?? ''

/**
 * Sidebar links for my favorites, names read fresh. A record that is gone or
 * hidden is left out, and a kind whose query fails is left out whole: the
 * sidebar never breaks because of a favorite. Order is the pinned order.
 */
export async function resolveFavorites(db: Db, favorites: readonly FavoriteRow[]): Promise<FavoriteLink[]> {
  const kinds = [...new Set(favorites.map((fav) => fav.kind))]
  const found = new Map(
    await Promise.all(
      kinds.map(async (kind) => {
        const ids = favorites.filter((fav) => fav.kind === kind).map(targetOf)
        try {
          return [kind, await LOADERS[kind](db, ids)] as const
        } catch (error) {
          console.error(`[favorites] could not read ${kind} names`, error)
          return [kind, new Map<string, Link>()] as const
        }
      })
    )
  )
  return favorites.flatMap((fav) => {
    const link = found.get(fav.kind)?.get(targetOf(fav))
    return link ? [{ id: fav.id, kind: fav.kind, ...link }] : []
  })
}
