'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, Rows3 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LinkMenuItems, type LinkOption, type LinkOptionGroup } from '@/components/ui/link-menu'
import { ViewNameDialog } from '@/components/views/ViewNameDialog'
import { useT, useErr } from '@/i18n/client'
import { deleteSavedView, renameSavedView, saveView, toggleFavorite } from '@/actions/views'
import type { SavedViewState } from '@/lib/views/query'

/**
 * The left menu of a list page's ViewBar: quick views, then (when `saved` is
 * given) the team's saved views and what can be done with the current one.
 */
export function ViewMenu({ views, count, saved }: { views: LinkOption[]; count: number; saved?: SavedViewState | null }) {
  const router = useRouter()
  const t = useT().list.views
  const tr = useErr()
  const [dialog, setDialog] = useState<'save' | 'rename' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const quick = views.find((view) => view.active) ?? views[0]
  const current = saved?.current ?? null

  const groups: LinkOptionGroup[] = [{ options: views }]
  if (saved && saved.views.length > 0) {
    groups.push({
      label: t.saved,
      options: saved.views.map((view) => ({ label: view.name, href: view.href, active: view.id === current?.id })),
    })
  }

  async function save(name: string): Promise<string | null> {
    if (!saved) return null
    const result = await saveView(saved.page, saved.search, name)
    if (!result.ok) return tr(result.error)
    setDialog(null)
    router.push(result.value.href)
    return null
  }

  async function rename(name: string): Promise<string | null> {
    if (!current) return null
    const result = await renameSavedView(current.id, name)
    if (!result.ok) return tr(result.error)
    setDialog(null)
    return null
  }

  function run(task: () => Promise<{ ok: boolean; error?: string }>, fallback: string, onDone?: () => void) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await task()
        if (!result.ok) setError(result.error ? tr(result.error) : fallback)
        else onDone?.()
      } catch {
        setError(fallback)
      }
    })
  }

  // Open the dialog once the menu has closed: a modal menu and a modal dialog
  // must not hold the page at the same time.
  const openDialog = (which: 'save' | 'rename') => () => setTimeout(() => setDialog(which), 0)

  function flipFavorite() {
    if (!saved || !current) return
    run(() => toggleFavorite('view', current.id, !saved.isFavorite), t.favoriteFailed)
  }

  function remove() {
    if (!saved || !current) return
    if (!window.confirm(t.confirmDelete(current.name))) return
    run(() => deleteSavedView(current.id), t.deleteFailed, () => router.push(`/${saved.page}`))
  }

  return (
    <div className="relative">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="text-fg-secondary" disabled={pending}>
            <Rows3 aria-hidden />
            <span className="text-fg">{current?.name ?? quick?.label}</span>
            <span className="text-fg-tertiary">· {count}</span>
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-52">
          <LinkMenuItems groups={groups} />
          {saved && (
            <>
              <DropdownMenuSeparator />
              {!current && <DropdownMenuItem onSelect={openDialog('save')}>{t.saveCurrent}</DropdownMenuItem>}
              {current && (
                <DropdownMenuItem onSelect={flipFavorite}>
                  {saved.isFavorite ? t.removeFavorite : t.addFavorite}
                </DropdownMenuItem>
              )}
              {current && saved.canEdit && (
                <>
                  <DropdownMenuItem onSelect={openDialog('rename')}>{t.rename}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={remove} className="text-destructive focus:text-destructive">
                    {t.delete}
                  </DropdownMenuItem>
                </>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {saved && (
        <>
          <ViewNameDialog
            open={dialog === 'save'}
            onOpenChange={(open) => setDialog(open ? 'save' : null)}
            title={t.saveTitle}
            onSubmit={save}
          />
          <ViewNameDialog
            open={dialog === 'rename'}
            onOpenChange={(open) => setDialog(open ? 'rename' : null)}
            title={t.renameTitle}
            initialName={current?.name ?? ''}
            onSubmit={rename}
          />
        </>
      )}
      {error && (
        <p role="alert" className="absolute top-full left-0 z-50 mt-1 w-64 rounded-md border border-line bg-background px-2 py-1 text-xs text-red-600 shadow-md">
          {error}
        </p>
      )}
    </div>
  )
}
