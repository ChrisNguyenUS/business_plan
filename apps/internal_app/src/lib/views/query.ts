/**
 * Saved views are plain links: a page plus its filter query string. This file
 * decides which URL keys count as a page's filters, so the same filters always
 * give the same stored string, whatever their order or paging.
 * Renaming a page's filter key? Update VIEW_PAGES, or old views stop matching.
 */
export const VIEW_PAGES = {
  cases: ['status'],
  clients: ['q'],
  eb3: ['view', 'q', 'stage', 'branch', 'side'],
  jobs: ['status', 'service'],
  leads: ['q', 'status', 'hidden'],
} as const satisfies Record<string, readonly string[]>

export type ViewPage = keyof typeof VIEW_PAGES

export const FAVORITE_KINDS = ['client', 'eb3', 'case', 'job', 'lead', 'view'] as const
export type FavoriteKind = (typeof FAVORITE_KINDS)[number]

export function isViewPage(value: unknown): value is ViewPage {
  return typeof value === 'string' && Object.hasOwn(VIEW_PAGES, value)
}

export function isFavoriteKind(value: unknown): value is FavoriteKind {
  return typeof value === 'string' && (FAVORITE_KINDS as readonly string[]).includes(value)
}

export type RawSearch = string | URLSearchParams | Record<string, string | string[] | undefined>

function toParams(search: RawSearch): URLSearchParams {
  if (typeof search === 'string') return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  if (search instanceof URLSearchParams) return search
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(search)) {
    for (const one of [value].flat()) if (one !== undefined) params.append(key, one)
  }
  return params
}

/** The page's filters only, first value of each, trimmed, keys sorted: "a=1&b=2". */
export function normalizeQuery(page: ViewPage, search: RawSearch): string {
  const params = toParams(search)
  const out = new URLSearchParams()
  for (const key of [...VIEW_PAGES[page]].sort()) {
    const value = params.get(key)?.trim()
    if (value) out.set(key, value)
  }
  return out.toString()
}

export function viewHref(page: ViewPage, query: string): string {
  return query ? `/${page}?${query}` : `/${page}`
}

export function matchView<T extends { query: string }>(page: ViewPage, search: RawSearch, views: readonly T[]): T | null {
  const query = normalizeQuery(page, search)
  return views.find((view) => view.query === query) ?? null
}

export interface SavedViewRow {
  id: string
  page: ViewPage
  name: string
  query: string
  created_by: string
}

export interface SavedViewState {
  page: ViewPage
  /** The current address, normalized: what "Save current view…" stores. */
  search: string
  views: { id: string; name: string; href: string }[]
  current: { id: string; name: string } | null
  canEdit: boolean
  isFavorite: boolean
}

export function savedViewState(
  page: ViewPage,
  search: RawSearch,
  rows: readonly SavedViewRow[],
  viewer: { id: string; isAdmin: boolean },
  favoriteViewIds: readonly string[]
): SavedViewState {
  const current = matchView(page, search, rows)
  return {
    page,
    search: normalizeQuery(page, search),
    views: rows.map((row) => ({ id: row.id, name: row.name, href: viewHref(page, row.query) })),
    current: current ? { id: current.id, name: current.name } : null,
    canEdit: !!current && (viewer.isAdmin || current.created_by === viewer.id),
    isFavorite: !!current && favoriteViewIds.includes(current.id),
  }
}
