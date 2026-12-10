'use client'

import Link from 'next/link'
import { ListFilter, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LinkMenuItems, type LinkOption, type LinkOptionGroup } from '@/components/ui/link-menu'
import { ViewMenu } from '@/components/views/ViewMenu'
import { useT } from '@/i18n/client'
import type { SavedViewState } from '@/lib/views/query'

export interface ViewBarSearch {
  /** Query parameter name, e.g. "q". */
  name: string
  placeholder: string
  defaultValue?: string
  /** Other params to keep when the search form is submitted. */
  keep?: Record<string, string | undefined>
  /** Link that clears the search; shown only while a search is active. */
  clearHref?: string
}

/**
 * The bar under a list page's header (Twenty "All Companies · 9 ▾  Filter").
 * Left: quick views; right: optional search and filter menu.
 * Every control is a link or a GET form, so filters live in the URL.
 */
export function ViewBar({
  views,
  count,
  search,
  filters,
  saved,
}: {
  views: LinkOption[]
  count: number
  search?: ViewBarSearch
  filters?: LinkOptionGroup[]
  /** Team saved views of this page; leave out on pages without them. */
  saved?: SavedViewState | null
}) {
  const t = useT().list
  const activeFilters = (filters ?? []).filter((group) =>
    group.options.some((option, index) => option.active && index > 0)
  ).length

  return (
    <div className="flex h-10 items-center justify-between gap-3 border-b border-line px-3">
      <ViewMenu views={views} count={count} saved={saved} />

      <div className="flex items-center gap-1">
        {search && (
          <form method="GET" className="relative" role="search">
            {Object.entries(search.keep ?? {}).map(([key, value]) =>
              value ? <input key={key} type="hidden" name={key} value={value} /> : null
            )}
            <Search
              className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-fg-tertiary"
              aria-hidden
            />
            <input
              name={search.name}
              defaultValue={search.defaultValue ?? ''}
              placeholder={search.placeholder}
              aria-label={search.placeholder}
              autoComplete="off"
              className="h-7 w-64 rounded-md border border-transparent bg-transparent pr-7 pl-7 text-sm text-fg outline-none placeholder:text-fg-tertiary hover:bg-hover focus:border-line-strong focus:bg-background"
            />
            {search.defaultValue && search.clearHref && (
              <Link
                href={search.clearHref}
                aria-label={t.clearSearch}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-fg-tertiary hover:text-fg"
              >
                <X className="size-3.5" aria-hidden />
              </Link>
            )}
          </form>
        )}
        {filters && filters.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="text-fg-secondary">
                <ListFilter aria-hidden />
                {t.filter}
                {activeFilters > 0 && (
                  <span className="rounded-sm bg-brand-soft px-1 text-xs text-primary">{activeFilters}</span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              <LinkMenuItems groups={filters} />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  )
}
